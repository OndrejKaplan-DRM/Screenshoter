/*
 * Screenshoter 0.2.0 – snímky obrazovky s metadaty pro testování webových aplikací (vibe-coding).
 * Repo: https://github.com/OndrejKaplan-DRM/Screenshoter
 *
 * Jeden soubor bez knihoven. Vložíš ho jako obyčejný <script> (funguje i ze souboru na disku)
 * nebo ho importuješ bundlerem. Pak:
 *
 *   Screenshoter.start({
 *     app: 'S200', nazev: 'Sluneční soustava 200', verze: '2.4b',
 *     stav: () => ({ ... }),              // co aplikace právě ukazuje (okna, výběr, čas…)
 *     pod: async (x, y) => ({ ... }),     // co je pod kurzorem z pohledu aplikace
 *     vykresli: () => renderer.render(…), // synchronní překreslení WebGL těsně před složením obrazu
 *   });
 *
 * Snímek: samotný pravý Ctrl (na Macu pravý Option) nebo tlačítko 📷. Každý snímek krátce pípne
 * (1 800 Hz a 2 600 Hz), aby šel v hlasové zprávě najít a spárovat. Ukládá se PNG (metadata uvnitř
 * jako iTXt „screenshoter“) a vedle JSON se stejným jménem, do AppScrnShts/<relace>/ nebo do paměti
 * prohlížeče a na konci do zipu.
 */
