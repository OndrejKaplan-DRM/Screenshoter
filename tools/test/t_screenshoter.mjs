/* Zkouška Screenshoteru v Chromiu bez displeje (Playwright).
   node tools/test/t_screenshoter.mjs [výstupní složka]
   Složka AppScrnShts se tu nahrazuje soukromým souborovým systémem prohlížeče (OPFS) – výběr složky
   v dialogu se v automatické zkoušce udělat nedá. */
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
/* Playwright: proměnná PLAYWRIGHT, jinak obvyklá místa v kontejneru (liší se mezi sešnami) */
const najdiPW = () =>
  [process.env.PLAYWRIGHT, '/home/claude/.npm-global/lib/node_modules/playwright', '/opt/npm-tools/node_modules/playwright', '/opt/node-tools/node_modules/playwright']
    .filter(Boolean)
    .find((p) => fs.existsSync(p)) || 'playwright';
const { chromium } = require(najdiPW());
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

  /* 4) spoušť ve skutečném používání a konec relace (chyby 0.1.0 nalezené 2026-12-05 večer) */
  const p4 = await browser.newPage({ viewport: { width: 1000, height: 640 } });
  const err4 = [];
  p4.on('pageerror', (e) => err4.push(e.message));
  await p4.goto(URL0 + '?hned');
  await p4.waitForFunction(() => window.Screenshoter && Screenshoter.state().on);
  const n4 = () => p4.evaluate(async () => (await Screenshoter.hotovo(), Screenshoter.state().n));
  const spoust = async (fn) => {
    const a = await n4();
    await fn();
    await p4.waitForTimeout(350);
    return (await n4()) - a;
  };
  const kb = p4.keyboard;
  await p4.mouse.move(500, 300);
  check('pravý Ctrl + pohyb myši o 3 px = snímek', 1 === (await spoust(async () => {
    await kb.down('ControlRight'); await p4.mouse.move(503, 301); await kb.up('ControlRight');
  })));
  check('pravý Ctrl držený s opakovaným keydown (Windows) = snímek', 1 === (await spoust(async () => {
    await kb.down('ControlRight'); await p4.waitForTimeout(450); await kb.down('ControlRight'); await kb.up('ControlRight');
  })));
  check('pravý Ctrl + kolečko (zoom) snímek nedělá', 0 === (await spoust(async () => {
    await kb.down('ControlRight'); await p4.mouse.wheel(0, -100); await kb.up('ControlRight');
  })));
  check('pravý Ctrl + klik snímek nedělá', 0 === (await spoust(async () => {
    await kb.down('ControlRight'); await p4.mouse.click(600, 300); await kb.up('ControlRight');
  })));
  check('pravý Ctrl držený přes 0,9 s snímek nedělá', 0 === (await spoust(async () => {
    await kb.down('ControlRight'); await p4.waitForTimeout(1000); await kb.up('ControlRight');
  })));
  /* dva stisky rychle po sobě: druhé pípnutí hned, ne až po uložení prvního snímku */
  const rychle = await p4.evaluate(async () => {
    const o = Screenshoter._test.S.o, stav = o.stav;
    o.stav = async () => (await new Promise((r) => setTimeout(r, 250)), stav()); /* uložení jako u velké aplikace */
    const a = Screenshoter.shot(), b = Screenshoter.shot();
    const [ma, mb] = await Promise.all([a, b]);
    o.stav = stav;
    return [ma.pip_od_startu_s - ma.od_startu_s, mb.pip_od_startu_s - mb.od_startu_s];
  });
  check('pípnutí hned při stisku (i když se ukládá předchozí snímek)', rychle.every((x) => x >= 0 && x < 0.06), rychle.map((x) => (x * 1000).toFixed(0) + ' ms').join(', '));
  /* panel po Ukončit: Zabalit a Sdílet zůstanou (telefon jinak zip nedostane ven), Nová relace = nové id a číslování */
  const tl4 = () => p4.evaluate(() => [...document.getElementById('screenshoter-ui').shadowRoot.querySelectorAll('.p button')].map((b) => b.dataset.a));
  const klik4 = (a) => p4.evaluate((a) => document.getElementById('screenshoter-ui').shadowRoot.querySelector(`.p button[data-a="${a}"]`).click(), a);
  const id1 = await p4.evaluate(() => Screenshoter.state().id);
  await p4.evaluate(() => Screenshoter.panel(true));
  await klik4('stop');
  await p4.waitForFunction(() => !Screenshoter.state().on);
  await p4.waitForTimeout(200);
  const poKonci = await tl4();
  check('po Ukončit relaci zůstane Zabalit a Nová relace', poKonci.includes('zip') && poKonci.includes('start') && !poKonci.includes('stop'), poKonci.join(' '));
  await klik4('zip');
  await p4.waitForTimeout(400);
  const poZipu = await tl4();
  check('po Zabalit je Sdílet / stáhnout', poZipu.includes('share'), poZipu.join(' '));
  await klik4('start');
  await p4.waitForFunction(() => Screenshoter.state().on);
  await p4.evaluate(() => Screenshoter.shot());
  const st2 = await p4.evaluate(async () => {
    await Screenshoter.hotovo();
    const f = await Screenshoter.files();
    return { s: Screenshoter.state(), png: f.filter((x) => x.name.endsWith('.png')).map((x) => x.name) };
  });
  check('Nová relace: nové id, číslování od 1, vlastní soubory', st2.s.id !== id1 && st2.s.n === 1 && st2.png.length === 1 && /_001_DEMO_/.test(st2.png[0]), `${id1} → ${st2.s.id}, ${st2.png.join(' ')}`);
  check('část 4 bez chyb stránky', err4.length === 0, err4.join(' | '));
  await p4.close();

  /* 5) zkouška cyklu (standard D2): zapnout → snímek → vypnout × N z menu aplikace; posluchače okna se nesmí hromadit */
  const cycleTest = async (N) => {
    const p5 = await browser.newPage({ viewport: { width: 1000, height: 640 } });
    const err5 = [];
    p5.on('pageerror', (e) => err5.push(e.message));
    await p5.goto(URL0 + '?hned');
    await p5.waitForFunction(() => window.Screenshoter && Screenshoter.state().on);
    const cdp = await p5.context().newCDPSession(p5);
    const posluchacu = async () => {
      const { result } = await cdp.send('Runtime.evaluate', { expression: 'window' });
      return (await cdp.send('DOMDebugger.getEventListeners', { objectId: result.objectId })).listeners.length;
    };
    const zapnuto = await posluchacu();
    await p5.evaluate(() => {
      window.__vypnuto = 0;
      return Screenshoter.vypni();
    });
    const zaklad = await posluchacu();
    const stisky = [];
    for (let i = 0; i < N; i++) {
      await p5.evaluate(() => Screenshoter.start({ hned: true, poVypnuti: () => window.__vypnuto++ }));
      await p5.mouse.move(300 + i, 300);
      const a = await p5.evaluate(() => Screenshoter.state().n);
      await p5.keyboard.press('ControlRight');
      await p5.waitForTimeout(150);
      stisky.push((await p5.evaluate(async () => (await Screenshoter.hotovo(), Screenshoter.state().n))) - a);
      await p5.evaluate(() => Screenshoter.vypni());
    }
    const konec = await posluchacu();
    const st = await p5.evaluate(() => ({
      host: !!document.getElementById('screenshoter-ui'),
      s: Screenshoter.state(),
      vypnuto: window.__vypnuto,
    }));
    /* ⏻ Vypnout v panelu */
    await p5.evaluate(() => Screenshoter.start({ hned: true }));
    await p5.evaluate(() => Screenshoter.panel(true));
    await p5.evaluate(() => document.getElementById('screenshoter-ui').shadowRoot.querySelector('.p button[data-a="off"]').click());
    await p5.waitForFunction(() => !Screenshoter.state().zapnuto);
    const poTlacitku = await posluchacu();
    await p5.close();
    return { N, zapnuto, zaklad, konec, poTlacitku, stisky, st, err5 };
  };
  const cy = await cycleTest(10);
  const rust = cy.zaklad ? (100 * (cy.konec - cy.zaklad)) / cy.zaklad : 0;
  check('vypni() odpojí posluchače okna', cy.zapnuto - cy.zaklad >= 8, `zapnuto ${cy.zapnuto}, vypnuto ${cy.zaklad}`);
  check(`cyklus ${cy.N}× zapnout/vypnout: posluchačů okna navíc 0`, cy.konec === cy.zaklad && cy.poTlacitku === cy.zaklad,
    `před ${cy.zaklad}, po ${cy.konec}, po ⏻ ${cy.poTlacitku}, růst ${rust.toFixed(1)} %`);
  check('v každém cyklu jeden stisk = právě jeden snímek', cy.stisky.every((x) => x === 1), cy.stisky.join(','));
  check('po vypni(): bez 📷 v DOM, zapnuto = false, poVypnuti zavoláno', !cy.st.host && !cy.st.s.zapnuto && cy.st.vypnuto === cy.N,
    JSON.stringify({ host: cy.st.host, zapnuto: cy.st.s.zapnuto, vypnuto: cy.st.vypnuto }));
  check('cyklus bez chyb stránky', cy.err5.length === 0, cy.err5.join(' | '));
  fs.writeFileSync(path.join(out, 'cyklus.json'), JSON.stringify({ ...cy, rust_pct: rust }, null, 1));
} finally {
  await browser.close();
  srv.close();
}
console.log(`\n${ok} v pořádku, ${bad} chyb · snímky v ${out}`);
process.exit(bad ? 1 : 0);
