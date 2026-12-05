/* Zkouška Screenshoteru v Chromiu bez displeje (Playwright).
   node tools/test/t_screenshoter.mjs [výstupní složka]
   Složka AppScrnShts se tu nahrazuje soukromým souborovým systémem prohlížeče (OPFS) – výběr složky
   v dialogu se v automatické zkoušce udělat nedá. */
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
const PW = process.env.PLAYWRIGHT || '/home/claude/.npm-global/lib/node_modules/playwright';
const { chromium } = require(PW);
const here = path.dirname(fileURLToPath(import.meta.url)),
  repo = path.resolve(here, '../..'),
  out = path.resolve(process.argv[2] || '/tmp/t_screenshoter');
fs.mkdirSync(out, { recursive: true });
/* OPFS a IndexedDB potřebují skutečný původ (http), ze souboru na disku je prohlížeč nepustí */
const http = await import('http');
const srv = http.createServer((q, res) => {
  const f = path.join(repo, decodeURIComponent(q.url.split('?')[0]));
  if (!f.startsWith(repo) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/javascript' }).end(fs.readFileSync(f));
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const URL0 = `http://127.0.0.1:${srv.address().port}/demo/index.html`;
let ok = 0,
  bad = 0;
const check = (name, cond, info = '') => {
  cond ? ok++ : bad++;
  console.log(`${cond ? 'OK  ' : 'CHYBA'} ${name}${info ? ' – ' + info : ''}`);
};

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--auto-accept-this-tab-capture'],
});
try {
  /* 1) složka (OPFS), klávesa, názvy, metadata, PNG, zip */
  const page = await browser.newPage({ viewport: { width: 1000, height: 640 }, deviceScaleFactor: 1 });
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(URL0);
  await page.waitForFunction(() => window.Screenshoter && Screenshoter.state().id);
  const kam = await page.evaluate(async () => {
    const d = await navigator.storage.getDirectory();
    for await (const [n] of d.entries()) await d.removeEntry(n, { recursive: true });
    return Screenshoter.useFolder(d);
  });
  check('složka AppScrnShts/<relace>/', /AppScrnShts\/\d{4}-\d\d-\d\d_\d\d-\d\d_DEMO\//.test(kam), kam);
  await page.evaluate(() => Screenshoter.begin());
  await page.mouse.move(420, 300);
  await page.keyboard.press('ControlRight');
  await page.waitForFunction(() => Screenshoter.state().n === 1, null, { timeout: 30000 });
  await page.evaluate(() => Screenshoter.hotovo());
  check('pravý Ctrl = snímek', true);
  await page.mouse.move(700, 470); /* nad žlutou zónou */
  await page.keyboard.down('ControlRight');
  await page.keyboard.press('KeyC');
  await page.keyboard.up('ControlRight');
  await page.keyboard.press('ControlLeft');
  await page.waitForTimeout(400);
  check('Ctrl+C ani levý Ctrl snímek nedělají', (await page.evaluate(() => Screenshoter.state().n)) === 1);
  const dvojice = await page.evaluate(async () => {
    Screenshoter._test.S.o._now = () => new Date(2026, 11, 5, 16, 1, 35, 200);
    const a = await Screenshoter.shot(),
      b = await Screenshoter.shot();
    delete Screenshoter._test.S.o._now;
    return [a.soubor, b.soubor, b.kurzor.pod];
  });
  check(
    'dva snímky v jedné sekundě: a, b',
    /^ScrnSht-2026-12-05_16-01-35a_002_DEMO_[a-z]-[ptmx]\.png$/.test(dvojice[0]) &&
      /^ScrnSht-2026-12-05_16-01-35b_003_DEMO_/.test(dvojice[1]),
    dvojice.slice(0, 2).join(', ')
  );
  check('pod kurzorem: data-co a kvadrant z aplikace', dvojice[2].popisek === 'žlutá zóna (testovací)' && dvojice[2].aplikace.kvadrant === 'dolní pravý', JSON.stringify(dvojice[2]));
  const files = await page.evaluate(async () => (await Screenshoter.files()).map((f) => [f.name, f.blob.size]));
  const names = files.map((f) => f[0]);
  check('3× PNG, 3× JSON, relace.jsonl', names.filter((n) => n.endsWith('.png')).length === 3 && names.filter((n) => n.endsWith('.json')).length === 3 && names.includes('relace.jsonl'), names.join(' '));
  /* první snímek: metadata uvnitř PNG, terčík, WebGL, text */
  const r = await page.evaluate(async () => {
    const f = (await Screenshoter.files()).find((x) => x.name.includes('_001_') && x.name.endsWith('.png')),
      u8 = new Uint8Array(await f.blob.arrayBuffer());
    let i = 8,
      meta = null;
    while (i < u8.length) {
      const len = new DataView(u8.buffer).getUint32(i),
        type = String.fromCharCode(...u8.subarray(i + 4, i + 8));
      if (type === 'iTXt') {
        const d = u8.subarray(i + 8, i + 8 + len),
          z = d.indexOf(0);
        meta = JSON.parse(new TextDecoder().decode(d.subarray(z + 5)));
        const crc = new DataView(u8.buffer).getUint32(i + 8 + len);
        meta.__crcOK = crc === Screenshoter._test.crc32(u8.subarray(i + 4, i + 8 + len));
      }
      i += 12 + len;
    }
    const bm = await createImageBitmap(f.blob),
      c = new OffscreenCanvas(bm.width, bm.height),
      g = c.getContext('2d');
    g.drawImage(bm, 0, 0);
    const px = (x, y) => [...g.getImageData(x, y, 1, 1).data];
    return { meta, w: bm.width, h: bm.height, terc: px(420, 300), gl: px(900, 600), panel: px(40, 140), b64: btoa(String.fromCharCode(...u8.subarray(0, 0))) };
  });
  check('metadata v PNG (iTXt, CRC)', r.meta && r.meta.__crcOK && r.meta.poradi === 1 && r.meta.aplikace.kod === 'DEMO');
  check('kurzor v metadatech', r.meta.kurzor.x === 420 && r.meta.kurzor.y === 300);
  check('zařízení: OS, třída, okno', !!r.meta.zarizeni.os && r.meta.zarizeni.trida === 'počítač' && r.meta.zarizeni.okno[0] === 1000);
  check('stav aplikace v metadatech', r.meta.aplikace.stav && r.meta.aplikace.stav.okna[0] === 'Ukázkové okno');
  check('pípnutí má čas', typeof r.meta.pip_od_startu_s === 'number');
  check('terčík kurzoru (červený střed)', r.terc[0] > 200 && r.terc[1] < 120, r.terc.join(','));
  check('WebGL plátno je v obrazu (30,60,120)', Math.abs(r.gl[0] - 30) < 6 && Math.abs(r.gl[1] - 60) < 6 && Math.abs(r.gl[2] - 120) < 6, r.gl.join(','));
  check('okno aplikace je v obrazu', Math.abs(r.panel[0] - 30) < 25 && Math.abs(r.panel[2] - 66) < 25, r.panel.join(','));
  check('režim složení', r.meta.zachyceni.rezim === 'slozeni');
  /* snímek pro oko */
  const png = await page.evaluate(async () => {
    const f = (await Screenshoter.files()).filter((x) => x.name.endsWith('.png'))[1];
    const u8 = new Uint8Array(await f.blob.arrayBuffer());
    let s = '';
    for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192));
    return btoa(s);
  });
  fs.writeFileSync(path.join(out, 'slozeni.png'), Buffer.from(png, 'base64'));
  await page.screenshot({ path: path.join(out, 'skutecnost.png') });
  /* záznam relace a zip */
  const log = await page.evaluate(async () => {
    const f = (await Screenshoter.files()).find((x) => x.name === 'relace.jsonl');
    return (await f.blob.text()).trim().split('\n').map((l) => JSON.parse(l));
  });
  check('relace.jsonl: start + 3 snímky', log[0].typ === 'start' && log.filter((e) => e.typ === 'snimek').length === 3);
  const z = await page.evaluate(async () => {
    const b = await Screenshoter.zip(),
      u8 = new Uint8Array(await b.arrayBuffer());
    let s = '';
    for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192));
    return btoa(s);
  });
  fs.writeFileSync(path.join(out, 'relace.zip'), Buffer.from(z, 'base64'));
  const { execFileSync } = await import('child_process');
  const zt = execFileSync('python3', ['-I', '-c', 'import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); print(z.testzip(), len(z.namelist()))', path.join(out, 'relace.zip')]).toString().trim();
  check('zip je platný (Python zipfile)', zt === 'None 7', zt);
  await page.evaluate(() => Screenshoter.stop());
  check('bez chyb stránky', errs.length === 0, errs.join(' | '));
  await page.close();

  /* 2) bez složky: paměť prohlížeče, zip ke stažení */
  const ctx = await browser.newContext({ viewport: { width: 400, height: 800 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const p2 = await ctx.newPage();
  await p2.goto(URL0 + '?hned');
  await p2.waitForFunction(() => window.Screenshoter && Screenshoter.state().on);
  check('telefon: třída mobil', (await p2.evaluate(() => Screenshoter.state().os.k)) !== undefined);
  await p2.tap('#panel h2');
  /* tlačítko 📷 ve stínovém DOM */
  const bb = await p2.evaluate(() => {
    const b = document.getElementById('screenshoter-ui').shadowRoot.querySelector('.b').getBoundingClientRect();
    return [b.x + b.width / 2, b.y + b.height / 2];
  });
  await p2.touchscreen.tap(bb[0], bb[1]);
  await p2.waitForFunction(() => Screenshoter.state().n === 1, null, { timeout: 30000 });
  const m2 = await p2.evaluate(async () => {
    await Screenshoter.hotovo();
    const f = (await Screenshoter.files()).find((x) => x.name.endsWith('.json'));
    return JSON.parse(await f.blob.text());
  });
  check('ťuknutí na 📷 = snímek, kurzor = poslední dotyk mimo tlačítko', m2.zdroj === 'tlacitko' && m2.kurzor.x !== null && Math.abs(m2.kurzor.y - 40) < 30, `${m2.kurzor.x},${m2.kurzor.y}`);
  check('telefon: třída mobil, ukládání do paměti', m2.zarizeni.trida === 'mobil' && /_DEMO_[a-z]-m\.png$/.test(m2.soubor) && (await p2.evaluate(() => Screenshoter.state().ulozeni)) === 'pamet', m2.soubor);
  await p2.evaluate(() => Screenshoter.packZip());
  const [dl] = await Promise.all([p2.waitForEvent('download'), p2.evaluate(() => Screenshoter.shareZip())]);
  check('zip ke stažení', /^relace_.*_DEMO\.zip$/.test(dl.suggestedFilename()), dl.suggestedFilename());
  await ctx.close();

  /* 3) přesný obraz karty (getDisplayMedia); v prohlížeči bez displeje nemusí jít */
  const p3 = await browser.newPage({ viewport: { width: 900, height: 560 } });
  await p3.goto(URL0 + '?hned');
  await p3.waitForFunction(() => window.Screenshoter && Screenshoter.state().on);
  await p3.click('#tab');
  await p3.waitForFunction(() => window.__tab !== undefined, null, { timeout: 15000 }).catch(() => {});
  const tab = await p3.evaluate(() => window.__tab);
  if (Array.isArray(tab)) {
    const m3 = await p3.evaluate(() => Screenshoter.shot());
    check('záznam karty: režim karta', m3.zachyceni.rezim === 'karta', `${tab} → ${m3.zachyceni.sirka}×${m3.zachyceni.vyska}`);
  } else console.log('PŘESKOČENO záznam karty – ' + tab);
  await p3.close();
} finally {
  await browser.close();
  srv.close();
}
console.log(`\n${ok} v pořádku, ${bad} chyb · snímky v ${out}`);
process.exit(bad ? 1 : 0);
