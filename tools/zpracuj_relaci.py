#!/usr/bin/env python3
"""Zpracování testovací relace Screenshoteru: snímky + hlasové zprávy → RELACE.md.

    python3 -I tools/zpracuj_relaci.py VSTUP [VSTUP …] --out SLOŽKA [--prepis medium] [--napoveda "slova"]

VSTUP je zip nebo složka: relace ze Screenshoteru (relace.jsonl, snímky WebP/PNG, klipy série WebM; u relací do 0.2
ještě JSON vedle snímků) a hlasovky (.opus .ogg .m4a .mp3 .wav …).
Postup:
  1. rozbalí zipy (bezpečně, jen do výstupní složky) a najde relace a hlasovky,
  2. převede hlasovky na WAV 16 kHz mono (ffmpeg),
  3. najde v nich značky snímků: od 0.3 cinknutí (chirp 2 → 5 kHz, 30 ms) korelací se vzorem, do 0.2 pípnutí
     (1 800 Hz → 2 600 Hz po 0,1 s); a tóny začátku (1 200, 1 200, 2 600) a konce (2 600 → 1 200) relace,
  4. spáruje značky se snímky podle rozestupů (posun hodin telefonu a počítače nevadí),
  5. volitelně přepíše hlasovky (faster-whisper, časy slov),
  6. vyrobí náhledy WebP (i snímky z klipů série), mřížky náhledů JPG a RELACE.md (+ relace.json pro stroje).
Přepisy se ukládají průběžně do SLOŽKA/prepis/ a při dalším spuštění se znovu nepočítají.
"""
import argparse
import json
import math
import os
import re
import shutil
import subprocess
import sys
import wave
import zipfile
from pathlib import Path

import numpy as np

AUDIO = {'.opus', '.ogg', '.oga', '.m4a', '.mp3', '.wav', '.aac', '.amr', '.webm', '.mp4', '.3gp', '.flac'}
SR = 16000
F_SNIMEK = (1800, 2600)
F_START = (1200, 1200, 2600)
F_KONEC = (2600, 1200)
ZNACKA = {'typ': 'chirp', 'f0': 2000, 'f1': 5000, 'ms': 30}
PRAH_CHIRP = 0.30  # normovaná korelace; umělá relace (t_zpracovani, DRR 0 dB): značky 0,35–0,49, jinde nejvýš 0,26 (DECISIONS 0.3.0)
OBRAZY = ('.webp', '.png', '.jpg')


# ---------- vstupy ----------
def rozbal(zp, cil):
    """Rozbalí zip jen dovnitř cílové složky (žádné ../, žádné absolutní cesty)."""
    cil.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zp) as z:
        for m in z.infolist():
            if m.is_dir():
                continue
            p = (cil / m.filename).resolve()
            if not str(p).startswith(str(cil.resolve()) + os.sep):
                print('  přeskočeno (cesta mimo složku):', m.filename)
                continue
            p.parent.mkdir(parents=True, exist_ok=True)
            with z.open(m) as src, open(p, 'wb') as dst:
                shutil.copyfileobj(src, dst)
                # vnořený zip (WhatsApp občas balí) rozbalit taky
            if p.suffix.lower() == '.zip':
                rozbal(p, p.with_suffix(''))


def najdi(vstupy, out):
    raw = out / 'vstup'
    slozky = []
    for v in vstupy:
        v = Path(v)
        if v.is_file() and v.suffix.lower() == '.zip':
            c = raw / v.stem
            rozbal(v, c)
            slozky.append(c)
        elif v.is_dir():
            slozky.append(v)
        elif v.is_file():
            c = raw / 'soubory'
            c.mkdir(parents=True, exist_ok=True)
            shutil.copy2(v, c / v.name)
            slozky.append(c)
    relace, audio = [], []
    for s in slozky:
        relace += [p.parent for p in s.rglob('relace.jsonl')]
    for s in slozky:
        for p in sorted(s.rglob('*')):
            # klipy série (WebM/MP4) leží ve složce relace a hlasovky to nejsou
            if p.suffix.lower() in AUDIO and p.is_file() and p.parent not in relace and not p.stem.endswith('_klip'):
                audio.append(p)
    return sorted(set(relace)), sorted(set(audio))


