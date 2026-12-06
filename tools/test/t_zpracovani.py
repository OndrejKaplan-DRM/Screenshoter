#!/usr/bin/env python3
"""Zkouška nanečisto: umělé relace (14 snímků) a k nim po dvou umělých hlasovkách jako z WhatsAppu
(Opus 24 kbit/s, ozvěna místnosti, řeč, hudba aplikace s klamnými tóny). Dvě podoby:
  A) relace do 0.2: pípnutí 1 800 → 2 600 Hz, PNG + JSON vedle snímku,
  B) relace od 0.3: cvak závěrky s cinknutím (chirp 2 → 5 kHz, 30 ms), WebP, metadata v relace.jsonl, série s klipem WebM.
Ověří, že zpracuj_relaci.py najde značky a spáruje snímky s přesností lepší než 50 ms, a vypíše skóre značek (meze v DECISIONS).

    python3 -I tools/test/t_zpracovani.py [pracovní složka]
"""
import json
import random
import shutil
import subprocess
import sys
import wave
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image

ZDE = Path(__file__).resolve().parent
SKRIPT = ZDE.parent / 'zpracuj_relaci.py'
sys.path.insert(0, str(ZDE.parent))
import zpracuj_relaci as zr  # noqa: E402

W = Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/t_zpracovani')
shutil.rmtree(W, ignore_errors=True)
W.mkdir(parents=True)
SR = 48000
ok_celkem, chyb_celkem = 0, 0


def vysledek(cond, name):
    global ok_celkem, chyb_celkem
    ok_celkem += cond
    chyb_celkem += not cond
    print('OK  ' if cond else 'CHYBA', name)


# ---- zvuk ----
def ton(x, t0, f, d, amp):
    i0, n = int(t0 * SR), int(d * SR)
    if i0 < 0 or i0 + n > len(x):
        return
    tt = np.arange(n) / SR
    env = np.clip(np.minimum(tt / 0.006, (d - tt) / 0.006), 0, 1)
    x[i0:i0 + n] += amp * env * np.sin(2 * np.pi * f * tt)


def cvak(x, t0, amp, rng):
    """Jako cvak() ve screenshoter.js: dvě klapky šumu 1–4 kHz (25 ms od sebe, doznění 20 ms) + chirp 2 → 5 kHz 30 ms."""
    i0 = int(t0 * SR)
    for off, g in ((0, 1.0), (0.025, 0.7)):
        n = int(0.04 * SR)
        s = rng.normal(0, 1, n)
        S = np.fft.rfft(s)
        f = np.fft.rfftfreq(n, 1 / SR)
        S[(f < 1000) | (f > 4000)] = 0
        s = np.fft.irfft(S, n)
        s /= np.abs(s).max()
        env = np.exp(-np.arange(n) / SR / 0.005)
        j = i0 + int(off * SR)
        if 0 <= j and j + n <= len(x):
            x[j:j + n] += amp * g * env * s
    n = int(0.03 * SR)
    tt = np.arange(n) / SR
    faze = 2 * np.pi * (2000 * tt + 0.5 * (3000 / 0.03) * tt * tt)
    env = np.clip(np.minimum(tt / 0.003, (0.03 - tt) / 0.003), 0, 1)
    if 0 <= i0 and i0 + n <= len(x):
        x[i0:i0 + n] += amp * 0.7 * env * np.sin(faze)


