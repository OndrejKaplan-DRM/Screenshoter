#!/usr/bin/env python3
"""Hlídání velikosti složky zpetna-vazba/ v repu projektu (aby repo nebobtnalo megabajty ani tisíci souborů).

    python3 -I tools/zpetna_vazba.py uloz  VÝSTUP_ZPRACOVÁNÍ  REPO/zpetna-vazba/RRRR-MM-DD
    python3 -I tools/zpetna_vazba.py prehled REPO/zpetna-vazba [--mb 15] [--souboru 600] [--nech 3]
    python3 -I tools/zpetna_vazba.py uklid  REPO/zpetna-vazba [--nech 3] [--ano]

uloz     – zkopíruje RELACE.md a náhledy (WebP 640 px) jedné relace do repa; mřížky ani plné PNG ne.
prehled  – velikost a počet souborů po relacích; varuje, když je složka nad limitem nebo má náhledy víc než --nech relací.
uklid    – smaže náhledy starších relací (nejnovějších --nech nechá), RELACE.md ponechá a odkazy na obrázky v něm nahradí
           poznámkou. Bez --ano jen vypíše, co by smazal. Spouštět až po souhlasu Ondřeje.
Výchozí limity: 15 MB, 600 souborů, náhledy 3 posledních relací (DECISIONS.md, 2026-12-05).
"""
import argparse
import re
import shutil
import sys
from datetime import date
from pathlib import Path

LIM_MB, LIM_N, NECH = 15, 600, 3


def relace(root):
    return sorted([d for d in Path(root).iterdir() if d.is_dir() and re.match(r'\d{4}-\d\d-\d\d', d.name)])


def velikost(d):
    soubory = [p for p in d.rglob('*') if p.is_file()]
    return sum(p.stat().st_size for p in soubory), len(soubory)


def uloz(zdroj, cil):
    zdroj, cil = Path(zdroj), Path(cil)
    (cil / 'nahledy').mkdir(parents=True, exist_ok=True)
    shutil.copy2(zdroj / 'RELACE.md', cil / 'RELACE.md')
    n = 0
    for p in sorted((zdroj / 'nahledy').glob('*.webp')):
        shutil.copy2(p, cil / 'nahledy' / p.name)
        n += 1
    # mřížky jsou jen pro čtení při zpracování – do repa ne
    txt = (cil / 'RELACE.md').read_text('utf-8')
    txt = re.sub(r'- Mřížky náhledů: .*\n', '', txt)
    (cil / 'RELACE.md').write_text(txt, 'utf-8')
    b, k = velikost(cil)
    print(f'uloženo {cil}: RELACE.md + {n} náhledů, {b / 1e6:.2f} MB, {k} souborů')


def prehled(root, mb, n_max, nech):
    rs = relace(root)
    celk_b = celk_n = 0
    s_nahledy = []
    for d in rs:
        b, k = velikost(d)
        celk_b += b
        celk_n += k
        nh = list((d / 'nahledy').glob('*')) if (d / 'nahledy').exists() else []
        if nh:
            s_nahledy.append(d)
        print(f'  {d.name}: {b / 1e6:6.2f} MB, {k:4d} souborů, náhledů {len(nh)}')
    print(f'celkem {celk_b / 1e6:.2f} MB / limit {mb} MB, {celk_n} souborů / limit {n_max}, relací s náhledy {len(s_nahledy)} / {nech}')
    nad = celk_b > mb * 1e6 or celk_n > n_max or len(s_nahledy) > nech
    if nad:
        stare = s_nahledy[:-nech] if len(s_nahledy) > nech else s_nahledy[:1]
        print('⚠ ZEPTEJ SE ONDŘEJE: smazat náhledy starších relací? (' + ', '.join(d.name for d in stare) +
              ') – RELACE.md zůstanou, plné snímky má u sebe na disku. Pak: uklid --ano')
    return 1 if nad else 0


def uklid(root, nech, ano):
    rs = [d for d in relace(root) if (d / 'nahledy').exists() and any((d / 'nahledy').iterdir())]
    stare = rs[:-nech] if nech > 0 else rs
    if not stare:
        print('nic ke smazání')
        return
    for d in stare:
        nh = sorted((d / 'nahledy').glob('*'))
        b = sum(p.stat().st_size for p in nh)
        print(f"{'mažu' if ano else 'smazal bych'} {d.name}/nahledy: {len(nh)} souborů, {b / 1e6:.2f} MB")
        if ano:
            shutil.rmtree(d / 'nahledy')
            md = d / 'RELACE.md'
            if md.exists():
                t = md.read_text('utf-8')
                t = re.sub(r'!\[([^\]]*)\]\(nahledy/[^)]*\)', rf'(náhled smazán {date.today().isoformat()}; snímek \1 má Ondřej u sebe v AppScrnShts)', t)
                md.write_text(t, 'utf-8')
    if not ano:
        print('nic nesmazáno – spusť znovu s --ano (jen se souhlasem Ondřeje)')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sp = ap.add_subparsers(dest='cmd', required=True)
    a = sp.add_parser('uloz')
    a.add_argument('zdroj')
    a.add_argument('cil')
    b = sp.add_parser('prehled')
    b.add_argument('root')
    b.add_argument('--mb', type=float, default=LIM_MB)
    b.add_argument('--souboru', type=int, default=LIM_N)
    b.add_argument('--nech', type=int, default=NECH)
    c = sp.add_parser('uklid')
    c.add_argument('root')
    c.add_argument('--nech', type=int, default=NECH)
    c.add_argument('--ano', action='store_true')
    x = ap.parse_args()
    if x.cmd == 'uloz':
        uloz(x.zdroj, x.cil)
    elif x.cmd == 'prehled':
        sys.exit(prehled(x.root, x.mb, x.souboru, x.nech))
    else:
        uklid(x.root, x.nech, x.ano)


if __name__ == '__main__':
    main()