# ---------- relace ----------
def nacti_relaci(d):
    log = [json.loads(l) for l in (d / 'relace.jsonl').read_text('utf-8').splitlines() if l.strip()]
    start = next((ev for ev in log if ev.get('typ') == 'start'), {})
    metas = {}
    for j in d.glob('ScrnSht-*.json'):  # relace do 0.2: metadata vedle snímku
        try:
            m = json.loads(j.read_text('utf-8'))
            metas[m['poradi']] = m
        except Exception as e:
            print('  nečitelný JSON', j.name, e)
    serie = {ev.get('poradi'): ev for ev in log if ev.get('typ') == 'serie'}
    snimky = []

    def pridej(p, ev, m):
        t = ev.get('pip_od_startu_s')
        if t is None:
            t = m.get('pip_od_startu_s') or m.get('od_startu_s') or ev.get('od_startu_s') or ev.get('t') or 0
        obr = d / (ev.get('soubor') or m.get('soubor', ''))
        s = {'poradi': p, 'soubor': ev.get('soubor') or m.get('soubor'), 't': float(t), 'meta': m, 'obraz': obr if obr.is_file() else None}
        se = serie.get(p)
        if se:
            k = d / se.get('klip', '')
            s['serie'] = se
            s['klip'] = k if k.is_file() else None
        snimky.append(s)

    for ev in log:
        if ev.get('typ') != 'snimek':
            continue
        m = metas.get(ev['poradi'])
        if m is None:  # od 0.3: záznam sám je metadata; aplikace a zařízení jsou jednou v záznamu start
            m = dict(ev, aplikace=dict(start.get('aplikace') or {}, stav=ev.get('stav')), zarizeni=start.get('zarizeni') or {},
                     cas=ev.get('cas_stisku') or ev.get('cas'))
        pridej(ev['poradi'], ev, m)
    zname = {s['poradi'] for s in snimky}  # snímky, které chybí v záznamu (relace přerušená), doplnit z JSON
    for p, m in metas.items():
        if p not in zname:
            pridej(p, {}, m)
    snimky.sort(key=lambda s: s['poradi'])
    znacky = [(ev['typ'], float(ev['pip_od_startu_s'])) for ev in log if ev.get('typ') in ('start', 'konec') and ev.get('pip_od_startu_s') is not None]
    znacka = start.get('znacka') or {'typ': 'ton'}
    return {'slozka': d, 'id': d.name, 'log': log, 'snimky': snimky, 'znacky': znacky, 'start': start, 'znacka': znacka}


# ---------- zvuk ----------
def cas_z_nazvu(name):
    """WhatsApp: 'WhatsApp Ptt 2026-12-05 at 16.17.35', 'PTT-20261205-WA0003' (jen datum)."""
    m = re.search(r'(\d{4})-(\d\d)-(\d\d)\D+(\d\d)[.\-:](\d\d)[.\-:](\d\d)', name)
    if m:
        return '%s-%s-%sT%s:%s:%s' % m.groups()
    m = re.search(r'(20\d\d)(\d\d)(\d\d)', name)
    return '%s-%s-%s' % m.groups() if m else None


