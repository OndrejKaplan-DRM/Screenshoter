/* Zkouška přesného obrazu karty (getDisplayMedia) ve skutečném Chromu s virtuálním displejem:
   xvfb-run -a node tools/test/t_karta.mjs [složka] */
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
let code = 1;
try {
  const p = await browser.newPage({ viewport: { width: 900, height: 560 } });
  await p.goto(`http://127.0.0.1:${srv.address().port}/demo/index.html?hned`);
  await p.waitForFunction(() => window.Screenshoter && Screenshoter.state().on);
  await p.mouse.move(450, 300);
  await p.click('#tab');
  await p.waitForFunction(() => window.__tab !== undefined, null, { timeout: 20000 });
  const tab = await p.evaluate(() => window.__tab);
  console.log('karta:', JSON.stringify(tab));
  if (Array.isArray(tab)) {
    await p.mouse.move(700, 450);
    const m = await p.evaluate(async () => {
      const r = await Screenshoter.shot();
      const f = (await Screenshoter.files()).find((x) => x.name === r.soubor),
        u8 = new Uint8Array(await f.blob.arrayBuffer());
      const bm = await createImageBitmap(f.blob),
        oc = new OffscreenCanvas(bm.width, bm.height),
        og = oc.getContext('2d');
      og.drawImage(bm, 0, 0);
      const b = document.getElementById('screenshoter-ui').shadowRoot.querySelector('.b').getBoundingClientRect(),
        k = bm.width / innerWidth,
        ui = [...og.getImageData((b.x + b.width / 2) * k, (b.y + b.height / 2) * k, 1, 1).data];
      let s = '';
      for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192));
      return { z: r.zachyceni, k: r.kurzor, ui, b64: btoa(s) };
    });
    fs.writeFileSync(path.join(out, 'karta.png'), Buffer.from(m.b64, 'base64'));
    const bez = Math.abs(m.ui[0] - 30) < 8 && Math.abs(m.ui[2] - 120) < 8;
    console.log('režim', m.z.rezim, m.z.sirka + '×' + m.z.vyska, 'kurzor', m.k.x, m.k.y, bez ? 'tlačítko 📷 ve snímku není' : 'CHYBA: tlačítko 📷 je ve snímku ' + m.ui);
    code = m.z.rezim === 'karta' && bez ? 0 : 1;
  }
} finally {
  await browser.close();
  srv.close();
}
process.exit(code);
