/* Zkouška ve skutečném Chromu s virtuálním displejem: xvfb-run -a node tools/test/t_karta.mjs [složka]
   1) přesný obraz karty (getDisplayMedia, volba) bez ikony a hlášky,
   2) věrnost vlastního vykreslení (SVG foreignObject, výchozí) proti obrazu karty: rozdíl pixelů při zastavené animaci. */
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import http from 'http';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
/* Playwright: proměnná PLAYWRIGHT, jinak obvyklá místa v kontejneru (liší se mezi sešnami) */
const najdiPW = () =>
  [process.env.PLAYWRIGHT, '/home/claude/.npm-global/lib/node_modules/playwright', '/opt/npm-tools/node_modules/playwright', '/opt/node-tools/node_modules/playwright']
    .filter(Boolean)
    .find((p) => fs.existsSync(p)) || 'playwright';
const { chromium } = require(najdiPW());
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'),
  out = path.resolve(process.argv[2] || '/tmp/t_karta');
fs.mkdirSync(out, { recursive: true });
const srv = http.createServer((q, res) => {
  const f = path.join(repo, decodeURIComponent(q.url.split('?')[0]));
  if (!f.startsWith(repo) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/javascript' }).end(fs.readFileSync(f));
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({
  headless: false,
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--auto-accept-this-tab-capture', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-first-run'],
});
/* meze odvozené z měření 2026-12-06 (viz DECISIONS.md 0.3.0) */
const MEZ_PRUMER = 4,
  MEZ_PODIL = 2;
let code = 1;
try {
  const p = await browser.newPage({ viewport: { width: 900, height: 560 } });
  await p.goto(`http://127.0.0.1:${srv.address().port}/demo/index.html?hned&stuj`);
  await p.waitForFunction(() => window.Screenshoter && Screenshoter.state().on);
  await p.mouse.move(450, 300);
  await p.click('#tab');
  await p.waitForFunction(() => window.__tab !== undefined, null, { timeout: 20000 });
  const tab = await p.evaluate(() => window.__tab);
  console.log('karta:', JSON.stringify(tab));
  if (Array.isArray(tab)) {
    await p.mouse.move(700, 450);
    await p.waitForTimeout(300);
    const m = await p.evaluate(async () => {
      const b64 = async (blob) => {
        const u8 = new Uint8Array(await blob.arrayBuffer());
        let s = '';
        for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192));
        return btoa(s);
      };
      const r = await Screenshoter.shot();
      const f = (await Screenshoter.files()).find((x) => x.name === r.soubor),
        bm = await createImageBitmap(f.blob),
        oc = new OffscreenCanvas(bm.width, bm.height),
        og = oc.getContext('2d');
      og.drawImage(bm, 0, 0);
      const b = document.getElementById('screenshoter-ui').shadowRoot.querySelector('.b').getBoundingClientRect(),
        k = bm.width / innerWidth,
        ui = [...og.getImageData((b.x + b.width / 2) * k, (b.y + b.height / 2) * k, 1, 1).data];
      /* totéž vlastním vykreslením (bez terčíku) a obraz karty téhož okamžiku */
      const svg = await Screenshoter._test.svgCapture(),
        karta = (await (async () => {
          const v = Screenshoter._test.S.video,
            c = document.createElement('canvas');
          Screenshoter._test.uiHidden(+1);
          await new Promise((r) => setTimeout(r, 400));
          c.width = v.videoWidth;
          c.height = v.videoHeight;
          c.getContext('2d').drawImage(v, 0, 0);
          Screenshoter._test.uiHidden(-1);
          return c;
        })()),
        W = Math.min(svg.canvas.width, karta.width),
        H = Math.min(svg.canvas.height, karta.height),
        a = svg.canvas.getContext('2d').getImageData(0, 0, W, H).data,
        c2 = document.createElement('canvas');
      c2.width = W;
      c2.height = H;
      c2.getContext('2d').drawImage(karta, 0, 0, W, H);
      const bb = c2.getContext('2d').getImageData(0, 0, W, H).data;
      let suma = 0,
        velke = 0;
      for (let i = 0; i < a.length; i += 4) {
        const d = (Math.abs(a[i] - bb[i]) + Math.abs(a[i + 1] - bb[i + 1]) + Math.abs(a[i + 2] - bb[i + 2])) / 3;
        suma += d;
        if (d > 40) velke++;
      }
      const toB = (c) => new Promise((r) => c.toBlob(r, 'image/png'));
      return {
        z: r.zachyceni,
        k: r.kurzor,
        ui,
        b64: await b64(f.blob),
        svg64: await b64(await toB(svg.canvas)),
        karta64: await b64(await toB(c2)),
        rozmer: [svg.canvas.width, svg.canvas.height, karta.width, karta.height],
        prumer: suma / (W * H),
        podil: (100 * velke) / (W * H),
      };
    });
    fs.writeFileSync(path.join(out, 'karta.webp'), Buffer.from(m.b64, 'base64'));
    fs.writeFileSync(path.join(out, 'vykresleni_svg.png'), Buffer.from(m.svg64, 'base64'));
    fs.writeFileSync(path.join(out, 'obraz_karty.png'), Buffer.from(m.karta64, 'base64'));
    const bez = Math.abs(m.ui[0] - 30) < 10 && Math.abs(m.ui[2] - 120) < 10;
    console.log('režim', m.z.rezim, m.z.sirka + '×' + m.z.vyska, 'kurzor', m.k.x, m.k.y, bez ? 'ikona 📷 ve snímku není' : 'CHYBA: ikona 📷 je ve snímku ' + m.ui);
    const vernost = m.prumer <= MEZ_PRUMER && m.podil <= MEZ_PODIL;
    console.log(
      `věrnost vykreslení proti obrazu karty: průměrný rozdíl ${m.prumer.toFixed(2)} (mez ${MEZ_PRUMER}), ` +
        `pixelů s rozdílem > 40: ${m.podil.toFixed(2)} % (mez ${MEZ_PODIL} %), rozměry ${m.rozmer.join('×')} ${vernost ? 'OK' : 'CHYBA'}`
    );
    code = m.z.rezim === 'karta' && bez && vernost ? 0 : 1;
  }
} finally {
  await browser.close();
  srv.close();
}
process.exit(code);