(function (root) {
  'use strict';
  const VERSION = '0.2.0';
  const DB = 'screenshoter',
    ST = 'soubory',
    NS = 'nastaveni',
    UI_ID = 'screenshoter-ui';
  /* tóny: snímek stoupá (1 800 → 2 600 Hz), začátek relace 1 200, 1 200, 2 600, konec 2 600 → 1 200 */
  const TONY = {
    snimek: [
      [1800, 0.07, 0],
      [2600, 0.07, 0.1],
    ],
    start: [
      [1200, 0.08, 0],
      [1200, 0.08, 0.12],
      [2600, 0.15, 0.24],
    ],
    konec: [
      [2600, 0.08, 0],
      [1200, 0.15, 0.12],
    ],
  };

  const S = {
    on: false,
    o: {},
    n: 0,
    id: null,
    t0: 0,
    log: [],
    dir: null /* složka relace (FileSystemDirectoryHandle) */,
    root: null /* AppScrnShts */,
    stream: null,
    video: null,
    scr: null /* window.getScreenDetails() */,
    vecSekundy: { s: '', k: 0 },
    os: null,
    dev: null,
    pip: true,
    zip: null,
    busy: Promise.resolve(),
  };
  const P = { x: null, y: null, t: 0, typ: null };
  const TAU = 2 * Math.PI;

  const pad = (n, k = 2) => String(n).padStart(k, '0');
  const now = () => (S.o._now ? S.o._now() : new Date());
  const rel = (t) => +((t - S.t0) / 1000).toFixed(3);
  const isoLocal = (d) => {
    const o = -d.getTimezoneOffset(),
      sg = o >= 0 ? '+' : '-';
    return (
      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:` +
      `${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}${sg}${pad(Math.floor(Math.abs(o) / 60))}:${pad(Math.abs(o) % 60)}`
    );
  };

  /* ---------- zařízení ---------- */
  function osInfo() {
    const ua = navigator.userAgent,
      p = (navigator.userAgentData && navigator.userAgentData.platform) || '';
    if (/Windows/i.test(p) || /Windows NT/.test(ua)) return { k: 'w', n: 'Windows' };
    if (/Android/i.test(p) || /Android/.test(ua)) return { k: 'a', n: 'Android' };
    if (/iPhone|iPod/.test(ua)) return { k: 'i', n: 'iOS' };
    if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return { k: 'i', n: 'iPadOS' };
    if (/mac/i.test(p) || /Mac OS X/.test(ua)) return { k: 'm', n: 'macOS' };
    if (/CrOS/.test(ua) || /Chrome OS/i.test(p)) return { k: 'c', n: 'ChromeOS' };
    if (/Linux/i.test(p) || /Linux/.test(ua)) return { k: 'l', n: 'Linux' };
    return { k: 'x', n: 'neznámo' };
  }
  async function osDetail(o) {
    try {
      const h = await navigator.userAgentData.getHighEntropyValues(['platformVersion', 'model', 'fullVersionList']);
      if (o.k === 'w') {
        const maj = parseInt(h.platformVersion, 10);
        o.n = maj >= 13 ? 'Windows 11' : maj > 0 ? 'Windows 10' : 'Windows';
      }
      o.verze = h.platformVersion || undefined;
      o.model = h.model || undefined;
      o.prohlizec =
        (h.fullVersionList || [])
          .filter((b) => !/Not.?A.?Brand|Chromium/i.test(b.brand))
          .map((b) => b.brand + ' ' + b.version)
          .join(', ') || undefined;
    } catch (e) {
      /* Safari, Firefox: jen řetězec userAgent */
    }
    return o;
  }
  function deviceClass() {
    if (S.o.zarizeni) {
      try {
        const d = S.o.zarizeni();
        if (d && d.k) return d;
      } catch (e) {}
    }
    const coarse = matchMedia('(pointer: coarse)').matches,
      fine = matchMedia('(any-pointer: fine)').matches,
      s = Math.min(screen.width, screen.height);
    if (coarse && !fine) return s < 600 ? { k: 'm', n: 'mobil' } : { k: 't', n: 'tablet' };
    return { k: 'p', n: 'počítač' };
  }
  const touchy = () => matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
  function screens() {
    const o = {
      okno: [innerWidth, innerHeight],
      dpr: devicePixelRatio,
      obrazovka: [screen.width, screen.height],
      dostupna: [screen.availWidth, screen.availHeight],
      poloha_okna: [screenX, screenY],
      vnejsi_okno: [outerWidth, outerHeight],
      orientace: (screen.orientation && screen.orientation.type) || undefined,
      rozsirena_plocha: typeof screen.isExtended === 'boolean' ? screen.isExtended : null,
      cela_obrazovka: !!document.fullscreenElement,
      hloubka_barev: screen.colorDepth,
    };
    if (S.scr) {
      try {
        o.obrazovky = S.scr.screens.map((s) => ({
          nazev: s.label,
          x: s.left,
          y: s.top,
          w: s.width,
          h: s.height,
          dpr: s.devicePixelRatio,
          primarni: s.isPrimary,
          vestavena: s.isInternal,
          tato: s === S.scr.currentScreen,
        }));
      } catch (e) {}
    }
    return o;
  }

  /* ---------- kurzor a spoušť ---------- */
  const ours = (e) => {
    const h = document.getElementById(UI_ID);
    return h && e.composedPath && e.composedPath().includes(h);
  };
  function onPointer(e) {
    if (e.type === 'pointerdown') armed = 0; /* Ctrl+klik není snímek; pohyb myši ho neruší (0.1.0 rušil – ruka na myši se vždycky trochu pohne) */
    if (ours(e)) return; /* tlačítko 📷 polohu kurzoru nepřepisuje */
    P.x = e.clientX;
    P.y = e.clientY;
    P.t = performance.now();
    P.typ = e.pointerType;
  }
  let armed = 0;
  const KEY = () => S.o.klavesa || (S.os && S.os.k === 'm' ? 'AltRight' : 'ControlRight');
  function onKeyDown(e) {
    if (!S.on) return;
    if (e.repeat && e.code === KEY()) return; /* Windows opakuje keydown držené klávesy (po ~0,5 s) – to snímek neruší */
    armed = e.code === KEY() ? performance.now() : 0;
  }
  function onKeyUp(e) {
    if (!S.on) return;
    if (e.code === KEY() && armed && performance.now() - armed < 900) {
      armed = 0;
      shot('klavesa');
    }
  }

  /* ---------- zvuk ---------- */
  function ac() {
    if (!S.ac) {
      const C = root.AudioContext || root.webkitAudioContext;
      if (!C) return null;
      S.ac = new C();
    }
    if (S.ac.state === 'suspended') S.ac.resume().catch(() => {});
    return S.ac;
  }
  function tony(seznam, hlas = S.o.hlasitost ?? 0.5) {
    if (!S.pip) return null;
    const a = ac();
    if (!a) return null;
    const t0 = a.currentTime + 0.02;
    for (const [f, d, off] of seznam) {
      const o = a.createOscillator(),
        g = a.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0, t0 + off);
      g.gain.linearRampToValueAtTime(hlas, t0 + off + 0.006);
      g.gain.setValueAtTime(hlas, t0 + off + d - 0.006);
      g.gain.linearRampToValueAtTime(0, t0 + off + d);
      o.connect(g).connect(a.destination);
      o.start(t0 + off);
      o.stop(t0 + off + d + 0.02);
    }
    return performance.now() + 20;
  }

  /* ---------- IndexedDB (paměť prohlížeče: soubory relace a uložená složka) ---------- */
  function idb() {
    if (!S.idb)
      S.idb = new Promise((res, rej) => {
        const r = indexedDB.open(DB, 1);
        r.onupgradeneeded = () => {
          r.result.createObjectStore(ST);
          r.result.createObjectStore(NS);
        };
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
    return S.idb;
  }
  async function tx(store, mode, fn) {
    const db = await idb();
    return new Promise((res, rej) => {
      const t = db.transaction(store, mode),
        q = fn(t.objectStore(store));
      t.oncomplete = () => res(q && q.result);
      t.onerror = () => rej(t.error);
    });
  }

  /* ---------- ukládání ---------- */
  async function writeFile(dir, name, blob) {
    const fh = await dir.getFileHandle(name, { create: true }),
      w = await fh.createWritable();
    await w.write(blob);
    await w.close();
  }
  async function put(name, blob) {
    if (S.dir) {
      try {
        await writeFile(S.dir, name, blob);
        return 'slozka';
      } catch (e) {
        S.dir = null; /* oprávnění zmizelo: dál do paměti, ať se nic neztratí */
        logEv({ typ: 'chyba', kde: 'slozka', zprava: String(e) }, true);
      }
    }
    await tx(ST, 'readwrite', (s) => s.put(blob, S.id + '/' + name));
    return 'pamet';
  }
  async function memKeys() {
    const keys = (await tx(ST, 'readonly', (s) => s.getAllKeys())) || [];
    return keys.filter((k) => k.startsWith(S.id + '/'));
  }
  /* soubor ze složky přečíst hned (záznam relace se mezitím může přepsat → NotReadableError: zkusit znovu) */
  async function readDirFile(h) {
    for (let i = 0; ; i++) {
      try {
        const f = await h.getFile();
        return new Blob([await f.arrayBuffer()], { type: f.type });
      } catch (e) {
        if (e && e.name === 'NotFoundError') return null; /* dočasný soubor zápisu (.crswap) mezitím zmizel */
        if (i >= 4) throw e;
        await new Promise((r) => setTimeout(r, 120));
      }
    }
  }
  async function listFiles() {
    const out = [];
    if (S.dir) {
      for await (const [name, h] of S.dir.entries()) {
        if (h.kind !== 'file' || name.endsWith('.crswap')) continue; /* Chrome si při zápisu dělá dočasnou kopii */
        const blob = await readDirFile(h);
        if (blob) out.push({ name, blob });
      }
    }
    for (const k of await memKeys()) {
      const name = k.slice(S.id.length + 1);
      if (!out.some((f) => f.name === name)) out.push({ name, blob: await tx(ST, 'readonly', (s) => s.get(k)) });
    }
    return out.sort((a, b) => (a.name < b.name ? -1 : 1));
  }
  async function useFolder(h) {
    let r = h;
    if (h.name !== 'AppScrnShts') r = await h.getDirectoryHandle('AppScrnShts', { create: true });
    S.root = r;
    S.dir = await r.getDirectoryHandle(S.id, { create: true });
    try {
      await tx(NS, 'readwrite', (s) => s.put(h, 'slozka'));
    } catch (e) {
      /* OPFS handle se uložit nemusí – nevadí */
    }
    /* co se zatím uložilo do paměti prohlížeče, přesunout do složky */
    for (const k of await memKeys()) {
      const blob = await tx(ST, 'readonly', (s) => s.get(k));
      await writeFile(S.dir, k.slice(S.id.length + 1), blob);
      await tx(ST, 'readwrite', (s) => s.delete(k));
    }
    await writeLog();
    return where();
  }
  async function pickFolder() {
    const h = await root.showDirectoryPicker({ id: 'AppScrnShts', mode: 'readwrite', startIn: 'pictures' });
    return useFolder(h);
  }
  async function savedFolder(ask) {
    let h;
    try {
      h = await tx(NS, 'readonly', (s) => s.get('slozka'));
    } catch (e) {
      return null;
    }
    if (!h || !h.queryPermission) return null;
    let p = await h.queryPermission({ mode: 'readwrite' });
    if (p !== 'granted' && ask) p = await h.requestPermission({ mode: 'readwrite' });
    if (p === 'granted') {
      await useFolder(h);
      return h;
    }
    return h.name ? { name: h.name, ceka: true } : null;
  }
  const where = () => (S.dir ? `${S.root.name}/${S.id}/` : 'paměť prohlížeče (na konci Zabalit relaci)');

  /* ---------- záznam relace ---------- */
  function logEv(ev, quiet) {
    const t = performance.now();
    const rec = Object.assign({ t: rel(t), cas: isoLocal(now()) }, ev);
    S.log.push(rec);
    if (!quiet) writeLog();
    return rec;
  }
  let logTimer = 0;
  function writeLog() {
    clearTimeout(logTimer);
    return new Promise((res) => {
      logTimer = setTimeout(async () => {
        const blob = new Blob([S.log.map((r) => JSON.stringify(r)).join('\n') + '\n'], { type: 'application/x-ndjson' });
        try {
          await put('relace.jsonl', blob);
        } catch (e) {}
        res();
      }, 60);
    });
  }

  /* ---------- název souboru ---------- */
  function stemFor(d, poradi) {
    const s = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
    if (S.vecSekundy.s === s) S.vecSekundy.k++;
    else S.vecSekundy = { s, k: 0 };
    const suf = String.fromCharCode(97 + Math.min(25, S.vecSekundy.k));
    const dev = deviceClass();
    return `ScrnSht-${s}${suf}_${pad(poradi, 3)}_${S.o.app || 'APP'}_${S.os.k}-${dev.k}`;
  }

  /* ---------- popis prvku pod kurzorem ---------- */
  function describe(el) {
    if (!el || el.nodeType !== 1) return null;
    const tag = el.tagName.toLowerCase(),
      cls = el.classList.length ? '.' + [...el.classList].slice(0, 3).join('.') : '',
      path = [];
    for (let e = el; e && e !== document.body && path.length < 6; e = e.parentElement)
      if (e.id) path.unshift('#' + e.id);
    const lab = el.closest('[data-co],[aria-label],[title]');
    let txt = '';
    if (!/^(canvas|svg|img|video|body|html|main)$/.test(tag))
      txt = (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 100);
    return {
      prvek: tag + (el.id ? '#' + el.id : '') + cls,
      cesta: path.join(' > ') || undefined,
      text: txt || undefined,
      popisek: (lab && (lab.dataset.co || lab.getAttribute('aria-label') || lab.getAttribute('title'))) || undefined,
    };
  }
  async function underInfo(x, y) {
    if (x == null) return null;
    const host = document.getElementById(UI_ID);
    if (host) host.style.pointerEvents = 'none';
    let el = document.elementFromPoint(x, y);
    if (host) host.style.pointerEvents = '';
    const o = describe(el) || {};
    if (S.o.pod) {
      try {
        const a = await S.o.pod(x, y, el);
        if (a) o.aplikace = a;
      } catch (e) {
        o.aplikace = { chyba: String(e) };
      }
    }
    return o;
  }

  /* ---------- zachycení obrazu ---------- */
  const raf = () => new Promise((r) => requestAnimationFrame(() => r()));
  async function capture() {
    if (S.o.zachyt) {
      const c = await S.o.zachyt();
      if (c) return { canvas: c, k: c.width / innerWidth, rezim: 'aplikace' };
    }
    const tr = S.stream && S.stream.getVideoTracks()[0];
    if (tr && tr.readyState === 'live') {
      try {
        return await grabStream();
      } catch (e) {
        logEv({ typ: 'chyba', kde: 'karta', zprava: String(e) }, true);
      }
    }
    return composite();
  }
  /* další snímek ze záznamu karty; md.captureTime (je-li) říká, kdy prohlížeč obraz pořídil */
  function frameOf(v, ms) {
    return new Promise((r) => {
      const t = setTimeout(() => r(null), ms);
      if (v.requestVideoFrameCallback)
        v.requestVideoFrameCallback((n, md) => {
          clearTimeout(t);
          r(md || {});
        });
    });
  }
  async function grabStream() {
    const v = S.video,
      skryto = performance.now();
    await raf();
    await raf();
    /* záznam má zpoždění: počkat na obraz pořízený až po skrytí tlačítka a hlášky (nejvýš ~0,6 s) */
    for (let i = 0; i < 8; i++) {
      const md = await frameOf(v, 200);
      if (md && md.captureTime && md.captureTime > skryto + 120) break;
      if (!md || !md.captureTime) {
        if (i >= 3 && performance.now() - skryto > 300) break;
      }
    }
    const c = document.createElement('canvas');
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext('2d').drawImage(v, 0, 0);
    return { canvas: c, k: c.width / innerWidth, rezim: 'karta' };
  }
  async function enableTabCapture() {
    const md = navigator.mediaDevices;
    if (!md || !md.getDisplayMedia) throw new Error('prohlížeč neumí zachytit kartu');
    const st = await md.getDisplayMedia({
      video: {
        displaySurface: 'browser',
        cursor: 'never',
        frameRate: 30,
        width: { ideal: Math.round(innerWidth * devicePixelRatio) },
        height: { ideal: Math.round(innerHeight * devicePixelRatio) },
      },
      audio: false,
      preferCurrentTab: true,
      selfBrowserSurface: 'include',
      surfaceSwitching: 'exclude',
      monitorTypeSurfaces: 'exclude',
    });
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.srcObject = st;
    await v.play();
    S.stream = st;
    S.video = v;
    st.getVideoTracks()[0].addEventListener('ended', () => {
      S.stream = null;
      toast('Záznam karty skončil – snímky se dál skládají z obsahu stránky.');
      logEv({ typ: 'karta', stav: 'konec' });
    });
    logEv({ typ: 'karta', stav: 'zapnuto', rozliseni: [v.videoWidth, v.videoHeight] });
    return [v.videoWidth, v.videoHeight];
  }
  async function enableScreens() {
    if (!root.getScreenDetails) throw new Error('prohlížeč neumí zjistit monitory');
    S.scr = await root.getScreenDetails();
    logEv({ typ: 'monitory', pocet: S.scr.screens.length });
    return S.scr.screens.length;
  }

  /* Složení obrazu z obsahu stránky (telefon, tablet, nebo když záznam karty není povolený):
     plátna (i WebGL – kreslí se ve stejném snímku po vykreslení aplikace), obrázky, pozadí, okraje a text po slovech.
     Je to přiblížení: bez stínů, přechodů barev, SVG a pseudo-prvků. */
  const alphaOf = (c) => {
    const m = /rgba?\(([^)]+)\)/.exec(c || '');
    if (!m) return c && c !== 'transparent' ? 1 : 0;
    const p = m[1].split(/[ ,/]+/).filter(Boolean);
    return p.length > 3 ? parseFloat(p[3]) : 1;
  };
  const safeSrc = (s) => !s || /^(data:|blob:)/.test(s) || (location.protocol !== 'file:' && new URL(s, location.href).origin === location.origin);
  function collect(el, clip, alpha, z, ops, fixedClip) {
    if (el.id === UI_ID) return;
    const cs = getComputedStyle(el);
    if (cs.display === 'none') return;
    const a = alpha * (parseFloat(cs.opacity) || 0);
    if (a <= 0.01) return;
    const pos = cs.position;
    if (pos !== 'static' && cs.zIndex !== 'auto') z = parseInt(cs.zIndex, 10) || 0;
    if (pos === 'fixed') clip = fixedClip;
    const r = el.getBoundingClientRect(),
      vis = cs.visibility !== 'hidden',
      tag = el.tagName.toLowerCase();
    const inClip =
      r.right > clip[0] && r.left < clip[2] && r.bottom > clip[1] && r.top < clip[3] && r.width > 0 && r.height > 0;
    if (vis && inClip) {
      const bg = cs.backgroundColor;
      if (alphaOf(bg) > 0.01)
        ops.push({ z, k: 'bg', r, clip, a, c: bg, rad: parseFloat(cs.borderTopLeftRadius) || 0 });
      const bw = parseFloat(cs.borderTopWidth) || 0;
      if (bw > 0 && cs.borderTopStyle !== 'none' && alphaOf(cs.borderTopColor) > 0.01)
        ops.push({ z, k: 'border', r, clip, a, c: cs.borderTopColor, w: bw, rad: parseFloat(cs.borderTopLeftRadius) || 0 });
      if (tag === 'canvas' || tag === 'video' || (tag === 'img' && el.complete && el.naturalWidth && safeSrc(el.currentSrc || el.src)))
        ops.push({ z, k: 'img', r, clip, a, el });
      if (tag === 'input' || tag === 'textarea' || tag === 'select') {
        const val = tag === 'select' ? (el.selectedOptions[0] || {}).text : el.type === 'password' ? '••••' : el.value;
        if (val) ops.push({ z, k: 'val', r, clip, a, t: val, cs });
      }
    }
    let c2 = clip;
    if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible')
      c2 = [Math.max(clip[0], r.left), Math.max(clip[1], r.top), Math.min(clip[2], r.right), Math.min(clip[3], r.bottom)];
    for (const ch of el.childNodes) {
      if (ch.nodeType === 1) collect(ch, c2, a, z, ops, fixedClip);
      else if (ch.nodeType === 3 && vis && /\S/.test(ch.data)) ops.push({ z, k: 'text', node: ch, clip: c2, a, cs });
    }
  }
  function paintText(g, op) {
    const cs = op.cs,
      d = op.node.data,
      rg = document.createRange();
    g.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    g.fillStyle = cs.color;
    g.textBaseline = 'middle';
    const tt = cs.textTransform,
      re = /\S+/g;
    let m;
    while ((m = re.exec(d))) {
      rg.setStart(op.node, m.index);
      rg.setEnd(op.node, m.index + m[0].length);
      const q = rg.getClientRects()[0];
      if (!q || q.width === 0 || q.bottom < op.clip[1] || q.top > op.clip[3] || q.right < op.clip[0] || q.left > op.clip[2])
        continue;
      let w = m[0];
      if (tt === 'uppercase') w = w.toUpperCase();
      g.fillText(w, q.left, q.top + q.height / 2, q.width + 2);
    }
  }
  function roundRect(g, r, rad) {
    g.beginPath();
    if (rad > 0 && g.roundRect) g.roundRect(r.left, r.top, r.width, r.height, Math.min(rad, r.width / 2, r.height / 2));
    else g.rect(r.left, r.top, r.width, r.height);
  }
  function composite() {
    return new Promise((res, rej) =>
      requestAnimationFrame(() => {
        try {
          if (S.o.vykresli) S.o.vykresli();
          const k = devicePixelRatio || 1,
            W = Math.round(innerWidth * k),
            H = Math.round(innerHeight * k),
            c = document.createElement('canvas');
          c.width = W;
          c.height = H;
          const g = c.getContext('2d');
          g.scale(k, k);
          const bgB = getComputedStyle(document.body).backgroundColor,
            bgH = getComputedStyle(document.documentElement).backgroundColor;
          g.fillStyle = alphaOf(bgB) > 0 ? bgB : alphaOf(bgH) > 0 ? bgH : '#fff';
          g.fillRect(0, 0, innerWidth, innerHeight);
          const vp = [0, 0, innerWidth, innerHeight],
            ops = [];
          collect(document.body, vp, 1, 0, ops, vp);
          ops.forEach((o, i) => (o.i = i));
          ops.sort((p, q) => p.z - q.z || p.i - q.i);
          let skipped = 0;
          for (const op of ops) {
            g.save();
            g.beginPath();
            g.rect(op.clip[0], op.clip[1], op.clip[2] - op.clip[0], op.clip[3] - op.clip[1]);
            g.clip();
            g.globalAlpha = op.a;
            try {
              if (op.k === 'bg') {
                g.fillStyle = op.c;
                roundRect(g, op.r, op.rad);
                g.fill();
              } else if (op.k === 'border') {
                g.strokeStyle = op.c;
                g.lineWidth = op.w;
                roundRect(g, op.r, op.rad);
                g.stroke();
              } else if (op.k === 'img') {
                g.drawImage(op.el, op.r.left, op.r.top, op.r.width, op.r.height);
              } else if (op.k === 'val') {
                g.font = `${op.cs.fontWeight} ${op.cs.fontSize} ${op.cs.fontFamily}`;
                g.fillStyle = op.cs.color;
                g.textBaseline = 'middle';
                g.fillText(op.t, op.r.left + (parseFloat(op.cs.paddingLeft) || 2), op.r.top + op.r.height / 2, op.r.width);
              } else if (op.k === 'text') paintText(g, op);
            } catch (e) {
              skipped++;
            }
            g.restore();
          }
          res({ canvas: c, k, rezim: 'slozeni', vynechano: skipped || undefined });
        } catch (e) {
          rej(e);
        }
      })
    );
  }
  function drawMarker(c, x, y, k) {
    const g = c.getContext('2d'),
      r = 15 * k;
    g.save();
    g.lineCap = 'round';
    for (const [col, w] of [
      ['rgba(0,0,0,0.85)', 4.5 * k],
      ['#ffffff', 2 * k],
    ]) {
      g.strokeStyle = col;
      g.lineWidth = w;
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.moveTo(x - r * 1.7, y);
      g.lineTo(x - r * 0.45, y);
      g.moveTo(x + r * 0.45, y);
      g.lineTo(x + r * 1.7, y);
      g.moveTo(x, y - r * 1.7);
      g.lineTo(x, y - r * 0.45);
      g.moveTo(x, y + r * 0.45);
      g.lineTo(x, y + r * 1.7);
      g.stroke();
    }
    g.fillStyle = '#ff3b30';
    g.beginPath();
    g.arc(x, y, 2.2 * k, 0, TAU);
    g.fill();
    g.restore();
  }

  /* ---------- PNG s metadaty (iTXt „screenshoter“, UTF-8) ---------- */
  const CRC = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(u8, c = 0xffffffff) {
    for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 0xff] ^ (c >>> 8);
    return c;
  }
  const crcEnd = (c) => (c ^ 0xffffffff) >>> 0;
  async function toPNG(canvas, meta) {
    const blob = await new Promise((r, j) =>
      canvas.toBlob((b) => (b ? r(b) : j(new Error('obraz nejde převést na PNG'))), 'image/png')
    );
    const buf = new Uint8Array(await blob.arrayBuffer()),
      enc = new TextEncoder(),
      kw = enc.encode('screenshoter'),
      txt = enc.encode(JSON.stringify(meta)),
      data = new Uint8Array(kw.length + 5 + txt.length);
    data.set(kw, 0); /* + 0 (konec klíče), 0 (bez komprese), 0, '' jazyk + 0, '' překlad + 0 */
    data.set(txt, kw.length + 5);
    const type = enc.encode('iTXt'),
      ch = new Uint8Array(12 + data.length),
      dv = new DataView(ch.buffer);
    dv.setUint32(0, data.length);
    ch.set(type, 4);
    ch.set(data, 8);
    dv.setUint32(8 + data.length, crcEnd(crc32(data, crc32(type))));
    return new Blob([buf.subarray(0, 33), ch, buf.subarray(33)], { type: 'image/png' }); /* hned za IHDR */
  }

  /* ---------- zip (bez komprese; PNG už komprimované je) ---------- */
  async function zipBlob() {
    const files = await listFiles(),
      parts = [],
      central = [],
      enc = new TextEncoder(),
      d = now(),
      dosT = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
      dosD = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    let off = 0;
    for (const f of files) {
      const name = enc.encode(S.id + '/' + f.name),
        u8 = new Uint8Array(await f.blob.arrayBuffer()),
        crc = crcEnd(crc32(u8)),
        h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true);
      h.setUint16(4, 20, true);
      h.setUint16(6, 0x0800, true);
      h.setUint16(8, 0, true);
      h.setUint16(10, dosT, true);
      h.setUint16(12, dosD, true);
      h.setUint32(14, crc, true);
      h.setUint32(18, u8.length, true);
      h.setUint32(22, u8.length, true);
      h.setUint16(26, name.length, true);
      h.setUint16(28, 0, true);
      parts.push(h.buffer, name, u8);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true);
      c.setUint16(4, 20, true);
      c.setUint16(6, 20, true);
      c.setUint16(8, 0x0800, true);
      c.setUint16(10, 0, true);
      c.setUint16(12, dosT, true);
      c.setUint16(14, dosD, true);
      c.setUint32(16, crc, true);
      c.setUint32(20, u8.length, true);
      c.setUint32(24, u8.length, true);
      c.setUint16(28, name.length, true);
      c.setUint32(42, off, true);
      central.push(c.buffer, name);
      off += 30 + name.length + u8.length;
    }
    const cs = central.reduce((s, p) => s + p.byteLength, 0),
      e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true);
    e.setUint16(8, files.length, true);
    e.setUint16(10, files.length, true);
    e.setUint32(12, cs, true);
    e.setUint32(16, off, true);
    return new Blob([...parts, ...central, e.buffer], { type: 'application/zip' });
  }
  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 4000);
  }
  async function packZip() {
    await writeLog();
    const blob = await zipBlob(),
      name = `relace_${S.id}.zip`;
    S.zip = new File([blob], name, { type: 'application/zip' });
    if (S.root) {
      await writeFile(S.root, name, blob);
      toast(`🗜 ${name} → ${S.root.name}/ (${(blob.size / 1e6).toFixed(1)} MB)`);
    } else toast(`🗜 Zip připraven (${(blob.size / 1e6).toFixed(1)} MB) – teď Sdílet nebo Stáhnout.`);
    logEv({ typ: 'zip', soubor: name, bajtu: blob.size });
    return S.zip;
  }
  /* sdílení musí přijít přímo z klepnutí: zip se proto připraví předem (packZip) */
  function shareZip() {
    const f = S.zip;
    if (!f) return Promise.resolve('nic');
    if (navigator.canShare && navigator.canShare({ files: [f] }))
      return navigator.share({ files: [f], title: f.name }).then(
        () => 'sdileni',
        (e) => (e && e.name === 'AbortError' ? 'zruseno' : (download(f, f.name), 'stazeni'))
      );
    download(f, f.name);
    return Promise.resolve('stazeni');
  }

  /* ---------- snímek ---------- */
  function shot(zdroj = 'api') {
    /* čas, pípnutí a název podle chvíle stisku, ne až po uložení předchozího snímku */
    const t = performance.now(),
      d = now(),
      tp = S.on ? tony(TONY.snimek) : null;
    const p = S.busy.then(() => doShot(zdroj, t, tp, d));
    S.busy = p.catch((e) => {
      toast('⚠ Snímek se nepovedl: ' + e.message, 6000);
      logEv({ typ: 'chyba', kde: 'snimek', zprava: String(e) });
    });
    return p;
  }
  /* metadata snímku: totéž jde do JSON vedle snímku i do iTXt uvnitř PNG */
  function metaFor({ stem, poradi, zdroj, d, t, tp, stav, kurzor, pod, cap }) {
    const dev = deviceClass();
    return {
      screenshoter: VERSION,
      soubor: stem + '.png',
      poradi,
      relace: S.id,
      zdroj,
      cas: isoLocal(d),
      cas_utc: d.toISOString(),
      od_startu_s: rel(t),
      pip_od_startu_s: tp ? rel(tp) : null,
      aplikace: {
        kod: S.o.app,
        nazev: S.o.nazev || document.title,
        verze: S.o.verze,
        adresa: location.href.split('#')[0],
        stav,
      },
      zarizeni: Object.assign(
        {
          os: S.os.n,
          os_kod: S.os.k,
          os_verze: S.os.verze,
          model: S.os.model,
          prohlizec: S.os.prohlizec,
          trida: dev.n,
          trida_kod: dev.k,
          dotykovy_body: navigator.maxTouchPoints,
          jazyk: navigator.language,
          ua: navigator.userAgent,
        },
        screens()
      ),
      kurzor: Object.assign(kurzor, { pod }),
      zachyceni: {
        rezim: cap.rezim,
        sirka: cap.canvas.width,
        vyska: cap.canvas.height,
        meritko: +cap.k.toFixed(3),
        vynechano: cap.vynechano,
        poznamka:
          cap.rezim === 'slozeni'
            ? 'obraz složený z obsahu stránky: bez stínů, přechodů barev, SVG a pseudo-prvků'
            : undefined,
      },
    };
  }
  async function doShot(zdroj, t, tp, d) {
    if (!S.on) return null;
    const poradi = ++S.n,
      stem = stemFor(d, poradi),
      kurzor = {
        x: P.x == null ? null : Math.round(P.x),
        y: P.y == null ? null : Math.round(P.y),
        typ: P.typ || undefined,
        pred_ms: P.t ? Math.round(t - P.t) : null,
        zamceny: !!document.pointerLockElement || undefined,
      };
    const pod = await underInfo(P.x, P.y).catch((e) => ({ chyba: String(e) }));
    let stav = null;
    try {
      stav = S.o.stav ? await S.o.stav() : null;
    } catch (e) {
      stav = { chyba: String(e) };
    }
    uiHidden(true);
    let cap;
    try {
      cap = await capture();
    } finally {
      uiHidden(false);
    }
    if (kurzor.x != null && !kurzor.zamceny && S.o.terc !== false) drawMarker(cap.canvas, kurzor.x * cap.k, kurzor.y * cap.k, cap.k);
    const meta = metaFor({ stem, poradi, zdroj, d, t, tp, stav, kurzor, pod, cap });
    const png = await toPNG(cap.canvas, meta),
      kam = await put(stem + '.png', png);
    await put(stem + '.json', new Blob([JSON.stringify(meta, null, 1)], { type: 'application/json' }));
    logEv({
      typ: 'snimek',
      poradi,
      soubor: meta.soubor,
      zdroj,
      pip_od_startu_s: meta.pip_od_startu_s,
      kurzor: [kurzor.x, kurzor.y],
      rezim: cap.rezim,
      kam,
    });
    toast(`📷 ${pad(poradi, 3)} · ${meta.soubor} → ${where()}`);
    if (S.o.poSnimku) S.o.poSnimku(meta);
    return meta;
  }

  /* ---------- rozhraní (ve stínovém DOM, aby se nebilo se styly aplikace) ---------- */
  let ui = null;
  const CSS = `
:host{all:initial}
.b{position:fixed;width:44px;height:44px;border-radius:50%;border:1px solid rgba(255,255,255,.5);background:rgba(20,24,34,.55);
 color:#fff;font:20px/42px system-ui,sans-serif;text-align:center;cursor:pointer;z-index:2147483646;touch-action:none;user-select:none;
 -webkit-user-select:none;box-shadow:0 1px 6px rgba(0,0,0,.4)}
.b:active{background:rgba(255,59,48,.75)}
.t{position:fixed;left:8px;bottom:8px;max-width:min(80vw,760px);font:12px/1.35 system-ui,sans-serif;color:#fff;background:rgba(0,0,0,.62);
 padding:4px 8px;border-radius:6px;z-index:2147483647;pointer-events:none;opacity:0;transition:opacity .25s;word-break:break-all}
.t.on{opacity:1}
.p{position:fixed;left:8px;bottom:40px;width:min(92vw,380px);font:13px/1.4 system-ui,sans-serif;color:#eef;background:rgba(14,18,28,.94);
 border:1px solid rgba(255,255,255,.18);border-radius:10px;padding:10px 12px;z-index:2147483647;box-shadow:0 4px 18px rgba(0,0,0,.5)}
.p h3{margin:0 0 6px;font-size:14px}.p p{margin:4px 0 8px;color:#cdd}.p .r{display:flex;align-items:center;gap:8px;margin:5px 0}
.p button{font:13px system-ui,sans-serif;padding:5px 10px;border-radius:6px;border:1px solid rgba(255,255,255,.3);background:#2a3550;color:#fff;cursor:pointer}
.p button.g{background:#2f7d4f}.p .s{font-size:12px;color:#9fd29f}.p .x{font-size:12px;color:#f3b0a0}.p .m{color:#99a;font-size:11.5px}
`;
  function buildUI() {
    if (ui) return ui;
    const host = document.createElement('div');
    host.id = UI_ID;
    const sh = host.attachShadow({ mode: 'open' });
    sh.innerHTML = `<style>${CSS}</style><div class="b" title="Snímek (nebo samotný pravý Ctrl). Podržet = nabídka">📷</div><div class="t"></div>`;
    document.documentElement.appendChild(host);
    ui = { host, sh, btn: sh.querySelector('.b'), toast: sh.querySelector('.t'), panel: null };
    placeBtn();
    wireBtn();
    if (S.o.tlacitko === false || (S.o.tlacitko === 'dotyk' && !touchy())) ui.btn.style.display = 'none';
    return ui;
  }
  function placeBtn() {
    let p = null;
    try {
      p = JSON.parse(localStorage.getItem('screenshoter-tlacitko'));
    } catch (e) {}
    const b = ui.btn;
    const x = p ? p[0] : innerWidth - 56,
      y = p ? p[1] : Math.round(innerHeight * 0.42);
    b.style.left = Math.max(4, Math.min(innerWidth - 48, x)) + 'px';
    b.style.top = Math.max(4, Math.min(innerHeight - 48, y)) + 'px';
  }
  function wireBtn() {
    const b = ui.btn;
    let st = null,
      lp = 0;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      b.setPointerCapture(e.pointerId);
      st = { x: e.clientX, y: e.clientY, l: parseFloat(b.style.left), t: parseFloat(b.style.top), drag: false };
      lp = setTimeout(() => {
        if (st && !st.drag) {
          st = null;
          togglePanel();
        }
      }, 600);
    });
    b.addEventListener('pointermove', (e) => {
      if (!st) return;
      const dx = e.clientX - st.x,
        dy = e.clientY - st.y;
      if (!st.drag && Math.hypot(dx, dy) > 8) {
        st.drag = true;
        clearTimeout(lp);
      }
      if (st.drag) {
        b.style.left = st.l + dx + 'px';
        b.style.top = st.t + dy + 'px';
      }
    });
    b.addEventListener('pointerup', (e) => {
      clearTimeout(lp);
      if (!st) return;
      if (st.drag) {
        try {
          localStorage.setItem('screenshoter-tlacitko', JSON.stringify([parseFloat(b.style.left), parseFloat(b.style.top)]));
        } catch (er) {}
      } else if (S.on) shot('tlacitko');
      else togglePanel(true);
      st = null;
    });
    b.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      togglePanel();
    });
    for (const ev of ['click', 'mousedown', 'touchstart', 'wheel']) b.addEventListener(ev, (e) => e.stopPropagation(), { passive: false });
  }
  let tTimer = 0;
  function toast(msg, ms = 3500) {
    if (!ui) return;
    ui.toast.textContent = msg;
    ui.toast.classList.add('on');
    clearTimeout(tTimer);
    tTimer = setTimeout(() => ui.toast.classList.remove('on'), ms);
  }
  function uiHidden(h) {
    if (ui) ui.host.style.visibility = h ? 'hidden' : '';
  }
  function togglePanel(force) {
    buildUI();
    if (ui.panel && force !== true) {
      ui.panel.remove();
      ui.panel = null;
      return;
    }
    if (ui.panel) ui.panel.remove();
    const p = document.createElement('div');
    p.className = 'p';
    ui.sh.appendChild(p);
    ui.panel = p;
    renderPanel();
  }
  function renderPanel() {
    const p = ui && ui.panel;
    if (!p) return;
    const dirOK = !!root.showDirectoryPicker,
      tabOK = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) && !touchy(),
      scrOK = !!root.getScreenDetails && !touchy(),
      key = KEY() === 'AltRight' ? 'samotný pravý Option' : 'samotný pravý Ctrl';
    const row = (txt, btn, act, stat, ok) =>
      `<div class="r">${btn ? `<button data-a="${act}">${btn}</button>` : ''}<span class="${ok ? 's' : 'x'}">${stat || ''}</span> ${txt}</div>`;
    p.innerHTML = `<h3>📷 Screenshoter ${VERSION}${S.on ? ` · relace ${S.id} · ${S.n} snímků` : S.konec ? ` · relace ${S.id} ukončena · ${S.n} snímků` : ''}</h3>
<p>Snímek: <b>${touchy() ? 'tlačítko 📷' : key}</b>${touchy() ? '' : ' nebo tlačítko 📷'}. Každý snímek pípne – nech zvuk zapnutý, pípnutí v hlasovce spáruje snímky s komentářem.</p>
${dirOK ? row('složka', S.dir ? '' : S.savedName ? `Povolit ${S.savedName}/AppScrnShts` : 'Vybrat složku', 'dir', S.dir ? '✓ ' + where() : 'zatím paměť prohlížeče', !!S.dir) : `<p class="m">Tenhle prohlížeč neumí zapisovat do složky: snímky zůstanou v paměti prohlížeče, na konci Zabalit relaci a Sdílet.</p>`}
${tabOK ? row('přesný obraz karty (nepovinné)', S.stream ? '' : 'Povolit', 'tab', S.stream ? '✓ zapnuto' : 'vypnuto: obraz se skládá', !!S.stream) : ''}
${scrOK ? row('monitory (nepovinné)', S.scr ? '' : 'Zjistit', 'scr', S.scr ? `✓ ${S.scr.screens.length}` : '', !!S.scr) : ''}
<div class="r">${S.on ? '<button data-a="snimek">📷 Snímek</button>' : ''}${S.on || S.konec ? `<button data-a="zip">🗜 Zabalit relaci</button>${S.zip ? '<button class="g" data-a="share">📤 Sdílet / stáhnout zip</button>' : ''}` : ''}${S.on ? '' : `<button class="${S.konec ? '' : 'g'}" data-a="start">▶ ${S.konec ? 'Nová relace' : 'Začít nahrávat'}</button>`}</div>
<div class="r">${S.on ? '<button data-a="stop">⏹ Ukončit relaci</button>' : ''}<button data-a="pip">${S.pip ? '🔊 Pípání zapnuto' : '🔇 Pípání vypnuto'}</button><button data-a="close">Zavřít</button><button data-a="off" title="Ukončí relaci a schová 📷; soubory zůstanou">⏻ Vypnout</button></div>
<p class="m">Tlačítko 📷 jde přetáhnout; podržením otevřeš tuto nabídku.</p>`;
    p.onclick = async (e) => {
      const a = e.target.dataset && e.target.dataset.a;
      if (!a) return;
      try {
        if (a === 'dir') {
          if (S.savedName && (await savedFolder(true))) {
            /* povoleno */
          } else await pickFolder();
          toast('📁 Ukládám do ' + where());
        } else if (a === 'tab') await enableTabCapture();
        else if (a === 'scr') await enableScreens();
        else if (a === 'start') {
          await begin();
          togglePanel();
          return;
        } else if (a === 'snimek') {
          togglePanel();
          setTimeout(() => shot('nabidka'), 80);
          return;
        } else if (a === 'zip') await packZip();
        else if (a === 'share') {
          const kam = await shareZip();
          toast(kam === 'sdileni' ? '📤 Zip odeslán ke sdílení.' : kam === 'stazeni' ? '⬇ Zip se stahuje.' : '');
        } else if (a === 'stop') await stop();
        else if (a === 'pip') S.pip = !S.pip;
        else if (a === 'close') return togglePanel();
        else if (a === 'off') return vypni();
      } catch (er) {
        if (er && er.name === 'AbortError') toast('Zrušeno.');
        else toast('⚠ ' + (er && er.message), 6000);
      }
      renderPanel();
    };
  }

  /* ---------- vlastní prostředky: co start() zapne, to vypni() uklidí ---------- */
  const owned = [];
  function on(target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    owned.push(() => target.removeEventListener(type, fn, opts));
  }
  function disposeAll() {
    while (owned.length) owned.pop()();
  }

  /* ---------- start a konec ---------- */
  function relaceId(d) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}_${S.o.app || 'APP'}`;
  }
  let wired = false;
  function wire() {
    if (wired) return;
    wired = true;
    on(root, 'pointermove', onPointer, { capture: true, passive: true });
    on(root, 'pointerdown', onPointer, { capture: true, passive: true });
    on(root, 'keydown', onKeyDown, true);
    on(root, 'keyup', onKeyUp, true);
    on(root, 'blur', () => (armed = 0));
    on(root, 'wheel', () => (armed = 0), { capture: true, passive: true }); /* Ctrl+kolečko = zoom, ne snímek */
    on(root, 'resize', () => ui && placeBtn());
    on(root, 'pagehide', () => S.on && logEv({ typ: 'zavreni-stranky' }, true) && writeLog());
  }
  /* start(): připraví vše a ukáže úvodní panel; nahrávat se začne tlačítkem Začít (to odemkne i zvuk)
     nebo hned, když je opts.hned === true (zkoušky, aplikace s vlastním tlačítkem) */
  async function start(opts = {}) {
    S.o = Object.assign({}, S.o, opts);
    S.os = osInfo();
    osDetail(S.os);
    if (!S.id) {
      S.id = relaceId(now());
      S.t0 = performance.now(); /* všechny časy relace (i pípnutí) se počítají od této chvíle */
    }
    wire();
    if (S.o.ui !== false) buildUI();
    const saved = await savedFolder(false).catch(() => null);
    if (saved && saved.ceka) S.savedName = saved.name;
    if (S.o.hned) begin();
    else if (S.o.ui !== false) togglePanel(true);
    return api;
  }
  async function novaRelace() {
    const byla = S.id;
    let id = relaceId(now()),
      k = 1;
    while (id === byla || (S.byla || []).includes(id)) id = relaceId(now()) + '-' + ++k; /* znovu v téže minutě */
    S.byla = (S.byla || []).concat(byla);
    Object.assign(S, { id, t0: performance.now(), n: 0, log: [], zip: null, konec: false, vecSekundy: { s: '', k: 0 } });
    if (S.root) {
      try {
        S.dir = await S.root.getDirectoryHandle(id, { create: true });
      } catch (e) {
        S.dir = null; /* oprávnění ke složce zmizelo: do paměti prohlížeče */
      }
    }
  }
  let zacina = false;
  async function begin() {
    if (S.on || zacina) return;
    zacina = true;
    try {
      if (S.konec) await novaRelace();
    } finally {
      zacina = false;
    }
    S.on = true;
    const tp = tony(TONY.start);
    logEv({
      typ: 'start',
      screenshoter: VERSION,
      aplikace: { kod: S.o.app, nazev: S.o.nazev || document.title, verze: S.o.verze, adresa: location.href.split('#')[0] },
      zarizeni: Object.assign({ os: S.os.n, prohlizec: S.os.prohlizec, trida: deviceClass().n, ua: navigator.userAgent }, screens()),
      klavesa: KEY(),
      pip_od_startu_s: tp ? rel(tp) : null,
      tony_hz: { snimek: [1800, 2600], start: [1200, 1200, 2600], konec: [2600, 1200] },
      ulozeni: S.dir ? 'slozka' : 'pamet',
    });
    toast(`▶ Nahrávání běží: ${KEY() === 'AltRight' ? 'pravý Option' : 'pravý Ctrl'} nebo 📷 = snímek · ukládám do ${where()}`, 6000);
  }
  async function stop() {
    if (!S.on) return;
    const tp = tony(TONY.konec);
    logEv({ typ: 'konec', snimku: S.n, pip_od_startu_s: tp ? rel(tp) : null });
    await S.busy;
    await writeLog();
    S.on = false;
    S.konec = true;
    if (S.stream) S.stream.getTracks().forEach((t) => t.stop());
    S.stream = null; /* track.stop() událost „ended“ nevyvolá */
    toast(`⏹ Relace ${S.id} ukončena (${S.n} snímků). Teď klepni na 📷 → 🗜 Zabalit relaci.`, 8000);
  }

  /* vypni(): ukončí relaci (běží-li), odpojí posluchače, odstraní tlačítko a panel, zastaví záznam karty a zvuk.
     Soubory relace zůstanou (složka nebo paměť prohlížeče); další start() je v panelu nabídne k zabalení. */
  async function vypni() {
    if (S.on) await stop();
    await S.busy;
    disposeAll();
    wired = false;
    armed = 0;
    if (S.stream) S.stream.getTracks().forEach((t) => t.stop());
    S.stream = null;
    if (S.ac) {
      const a = S.ac;
      S.ac = null;
      setTimeout(() => a.close().catch(() => {}), 400); /* dohrát tón konce relace */
    }
    clearTimeout(tTimer);
    if (ui) ui.host.remove();
    ui = null;
    if (S.o.poVypnuti) S.o.poVypnuti();
  }

  const api = {
    VERSION,
    start,
    vypni,
    begin,
    stop,
    shot,
    hotovo: () => S.busy /* počká, až se uloží všechny rozpracované snímky */,
    log: (typ, data) => (S.on ? logEv(Object.assign({ typ }, data)) : null),
    toast,
    packZip,
    shareZip,
    zip: zipBlob,
    files: listFiles,
    useFolder,
    pickFolder,
    enableTabCapture,
    enableScreens,
    panel: togglePanel,
    state: () => ({
      zapnuto: wired /* tlačítko a klávesa jsou aktivní (popisek položky menu „Zapnout / Vypnout“) */,
      on: S.on,
      id: S.id,
      n: S.n,
      ulozeni: S.dir ? 'slozka' : 'pamet',
      kam: S.on ? where() : null,
      karta: !!S.stream,
      klavesa: KEY(),
      os: S.os,
    }),
    _test: { S, P, describe, composite, toPNG, uiHidden, crc32: (u8) => crcEnd(crc32(u8)) },
  };
  root.Screenshoter = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