def nahravka(cil, casy, od, do, jmeno, znacka):
    """Hlasovka zachycující čas relace od..do; vrátí očekávané časy značek snímků v nahrávce."""
    dur = do - od
    x = np.zeros(int(dur * SR), np.float32)
    rng = np.random.default_rng(int(abs(od) * 1000))
    # řeč: pásmový šum 300–3 400 Hz ve slabikách, sykavky do 6 kHz
    sp = rng.normal(0, 1, len(x)).astype(np.float32)
    S = np.fft.rfft(sp)
    f = np.fft.rfftfreq(len(sp), 1 / SR)
    S[(f < 300) | (f > 6000)] = 0
    S[(f > 3400)] *= 0.3
    sp = np.fft.irfft(S, len(sp)).astype(np.float32)
    sp /= np.abs(sp).max()
    env = np.zeros(len(x), np.float32)
    t = 0.3
    while t < dur - 0.5:
        L = rng.uniform(0.12, 0.35)
        i0, i1 = int(t * SR), int((t + L) * SR)
        env[i0:i1] = rng.uniform(0.15, 0.45) * np.hanning(i1 - i0)
        t += L + (rng.uniform(0.5, 2.5) if rng.random() < 0.15 else rng.uniform(0.02, 0.12))
    x += sp * env
    # hudba aplikace: noty včetně 1 800 a 2 600 Hz (klamné pro pípnutí) a rychlých glissand 2–5 kHz (klamné pro chirp)
    for _ in range(int(dur / 3)):
        fq = rng.choice([440, 660, 880, 1320, 1800, 2600, 1200, 990, 3300])
        ton(x, rng.uniform(0, dur - 1), fq, rng.uniform(0.08, 0.5), rng.uniform(0.03, 0.12))
    for _ in range(int(dur / 10)):
        t0, n = rng.uniform(0, dur - 1), int(0.25 * SR)
        tt = np.arange(n) / SR
        i0 = int(t0 * SR)
        x[i0:i0 + n] += 0.05 * np.sin(2 * np.pi * (2500 * tt + 0.5 * 6000 * tt * tt))
    # značky z reproduktoru počítače (slabší než hlas), s ozvěnou
    pip = np.zeros_like(x)
    exp = []
    for n, tp in enumerate(casy, 1):
        ta = tp - od
        if 0.2 < ta < dur - 0.5:
            if znacka == 'ton':
                ton(pip, ta, 1800, 0.07, 0.12)
                ton(pip, ta + 0.10, 2600, 0.07, 0.12)
            else:
                cvak(pip, ta, 0.12, rng)
            exp.append((n, ta))
    # místnost: přímá cesta + dozvuk (časová konstanta 30 ms) se stejnou energií (DRR 0 dB = telefon asi 1 m od notebooku);
    # do 0.2 tu omylem bylo DRR −16,5 dB (normalizace celé odezvy), to cinknutí nepřežije – viz DECISIONS 0.3.0
    ir = rng.normal(0, 1, int(0.15 * SR)) * np.exp(-np.arange(int(0.15 * SR)) / (0.03 * SR))
    ir[0] = 0
    ir *= np.sqrt(1 / (ir ** 2).sum())
    ir[0] = 1.0
    pip = np.convolve(pip, ir.astype(np.float32), mode='full')[: len(pip)].astype(np.float32)  # přímá cesta bez posunu
    x += pip + rng.normal(0, 0.01, len(x)).astype(np.float32)
    x = np.clip(x / max(1, np.abs(x).max() / 0.95), -1, 1)
    wv = W / (jmeno + '.wav')
    with wave.open(str(wv), 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((x * 32767).astype(np.int16).tobytes())
    opus = cil / (jmeno + '.opus')
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', str(wv), '-ac', '1', '-ar', '16000', '-c:a', 'libopus', '-b:a', '24k', str(opus)], check=True)
    wv.unlink()
    return exp


def relace(podoba):
    """Vyrobí zip umělé relace a vrátí (zip, očekávané páry {poradi: (hlasovka, čas)})."""
    rnd = random.Random(7)
    rid = '2026-12-05_16-01_S200'
    zd = W / podoba / 'zip'
    rd = zd / ('AppScrnShts' if podoba == 'A' else 'S200/Screenshots') / rid
    rd.mkdir(parents=True)
    start = {'t': 0.0, 'typ': 'start', 'pip_od_startu_s': 0.52, 'aplikace': {'kod': 'S200', 'nazev': 'Sluneční soustava 200', 'verze': '2.4b'}}
    if podoba == 'B':
        start.update(screenshoter='0.3.0', znacka={'typ': 'chirp', 'f0': 2000, 'f1': 5000, 'ms': 30},
                     zarizeni={'os': 'Windows 10', 'prohlizec': 'Google Chrome 158', 'trida': 'počítač', 'okno': [1536, 864], 'dpr': 1.25})
    log = [start]
    casy, t = [], 8.0
    for n in range(1, 15):
        t += rnd.uniform(4, 70) if n > 1 else 0
        casy.append(round(t, 3))
    for n, tp in enumerate(casy, 1):
        s = 35 + int(tp)
        stem = f'ScrnSht-2026-12-05_16-{1 + s // 60:02d}-{s % 60:02d}a_{n:03d}_S200_w-p'
        cas = f'2026-12-05T16:{1 + s // 60:02d}:{s % 60:02d}.000+01:00'
        stav = {'okna': ['Úkazy', 'karta úkazu'], 'teleso': 'Země'}
        kurzor = {'x': 800, 'y': 400, 'pod': {'prvek': 'canvas', 'aplikace': {'co': ['pás úplného zatmění']}}}
        if podoba == 'A':
            Image.new('RGB', (320, 200), (20 + n * 10, 40, 90)).save(rd / (stem + '.png'))
            meta = {'poradi': n, 'soubor': stem + '.png', 'cas': cas, 'pip_od_startu_s': tp,
                    'aplikace': dict(start['aplikace'], stav=stav), 'zarizeni': {'os': 'Windows 11', 'trida': 'počítač', 'okno': [1920, 1032], 'dpr': 1.25},
                    'kurzor': kurzor, 'zachyceni': {'rezim': 'karta'}}
            (rd / (stem + '.json')).write_text(json.dumps(meta, ensure_ascii=False), 'utf-8')
            log.append({'t': tp - 0.02, 'typ': 'snimek', 'poradi': n, 'soubor': stem + '.png', 'pip_od_startu_s': tp})
        else:
            Image.new('RGB', (320, 200), (20 + n * 10, 40, 90)).save(rd / (stem + '.webp'), quality=90)
            log.append({'t': tp + 0.3, 'cas': cas, 'typ': 'snimek', 'poradi': n, 'soubor': stem + '.webp', 'cas_stisku': cas, 'od_startu_s': tp - 0.02,
                        'pip_od_startu_s': tp, 'kurzor': kurzor, 'stav': stav, 'zachyceni': {'rezim': 'svg', 't_ms': 38},
                        'ms': {'zachyt': 120, 'kodovani': 300, 'zapis': 90, 'celkem': 510}, 'vykon': {'fps': 58, 'snimek_ms_p95': 19.2},
                        'chyby': {'pocet': 1, 'posledni': [{'kde': 'console', 'zprava': 'mapa se nenačetla'}]} if n == 3 else None})
            if n == 5:  # série: klip WebM ke snímku 005
                klip = stem + '_klip.webm'
                subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=320x200:rate=15', '-t', '3',
                                '-c:v', 'libvpx-vp9', '-b:v', '300k', str(rd / klip)], check=True)
                log.append({'t': tp + 3.4, 'typ': 'serie', 'poradi': n, 'klicovy': stem + '.webp', 'klip': klip, 'delka_s': 3.0, 'snimku': 45,
                            'bajtu': (rd / klip).stat().st_size})
    log.append({'t': casy[-1] + 20, 'typ': 'konec', 'pip_od_startu_s': casy[-1] + 20})
    (rd / 'relace.jsonl').write_text('\n'.join(json.dumps(e, ensure_ascii=False) for e in log) + '\n', 'utf-8')
    mid = casy[8] + 3.1
    ocek = {}
    for h, (od, do, jm) in enumerate([(casy[0] - 9.37, mid, 'WhatsApp Ptt 2026-12-05 at 16.13.40'), (mid + 4.2, casy[-1] + 25, 'WhatsApp Ptt 2026-12-05 at 16.25.02')], 1):
        for n, ta in nahravka(zd, casy, od, do, jm, 'ton' if podoba == 'A' else 'chirp'):
            ocek[n] = (h, ta)
    zp = W / podoba / 'relace_test.zip'
    with zipfile.ZipFile(zp, 'w') as z:
        for p in zd.rglob('*'):
            if p.is_file():
                z.write(p, p.relative_to(zd))
    return zp, ocek


