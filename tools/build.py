"""Build Screenshoteru: kontrola verze a samostatná ukázka do jednoho souboru (funguje i z flashky).

    python3 -I tools/build.py                       # dist/Screenshoter_<verze>_ukazka.html
    python3 -I tools/build.py --kopie <soubor.js>   # navíc přesná kopie screenshoter.js do projektu (např. S200 src/vendor/)

Verze musí souhlasit na všech místech: hlavička a VERSION ve screenshoter.js, soubor VERSION, README.md, project.json.
Kopie do projektu se nepřeformátovává (v projektu má být cesta v .prettierignore), aby šla porovnat s repem.
"""
import argparse
import json
import re
import shutil
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent


def verze():
    js = (REPO / 'screenshoter.js').read_text('utf-8')
    mista = {
        'hlavička screenshoter.js': re.search(r'\* Screenshoter (\d+\.\d+\.\d+) ', js),
        'VERSION ve screenshoter.js': re.search(r"const VERSION = '(\d+\.\d+\.\d+)'", js),
        'soubor VERSION': re.fullmatch(r'(\d+\.\d+\.\d+)\s*', (REPO / 'VERSION').read_text('utf-8')),
        'README.md': re.search(r'Verze \*\*(\d+\.\d+\.\d+)\*\*', (REPO / 'README.md').read_text('utf-8')),
    }
    hodnoty = {k: (m.group(1) if m else None) for k, m in mista.items()}
    hodnoty['project.json'] = json.loads((REPO / 'project.json').read_text('utf-8')).get('version')
    if len(set(hodnoty.values())) != 1 or None in hodnoty.values():
        sys.exit('Verze nesouhlasí: ' + ', '.join(f'{k} = {v}' for k, v in hodnoty.items()))
    return hodnoty['project.json']


def ukazka(v, out):
    html = (REPO / 'demo' / 'index.html').read_text('utf-8')
    tag = '<script src="../screenshoter.js"></script>'
    if html.count(tag) != 1:
        sys.exit('demo/index.html: čekám právě jeden ' + tag)
    js = (REPO / 'screenshoter.js').read_text('utf-8')
    html = html.replace(tag, '<script>\n' + js + '\n</script>')
    out.mkdir(parents=True, exist_ok=True)
    cil = out / f'Screenshoter_{v}_ukazka.html'
    cil.write_text(html, 'utf-8')
    return cil


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('--out', default=str(REPO / 'dist'), help='kam ukázku (výchozí dist/, neverzuje se)')
    ap.add_argument('--kopie', help='přesná kopie screenshoter.js do projektu, např. ../S200/src/vendor/screenshoter.js')
    a = ap.parse_args()
    v = verze()
    cil = ukazka(v, Path(a.out))
    print(f'Screenshoter {v} · ukázka {cil} ({cil.stat().st_size:,} B)'.replace(',', ' '))
    if a.kopie:
        k = Path(a.kopie)
        k.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(REPO / 'screenshoter.js', k)
        print(f'kopie {k} ({k.stat().st_size:,} B)'.replace(',', ' '))


if __name__ == '__main__':
    main()
