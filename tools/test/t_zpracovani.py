#!/usr/bin/env python3
"""Zkouška nanečisto: umělá relace (14 snímků) a dvě umělé hlasovky jako z WhatsAppu
(Opus 24 kbit/s, ozvěna místnosti, řeč, hudba aplikace s klamnými tóny 1 800 a 2 600 Hz).
Ověří, že zpracuj_relaci.py najde pípnutí a spáruje snímky s přesností lepší než 50 ms.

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
W = Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/t_zpracovani')
shutil.rmtree(W, ignore_errors=True)
W.mkdir(parents=True)
rnd = random.Random(7)
SR = 48000

# ---- relace ----
RID = '2026-12-05_16-01_S200'
rd = W / 'zip' / 'AppScrnShts' / RID
rd.mkdir(parents=True)
log = [{'t': 0.0, 'typ': 'start', 'pip_od_startu_s': 0.52, 'aplikace': {'kod': 'S200', 'nazev': 'Sluneční soustava 200', 'verze': '2.4b'}}]
casy, t = [], 8.0
for n in range(1, 15):
    t += rnd.uniform(4, 70) if n > 1 else 0
    casy.append(round(t, 3))
for n, tp in enumerate(casy, 1):
    s = 35 + int(tp)
    stem = f'ScrnSht-2026-12-05_16-{1 + s // 60:02d}-{s % 60:02d}a_{n:03d}_S200_w-p'
    Image.new('RGB', (320, 200), (20 + n * 10, 40, 90)).save(rd / (stem + '.png'))
    meta = {'poradi': n, 'soubor': stem + '.png', 'cas': f'2026-12-05T16:{1 + s // 60:02d}:{s % 60:02d}.000+01:00', 'pip_od_startu_s': tp,
            'aplikace': {'kod': 'S200', 'nazev': 'Sluneční soustava 200', 'verze': '2.4b', 'stav': {'okna': ['Úkazy', 'karta úkazu'], 'teleso': 'Země'}},
            'zarizeni': {'os': 'Windows 11', 'trida': 'počítač', 'okno': [1920, 1032], 'dpr': 1.25},
            'kurzor': {'x': 800, 'y': 400, 'pod': {'prvek': 'canvas', 'aplikace': {'co': ['pás úplného zatmění']}}},
            'zachyceni': {'rezim': 'karta'}}
    (rd / (stem + '.json')).write_text(json.dumps(meta, ensure_ascii=False), 'utf-8')
    log.append({'t': tp - 0.02, 'typ': 'snimek', 'poradi': n, 'soubor': stem + '.png', 'pip_od_startu_s': tp})
log.append({'t': casy[-1] + 20, 'typ': 'konec', 'pip_od_startu_s': casy[-1] + 20})
(rd / 'relace.jsonl').write_text('\n'.join(json.dumps(e, ensure_ascii=False) for e in log) + '\n', 'utf-8')


# ---- zvuk ----
def ton(x, t0, f, d, amp):
    i0, n = int(t0 * SR), int(d * SR)
    if i0 < 0 or i0 + n > len(x):
        return
    tt = np.arange(n) / SR
    env = np.clip(np.minimum(tt / 0.006, (d - tt) / 0.006), 0, 1)
    x[i0:i0 + n] += amp * env * np.sin(2 * np.pi * f * tt)


def nahravka(od, do, jmeno):
    """Hlasovka zachycující čas relace od..do; vrátí očekávané časy pípnutí snímků v nahrávce."""
    dur = do - od
    x = np.zeros(int(dur * SR), np.float32)
    rng = np.random.default_rng(int(abs(od) * 1000))
    # řeč: pásmový šum 300–3 400 Hz ve slabikách
    sp = rng.normal(0, 1, len(x)).astype(np.float32)
    S = np.fft.rfft(sp)
    f = np.fft.rfftfreq(len(sp), 1 / SR)
    S[(f < 300) | (f > 3400)] = 0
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
    # hudba aplikace: noty včetně samotných 1 800 a 2 600 Hz (klamné)
    for _ in range(int(dur / 3)):
        fq = rng.choice([440, 660, 880, 1320, 1800, 2600, 1200, 990])
        ton(x, rng.uniform(0, dur - 1), fq, rng.uniform(0.08, 0.5), rng.uniform(0.03, 0.12))
    # pípnutí ze sluchátek počítače (slabší než hlas), s ozvěnou
    pip = np.zeros_like(x)
    exp = []
    for n, tp in enumerate(casy, 1):
        ta = tp - od
        if 0.2 < ta < dur - 0.5:
            ton(pip, ta, 1800, 0.07, 0.12)
            ton(pip, ta + 0.10, 2600, 0.07, 0.12)
            exp.append((n, ta))
    ir = (rng.normal(0, 1, int(0.15 * SR)) * np.exp(-np.arange(int(0.15 * SR)) / (0.03 * SR))).astype(np.float32)
    ir[0] = 4
    pip = np.convolve(pip, ir / np.abs(ir).sum() * 4, mode='full')[: len(pip)].astype(np.float32)  # přímá cesta bez posunu
    x += pip + rng.normal(0, 0.01, len(x)).astype(np.float32)
    x = np.clip(x / max(1, np.abs(x).max() / 0.95), -1, 1)
    wv = W / (jmeno + '.wav')
    with wave.open(str(wv), 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((x * 32767).astype(np.int16).tobytes())
    opus = W / 'zip' / (jmeno + '.opus')
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', str(wv), '-ac', '1', '-ar', '16000', '-c:a', 'libopus', '-b:a', '24k', str(opus)], check=True)
    wv.unlink()
    return exp


mid = casy[8] + 3.1
ocek = {}
for h, (od, do, jm) in enumerate([(casy[0] - 9.37, mid, 'WhatsApp Ptt 2026-12-05 at 16.13.40'), (mid + 4.2, casy[-1] + 25, 'WhatsApp Ptt 2026-12-05 at 16.25.02')], 1):
    for n, ta in nahravka(od, do, jm):
        ocek[n] = (h, ta)
zp = W / 'relace_test.zip'
with zipfile.ZipFile(zp, 'w') as z:
    for p in (W / 'zip').rglob('*'):
        if p.is_file():
            z.write(p, p.relative_to(W / 'zip'))

# ---- zpracování ----
out = W / 'vystup'
r = subprocess.run([sys.executable, '-I', str(SKRIPT), str(zp), '--out', str(out), '--prepis', 'none'], capture_output=True, text=True)
print(r.stdout[-1500:], r.stderr[-1500:])
res = json.loads((out / 'relace.json').read_text('utf-8'))[0]
chyb, ok = 0, 0
for s in res['snimky']:
    n, a = s['poradi'], s.get('audio')
    e = ocek.get(n)
    good = (a is None) if e is None else (a is not None and a['n'] == e[0] and abs(a['t'] - e[1]) < 0.05)
    ok += good
    chyb += not good
    print('OK  ' if good else 'CHYBA', f'{n:03d}', 'očekáváno', e and (e[0], round(e[1], 3)), 'nalezeno', a and (a['n'], a['t']))
md = (out / 'RELACE.md').read_text('utf-8')
for cond, name in [('## Přehled' in md and '### 014' in md, 'RELACE.md má přehled i všechny snímky'),
                   ((out / 'nahledy' / '001.webp').exists() and (out / 'mrizky' / 'mrizka_01.jpg').exists(), 'náhledy a mřížky')]:
    ok += cond
    chyb += not cond
    print('OK  ' if cond else 'CHYBA', name)
print(f'\n{ok} v pořádku, {chyb} chyb')
sys.exit(1 if chyb else 0)
