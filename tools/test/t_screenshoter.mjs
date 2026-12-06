/* Zkouška Screenshoteru v Chromiu bez displeje (Playwright).
   node tools/test/t_screenshoter.mjs [výstupní složka]
   Složka aplikace se tu nahrazuje soukromým souborovým systémem prohlížeče (OPFS) – výběr složky
   v dialogu se v automatické zkoušce udělat nedá. */
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { execFileSync } from 'child_process';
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
/* OPFS a IndexedDB potřebují skutečný původ (http), ze souboru na disku je prohlížeč bez displeje nepustí */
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
/* pomocníci ve stránce */
const zaznam = (p) =>
  p.evaluate(async () => {
    await Screenshoter.hotovo();
    const f = (await Screenshoter.files()).find((x) => x.name === 'relace.jsonl');
    return f ? (await f.blob.text()).trim().split('\n').map((l) => JSON.parse(l)) : [];
  });
const snimky = async (p) => (await zaznam(p)).filter((e) => e.typ === 'snimek');
const konzole = (p) => p.evaluate(() => document.getElementById('screenshoter-ui').shadowRoot.querySelector('.t').textContent);
const tlacitka = (p) => p.evaluate(() => [...document.getElementById('screenshoter-ui').shadowRoot.querySelectorAll('.p button')].map((b) => b.dataset.a));
const klik = (p, a) => p.evaluate((a) => document.getElementById('screenshoter-ui').shadowRoot.querySelector(`.p button[data-a="${a}"]`).click(), a);
const otevri = async (p, dotaz = '?hned') => {
  await p.goto(URL0 + dotaz);
  await p.waitForFunction(() => window.Screenshoter && Screenshoter.state().on);
};

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--auto-accept-this-tab-capture'],
});
try {
  /* 1) složka aplikace (OPFS) → Screenshots/<relace>/, klávesa, názvy, WebP s XMP, záznam, obraz, zip */
  const ctx1 = await browser.newContext({ viewport: { width: 1000, height: 640 }, deviceScaleFactor: 1 }),
    page = await ctx1.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await otevri(page);
  check('zapnutí bez gesta: rovnou nahrává do paměti, bez dialogu', (await page.evaluate(() => Screenshoter.state().ulozeni)) === 'pamet');
  const kam = await page.evaluate(async () => {
    const d = await navigator.storage.getDirectory();
    for await (const [n] of d.entries()) await d.removeEntry(n, { recursive: true });
    const app = await d.getDirectoryHandle('aplikace', { create: true });
    await app.getFileHandle('index.html', { create: true });
    return Screenshoter.useFolder(app);
  });
  check('složka aplikace → aplikace/Screenshots/<relace>/', /^aplikace\/Screenshots\/\d{4}-\d\d-\d\d_\d\d-\d\d_DEMO\/$/.test(kam), kam);
  check('hláška: Screenshots/ vytvořena', /Screenshots\/ vytvořena v aplikace\//.test(await konzole(page)), await konzole(page));
  await page.mouse.move(420, 300);
  await page.keyboard.press('ControlRight');
  await page.waitForFunction(() => Screenshoter.state().n === 1, null, { timeout: 30000 });
  check('pravý Ctrl = snímek', true);
  await page.waitForTimeout(400);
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
  check('dva snímky v jedné sekundě: a, b (WebP)', /^ScrnSht-2026-12-05_16-01-35a_002_DEMO_[a-z]-[ptmx]\.webp$/.test(dvojice[0]) && /^ScrnSht-2026-12-05_16-01-35b_003_DEMO_/.test(dvojice[1]), dvojice.slice(0, 2).join(', '));
  check('pod kurzorem: data-co a kvadrant z aplikace', dvojice[2].popisek === 'žlutá zóna (testovací)' && dvojice[2].aplikace.kvadrant === 'dolní pravý', JSON.stringify(dvojice[2]));
  const names = await page.evaluate(async () => (await Screenshoter.files()).map((f) => f.name));
  check('3× WebP + relace.jsonl, žádné JSON vedle snímků', names.filter((n) => n.endsWith('.webp')).length === 3 && names.includes('relace.jsonl') && !names.some((n) => n.endsWith('.json')), names.join(' '));
  /* první snímek: metadata v bloku XMP, obraz */
  const r = await page.evaluate(async () => {
    const f = (await Screenshoter.files()).find((x) => x.name.includes('_001_')),
      u8 = new Uint8Array(await f.blob.arrayBuffer()),
      dv = new DataView(u8.buffer),
      s4 = (o) => String.fromCharCode(...u8.subarray(o, o + 4));
    let i = 12,
      meta = null,
      flags = 0;
    while (i + 8 <= u8.length) {
      const len = dv.getUint32(i + 4, true);
      if (s4(i) === 'VP8X') flags = u8[i + 8];
      if (s4(i) === 'XMP ') {
        const x = new TextDecoder().decode(u8.subarray(i + 8, i + 8 + len)),
          m = /<scr:meta>([\s\S]*)<\/scr:meta>/.exec(x)[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
        meta = JSON.parse(m);
      }
      i += 8 + len + (len & 1);
    }
    const bm = await createImageBitmap(f.blob),
      c = new OffscreenCanvas(bm.width, bm.height),
      g = c.getContext('2d');
    g.drawImage(bm, 0, 0);
    const px = (x, y) => [...g.getImageData(Math.round(x), Math.round(y), 1, 1).data],
      h2 = document.querySelector('#panel h2').getBoundingClientRect(),
      z = document.getElementById('zona').getBoundingClientRect();
    let zluta = 0,
      jina = 0;
    for (let x = z.left + 12; x < z.right - 12; x++) {
      const p = px(x, z.top + 1);
      0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2] > 120 ? zluta++ : jina++; /* jas: barva tenké čáry se ve WebP rozlije */
    }
    return { meta, flags, riff: s4(0) + s4(8), w: bm.width, terc: px(420, 300), gl: px(900, 600), panel: px(40, 140), beta: px(h2.left + 6, h2.top + h2.height / 2), zluta, jina };
  });
  check('WebP s blokem XMP (VP8X příznak 0x04)', r.riff === 'RIFFWEBP' && (r.flags & 4) === 4 && r.meta && r.meta.poradi === 1 && r.meta.aplikace.kod === 'DEMO', `příznaky 0x${r.flags.toString(16)}`);
  check('XMP: kurzor, zařízení, režim', r.meta.kurzor.x === 420 && r.meta.kurzor.y === 300 && r.meta.zarizeni.okno[0] === 1000 && r.meta.zachyceni.rezim === 'svg');
  check('terčík kurzoru (červený střed)', r.terc[0] > 200 && r.terc[1] < 120, r.terc.join(','));
  check('WebGL plátno je v obrazu (30,60,120)', Math.abs(r.gl[0] - 30) < 6 && Math.abs(r.gl[1] - 60) < 6 && Math.abs(r.gl[2] - 120) < 6, r.gl.join(','));
  check('okno aplikace je v obrazu (přechod barev)', r.panel[2] > 50 && r.panel[2] < 110 && r.panel[0] < 60, r.panel.join(','));
  check('pseudo-prvek ::before je v obrazu (růžové β)', r.beta[0] > 180 && r.beta[1] < 120 && r.beta[2] > 80, r.beta.join(','));
  check('přerušovaný okraj zůstal přerušovaný', r.zluta > 20 && r.jina > 20, `žlutých ${r.zluta}, jiných ${r.jina}`);
  const log = await zaznam(page);
  const sn = log.filter((e) => e.typ === 'snimek'),
    st = log.find((e) => e.typ === 'start');
  check('relace.jsonl: start (zařízení jednou) + 3 snímky', st && st.zarizeni.os && st.zarizeni.trida === 'počítač' && st.zarizeni.okno[0] === 1000 && sn.length === 3 && !sn[0].zarizeni);
  check('start: značka chirp 2→5 kHz', st.znacka && st.znacka.typ === 'chirp' && st.znacka.f0 === 2000 && st.znacka.f1 === 5000);
  check('snímek: stav, značka, režim svg, časy fází', sn[0].stav.okna[0] === 'Ukázkové okno' && typeof sn[0].pip_od_startu_s === 'number' && sn[0].zachyceni.rezim === 'svg' && sn[0].ms.kodovani >= 0 && sn[0].ms.zapis >= 0, JSON.stringify(sn[0].ms));
  const z = await page.evaluate(async () => {
    const u8 = new Uint8Array(await (await Screenshoter.zip()).arrayBuffer());
    let s = '';
    for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192));
    return btoa(s);
  });
  fs.writeFileSync(path.join(out, 'relace.zip'), Buffer.from(z, 'base64'));
  const zt = execFileSync('python3', ['-I', '-c', 'import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); print(z.testzip(), len(z.namelist()))', path.join(out, 'relace.zip')]).toString().trim();
  check('zip je platný (Python zipfile)', zt === 'None 4', zt);
  /* druhá stránka téže aplikace: uložená složka bez dialogu, Screenshots/ nalezena */
  const p1b = await ctx1.newPage();
  await otevri(p1b);
  await p1b.waitForFunction(() => Screenshoter.state().ulozeni === 'slozka', null, { timeout: 5000 }).catch(() => {});
  const k1b = await p1b.evaluate(() => Screenshoter.state());
  check('podruhé: uložená složka bez dialogu, Screenshots/ nalezena', k1b.ulozeni === 'slozka' && /nalezena v aplikace\/ \(1 relací\)/.test(await konzole(p1b)), `${k1b.kam} · ${await konzole(p1b)}`);
  const kotva = await p1b.evaluate(async () => {
    const d = await navigator.storage.getDirectory(),
      jina = await d.getDirectoryHandle('bez-indexu', { create: true });
    await Screenshoter.useFolder(jina);
    const t1 = document.getElementById('screenshoter-ui').shadowRoot.querySelector('.t').textContent;
    const k2 = await Screenshoter.useFolder(await (await d.getDirectoryHandle('aplikace')).getDirectoryHandle('Screenshots'));
    return [t1, k2];
  });
  check('složka bez index.html: varování', /pozor: v bez-indexu\/ není index\.html/.test(kotva[0]), kotva[0]);
  check('vybraná přímo Screenshots/: bez další podsložky', /^Screenshots\/\d{4}-/.test(kotva[1]), kotva[1]);
  await p1b.close();
  await page.evaluate(() => Screenshoter.stop());
  check('bez chyb stránky', errs.length === 0, errs.join(' | '));
  await ctx1.close();

  /* 2) telefon: paměť prohlížeče, ťuknutí na 📷, konec relace, zip ke stažení */
  const ctx = await browser.newContext({ viewport: { width: 400, height: 800 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const p2 = await ctx.newPage();
  await otevri(p2);
  await p2.tap('#panel h2');
  const bb = await p2.evaluate(() => {
    const b = document.getElementById('screenshoter-ui').shadowRoot.querySelector('.b').getBoundingClientRect();
    return [b.x + b.width / 2, b.y + b.height / 2];
  });
  await p2.touchscreen.tap(bb[0], bb[1]);
  await p2.waitForFunction(() => Screenshoter.state().n === 1, null, { timeout: 30000 });
  const m2 = (await snimky(p2))[0];
  const st2 = (await zaznam(p2)).find((e) => e.typ === 'start');
  check('ťuknutí na 📷 = snímek, kurzor = poslední dotyk mimo ikonu', m2.zdroj === 'tlacitko' && m2.kurzor.x !== null && Math.abs(m2.kurzor.y - 40) < 30, `${m2.kurzor.x},${m2.kurzor.y}`);
  check('telefon: třída mobil, ukládání do paměti, DPR 2', st2.zarizeni.trida === 'mobil' && /_DEMO_[a-z]-m\.webp$/.test(m2.soubor) && m2.zachyceni.sirka === 800 && (await p2.evaluate(() => Screenshoter.state().ulozeni)) === 'pamet', m2.soubor);
  await p2.evaluate(() => Screenshoter.packZip());
  const [dl] = await Promise.all([p2.waitForEvent('download'), p2.evaluate(() => Screenshoter.shareZip())]);
  check('zip ke stažení', /^relace_.*_DEMO\.zip$/.test(dl.suggestedFilename()), dl.suggestedFilename());
  await ctx.close();

  /* 3) přesný obraz karty (volba); v prohlížeči bez displeje nemusí jít – plná zkouška je t_karta */
  const p3 = await browser.newPage({ viewport: { width: 900, height: 560 } });
  await otevri(p3);
  await p3.click('#tab');
  await p3.waitForFunction(() => window.__tab !== undefined, null, { timeout: 15000 }).catch(() => {});
  const tab = await p3.evaluate(() => window.__tab);
  if (Array.isArray(tab)) check('záznam karty: režim karta', (await p3.evaluate(() => Screenshoter.shot())).zachyceni.rezim === 'karta');
  else console.log('PŘESKOČENO záznam karty – ' + tab);
  await p3.close();

  /* 4) spoušť ve skutečném používání, zachycení v okamžiku stisku (Z2), konec relace */
  const p4 = await browser.newPage({ viewport: { width: 1000, height: 640 } });
  const err4 = [];
  p4.on('pageerror', (e) => err4.push(e.message));
  await otevri(p4);
  const n4 = () => p4.evaluate(async () => (await Screenshoter.hotovo(), Screenshoter.state().n));
  const spoust = async (fn) => {
    const a = await n4();
    await fn();
    await p4.waitForTimeout(450); /* > dvojklik_ms, ať se z dvou zkoušek nestane série */
    return (await n4()) - a;
  };
  const kb = p4.keyboard;
  await p4.mouse.move(500, 300);
  check('pravý Ctrl + pohyb myši o 3 px = snímek', 1 === (await spoust(async () => { await kb.down('ControlRight'); await p4.mouse.move(503, 301); await kb.up('ControlRight'); })));
  check('pravý Ctrl držený s opakovaným keydown (Windows) = snímek', 1 === (await spoust(async () => { await kb.down('ControlRight'); await p4.waitForTimeout(400); await kb.down('ControlRight'); await kb.up('ControlRight'); })));
  check('pravý Ctrl + kolečko (zoom) snímek nedělá', 0 === (await spoust(async () => { await kb.down('ControlRight'); await p4.mouse.wheel(0, -100); await kb.up('ControlRight'); })));
  check('pravý Ctrl + klik snímek nedělá', 0 === (await spoust(async () => { await kb.down('ControlRight'); await p4.mouse.click(600, 300); await kb.up('ControlRight'); })));
  check('pravý Ctrl držený přes 0,9 s snímek nedělá', 0 === (await spoust(async () => { await kb.down('ControlRight'); await p4.waitForTimeout(1000); await kb.up('ControlRight'); })));
  /* Z2: 4 snímky během ~1 s, ukládání zpomalené na 400 ms: obraz, kurzor i stav musí být z okamžiku stisku */
  await p4.evaluate(() => {
    Screenshoter._test.S.o._zpomal = 400;
    window.__p = [];
  });
  const xs = [150, 350, 550, 750];
  for (const x of xs) {
    await p4.mouse.move(x, 500);
    await p4.evaluate(() => window.__p.push(Screenshoter.shot()));
    await p4.waitForTimeout(250);
  }
  const ctyri = await p4.evaluate(async () => {
    const r = await Promise.all(window.__p);
    delete Screenshoter._test.S.o._zpomal;
    return r.map((m) => ({ x: m.kurzor.x, pred: m.kurzor.pred_ms, tms: m.zachyceni.t_ms, anim: m.stav.snimek_animace, celkem: m.ms.celkem }));
  });
  fs.writeFileSync(path.join(out, 'stisky.json'), JSON.stringify(ctyri, null, 1));
  check('4 stisky za ~1 s: kurzor z okamžiku stisku, kladné pred_ms', ctyri.every((m, i) => m.x === xs[i] && m.pred >= 0), ctyri.map((m) => `${m.x}/${m.pred}`).join(' '));
  check('obraz zachycen do 150 ms od stisku, i když se ukládání řadí (poslední čeká > 1 s)', ctyri.every((m) => m.tms <= 150) && ctyri[3].celkem > 1000, ctyri.map((m) => `${m.tms}/${m.celkem} ms`).join(' '));
  check('stav aplikace z okamžiku stisku (animace roste)', ctyri.every((m, i) => i === 0 || m.anim > ctyri[i - 1].anim), ctyri.map((m) => m.anim).join(' '));
  /* panel po Ukončit: zabalit a nová relace; nová relace = nové id a číslování */
  const id1 = await p4.evaluate(() => Screenshoter.state().id);
  await p4.evaluate(() => Screenshoter.panel(true));
  await klik(p4, 'stop');
  await p4.waitForFunction(() => !Screenshoter.state().on);
  await p4.waitForTimeout(200);
  const poKonci = await tlacitka(p4);
  check('po Ukončit relaci zůstane zabalit a nová relace', poKonci.includes('zip') && poKonci.includes('start') && !poKonci.includes('stop'), poKonci.join(' '));
  await klik(p4, 'zip');
  await p4.waitForTimeout(400);
  check('po zabalit je sdílet / stáhnout', (await tlacitka(p4)).includes('share'));
  await klik(p4, 'start');
  await p4.waitForFunction(() => Screenshoter.state().on);
  await p4.evaluate(() => Screenshoter.shot());
  const st4 = await p4.evaluate(async () => {
    await Screenshoter.hotovo();
    return { s: Screenshoter.state(), obr: (await Screenshoter.files()).filter((x) => x.name.endsWith('.webp')).map((x) => x.name) };
  });
  check('nová relace: nové id, číslování od 1, vlastní soubory', st4.s.id !== id1 && st4.s.n === 1 && st4.obr.length === 1 && /_001_DEMO_/.test(st4.obr[0]), `${id1} → ${st4.s.id}`);
  check('část 4 bez chyb stránky', err4.length === 0, err4.join(' | '));
  await p4.close();

  /* 5) zkouška cyklu (standard D2): zapnout → snímek → vypnout × N z menu aplikace; posluchače okna se nesmí hromadit */
  const cycleTest = async (N) => {
    const p5 = await browser.newPage({ viewport: { width: 1000, height: 640 } });
    const err5 = [];
    p5.on('pageerror', (e) => err5.push(e.message));
    await otevri(p5);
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
      await p5.evaluate(() => Screenshoter.start({ poVypnuti: () => window.__vypnuto++ }));
      await p5.mouse.move(300 + i, 300);
      const a = await p5.evaluate(() => Screenshoter.state().n);
      await p5.keyboard.press('ControlRight');
      await p5.waitForTimeout(150);
      stisky.push((await p5.evaluate(async () => (await Screenshoter.hotovo(), Screenshoter.state().n))) - a);
      await p5.evaluate(() => Screenshoter.vypni());
    }
    const konec = await posluchacu();
    const st = await p5.evaluate(() => ({ host: !!document.getElementById('screenshoter-ui'), s: Screenshoter.state(), vypnuto: window.__vypnuto, err: console.error.toString().includes('pridejChybu') }));
    await p5.evaluate(() => Screenshoter.start({}));
    await p5.evaluate(() => Screenshoter.panel(true));
    await p5.evaluate(() => document.getElementById('screenshoter-ui').shadowRoot.querySelector('.p button[data-a="off"]').click());
    await p5.waitForFunction(() => !Screenshoter.state().zapnuto);
    const poTlacitku = await posluchacu();
    await p5.close();
    return { N, zapnuto, zaklad, konec, poTlacitku, stisky, st, err5 };
  };
  const cy = await cycleTest(10);
  const rust = cy.zaklad ? (100 * (cy.konec - cy.zaklad)) / cy.zaklad : 0;
  check('vypni() odpojí posluchače okna', cy.zapnuto - cy.zaklad >= 10, `zapnuto ${cy.zapnuto}, vypnuto ${cy.zaklad}`);
  check(`cyklus ${cy.N}× zapnout/vypnout: posluchačů okna navíc 0`, cy.konec === cy.zaklad && cy.poTlacitku === cy.zaklad, `před ${cy.zaklad}, po ${cy.konec}, po ⏻ ${cy.poTlacitku}, růst ${rust.toFixed(1)} %`);
  check('v každém cyklu jeden stisk = právě jeden snímek', cy.stisky.every((x) => x === 1), cy.stisky.join(','));
  check('po vypni(): bez 📷 v DOM, zapnuto = false, poVypnuti, console.error vrácen', !cy.st.host && !cy.st.s.zapnuto && cy.st.vypnuto === cy.N && !cy.st.err, JSON.stringify({ host: cy.st.host, vypnuto: cy.st.vypnuto, err: cy.st.err }));
  check('cyklus bez chyb stránky', cy.err5.length === 0, cy.err5.join(' | '));
  fs.writeFileSync(path.join(out, 'cyklus.json'), JSON.stringify({ ...cy, rust_pct: rust }, null, 1));

  /* 6) série: dvojí ťuknutí pravým Ctrl = klíčový snímek + klip */
  const p6 = await browser.newPage({ viewport: { width: 1000, height: 640 } });
  await otevri(p6);
  await p6.mouse.move(600, 300);
  await p6.keyboard.press('ControlRight');
  await p6.waitForTimeout(150);
  await p6.keyboard.press('ControlRight');
  await p6.waitForTimeout(200);
  const bezi = await p6.evaluate(() => Screenshoter.state().serie);
  await p6.waitForFunction(() => !Screenshoter.state().serie, null, { timeout: 15000 });
  const l6 = await zaznam(p6),
    se = l6.find((e) => e.typ === 'serie'),
    sn6 = l6.filter((e) => e.typ === 'snimek');
  const klipB = await p6.evaluate(async (n) => (await Screenshoter.files()).find((x) => x.name === n)?.blob.size || 0, se && se.klip);
  check('dvojí ťuknutí: série běží, jeden klíčový snímek', bezi && sn6.length === 1 && se && se.klicovy === sn6[0].soubor, se && se.klicovy);
  check('klip WebM ~3 s, ≥ 20 snímků, soubor uložen', se && /_klip\.webm$/.test(se.klip) && se.delka_s >= 2.9 && se.delka_s < 4 && se.snimku >= 20 && klipB === se.bajtu && klipB > 5000, se && `${se.delka_s} s, ${se.snimku} sn., ${se.bajtu} B, ${se.mime}`);
  await p6.waitForTimeout(400);
  await p6.keyboard.press('ControlRight');
  await p6.waitForTimeout(500);
  check('po sérii jedno ťuknutí = obyčejný snímek', (await snimky(p6)).length === 2 && !(await p6.evaluate(() => Screenshoter.state().serie)));
  /* 7) chyby stránky a výkon od minulého snímku, změna okna */
  await p6.evaluate(() => {
    console.error('testovací chyba konzole');
    setTimeout(() => {
      throw new Error('vyhozená chyba');
    });
    Promise.reject(new Error('odmítnutý slib'));
  });
  await p6.waitForTimeout(200);
  await p6.setViewportSize({ width: 900, height: 600 });
  await p6.waitForTimeout(200);
  await p6.evaluate(() => Screenshoter.shot());
  await p6.evaluate(() => Screenshoter.shot());
  const s7 = (await snimky(p6)).slice(-2);
  const druhy = (s7[0].chyby && s7[0].chyby.posledni.map((c) => c.kde).sort().join(',')) || '';
  check('chyby konzole, výjimky a odmítnuté sliby u dalšího snímku', s7[0].chyby && s7[0].chyby.pocet === 3 && druhy === 'console,error,promise' && !s7[1].chyby, druhy);
  check('výkon: fps a délka snímku', typeof s7[0].vykon.fps === 'number' && s7[0].vykon.snimek_ms_p95 > 0, JSON.stringify(s7[0].vykon));
  check('změna okna jen u prvního snímku po změně', s7[0].okno && s7[0].okno.okno[0] === 900 && !s7[1].okno);
  await p6.close();

  /* 8) volby: PNG s iTXt, záložní složení, poloha a skrytí ikony */
  const p8 = await browser.newPage({ viewport: { width: 1000, height: 640 } });
  await otevri(p8);
  const png = await p8.evaluate(async () => {
    await Screenshoter.vypni();
    await Screenshoter.start({ format: 'png', _bezSvg: true, poloha: [-60, -120], skryt: () => window.__skryt });
    const m = await Screenshoter.shot();
    const f = (await Screenshoter.files()).find((x) => x.name === m.soubor),
      u8 = new Uint8Array(await f.blob.arrayBuffer());
    let i = 8,
      meta = null;
    while (i < u8.length) {
      const len = new DataView(u8.buffer).getUint32(i),
        type = String.fromCharCode(...u8.subarray(i + 4, i + 8));
      if (type === 'iTXt') {
        const d = u8.subarray(i + 8, i + 8 + len);
        meta = JSON.parse(new TextDecoder().decode(d.subarray(d.indexOf(0) + 5)));
        meta.__crcOK = new DataView(u8.buffer).getUint32(i + 8 + len) === Screenshoter._test.crc32(u8.subarray(i + 4, i + 8 + len));
      }
      i += 12 + len;
    }
    const b = document.getElementById('screenshoter-ui').shadowRoot.querySelector('.b').getBoundingClientRect();
    return { soubor: m.soubor, rezim: m.zachyceni.rezim, meta, b: [b.left, b.top] };
  });
  check('format png: PNG s iTXt (CRC)', /\.png$/.test(png.soubor) && png.meta && png.meta.__crcOK && png.meta.poradi === 1, png.soubor);
  check('záložní složení, když SVG nejde', png.rezim === 'slozeni');
  check('poloha [-60, -120] od pravého dolního rohu', png.b[0] === 940 && png.b[1] === 520, png.b.join(','));
  await p8.evaluate(() => (window.__skryt = true));
  await p8.waitForTimeout(600);
  const skr = await p8.evaluate(() => document.getElementById('screenshoter-ui').shadowRoot.querySelector('.b').style.visibility);
  await p8.evaluate(() => (window.__skryt = false));
  await p8.waitForTimeout(600);
  const zpet = await p8.evaluate(() => document.getElementById('screenshoter-ui').shadowRoot.querySelector('.b').style.visibility);
  check('skryt(): ikona se schová a zase ukáže', skr === 'hidden' && zpet === '', `${skr} → ${zpet || 'viditelná'}`);
  await p8.close();
} finally {
  await browser.close();
  srv.close();
}
console.log(`\n${ok} v pořádku, ${bad} chyb`);
process.exit(bad ? 1 : 0);