for podoba in ('A', 'B'):
    print(f'\n=== {podoba}: ' + ('relace do 0.2 (pípnutí, PNG + JSON)' if podoba == 'A' else 'relace od 0.3 (cinknutí, WebP, relace.jsonl, série)'))
    zp, ocek = relace(podoba)
    out = W / podoba / 'vystup'
    r = subprocess.run([sys.executable, '-I', str(SKRIPT), str(zp), '--out', str(out), '--prepis', 'none'], capture_output=True, text=True)
    print(r.stdout[-1200:], r.stderr[-1500:])
    res = json.loads((out / 'relace.json').read_text('utf-8'))[0]
    chyb = 0
    for s in res['snimky']:
        n, a = s['poradi'], s.get('audio')
        e = ocek.get(n)
        good = (a is None) if e is None else (a is not None and a['n'] == e[0] and abs(a['t'] - e[1]) < 0.05)
        chyb += not good
        if not good:
            print('CHYBA', f'{n:03d}', 'očekáváno', e and (e[0], round(e[1], 3)), 'nalezeno', a and (a['n'], a['t']))
    odch = [abs(s['audio']['t'] - ocek[s['poradi']][1]) for s in res['snimky'] if s.get('audio') and s['poradi'] in ocek]
    vysledek(chyb == 0, f"{podoba}: všech {len(res['snimky'])} snímků spárováno do 50 ms (nejvíc {max(odch) * 1000:.0f} ms)")
    md = (out / 'RELACE.md').read_text('utf-8')
    vysledek('## Přehled' in md and '### 014' in md, f'{podoba}: RELACE.md má přehled i všechny snímky')
    vysledek((out / 'nahledy' / '001.webp').exists() and (out / 'mrizky' / 'mrizka_01.jpg').exists(), f'{podoba}: náhledy a mřížky')
    if podoba == 'B':
        vysledek(len(list((out / 'nahledy').glob('005_klip_*.webp'))) >= 5 and '**Série:**' in md, 'B: klip série rozložený do náhledů a v RELACE.md')
        vysledek('**Chyby stránky od minulého snímku (1):**' in md and 'Windows 10' in md, 'B: chyby stránky a zařízení ze záznamu start')
        # skóre značek: kalibrace prahu (vypíše se, meze v DECISIONS 0.3.0)
        for h in res['hlasovky']:
            wav = out / 'audio' / (Path(h['soubor']).stem + '.wav')
            _, x = zr.na_wav(Path(h['soubor']), out) if not wav.exists() else (wav, None)
            with wave.open(str(wav)) as f:
                a = np.frombuffer(f.readframes(f.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0
            _, nc = zr.chirpy(a, ladeni=True)
            casy_h = [v[1] for v in ocek.values() if v[0] == h['n']]
            na = [float(nc[max(0, int(t * zr.SR) - 80): int(t * zr.SR) + 80].max()) for t in casy_h]
            maska = np.ones(len(nc), bool)
            for t in casy_h:
                maska[max(0, int((t - 0.25) * zr.SR)): int((t + 0.25) * zr.SR)] = False
            jinde = float(nc[maska].max())
            print(f'  hlasovka {h["n"]}: skóre na značkách {min(na):.2f}–{max(na):.2f}, nejvyšší jinde {jinde:.2f} (práh {zr.PRAH_CHIRP})')
            vysledek(min(na) > zr.PRAH_CHIRP > jinde, f'B: hlasovka {h["n"]}: práh odděluje značky od řeči a hudby')
print(f'\n{ok_celkem} v pořádku, {chyb_celkem} chyb')
sys.exit(1 if chyb_celkem else 0)