def na_wav(src, out):
    w = out / 'audio' / (src.stem + '.wav')
    w.parent.mkdir(parents=True, exist_ok=True)
    if not w.exists():
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', str(src), '-ar', str(SR), '-ac', '1', str(w)], check=True)
    with wave.open(str(w)) as f:
        a = np.frombuffer(f.readframes(f.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0
    return w, a


def pipnuti(a, ladeni=False):
    """Najde pípnutí snímků (1 800 Hz, po 0,1 s 2 600 Hz), začátku (1 200, 1 200, 2 600) a konce (2 600 → 1 200).
    Tón se pozná jako úzký vrchol spektra nad okolními frekvencemi (funguje i přes řeč a hudbu). Časy v s od začátku nahrávky."""
    N, H = 1024, 80  # okno 64 ms, krok 5 ms
    if len(a) < N * 2:
        return {'snimek': [], 'start': [], 'konec': []}
    n = 1 + (len(a) - N) // H
    f = np.fft.rfftfreq(N, 1 / SR)
    prom = {}
    for hz in (1200, 1800, 2600):
        b = np.abs(f - hz) <= 24
        fl = (np.abs(f - hz) > 120) & (np.abs(f - hz) < 450)
        e = np.empty(n, np.float32)
        o = np.empty(n, np.float32)
        for i0 in range(0, n, 4096):  # po kusech kvůli paměti
            i1 = min(n, i0 + 4096)
            idx = np.arange(N)[None, :] + H * np.arange(i0, i1)[:, None]
            X = np.abs(np.fft.rfft(a[idx] * np.hanning(N), axis=1)) ** 2
            e[i0:i1] = X[:, b].sum(1) / b.sum()
            o[i0:i1] = np.median(X[:, fl], axis=1)
        prom[hz] = e / (o + 1e-10)
    t_ram = (np.arange(n) * H + N / 2) / SR  # střed okna

    def v(hz, t):  # vrchol tónu kolem času t (±15 ms)
        i = int(round((t * SR - N / 2) / H))
        return float(prom[hz][max(0, i - 3):max(0, i + 4)].max()) if 0 <= i < n else 0.0

    def hledej(vzor, prah):
        # vzor = [(hz, posun středu tónu od začátku pípnutí)], skóre = nejslabší tón vzoru
        base = prom[vzor[0][0]]
        kand = np.where(base > prah)[0]
        out, last = [], -9
        for i in kand:
            t0 = t_ram[i] - vzor[0][1]
            sk = min(v(hz, t0 + dt) for hz, dt in vzor)
            if sk > prah:
                if t0 - last < 0.3:
                    if sk > out[-1][1]:
                        out[-1] = (t0, sk)
                else:
                    out.append((t0, sk))
                last = t0
        # zpřesnit: střed „plató“ prvního tónu (nad polovinou vrcholu) = střed tónu; vrchol okna leží kdekoli na plató
        hz0, dt0 = vzor[0]
        res = []
        for t, sk in out:
            i = int(round(((t + dt0) * SR - N / 2) / H))
            j0, j1 = max(0, i - 12), min(n, i + 13)
            w = prom[hz0][j0:j1]
            m = w >= w.max() * 0.5
            if m.any():
                t = float(t_ram[j0:j1][m].mean()) - dt0
            res.append((round(t, 3), round(sk, 1)))
        return res

    P = 8.0
    snimek = hledej([(1800, 0.035), (2600, 0.135)], P)
    start = hledej([(1200, 0.04), (1200, 0.16), (2600, 0.315)], P)
    konec = hledej([(2600, 0.04), (1200, 0.195)], P)
    konec = [k for k in konec if not any(abs(k[0] - (s[0] + 0.24)) < 0.06 for s in start)]
    r = {'snimek': [t for t, _ in snimek], 'start': [t for t, _ in start], 'konec': [t for t, _ in konec]}
    if ladeni:
        r['skore'] = {'snimek': snimek, 'start': start, 'konec': konec}
    return r


def chirpy(a, z=None, prah=PRAH_CHIRP, ladeni=False):
    """Značky snímků od 0.3: lineární chirp f0 → f1 (Hz) za ms. Korelace se vzorem (analytický chirp s Hannovým oknem)
    v pásmu 1,8–5,2 kHz, normovaná energií okna → 0…1; vrcholy nad prahem nejméně 0,2 s od sebe. Časy začátku značky v s."""
    z = z or ZNACKA
    n = int(SR * z['ms'] / 1000)
    if len(a) < n * 4:
        return ([], []) if ladeni else []
    t = np.arange(n) / SR
    k = (z['f1'] - z['f0']) / (z['ms'] / 1000)
    vz = np.hanning(n) * np.exp(1j * 2 * np.pi * (z['f0'] * t + 0.5 * k * t * t))
    X = np.fft.rfft(a)
    f = np.fft.rfftfreq(len(a), 1 / SR)
    X[(f < z['f0'] - 200) | (f > z['f1'] + 200)] = 0
    x = np.fft.irfft(X, len(a))
    L = 1 << int(np.ceil(np.log2(len(x) + n)))
    c = np.abs(np.fft.ifft(np.fft.fft(x, L) * np.conj(np.fft.fft(vz, L)))[: len(x)])
    e = np.sqrt(np.maximum(np.convolve(x * x, np.ones(n), 'full')[n - 1: n - 1 + len(x)], 0)) + 1e-9
    nc = c / (e * np.linalg.norm(vz))
    nc[e < 1e-4 * e.max()] = 0  # ticho: normovaná korelace by byla náhodná
    vrch = []
    i = 0
    od = int(0.2 * SR)
    kand = np.where(nc > prah)[0]
    while i < len(kand):
        j = kand[i]
        okno = slice(j, min(len(nc), j + od))
        m = j + int(np.argmax(nc[okno]))
        vrch.append((round(m / SR, 4), round(float(nc[m]), 3)))
        i = np.searchsorted(kand, m + od)
    if ladeni:
        return [t for t, _ in vrch], nc
    return [t for t, _ in vrch]


def sparuj(beeps, casy, tol=0.15):
    """Najde posun d (čas v nahrávce = čas relace + d), při kterém sedí nejvíc pípnutí na snímky. Vrátí (d, páry).
    Zkouší každou dvojici pípnutí × snímek jako kotvu; páruje jedna k jedné v toleranci ±tol s."""
    if not beeps or not casy:
        return None, []
    B = np.array(sorted(beeps))
    C = np.array(casy, dtype=float)

    def pary_pro(d):
        cil = C + d
        i = np.clip(np.searchsorted(B, cil), 1, len(B) - 1) if len(B) > 1 else np.zeros(len(C), int)
        if len(B) > 1:
            lev = B[i - 1]
            k = np.where(np.abs(lev - cil) <= np.abs(B[i] - cil), i - 1, i)
        else:
            k = i
        err = B[k] - cil
        ok = np.abs(err) < tol
        pary, pouzite = [], set()
        for j in np.argsort(np.abs(err)):
            if ok[j] and int(k[j]) not in pouzite:
                pouzite.add(int(k[j]))
                pary.append((int(j), int(k[j]), float(err[j])))
        return sorted(pary)

    best = None
    for d in np.unique(np.round((B[:, None] - C[None, :]).ravel(), 3)):  # kotvy
        pary = pary_pro(d)
        skore = (len(pary), -float(np.median([abs(p[2]) for p in pary])) if pary else 0)
        if best is None or skore > best[0]:
            best = (skore, d, pary)
    _, d, pary = best
    if pary:
        d = float(d + np.median([p[2] for p in pary]))
        pary = pary_pro(d)
    return float(d), pary


# ---------- přepis ----------
def prepis(wav, a, model, napoveda, out):
    cache = out / 'prepis' / (wav.stem + '.json')
    if cache.exists():
        return json.loads(cache.read_text('utf-8'))
    try:
        from faster_whisper import WhisperModel
    except ImportError:
        print('  faster-whisper chybí: pip install --break-system-packages -q faster-whisper')
        return None
    print(f'  přepis {wav.name} ({len(a) / SR / 60:.1f} min, model {model}) …', flush=True)
    m = WhisperModel(model, device='cpu', compute_type='int8', cpu_threads=int(os.environ.get('VLAKNA', '2')))
    segs, _ = m.transcribe(a, language='cs', beam_size=5, initial_prompt=napoveda or None, word_timestamps=True, condition_on_previous_text=False)
    res = []
    for s in segs:
        res.append({'start': round(s.start, 2), 'end': round(s.end, 2), 'text': s.text.strip(),
                    'slova': [[round(w.start, 2), round(w.end, 2), w.word] for w in (s.words or [])]})
        print(f'   [{s.start:6.1f}] {s.text.strip()}', flush=True)
    cache.parent.mkdir(parents=True, exist_ok=True)
    cache.write_text(json.dumps(res, ensure_ascii=False, indent=0), 'utf-8')
    (out / 'prepis' / (wav.stem + '.txt')).write_text('\n'.join(f"[{mmss(s['start'])}] {s['text']}" for s in res), 'utf-8')
    return res


def vyrez(segs, ta, pred, po):
    """Slova od ta−pred do ta+po; na místo snímku vloží ⟦📷⟧."""
    slova = [w for s in segs for w in (s['slova'] or [[s['start'], s['end'], ' ' + s['text']]])]
    vyb = [w for w in slova if ta - pred <= w[0] <= ta + po]
    if not vyb:
        return ''
    txt, vlozeno = '', False
    for w in vyb:
        if not vlozeno and w[0] >= ta:
            txt += ' ⟦📷⟧'
            vlozeno = True
        txt += w[2]
    if not vlozeno:
        txt += ' ⟦📷⟧'
    return txt.strip()


# ---------- výstupy ----------
def mmss(t):
    t = max(0, t)
    return f'{int(t // 60):02d}:{int(t % 60):02d}'


def klip_snimky(klip, out, poradi, krok=0.5, nejvys=6):
    """Rozloží klip série na snímky po krok s (ffmpeg); WebM z MediaRecorderu nemá v hlavičce délku, nevadí."""
    cil = out / 'klipy' / f'{poradi:03d}'
    cil.mkdir(parents=True, exist_ok=True)
    try:
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', str(klip), '-vf', f'fps={1 / krok}', '-frames:v', str(nejvys), str(cil / 'k_%02d.png')], check=True)
    except Exception as e:
        print('  klip nejde rozložit:', klip.name, e)
        return []
    return sorted(cil.glob('k_*.png'))


def nahledy(rel, out):
    from PIL import Image, ImageDraw
    nd = out / 'nahledy'
    nd.mkdir(parents=True, exist_ok=True)
    dlazdice = []
    for s in rel['snimky']:
        if not s['obraz']:
            continue
        im = Image.open(s['obraz']).convert('RGB')
        th = im.copy()
        th.thumbnail((640, 640))  # do repa jdou náhledy: malé (≈ 30–60 kB), plné snímky má Ondřej u sebe
        p = nd / f"{s['poradi']:03d}.webp"
        th.save(p, 'WEBP', quality=60, method=6)
        s['nahled'] = p
        t = im.copy()
        t.thumbnail((480, 300))
        cas = (s['meta'].get('cas') or '')[11:19]
        dlazdice.append((f"{s['poradi']:03d}  {cas}", t))
        if s.get('klip'):
            s['klip_nahledy'] = []
            for n, kp in enumerate(klip_snimky(s['klip'], out, s['poradi']), 1):
                ki = Image.open(kp).convert('RGB')
                kt = ki.copy()
                kt.thumbnail((640, 640))
                q = nd / f"{s['poradi']:03d}_klip_{n:02d}.webp"
                kt.save(q, 'WEBP', quality=55, method=6)
                s['klip_nahledy'].append(q)
                ki.thumbnail((480, 300))
                dlazdice.append((f"{s['poradi']:03d}  klip {n * 0.5:.1f} s".replace('.', ','), ki))
    # mřížky 3 × 4 pro rychlé prohlédnutí
    md = out / 'mrizky'
    md.mkdir(exist_ok=True)
    listy = []
    for i in range(0, len(dlazdice), 12):
        cast = dlazdice[i:i + 12]
        W, Hh = 480, 300 + 26
        cols = 3
        rows = math.ceil(len(cast) / cols)
        sheet = Image.new('RGB', (cols * W + (cols + 1) * 8, rows * Hh + (rows + 1) * 8), (24, 26, 32))
        dr = ImageDraw.Draw(sheet)
        for k, (popis, t) in enumerate(cast):
            x, y = 8 + (k % cols) * (W + 8), 8 + (k // cols) * (Hh + 8)
            sheet.paste(t, (x + (W - t.width) // 2, y + 24 + (300 - t.height) // 2))
            dr.text((x + 4, y + 4), popis, fill=(255, 230, 150))
        p = md / f'mrizka_{i // 12 + 1:02d}.jpg'
        sheet.save(p, quality=82)
        listy.append(p)
    return listy


def plosky(o, pref='', lim=12):
    """Krátký text ze stavu aplikace: klíč: hodnota; vnořené po tečkách."""
    out = []
    if isinstance(o, dict):
        for k, v in o.items():
            if v in (None, '', [], {}):
                continue
            if isinstance(v, dict):
                out += plosky(v, pref + k + '.', lim)
            elif isinstance(v, list):
                out.append(f"{pref}{k}: {', '.join(str(x) for x in v[:8])}")
            else:
                out.append(f'{pref}{k}: {v}')
    return out[:lim]


def zarizeni_txt(m):
    z = m.get('zarizeni', {})
    bits = [z.get('os'), z.get('prohlizec'), z.get('trida')]
    if z.get('okno'):
        bits.append(f"okno {z['okno'][0]}×{z['okno'][1]}, DPR {z.get('dpr')}")
    if z.get('obrazovky'):
        bits.append(f"{len(z['obrazovky'])} monitory")
    elif z.get('rozsirena_plocha'):
        bits.append('rozšířená plocha')
    return ' · '.join(str(b) for b in bits if b)


def pis_md(rel, nahr, listy, out, pred, po):
    sn = rel['snimky']
    m0 = sn[0]['meta'] if sn else {}
    app = m0.get('aplikace', {})
    L = [f"# Relace {rel['id']}", '']
    L.append(f"- Aplikace: {app.get('nazev', '?')} {app.get('verze') or ''} · snímků: {len(sn)}")
    if m0:
        L.append(f'- Zařízení: {zarizeni_txt(m0)}')
    for h in nahr:
        L.append(f"- Hlasovka {h['n']}: `{h['soubor']}` · {mmss(h['delka'])} · značky snímků {h['znacek']} · "
                 f"spárováno {len(h['pary'])}" + (f" (odchylka nejvýš {max(abs(p[2]) for p in h['pary']) * 1000:.0f} ms)" if h['pary'] else '')
                 + (f" · čas z názvu {h['cas_nazev']}" if h.get('cas_nazev') else ''))
    nesp = [s['poradi'] for s in sn if 'audio' not in s]
    if nesp:
        L.append(f"- Bez spárování s hlasovkou: {', '.join(f'{p:03d}' for p in nesp)}")
    if listy:
        L.append('- Mřížky náhledů: ' + ', '.join(f'[{p.name}](mrizky/{p.name})' for p in listy))
    L += ['', '## Přehled', '', '| # | čas | hlasovka | okna / stav | pod kurzorem |', '|---|---|---|---|---|']
    for s in sn:
        m = s['meta']
        st = (m.get('aplikace') or {}).get('stav') or {}
        okna = st.get('okna') or st.get('panely') or ''
        if isinstance(okna, list):
            okna = ', '.join(map(str, okna))
        pod = ((m.get('kurzor') or {}).get('pod') or {})
        podt = (pod.get('aplikace') or {}).get('co') or pod.get('popisek') or pod.get('prvek') or ''
        if isinstance(podt, list):
            podt = ', '.join(podt)
        au = f"{s['audio']['n']} · {mmss(s['audio']['t'])}" if 'audio' in s else '–'
        L.append(f"| {s['poradi']:03d} | {(m.get('cas') or '')[11:19]} | {au} | {str(okna)[:60]} | {str(podt)[:60]} |")
    L += ['', '## Snímky', '']
    for s in sn:
        m = s['meta']
        k = m.get('kurzor') or {}
        L.append(f"### {s['poradi']:03d} · {(m.get('cas') or '')[11:19]}" + (f" · hlasovka {s['audio']['n']} v {mmss(s['audio']['t'])}" if 'audio' in s else ''))
        L.append('')
        if s.get('nahled'):
            L.append(f"![{s['soubor']}](nahledy/{s['nahled'].name})")
            L.append('')
        z = m.get('zachyceni') or {}
        ms = m.get('ms') or {}
        L.append(f"`{s['soubor']}` · zachycení {z.get('rezim', '?')}" + (f" {z['t_ms']} ms po stisku" if z.get('t_ms') is not None else '')
                 + (f" · uloženo za {ms['celkem'] / 1000:.1f} s (kódování {ms.get('kodovani')} ms, zápis {ms.get('zapis')} ms)".replace('.', ',', 1) if ms.get('celkem') else '')
                 + f" · kurzor {k.get('x')}, {k.get('y')}")
        if s.get('serie'):
            se = s['serie']
            L.append('')
            L.append(f"**Série:** klip `{se.get('klip')}` · {se.get('delka_s')} s · {se.get('snimku')} snímků · {se.get('bajtu', 0) / 1e6:.2f} MB".replace('.', ','))
            if s.get('klip_nahledy'):
                L.append('')
                L.append(' '.join(f"![klip {n}](nahledy/{q.name})" for n, q in enumerate(s['klip_nahledy'], 1)))
        if m.get('okno'):
            o = m['okno']
            L.append('')
            L.append(f"**Okno se změnilo:** {o.get('okno', ['?', '?'])[0]}×{o.get('okno', ['?', '?'])[1]}, DPR {o.get('dpr')}" + (' · celá obrazovka' if o.get('cela_obrazovka') else ''))
        if m.get('chyby'):
            ch = m['chyby']
            L.append('')
            L.append(f"**Chyby stránky od minulého snímku ({ch.get('pocet')}):** " + ' · '.join(f"{c.get('kde')}: {c.get('zprava')}" for c in ch.get('posledni', [])[:5]))
        if m.get('vykon') and m['vykon'].get('fps') is not None:
            v = m['vykon']
            L.append('')
            L.append(f"**Výkon:** {v.get('fps')} fps, snímek p95 {v.get('snimek_ms_p95')} ms" + (f", paměť {v.get('pamet_mb')} MB" if v.get('pamet_mb') is not None else ''))
        stav = plosky((m.get('aplikace') or {}).get('stav') or {})
        if stav:
            L.append('')
            L.append('**Stav:** ' + ' · '.join(stav))
        pod = k.get('pod') or {}
        if pod:
            podl = plosky(pod.get('aplikace') or {}, '', 6) + [x for x in [pod.get('popisek'), pod.get('prvek'), pod.get('text')] if x]
            L.append('')
            L.append('**Pod kurzorem:** ' + ' · '.join(str(x) for x in podl))
        if s.get('rec'):
            L.append('')
            L.append(f"**Řeč (−{pred} s … +{po} s):** „{s['rec']}“")
        L.append('')
    (out / 'RELACE.md').write_text('\n'.join(L), 'utf-8')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('vstupy', nargs='+')
    ap.add_argument('--out', required=True)
    ap.add_argument('--prepis', default='medium', help="model faster-whisper (medium, large-v3) nebo 'none'")
    ap.add_argument('--napoveda', default='', help='slova pro přepis (jména, odborné výrazy)')
    ap.add_argument('--pred', type=float, default=30)
    ap.add_argument('--po', type=float, default=20)
    ap.add_argument('--bez-nahledu', action='store_true')
    a = ap.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    relace, audio = najdi(a.vstupy, out)
    print(f'relace: {len(relace)} · hlasovky: {len(audio)}')
    if not relace:
        sys.exit('Žádná relace (chybí relace.jsonl).')
    rels = [nacti_relaci(d) for d in relace]
    # hlasovky v pořadí podle času v názvu, jinak podle jména
    audio.sort(key=lambda p: (cas_z_nazvu(p.name) or '', p.name))
    nahr = []
    for i, p in enumerate(audio, 1):
        wav, x = na_wav(p, out)
        h = {'n': i, 'soubor': p.name, 'wav': wav, 'a': x, 'delka': len(x) / SR, 'pip': pipnuti(x), 'cas_nazev': cas_z_nazvu(p.name), 'chirp': {}}
        pp = h['pip']
        print(f"hlasovka {i}: {p.name} · {mmss(h['delka'])} · značky (chirp) {len(chirpy(x))}, pípnutí do 0.2 {len(pp['snimek'])}, "
              f"začátek {len(pp['start'])}, konec {len(pp['konec'])}")
        nahr.append(h)
    vysledky = []
    for rel in rels:
        sn = rel['snimky']
        casy = [s['t'] for s in sn]
        hl = []
        zn = rel['znacka']
        for h in nahr:
            if zn.get('typ') == 'chirp':
                klic = json.dumps(zn, sort_keys=True)
                if klic not in h['chirp']:
                    h['chirp'][klic] = chirpy(h['a'], zn)
                beeps = h['chirp'][klic]
            else:
                beeps = h['pip']['snimek']
            d, pary = sparuj(beeps, casy)
            if d is None or len(pary) < min(2, len(casy)):
                print(f"  {rel['id']} × hlasovka {h['n']}: nespárováno")
                continue
            h = dict(h, d=d, pary=pary, znacek=len(beeps), beeps=beeps)
            potvrzene = {j: err for j, k, err in pary}
            for j, s0 in enumerate(casy):
                ta = s0 + d
                if 0 <= ta <= h['delka'] and 'audio' not in sn[j]:
                    sn[j]['audio'] = {'n': h['n'], 'soubor': h['soubor'], 't': round(ta, 3),
                                      'pipnuti': j in potvrzene, 'znacka': j in potvrzene, 'odchylka_s': round(potvrzene[j], 3) if j in potvrzene else None}
            print(f"  {rel['id']} × hlasovka {h['n']}: posun {d:+.3f} s, spárováno {len(pary)}/{len(casy)}, "
                  f"nejvyšší odchylka {max(abs(p[2]) for p in pary) * 1000:.0f} ms")
            hl.append(h)
        # přepis jen hlasovek, které k relaci patří
        if a.prepis != 'none':
            nap = (a.napoveda + ' ' + str((rel['start'].get('aplikace') or {}).get('nazev', ''))).strip()
            for h in hl:
                segs = prepis(h['wav'], h['a'], a.prepis, nap, out)
                if segs:
                    for s in sn:
                        if s.get('audio', {}).get('n') == h['n']:
                            s['rec'] = vyrez(segs, s['audio']['t'], a.pred, a.po)
        listy = [] if a.bez_nahledu else nahledy(rel, out)
        pis_md(rel, hl, listy, out, a.pred, a.po)
        cesta = lambda v: [str(x) for x in v] if isinstance(v, list) and v and isinstance(v[0], Path) else (str(v) if isinstance(v, Path) else v)
        vysledky.append({'relace': rel['id'], 'snimky': [{k: cesta(v) for k, v in s.items() if k not in ('meta',)} for s in sn],
                         'hlasovky': [{'n': h['n'], 'soubor': h['soubor'], 'delka_s': round(h['delka'], 2), 'posun_s': round(h['d'], 3), 'znacky': h['beeps'], 'pipnuti': h['pip']} for h in hl]})
    (out / 'relace.json').write_text(json.dumps(vysledky, ensure_ascii=False, indent=1), 'utf-8')
    print('hotovo →', out / 'RELACE.md')


if __name__ == '__main__':
    main()
