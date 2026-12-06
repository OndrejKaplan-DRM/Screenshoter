/*
 * Screenshoter 0.3.0 – snímky obrazovky s metadaty a zvukovou značkou pro komentované testování webových aplikací.
 * Repo: https://github.com/OndrejKaplan-DRM/Screenshoter
 *
 * Jeden soubor bez knihoven, funguje i ze souboru na disku. Vložíš ho jako obyčejný <script> nebo import a z menu aplikace:
 *
 *   Screenshoter.start({
 *     app: 'S200', nazev: 'Sluneční soustava 200', verze: '2.6',
 *     slozka: 'Screenshots', kotva: ['index.html'],  // podsložka ve složce aplikace (té s index.html)
 *     stav: () => ({ ... }),                          // co aplikace právě ukazuje
 *     pod: async (x, y, el) => ({ ... }),             // co je pod kurzorem z pohledu aplikace
 *     vykresli: () => renderer.render(...),           // synchronní překreslení WebGL těsně před zachycením
 *     poloha: [-56, -140], skryt: () => kino,         // ikona 📷: kde je a kdy se schová
 *     poVypnuti: () => obnovMenu(),
 *   });
 *   Screenshoter.vypni();
 *
 * Snímek: samotný pravý Ctrl (na Macu pravý Option) nebo ikona 📷. Dvojí ťuknutí = série (klíčový snímek + 3s klip).
 * Každý snímek cvakne závěrkou s cinknutím 2→5 kHz (značka pro spárování s hlasovkou) a okraj okna problikne.
 * Ukládá se WebP (metadata v bloku XMP) do <složka aplikace>/Screenshots/<relace>/ a vše do relace.jsonl;
 * bez složky do paměti prohlížeče a na konci do zipu.
 */
(function (root) {
  'use strict';
  const VERSION = '0.3.0';
  const DB = 'screenshoter',
    ST = 'soubory',
    NS = 'nastaveni',
    UI_ID = 'screenshoter-ui',
    SVGNS = 'http://www.w3.org/2000/svg',
    XHTML = 'http://www.w3.org/1999/xhtml';
  /* výchozí volby start() – jediné místo, kde jsou (meze a důvody v DECISIONS.md) */
  const VYCHOZI = {
    app: 'APP',
    nazev: '',
    verze: '',
    slozka: 'Screenshots' /* podsložka ve složce aplikace */,
    kotva: ['index.html'] /* podle čeho se pozná složka aplikace */,
    napovedaSlozky: '' /* vlastní text výzvy k výběru složky */,
    vybratSlozku: true /* start() smí otevřít výběr složky nebo dotaz na povolení (false = zapnutí bez kliknutí) */,
    format: 'webp' /* 'webp' | 'png' */,
    kvalita: 0.9,
    klavesa: null /* výchozí pravý Ctrl, na Macu pravý Option */,
    dvojklik_ms: 350 /* dvě ťuknutí do této doby = série */,
    serie_s: 3,
    serie_fps: 15,
    serie_bps: 1.5e6,
    hlasitost: 0.5,
    karta: false /* přesný obraz karty (dialog a lišta Chromu) jen jako volba */,
    tlacitko: true /* true | false | 'dotyk' */,
    poloha: null /* [x, y] v CSS px; záporné = od pravého / dolního okraje */,
    skryt: null /* () => true, když se má ikona schovat */,
    terc: true,
    ui: true,
    hned: true /* start() rovnou nahrává; false = nejdřív panel */,
    stav: null,
    pod: null,
    vykresli: null,
    zachyt: null,
    zarizeni: null,
    poSnimku: null,
    poVypnuti: null,
  };
  /* zvuková značka každého snímku: lineární chirp (zpracuj_relaci.py ho hledá korelací se vzorem) */
  const ZNACKA = { typ: 'chirp', f0: 2000, f1: 5000, ms: 30 };
  const TONY = {
    start: [
      [1200, 0.08, 0],
      [1200, 0.08, 0.12],
      [2600, 0.15, 0.24],
    ],
    konec: [
      [2600, 0.08, 0],
      [1200, 0.15, 0.12],
    ],
    serie: [[1000, 0.06, 0]],
  };

  const S = {
    on: false,
    konec: false,
    o: Object.assign({}, VYCHOZI),
    n: 0,
    id: null,
    t0: 0,
    log: [],
    dir: null /* složka relace */,
    root: null /* Screenshots/ */,
    appName: '',
    stream: null,
    video: null,
    vecSekundy: { s: '', k: 0 },
    os: null,
    pip: true,
    zip: null,
    busy: Promise.resolve(),
    serieP: null,
    serie: null,
    chyby: [],
    chybCelkem: 0,
    okno: '',
  };
  const P = { x: null, y: null, t: 0, typ: null };
  const TAU = 2 * Math.PI;

  const pad = (n, k = 2) => String(n).padStart(k, '0');
  const now = () => (S.o._now ? S.o._now() : new Date());
  const rel = (t) => +((t - S.t0) / 1000).toFixed(3);
  const sek = (ms) => (ms / 1000).toFixed(1).replace('.', ',') + ' s';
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
    return {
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
  }
  /* okno se během relace mění (celá obrazovka, lišta, otočení): do záznamu snímku jen při změně */
  const oknoKlic = () => [innerWidth, innerHeight, devicePixelRatio, !!document.fullscreenElement].join(',');

  /* ---------- kurzor a spoušť ---------- */
  const ours = (e) => {
    const h = document.getElementById(UI_ID);
    return h && e.composedPath && e.composedPath().includes(h);
  };
  function onPointer(e) {
    if (e.type === 'pointerdown') armed = 0; /* Ctrl+klik není snímek; pohyb myši ho neruší */
    if (ours(e)) return; /* tlačítko 📷 polohu kurzoru nepřepisuje */
    P.x = e.clientX;
    P.y = e.clientY;
    P.t = performance.now();
    P.typ = e.pointerType;
  }
  let armed = 0,
    posledniTuk = 0,
    posledniSnimek = null;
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
      tuk('klavesa');
    }
  }
  /* jedno ťuknutí = snímek hned (nečeká se, jestli přijde druhé); druhé do dvojklik_ms = z prvního klíčový snímek série */
  function tuk(zdroj) {
    const t = performance.now();
    if (posledniSnimek && t - posledniTuk < S.o.dvojklik_ms && !S.serie) {
      const prvni = posledniSnimek;
      posledniSnimek = null;
      posledniTuk = 0;
      return serie(prvni);
    }
    posledniTuk = t;
    posledniSnimek = shot(zdroj);
    return posledniSnimek;
  }

  /* ---------- zvuk ---------- */
  let sumBuf = null;
  function ac() {
    if (!S.ac) {
      const C = root.AudioContext || root.webkitAudioContext;
      if (!C) return null;
      S.ac = new C();
    }
    if (S.ac.state === 'suspended') S.ac.resume().catch(() => {});
    return S.ac;
  }
  function tony(seznam, hlas = S.o.hlasitost) {
    if (!S.pip) return null;
    const a = ac();
    if (!a) return null;
    const t0 = a.currentTime + 0.02;
    for (const [f, d, off] of seznam) {
      const o = a.createOscillator(),
        g = a.createGain();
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
  /* cvak závěrky: dvě klapky šumu v pásmu 1–4 kHz 25 ms od sebe + cinknutí (chirp 2→5 kHz, 30 ms) = značka.
     Vrací performance.now() začátku značky. */
  function cvak() {
    if (!S.pip) return null;
    const a = ac();
    if (!a) return null;
    const t0 = a.currentTime + 0.02,
      h = S.o.hlasitost,
      d = ZNACKA.ms / 1000;
    if (!sumBuf || sumBuf.sampleRate !== a.sampleRate) {
      sumBuf = a.createBuffer(1, Math.round(a.sampleRate * 0.04), a.sampleRate);
      const x = sumBuf.getChannelData(0);
      for (let i = 0; i < x.length; i++) x[i] = Math.random() * 2 - 1;
    }
    for (const [off, g] of [
      [0, 1],
      [0.025, 0.7],
    ]) {
      const s = a.createBufferSource(),
        f = a.createBiquadFilter(),
        v = a.createGain();
      s.buffer = sumBuf;
      f.type = 'bandpass';
      f.frequency.value = 2000;
      f.Q.value = 0.67; /* ~1–4 kHz */
      v.gain.setValueAtTime(h * g, t0 + off);
      v.gain.exponentialRampToValueAtTime(0.001, t0 + off + 0.02);
      s.connect(f).connect(v).connect(a.destination);
      s.start(t0 + off);
      s.stop(t0 + off + 0.04);
    }
    const o = a.createOscillator(),
      v = a.createGain();
    o.frequency.setValueAtTime(ZNACKA.f0, t0);
    o.frequency.linearRampToValueAtTime(ZNACKA.f1, t0 + d);
    v.gain.setValueAtTime(0, t0);
    v.gain.linearRampToValueAtTime(h * 0.7, t0 + 0.003);
    v.gain.setValueAtTime(h * 0.7, t0 + d - 0.003);
    v.gain.linearRampToValueAtTime(0, t0 + d);
    o.connect(v).connect(a.destination);
    o.start(t0);
    o.stop(t0 + d + 0.01);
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
  const klicSlozky = () => 'slozka:' + (S.o.app || 'APP');
  async function najdiKotvu(h) {
    for (const k of S.o.kotva || []) {
      try {
        await h.getFileHandle(k);
        return k;
      } catch (e) {}
    }
    return null;
  }
  /* h = složka aplikace (v ní se najde nebo vytvoří Screenshots/), nebo rovnou Screenshots/ */
  async function useFolder(h, oznam = true) {
    let shots, info;
    if (h.name === S.o.slozka) {
      shots = h;
      S.appName = '';
      info = `${h.name}/ (vybraná přímo)`;
    } else {
      S.appName = h.name;
      const kotva = await najdiKotvu(h),
        nazev = h.name ? h.name + '/' : 'vybrané složce';
      let nova = false,
        relaci = 0;
      try {
        shots = await h.getDirectoryHandle(S.o.slozka);
        for await (const [, x] of shots.entries()) if (x.kind === 'directory') relaci++;
      } catch (e) {
        shots = await h.getDirectoryHandle(S.o.slozka, { create: true });
        nova = true;
      }
      info = nova ? `${S.o.slozka}/ vytvořena v ${nazev}` : `${S.o.slozka}/ nalezena v ${nazev} (${relaci} relací)`;
      if (!kotva && (S.o.kotva || []).length) info += ` · pozor: v ${nazev} není ${S.o.kotva.join(' ani ')}`;
    }
    S.root = shots;
    S.dir = await shots.getDirectoryHandle(S.id, { create: true });
    S.savedName = null;
    try {
      await tx(NS, 'readwrite', (s) => s.put(h, klicSlozky()));
    } catch (e) {
      /* OPFS handle se uložit nemusí – nevadí */
    }
    /* co se zatím uložilo do paměti prohlížeče, přesunout do složky */
    for (const k of await memKeys()) {
      const blob = await tx(ST, 'readonly', (s) => s.get(k));
      await writeFile(S.dir, k.slice(S.id.length + 1), blob);
      await tx(ST, 'readwrite', (s) => s.delete(k));
    }
    logEv({ typ: 'slozka', info }, true);
    logDirty = true; /* přesunutá kopie záznamu z paměti může být starší než ta v paměti JS */
    await flushLog();
    S.info = info;
    if (oznam && S.on) konzole(`[scr] ${info} → ${where()}`, 6000); /* při startu ji vypíše řádek ▶ */
    renderPanel();
    return where();
  }
  const vybrat = () =>
    root.showDirectoryPicker({ id: ('scr-' + (S.o.app || 'APP')).replace(/[^\w-]/g, '').slice(0, 32), mode: 'readwrite', startIn: 'documents' });
  async function pickFolder() {
    return useFolder(await vybrat());
  }
  /* při zapnutí: uložená složka (nanejvýš jedno povolení) nebo výběr složky aplikace; volá se z téhož kliknutí jako start() */
  async function pripravSlozku() {
    if (!root.showDirectoryPicker) return null; /* telefon, Safari, Firefox: paměť prohlížeče a zip */
    let h = null;
    try {
      h = await tx(NS, 'readonly', (s) => s.get(klicSlozky()));
    } catch (e) {}
    const gesto = S.o.vybratSlozku !== false && (!navigator.userActivation || navigator.userActivation.isActive);
    try {
      if (h && h.queryPermission) {
        let p = await h.queryPermission({ mode: 'readwrite' });
        if (p !== 'granted' && gesto) p = await h.requestPermission({ mode: 'readwrite' });
        if (p === 'granted') return await useFolder(h);
        S.savedName = h.name;
        konzole(`[scr] ${h.name}/ zatím nepovolená – ukládám do paměti prohlížeče (podrž 📷 → složka)`, 8000);
        return null;
      }
      if (!gesto) {
        konzole('[scr] ukládám do paměti prohlížeče – složku vybereš podržením 📷', 8000);
        return null;
      }
      konzole(S.o.napovedaSlozky || `[scr] vyber složku aplikace (tu s ${(S.o.kotva || [])[0] || 'index.html'}); ${S.o.slozka}/ si v ní najdu nebo vytvořím`, 10000);
      return await useFolder(await vybrat());
    } catch (e) {
      if (h) S.savedName = h.name;
      konzole(e && e.name === 'AbortError' ? '[scr] bez složky – ukládám do paměti prohlížeče' : `[scr] složka: ${e && e.message} – ukládám do paměti prohlížeče`, 8000);
      logEv({ typ: 'chyba', kde: 'slozka', zprava: String(e) }, true);
      return null;
    }
  }
  async function povolSlozku() {
    let h = null;
    try {
      h = await tx(NS, 'readonly', (s) => s.get(klicSlozky()));
    } catch (e) {}
    if (h && h.requestPermission && (await h.requestPermission({ mode: 'readwrite' })) === 'granted') return useFolder(h);
    return pickFolder();
  }
  const where = () => (S.dir ? `${S.appName ? S.appName + '/' : ''}${S.root.name}/${S.id}/` : 'paměť prohlížeče');

  /* ---------- záznam relace (relace.jsonl): zápisy jeden po druhém, nejvýš jednou za 1,5 s ---------- */
  let logTimer = 0,
    logDirty = false,
    logChain = Promise.resolve();
  function logEv(ev, quiet) {
    const rec = Object.assign({ t: rel(performance.now()), cas: isoLocal(now()) }, ev);
    S.log.push(rec);
    if (!quiet) writeLog();
    return rec;
  }
  function writeLog() {
    logDirty = true;
    clearTimeout(logTimer);
    logTimer = setTimeout(flushLog, 1500);
  }
  function flushLog() {
    clearTimeout(logTimer);
    logChain = logChain.then(async () => {
      if (!logDirty || !S.id) return;
      logDirty = false;
      const blob = new Blob([S.log.map((r) => JSON.stringify(r)).join('\n') + '\n'], { type: 'application/x-ndjson' });
      try {
        await put('relace.jsonl', blob);
      } catch (e) {
        logDirty = true;
      }
    });
    return logChain;
  }

  /* ---------- chyby stránky a výkon (od minulého snímku) ---------- */
  function pridejChybu(kde, zprava) {
    S.chybCelkem++;
    if (S.chyby.length < 20) S.chyby.push({ kde, zprava: String(zprava).slice(0, 300), t: rel(performance.now()) });
  }
  function vezmiChyby() {
    if (!S.chybCelkem) return undefined;
    const o = { pocet: S.chybCelkem, posledni: S.chyby.slice(-10) };
    S.chyby = [];
    S.chybCelkem = 0;
    return o;
  }
  function chytejChyby() {
    const orig = console.error;
    const zach = function (...a) {
      pridejChybu('console', a.map((x) => (x instanceof Error ? x.message : typeof x === 'object' ? safeJson(x) : String(x))).join(' '));
      return orig.apply(this, a);
    };
    console.error = zach;
    owned.push(() => {
      if (console.error === zach) console.error = orig;
    });
    on(root, 'error', (e) => pridejChybu('error', (e.message || String(e.error || 'chyba')) + (e.filename ? ` @${e.filename.split('/').pop()}:${e.lineno}` : '')));
    on(root, 'unhandledrejection', (e) => pridejChybu('promise', (e.reason && e.reason.message) || String(e.reason)));
  }
  const safeJson = (x) => {
    try {
      return JSON.stringify(x).slice(0, 200);
    } catch (e) {
      return String(x);
    }
  };
  const F = { t: [], id: 0 };
  function merSnimky() {
    if (F.id) return;
    const krok = (ts) => {
      F.t.push(ts);
      if (F.t.length > 121) F.t.shift();
      F.id = requestAnimationFrame(krok);
    };
    F.id = requestAnimationFrame(krok);
  }
  function nemer() {
    cancelAnimationFrame(F.id);
    F.id = 0;
    F.t = [];
  }
  function vykonNyni() {
    const t = F.t,
      m = performance.memory,
      o = { pamet_mb: m ? Math.round(m.usedJSHeapSize / 1e6) : undefined };
    if (t.length > 2) {
      const dt = [];
      for (let i = 1; i < t.length; i++) dt.push(t[i] - t[i - 1]);
      dt.sort((a, b) => a - b);
      o.fps = t.filter((x) => x > t[t.length - 1] - 1000).length;
      o.snimek_ms_p95 = Math.round(dt[Math.floor(dt.length * 0.95)] * 10) / 10;
    }
    return o;
  }

  /* ---------- název souboru ---------- */
  function stemFor(d, poradi) {
    const s = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
    if (S.vecSekundy.s === s) S.vecSekundy.k++;
    else S.vecSekundy = { s, k: 0 };
    const suf = String.fromCharCode(97 + Math.min(25, S.vecSekundy.k));
    return `ScrnSht-${s}${suf}_${pad(poradi, 3)}_${S.o.app || 'APP'}_${S.os.k}-${deviceClass().k}`;
  }

  /* ---------- popis prvku pod kurzorem ---------- */
  function describe(el) {
    if (!el || el.nodeType !== 1) return null;
    const tag = el.tagName.toLowerCase(),
      cls = el.classList.length ? '.' + [...el.classList].slice(0, 3).join('.') : '',
      path = [];
    for (let e = el; e && e !== document.body && path.length < 6; e = e.parentElement) if (e.id) path.unshift('#' + e.id);
    const lab = el.closest('[data-co],[aria-label],[title]');
    let txt = '';
    if (!/^(canvas|svg|img|video|body|html|main)$/.test(tag)) txt = (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 100);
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
    const el = document.elementFromPoint(x, y);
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

  /* ---------- zachycení obrazu: v nejbližším snímku prohlížeče po stisku ---------- */
  async function capture() {
    if (S.o.zachyt) {
      const c = await S.o.zachyt();
      if (c) return { canvas: c, k: c.width / innerWidth, rezim: 'aplikace', t: performance.now() };
    }
    const tr = S.stream && S.stream.getVideoTracks()[0];
    if (tr && tr.readyState === 'live') {
      try {
        return await grabStream();
      } catch (e) {
        logEv({ typ: 'chyba', kde: 'karta', zprava: String(e) }, true);
      }
    }
    if (!S.o._bezSvg) {
      try {
        return await svgCapture();
      } catch (e) {
        logEv({ typ: 'chyba', kde: 'svg', zprava: String(e) }, true);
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
  let skryto = 0;
  async function grabStream() {
    const v = S.video,
      od = performance.now();
    uiHidden(+1);
    try {
      await raf();
      await raf();
      /* záznam má zpoždění: počkat na obraz pořízený až po skrytí ikony a hlášky (nejvýš ~0,6 s) */
      for (let i = 0; i < 8; i++) {
        const md = await frameOf(v, 200);
        if (md && md.captureTime && md.captureTime > od + 120) break;
        if ((!md || !md.captureTime) && i >= 3 && performance.now() - od > 300) break;
      }
      const c = document.createElement('canvas');
      c.width = v.videoWidth;
      c.height = v.videoHeight;
      c.getContext('2d').drawImage(v, 0, 0);
      return { canvas: c, k: c.width / innerWidth, rezim: 'karta', t: performance.now() };
    } finally {
      uiHidden(-1);
    }
  }
  const raf = () => new Promise((r) => requestAnimationFrame(() => r()));
  async function enableTabCapture() {
    const md = navigator.mediaDevices;
    if (!md || !md.getDisplayMedia) throw new Error('prohlížeč neumí zachytit kartu');
    /* bez width/height: pevné rozměry vedly k zmenšení a černým okrajům, když lišta sdílení zúžila okno (Z3) */
    const st = await md.getDisplayMedia({
      video: { displaySurface: 'browser', cursor: 'never', frameRate: 30 },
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
      konzole('[scr] záznam karty skončil – obraz se dál vykresluje ze stránky');
      logEv({ typ: 'karta', stav: 'konec' });
    });
    logEv({ typ: 'karta', stav: 'zapnuto', rozliseni: [v.videoWidth, v.videoHeight] });
    return [v.videoWidth, v.videoHeight];
  }

  /* Věrný obraz stránky bez dialogů: plátna (i WebGL, ve stejném snímku po vykreslení aplikace) se kreslí přímo,
     DOM přes SVG <foreignObject> s vloženými vypočtenými styly, pseudo-prvky, hodnotami polí a obrázky jako data URL.
     Nevykreslí se: backdrop-filter, obsah iframe, obrázky z cizích adres (počítá se do „vynechano“). */
  function svgCapture() {
    return new Promise((res, rej) =>
      requestAnimationFrame(() => {
        try {
          if (S.o.vykresli) S.o.vykresli();
          const k = devicePixelRatio || 1,
            W = innerWidth,
            H = innerHeight,
            c = document.createElement('canvas');
          c.width = Math.round(W * k);
          c.height = Math.round(H * k);
          const g = c.getContext('2d');
          g.scale(k, k);
          pozadi(g, W, H);
          platna(g);
          const dom = domSvg(W, H, k),
            t = performance.now(); /* tady je stav stránky zachycený; dál už se jen dekóduje */
          svgObraz(dom.svg).then(
            (img) => {
              try {
                g.setTransform(1, 0, 0, 1, 0, 0);
                g.drawImage(img, 0, 0, c.width, c.height);
                g.getImageData(0, 0, 1, 1); /* znečištěné plátno (Safari) → výjimka → záložní složení */
                res({ canvas: c, k, rezim: 'svg', t, vynechano: dom.vynechano || undefined });
              } catch (e) {
                rej(e);
              }
            },
            (e) => rej(e)
          );
        } catch (e) {
          rej(e);
        }
      })
    );
  }
  function pozadi(g, W, H) {
    const bgB = getComputedStyle(document.body).backgroundColor,
      bgH = getComputedStyle(document.documentElement).backgroundColor;
    g.fillStyle = alphaOf(bgB) > 0 ? bgB : alphaOf(bgH) > 0 ? bgH : '#fff';
    g.fillRect(0, 0, W, H);
  }
  function viditelnaPlatna() {
    const out = [];
    for (const el of document.querySelectorAll('canvas, video')) {
      if (el.closest('#' + UI_ID)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1 || r.right < 0 || r.bottom < 0 || r.left > innerWidth || r.top > innerHeight) continue;
      let a = 1;
      for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
        const cs = getComputedStyle(e);
        if (cs.display === 'none' || cs.visibility === 'hidden') a = 0;
        a *= parseFloat(cs.opacity) || 0;
        if (a <= 0.01) break;
      }
      if (a > 0.01) out.push({ el, r, a });
    }
    return out;
  }
  function platna(g) {
    for (const { el, r, a } of viditelnaPlatna()) {
      try {
        g.globalAlpha = a;
        g.drawImage(el, r.left, r.top, r.width, r.height);
      } catch (e) {
        /* znečištěné video apod. */
      }
    }
    g.globalAlpha = 1;
  }
  /* výchozí vypočtené styly podle druhu prvku (v neviditelném iframe bez stylů stránky) */
  const DEF = new Map();
  let sand = null;
  function vychoziStyl(tag) {
    let d = DEF.get(tag);
    if (d) return d;
    if (!sand) {
      sand = document.createElement('iframe');
      sand.setAttribute('aria-hidden', 'true');
      sand.style.cssText = 'position:fixed;left:-9999px;top:0;width:50px;height:50px;border:0;visibility:hidden';
      document.documentElement.appendChild(sand);
      const doc = sand.contentDocument;
      doc.open();
      doc.write('<!doctype html><html><head></head><body></body></html>');
      doc.close();
    }
    const doc = sand.contentDocument,
      el = doc.createElement(tag);
    doc.body.appendChild(el);
    const cs = sand.contentWindow.getComputedStyle(el);
    d = {};
    for (let i = 0; i < cs.length; i++) d[cs[i]] = cs.getPropertyValue(cs[i]);
    el.remove();
    DEF.set(tag, d);
    return d;
  }
  const BEZ = /^(--|animation|transition|will-change|cursor|pointer-events|user-select|-webkit-user-select|touch-action|caret-color)/;
  const URL_PROP = /^(background-image|mask-image|-webkit-mask-image|border-image-source|list-style-image)$/;
  /* styl prvku: jen vlastnosti, které se liší od výchozích nebo od rodiče; animace a přechody pryč (stav teď) */
  function styl(cs, tag, rodic, st, hodnoty) {
    const def = vychoziStyl(tag);
    let s = '';
    for (let i = 0; i < cs.length; i++) {
      const p = cs[i];
      if (BEZ.test(p)) continue;
      let v = cs.getPropertyValue(p);
      if (hodnoty) hodnoty[p] = v;
      if (v === def[p] && (!rodic || v === rodic[p])) continue;
      if (URL_PROP.test(p) && /url\(/.test(v) && !/^url\("?data:/.test(v.replace(/^.*?url\(/, 'url('))) {
        st.vynechano++;
        v = 'none';
      }
      s += `${p}:${v};`;
    }
    return s;
  }
  const SKIP = /^(SCRIPT|STYLE|LINK|META|NOSCRIPT|TEMPLATE|HEAD|TITLE|BASE)$/;
  const OBRAZ = new Map(); /* data URL obrázků podle adresy (napříč snímky) */
  function naData(img) {
    const src = img.currentSrc || img.src;
    if (/^data:/.test(src)) return src;
    if (OBRAZ.has(src)) return OBRAZ.get(src);
    let u = null;
    try {
      if (img.complete && img.naturalWidth) {
        const cv = document.createElement('canvas');
        cv.width = img.naturalWidth;
        cv.height = img.naturalHeight;
        cv.getContext('2d').drawImage(img, 0, 0);
        u = cv.toDataURL('image/png');
      }
    } catch (e) {
      /* obrázek z cizího původu (i file:// v Chromu) plátno znečistí */
    }
    OBRAZ.set(src, u);
    return u;
  }
  function klon(el, st, rodic) {
    if (el.id === UI_ID || SKIP.test(el.tagName)) return null;
    const cs = getComputedStyle(el);
    if (cs.display === 'none') return null;
    const tag = el.tagName,
      platno = /^(CANVAS|VIDEO|IFRAME|OBJECT|EMBED)$/i.test(tag),
      c = platno ? document.createElement('div') : el.cloneNode(false),
      hodnoty = {};
    let s = styl(cs, platno ? 'div' : tag, rodic, st, hodnoty);
    if (platno || st.predci.has(el)) s += 'background:transparent;'; /* plátna jsou nakreslená pod DOM */
    /* posuvník jen tam, kde ho stránka opravdu má (v obraze mívají posuvníky jinou šířku a obsah by „přetekl“) */
    if (cs.overflowX === 'auto' && el.scrollWidth <= el.clientWidth) s += 'overflow-x:hidden;';
    if (cs.overflowY === 'auto' && el.scrollHeight <= el.clientHeight) s += 'overflow-y:hidden;';
    c.setAttribute('style', s);
    if (platno) return c;
    for (const pp of ['::before', '::after']) {
      const ps = getComputedStyle(el, pp),
        ct = ps.getPropertyValue('content');
      if (!ct || ct === 'none' || ct === 'normal') continue;
      const cls = 'scr-p' + ++st.n;
      c.classList.add(cls);
      st.pseudo.push(`.${cls}${pp}{${styl(ps, 'span', null, st)}}`);
    }
    if (tag === 'INPUT') {
      if (el.type === 'checkbox' || el.type === 'radio') el.checked ? c.setAttribute('checked', '') : c.removeAttribute('checked');
      else c.setAttribute('value', el.type === 'password' ? '••••' : el.value);
    } else if (tag === 'OPTION') el.selected ? c.setAttribute('selected', '') : c.removeAttribute('selected');
    else if (tag === 'IMG') {
      c.removeAttribute('srcset');
      c.removeAttribute('loading');
      const u = naData(el);
      if (u) c.setAttribute('src', u);
      else {
        c.removeAttribute('src');
        st.vynechano++;
      }
    }
    if (tag === 'TEXTAREA') c.textContent = el.value;
    else
      for (const ch of el.childNodes) {
        if (ch.nodeType === 1) {
          const k = klon(ch, st, hodnoty);
          if (k) c.appendChild(k);
        } else if (ch.nodeType === 3) c.appendChild(document.createTextNode(ch.data));
      }
    if (el.scrollTop || el.scrollLeft) {
      /* posunutý obsah: děti posunout o odrolování (text přímo v prvku zůstane, je to přiblížení) */
      for (const ch of c.children) ch.style.transform = `translate(${-el.scrollLeft}px,${-el.scrollTop}px) ` + (ch.style.transform || '');
    }
    return c;
  }
  function pisma() {
    let s = '';
    for (const sh of document.styleSheets) {
      let rules;
      try {
        rules = sh.cssRules;
      } catch (e) {
        continue;
      }
      for (const r of rules) if (r.type === 5 && /url\(\s*["']?data:/.test(r.cssText)) s += r.cssText; /* @font-face s vloženým písmem */
    }
    return s;
  }
  /* DOM stránky jako SVG (synchronně = stav v této chvíli); pozadí stránky a plátna se kreslí zvlášť pod něj */
  function domSvg(W, H, k) {
    const st = { pseudo: [], n: 0, vynechano: 0, predci: new Set([document.body, document.documentElement]) };
    for (const { el } of viditelnaPlatna()) for (let e = el.parentElement; e; e = e.parentElement) st.predci.add(e);
    try {
      const b = klon(document.body, st, null),
        obal = document.createElementNS(XHTML, 'div');
      obal.setAttribute('style', `position:relative;width:${W}px;height:${H}px;overflow:hidden;margin:0;`);
      const css = pisma() + st.pseudo.join('');
      if (css) {
        const el = document.createElementNS(XHTML, 'style');
        el.textContent = css;
        obal.appendChild(el);
      }
      if (b) {
        if (scrollX || scrollY) b.style.transform = `translate(${-scrollX}px,${-scrollY}px) ` + (b.style.transform || '');
        obal.appendChild(b);
      }
      const xml = new XMLSerializer().serializeToString(obal);
      return {
        svg:
          `<svg xmlns="${SVGNS}" width="${Math.round(W * k)}" height="${Math.round(H * k)}" viewBox="0 0 ${W} ${H}">` +
          `<foreignObject x="0" y="0" width="${W}" height="${H}">${xml}</foreignObject></svg>`,
        vynechano: st.vynechano,
      };
    } finally {
      if (sand) sand.remove();
      sand = null;
    }
  }
  function svgObraz(svg) {
    return new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => res(img);
      img.onerror = () => rej(new Error('SVG obraz stránky se nevykreslil'));
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });
  }
  /* vrstva DOM (průhledná, bez pláten) pro klip série */
  function vrstvaDom(k) {
    return svgObraz(domSvg(innerWidth, innerHeight, k).svg);
  }

  /* Záložní složení obrazu (prohlížeč, kde SVG obraz plátno znečistí – Safari): plátna, obrázky, pozadí, okraje,
     text po slovech. Je to přiblížení: bez stínů, přechodů barev, SVG a pseudo-prvků. */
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
    const inClip = r.right > clip[0] && r.left < clip[2] && r.bottom > clip[1] && r.top < clip[3] && r.width > 0 && r.height > 0;
    if (vis && inClip) {
      const bg = cs.backgroundColor;
      if (alphaOf(bg) > 0.01) ops.push({ z, k: 'bg', r, clip, a, c: bg, rad: parseFloat(cs.borderTopLeftRadius) || 0 });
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
      if (!q || q.width === 0 || q.bottom < op.clip[1] || q.top > op.clip[3] || q.right < op.clip[0] || q.left > op.clip[2]) continue;
      g.fillText(tt === 'uppercase' ? m[0].toUpperCase() : m[0], q.left, q.top + q.height / 2, q.width + 2);
    }
  }
  function roundRect(g, r, rad) {
    g.beginPath();
    if (rad > 0 && g.roundRect) g.roundRect(r.left, r.top, r.width, r.height, Math.min(rad, r.width / 2, r.height / 2));
    else g.rect(r.left, r.top, r.width, r.height);
  }
  function paintOp(g, op) {
    if (op.k === 'bg') {
      g.fillStyle = op.c;
      roundRect(g, op.r, op.rad);
      g.fill();
    } else if (op.k === 'border') {
      g.strokeStyle = op.c;
      g.lineWidth = op.w;
      roundRect(g, op.r, op.rad);
      g.stroke();
    } else if (op.k === 'img') g.drawImage(op.el, op.r.left, op.r.top, op.r.width, op.r.height);
    else if (op.k === 'val') {
      g.font = `${op.cs.fontWeight} ${op.cs.fontSize} ${op.cs.fontFamily}`;
      g.fillStyle = op.cs.color;
      g.textBaseline = 'middle';
      g.fillText(op.t, op.r.left + (parseFloat(op.cs.paddingLeft) || 2), op.r.top + op.r.height / 2, op.r.width);
    } else if (op.k === 'text') paintText(g, op);
  }
  function composite() {
    return new Promise((res, rej) =>
      requestAnimationFrame(() => {
        try {
          if (S.o.vykresli) S.o.vykresli();
          const k = devicePixelRatio || 1,
            c = document.createElement('canvas');
          c.width = Math.round(innerWidth * k);
          c.height = Math.round(innerHeight * k);
          const g = c.getContext('2d');
          g.scale(k, k);
          pozadi(g, innerWidth, innerHeight);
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
              paintOp(g, op);
            } catch (e) {
              skipped++;
            }
            g.restore();
          }
          res({ canvas: c, k, rezim: 'slozeni', t: performance.now(), vynechano: skipped || undefined });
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
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.lineCap = 'round';
    for (const [col, w] of [
      ['rgba(0,0,0,0.85)', 4.5 * k],
      ['#ffffff', 2 * k],
    ]) {
      g.strokeStyle = col;
      g.lineWidth = w;
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      for (const [a, b] of [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ]) {
        g.moveTo(x + a * r * 0.45, y + b * r * 0.45);
        g.lineTo(x + a * r * 1.7, y + b * r * 1.7);
      }
      g.stroke();
    }
    g.fillStyle = '#ff3b30';
    g.beginPath();
    g.arc(x, y, 2.2 * k, 0, TAU);
    g.fill();
    g.restore();
  }

  /* ---------- kódování: WebP s XMP (výchozí), PNG s iTXt (volba, nebo prohlížeč bez WebP – Safari) ---------- */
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
  const toBlob = (c, typ, q) => new Promise((r, j) => c.toBlob((b) => (b ? r(b) : j(new Error('obraz nejde převést'))), typ, q));
  function webpOK() {
    const c = document.createElement('canvas');
    c.width = c.height = 2;
    return toBlob(c, 'image/webp', 0.9).then(
      (b) => b.type === 'image/webp',
      () => false
    );
  }
  async function toPNG(blob, meta) {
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
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const xmpPaket = (meta) =>
    '<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/">' +
    '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" ' +
    'xmlns:scr="https://github.com/OndrejKaplan-DRM/Screenshoter/ns/1/"><scr:meta>' +
    esc(JSON.stringify(meta)) +
    '</scr:meta></rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>';
  /* WebP (RIFF): přidá blok „XMP “ a podle potřeby VP8X s příznakem XMP */
  async function sXmp(blob, meta) {
    const u8 = new Uint8Array(await blob.arrayBuffer()),
      dv = new DataView(u8.buffer),
      str = (o, n) => String.fromCharCode(...u8.subarray(o, o + n));
    if (u8.length < 20 || str(0, 4) !== 'RIFF' || str(8, 4) !== 'WEBP') return blob;
    const bloky = [];
    let i = 12,
      w = 0,
      h = 0,
      alfa = false,
      vp8x = null;
    while (i + 8 <= u8.length) {
      const typ = str(i, 4),
        len = dv.getUint32(i + 4, true),
        end = Math.min(u8.length, i + 8 + len + (len & 1));
      if (typ === 'VP8X') vp8x = u8.slice(i, end);
      else if (typ !== 'XMP ') bloky.push(u8.subarray(i, end));
      if (typ === 'VP8 ') {
        w = dv.getUint16(i + 14, true) & 0x3fff;
        h = dv.getUint16(i + 16, true) & 0x3fff;
      } else if (typ === 'VP8L') {
        const b = dv.getUint32(i + 9, true);
        w = (b & 0x3fff) + 1;
        h = ((b >>> 14) & 0x3fff) + 1;
        alfa = alfa || !!((b >>> 28) & 1);
      } else if (typ === 'ALPH') alfa = true;
      i = end;
    }
    if (!vp8x) {
      vp8x = new Uint8Array(18);
      vp8x.set([86, 80, 56, 88, 10, 0, 0, 0]); /* 'VP8X', délka 10 */
      vp8x[8] = alfa ? 0x10 : 0;
      for (const [o, v] of [
        [12, w - 1],
        [15, h - 1],
      ])
        for (let b = 0; b < 3; b++) vp8x[o + b] = (v >>> (8 * b)) & 0xff;
    }
    vp8x[8] |= 0x04; /* má XMP */
    const x = new TextEncoder().encode(xmpPaket(meta)),
      xmp = new Uint8Array(8 + x.length + (x.length & 1));
    xmp.set([88, 77, 80, 32]); /* 'XMP ' */
    new DataView(xmp.buffer).setUint32(4, x.length, true);
    xmp.set(x, 8);
    const casti = [vp8x, ...bloky, xmp],
      velikost = 4 + casti.reduce((s, c) => s + c.length, 0),
      hl = new Uint8Array(12);
    hl.set([82, 73, 70, 70]); /* 'RIFF' */
    new DataView(hl.buffer).setUint32(4, velikost, true);
    hl.set([87, 69, 66, 80], 8); /* 'WEBP' */
    return new Blob([hl, ...casti], { type: 'image/webp' });
  }

  /* ---------- zip (bez komprese; WebP a PNG už komprimované jsou) ---------- */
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
    await hotovo();
    await flushLog();
    const blob = await zipBlob(),
      name = `relace_${S.id}.zip`;
    S.zip = new File([blob], name, { type: 'application/zip' });
    if (S.root) {
      await writeFile(S.root, name, blob);
      konzole(`[scr] 🗜 ${name} → ${S.appName ? S.appName + '/' : ''}${S.root.name}/ (${(blob.size / 1e6).toFixed(1)} MB)`);
    } else konzole(`[scr] 🗜 zip připraven (${(blob.size / 1e6).toFixed(1)} MB) – teď sdílet nebo stáhnout`);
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

  /* ---------- snímek: vše o okamžiku stisku se zmrazí hned, kódování a zápis čekají ve frontě ---------- */
  function shot(zdroj = 'api') {
    if (!S.on) return Promise.resolve(null);
    const t = performance.now(),
      d = now(),
      tp = cvak(),
      kurzor = {
        x: P.x == null ? null : Math.round(P.x),
        y: P.y == null ? null : Math.round(P.y),
        typ: P.typ || undefined,
        pred_ms: P.t ? Math.round(t - P.t) : null,
        zamceny: !!document.pointerLockElement || undefined,
      },
      podP = underInfo(P.x, P.y).catch((e) => ({ chyba: String(e) }));
    let stavP;
    try {
      stavP = Promise.resolve(S.o.stav ? S.o.stav() : null).catch((e) => ({ chyba: String(e) }));
    } catch (e) {
      stavP = Promise.resolve({ chyba: String(e) });
    }
    const x = { zdroj, t, d, tp, kurzor, podP, stavP, chyby: vezmiChyby(), vykon: vykonNyni() };
    x.capP = capture().then((cap) => {
      cap.hotovo = performance.now();
      blik();
      return cap;
    });
    const p = S.busy.then(() => dokonci(x));
    S.busy = p.catch((e) => {
      konzole('[scr] ⚠ snímek se nepovedl: ' + e.message, 6000);
      logEv({ typ: 'chyba', kde: 'snimek', zprava: String(e) });
    });
    return p;
  }
  async function dokonci(x) {
    const poradi = ++S.n,
      stem = stemFor(x.d, poradi),
      [cap, pod, stav, webp] = await Promise.all([x.capP, x.podP, x.stavP, S.webpP]);
    if (x.kurzor.x != null && !x.kurzor.zamceny && S.o.terc !== false) drawMarker(cap.canvas, x.kurzor.x * cap.k, x.kurzor.y * cap.k, cap.k);
    const ext = webp && S.o.format !== 'png' ? 'webp' : 'png',
      ok = oknoKlic(),
      zaznam = {
        typ: 'snimek',
        poradi,
        soubor: stem + '.' + ext,
        zdroj: x.zdroj,
        od_startu_s: rel(x.t),
        pip_od_startu_s: x.tp ? rel(x.tp) : null,
        kurzor: Object.assign(x.kurzor, { pod }),
        stav,
        zachyceni: {
          rezim: cap.rezim,
          sirka: cap.canvas.width,
          vyska: cap.canvas.height,
          meritko: +cap.k.toFixed(3),
          t_ms: Math.round(cap.t - x.t) /* od stisku do zachycení stavu stránky */,
          vynechano: cap.vynechano,
          poznamka: cap.rezim === 'slozeni' ? 'přibližné složení: bez stínů, přechodů barev, SVG a pseudo-prvků' : undefined,
        },
        okno: ok !== S.okno ? screens() : undefined,
        chyby: x.chyby,
        vykon: x.vykon,
      };
    S.okno = ok;
    if (S.o._zpomal) await new Promise((r) => setTimeout(r, S.o._zpomal)); /* jen zkoušky: pomalé kódování */
    const t2 = performance.now(),
      meta = Object.assign({ screenshoter: VERSION, relace: S.id, cas: isoLocal(x.d), aplikace: appInfo(), zarizeni: zarizeniKratce() }, zaznam),
      blob = ext === 'webp' ? await sXmp(await toBlob(cap.canvas, 'image/webp', S.o.kvalita), meta) : await toPNG(await toBlob(cap.canvas, 'image/png'), meta),
      t3 = performance.now(),
      kam = await put(zaznam.soubor, blob),
      t4 = performance.now();
    zaznam.ms = { zachyt: Math.round(cap.hotovo - x.t), kodovani: Math.round(t3 - t2), zapis: Math.round(t4 - t3), celkem: Math.round(t4 - x.t) };
    zaznam.bajtu = blob.size;
    zaznam.kam = kam;
    const rec = logEv(Object.assign({ cas_stisku: isoLocal(x.d) }, zaznam));
    konzole(`[scr] ${pad(poradi, 3)} → ${where()}${zaznam.soubor} ✓ ${sek(zaznam.ms.celkem)}`);
    if (S.o.poSnimku) S.o.poSnimku(rec);
    return rec;
  }
  const appInfo = () => ({ kod: S.o.app, nazev: S.o.nazev || document.title, verze: S.o.verze, adresa: location.href.split('#')[0] });
  const zarizeniKratce = () => ({ os: S.os.n, prohlizec: S.os.prohlizec, trida: deviceClass().n, okno: [innerWidth, innerHeight], dpr: devicePixelRatio });

  /* ---------- série: klíčový snímek (první ťuknutí) + klip WebM z plátna (plátna každý snímek, DOM po ~0,5 s) ---------- */
  function serie(prvniP) {
    if (S.serie || !S.on) return prvniP;
    const t = performance.now();
    S.serie = { t };
    tony(TONY.serie);
    ikona();
    konzole(`[scr] ● série: klip ${S.o.serie_s} s …`, S.o.serie_s * 1000 + 1500);
    const p = Promise.all([prvniP, natoc(S.o.serie_s)])
      .then(async ([m, k]) => {
        const soubor = (m ? m.soubor.replace(/\.\w+$/, '') : `ScrnSht-serie_${pad(S.n, 3)}`) + '_klip.' + k.ext,
          kam = await put(soubor, k.blob),
          rec = logEv({
            typ: 'serie',
            poradi: m && m.poradi,
            klicovy: m && m.soubor,
            klip: soubor,
            od_startu_s: rel(t),
            delka_s: k.delka_s,
            snimku: k.snimku,
            fps: S.o.serie_fps,
            mime: k.mime,
            bajtu: k.blob.size,
            kam,
          });
        konzole(`[scr] ● ${m ? pad(m.poradi, 3) : '—'} klip ${k.delka_s.toFixed(1).replace('.', ',')} s → ${where()}${soubor} ✓`);
        return rec;
      })
      .catch((e) => {
        konzole('[scr] ⚠ klip se nepovedl: ' + e.message, 6000);
        logEv({ typ: 'chyba', kde: 'serie', zprava: String(e) });
        return null;
      })
      .finally(() => {
        S.serie = null;
        ikona();
      });
    S.serieP = p;
    return p;
  }
  async function natoc(sek) {
    if (!root.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) throw new Error('prohlížeč neumí nahrát klip');
    const k = Math.min(devicePixelRatio || 1, 1280 / innerWidth),
      W = Math.round(innerWidth * k),
      H = Math.round(innerHeight * k),
      c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d'),
      mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find((m) => MediaRecorder.isTypeSupported(m)),
      stream = c.captureStream(S.o.serie_fps),
      rec = new MediaRecorder(stream, Object.assign({ videoBitsPerSecond: S.o.serie_bps }, mime ? { mimeType: mime } : {})),
      parts = [],
      konec = new Promise((r) => (rec.onstop = r));
    rec.ondataavailable = (e) => e.data && e.data.size && parts.push(e.data);
    let dom = null,
      domBusy = false,
      domT = -1e9,
      snimku = 0,
      last = -1e9;
    const t0 = performance.now();
    rec.start(250);
    await new Promise((done) => {
      const krok = () => {
        const t = performance.now();
        if (t - t0 >= sek * 1000) return done();
        if (!domBusy && t - domT > 500) {
          domBusy = true;
          vrstvaDom(k)
            .then((img) => (dom = img))
            .catch(() => {})
            .finally(() => {
              domBusy = false;
              domT = performance.now();
            });
        }
        if (t - last >= 1000 / S.o.serie_fps - 2) {
          last = t;
          if (S.o.vykresli) S.o.vykresli();
          g.setTransform(k, 0, 0, k, 0, 0);
          pozadi(g, innerWidth, innerHeight);
          platna(g);
          g.setTransform(1, 0, 0, 1, 0, 0);
          if (dom) g.drawImage(dom, 0, 0, W, H);
          if (P.x != null && S.o.terc !== false) drawMarker(c, P.x * k, P.y * k, k);
          snimku++;
        }
        requestAnimationFrame(krok);
      };
      requestAnimationFrame(krok);
    });
    rec.stop();
    await konec;
    stream.getTracks().forEach((tr) => tr.stop());
    const typ = (rec.mimeType || mime || 'video/webm').split(';')[0];
    return { blob: new Blob(parts, { type: typ }), ext: /mp4/.test(typ) ? 'mp4' : 'webm', mime: rec.mimeType || mime, snimku, delka_s: Math.round(performance.now() - t0) / 1000 };
  }

  /* ---------- rozhraní: vývojářský nástroj (stínový DOM, aby se nebil se styly aplikace) ---------- */
  let ui = null;
  const ZELENA = '#7cffa0';
  const CSS = `
:host{all:initial}
.b{position:fixed;width:34px;height:34px;display:flex;align-items:center;justify-content:center;border-radius:7px;background:rgba(0,0,0,.55);
 color:${ZELENA};cursor:pointer;z-index:2147483646;touch-action:none;user-select:none;-webkit-user-select:none;transition:opacity .6s}
.b svg{width:26px;height:26px}.b.spi{opacity:.2}.b.spi:hover{opacity:1}
.b.blik{animation:bl .4s steps(2) 1}@keyframes bl{50%{background:${ZELENA};color:#000;opacity:1}}
.b.rec::after{content:'';position:absolute;right:3px;top:3px;width:7px;height:7px;border-radius:50%;background:#ff4d4d}
.t{position:fixed;left:6px;bottom:6px;max-width:min(92vw,980px);font:11.5px/1.35 ui-monospace,Consolas,"Cascadia Mono",Menlo,monospace;color:${ZELENA};
 background:rgba(0,0,0,.74);padding:3px 7px;border-radius:3px;z-index:2147483647;pointer-events:none;opacity:0;transition:opacity .25s;white-space:pre-wrap;word-break:break-all}
.t.on{opacity:1}.t::after{content:'▌';animation:kz 1s steps(2) infinite}@keyframes kz{50%{opacity:0}}
.f{position:fixed;inset:0;border:3px solid ${ZELENA};pointer-events:none;z-index:2147483645;opacity:0}
.f.on{animation:ra .25s ease-out 1}@keyframes ra{0%{opacity:1}100%{opacity:0}}
.p{position:fixed;left:6px;bottom:32px;width:min(94vw,470px);font:12px/1.45 ui-monospace,Consolas,"Cascadia Mono",Menlo,monospace;color:#cfe;
 background:rgba(0,0,0,.88);border:1px solid rgba(124,255,160,.35);border-radius:4px;padding:8px 10px;z-index:2147483647}
.p .h{color:${ZELENA};margin-bottom:4px}.p .r{display:flex;align-items:center;gap:8px;margin:4px 0;flex-wrap:wrap}.p .m{color:#8a9}
.p button{font:inherit;padding:2px 8px;border-radius:3px;border:1px solid rgba(124,255,160,.45);background:transparent;color:${ZELENA};cursor:pointer}
.p button:hover{background:rgba(124,255,160,.15)}.p .ok{color:${ZELENA}}.p .x{color:#f3b0a0}
`;
  const FOTAK =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M3 8.5A1.5 1.5 0 0 1 4.5 7h3l1.6-2.2h5.8L16.5 7h3A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/><circle cx="12" cy="13" r="3.6"/></svg>';
  function buildUI() {
    if (ui) return ui;
    const host = document.createElement('div');
    host.id = UI_ID;
    const sh = host.attachShadow({ mode: 'open' });
    sh.innerHTML = `<style>${CSS}</style><div class="f"></div><div class="b" title="Snímek: pravý Ctrl nebo klepnutí · 2× rychle = série · podržet = nabídka">${FOTAK}</div><div class="t"></div>`;
    document.documentElement.appendChild(host);
    ui = { host, sh, btn: sh.querySelector('.b'), toast: sh.querySelector('.t'), ram: sh.querySelector('.f'), panel: null };
    placeBtn();
    wireBtn();
    if (S.o.tlacitko === false || (S.o.tlacitko === 'dotyk' && !touchy())) ui.btn.style.display = 'none';
    probud();
    return ui;
  }
  const klicTlacitka = () => 'screenshoter-tlacitko:' + (S.o.app || 'APP');
  function placeBtn() {
    let p = null;
    try {
      p = JSON.parse(localStorage.getItem(klicTlacitka()));
    } catch (e) {}
    const q = p || S.o.poloha,
      x = q ? (q[0] < 0 ? innerWidth + q[0] : q[0]) : innerWidth - 48,
      y = q ? (q[1] < 0 ? innerHeight + q[1] : q[1]) : Math.round(innerHeight * 0.42);
    ui.btn.style.left = Math.max(4, Math.min(innerWidth - 38, x)) + 'px';
    ui.btn.style.top = Math.max(4, Math.min(innerHeight - 38, y)) + 'px';
  }
  function wireBtn() {
    const b = ui.btn;
    let st = null,
      lp = 0;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      b.setPointerCapture(e.pointerId);
      probud();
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
    b.addEventListener('pointerup', () => {
      clearTimeout(lp);
      if (!st) return;
      if (st.drag) {
        try {
          localStorage.setItem(klicTlacitka(), JSON.stringify([parseFloat(b.style.left), parseFloat(b.style.top)]));
        } catch (er) {}
      } else if (S.on) tuk('tlacitko');
      else togglePanel(true);
      st = null;
    });
    b.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      togglePanel();
    });
    for (const ev of ['click', 'mousedown', 'touchstart', 'wheel']) b.addEventListener(ev, (e) => e.stopPropagation(), { passive: false });
  }
  /* ikona po 4 s nečinnosti zprůhlední; při snímku problikne; aplikace ji může schovat (skryt) */
  let spiTimer = 0,
    schovana = false;
  function probud() {
    if (!ui) return;
    ui.btn.classList.remove('spi');
    clearTimeout(spiTimer);
    spiTimer = setTimeout(() => ui && ui.btn.classList.add('spi'), 4000);
  }
  function ikona() {
    if (!ui) return;
    ui.btn.classList.toggle('rec', !!S.serie);
  }
  function hlidejSkryti() {
    const iv = setInterval(() => {
      if (!ui || !S.o.skryt) return;
      let s = false;
      try {
        s = !!S.o.skryt();
      } catch (e) {}
      if (s === schovana) return;
      schovana = s;
      ui.btn.style.visibility = s ? 'hidden' : '';
      if (!s) blikIkona();
    }, 400);
    owned.push(() => clearInterval(iv));
  }
  function blikIkona() {
    if (!ui) return;
    probud();
    ui.btn.classList.remove('blik');
    void ui.btn.offsetWidth;
    ui.btn.classList.add('blik');
  }
  function blik() {
    if (!ui) return;
    blikIkona();
    ui.ram.classList.remove('on');
    void ui.ram.offsetWidth;
    ui.ram.classList.add('on');
  }
  let tTimer = 0;
  function konzole(msg, ms = 3500) {
    if (!ui || !msg) return;
    ui.toast.textContent = msg;
    ui.toast.classList.add('on');
    clearTimeout(tTimer);
    tTimer = setTimeout(() => ui && ui.toast.classList.remove('on'), ms);
  }
  function uiHidden(d) {
    skryto = Math.max(0, skryto + d);
    if (ui) ui.host.style.visibility = skryto ? 'hidden' : '';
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
      tabOK = S.o.karta && !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) && !touchy(),
      key = KEY() === 'AltRight' ? 'pravý Option' : 'pravý Ctrl',
      b = (a, t) => `<button data-a="${a}">${t}</button>`;
    const slozka = !dirOK
      ? '<span class="m">prohlížeč do složky nezapíše: paměť → zabalit → sdílet</span>'
      : S.dir
        ? `<span class="ok">✓ ${where()}</span>${b('dir', 'jiná')}`
        : `<span class="x">paměť prohlížeče</span>${b('dir', S.savedName ? `povolit ${S.savedName}/` : 'vybrat složku aplikace')}`;
    p.innerHTML = `<div class="h">[scr] Screenshoter ${VERSION}${S.id ? ` · ${S.id} · ${S.n} snímků` : ''}${S.on ? ' · ● nahrává' : S.konec ? ' · ukončeno' : ''}</div>
<div class="m">${touchy() ? 'klepni na 📷' : key + ' nebo 📷'} = snímek · 2× rychle = série (klip ${S.o.serie_s} s)</div>
<div class="r">složka ${slozka}</div>
${tabOK ? `<div class="r">karta ${S.stream ? '<span class="ok">✓ přesný obraz karty</span>' : `<span class="m">vypnuto (obraz se vykresluje)</span>${b('tab', 'povolit')}`}</div>` : ''}
<div class="r">${S.on ? b('snimek', '📷 snímek') : ''}${S.on || S.konec ? b('zip', 'zabalit') + (S.zip ? b('share', 'sdílet / stáhnout') : '') : ''}${S.on ? b('stop', 'ukončit relaci') : b('start', S.konec ? 'nová relace' : 'začít')}</div>
<div class="r">${b('pip', S.pip ? 'zvuk: zap' : 'zvuk: vyp')}${b('off', '⏻ vypnout')}${b('close', '×')}</div>`;
    p.onclick = async (e) => {
      const a = e.target.dataset && e.target.dataset.a;
      if (!a) return;
      try {
        if (a === 'dir') await (S.savedName ? povolSlozku() : pickFolder());
        else if (a === 'tab') await enableTabCapture();
        else if (a === 'start') {
          await begin();
          return togglePanel();
        } else if (a === 'snimek') {
          togglePanel();
          setTimeout(() => shot('nabidka'), 80);
          return;
        } else if (a === 'zip') await packZip();
        else if (a === 'share') {
          const kam = await shareZip();
          konzole(kam === 'sdileni' ? '[scr] zip odeslán ke sdílení' : kam === 'stazeni' ? '[scr] zip se stahuje' : '');
        } else if (a === 'stop') await stop();
        else if (a === 'pip') S.pip = !S.pip;
        else if (a === 'close') return togglePanel();
        else if (a === 'off') return vypni();
      } catch (er) {
        konzole(er && er.name === 'AbortError' ? '[scr] zrušeno' : '[scr] ⚠ ' + (er && er.message), 6000);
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
    on(root, 'pagehide', () => {
      if (S.on) logEv({ typ: 'zavreni-stranky' }, true);
      flushLog();
    });
    chytejChyby();
    hlidejSkryti();
  }
  /* start(): v témže kliknutí (položka menu aplikace) připraví zvuk, rovnou nahrává a otevře uloženou nebo novou složku */
  async function start(opts = {}) {
    S.o = Object.assign({}, VYCHOZI, S.o, opts);
    S.os = S.os || osInfo();
    S.osP = S.osP || osDetail(S.os);
    S.webpP = S.webpP || webpOK();
    if (!S.id) {
      S.id = relaceId(now());
      S.t0 = performance.now(); /* všechny časy relace (i značky) se počítají od této chvíle */
    }
    wire();
    if (S.o.ui !== false) buildUI();
    ac();
    if (!S.dir) await pripravSlozku(); /* hned, dokud trvá gesto kliknutí; nahrávat se začne až s vybranou složkou */
    if (S.o.hned !== false) await begin();
    else if (S.o.ui !== false) togglePanel(true);
    return api;
  }
  async function novaRelace() {
    const byla = S.id;
    let id = relaceId(now()),
      k = 1;
    while (id === byla || (S.byla || []).includes(id)) id = relaceId(now()) + '-' + ++k; /* znovu v téže minutě */
    S.byla = (S.byla || []).concat(byla);
    Object.assign(S, { id, t0: performance.now(), n: 0, log: [], zip: null, konec: false, vecSekundy: { s: '', k: 0 }, okno: '' });
    if (S.root) {
      try {
        S.dir = await S.root.getDirectoryHandle(id, { create: true });
      } catch (e) {
        S.dir = null;
      }
    }
  }
  let zacina = false;
  async function begin() {
    if (S.on || zacina) return;
    zacina = true;
    try {
      if (S.konec) await novaRelace();
      await S.osP;
    } finally {
      zacina = false;
    }
    S.on = true;
    merSnimky();
    const tp = tony(TONY.start);
    S.okno = oknoKlic();
    logEv({
      typ: 'start',
      screenshoter: VERSION,
      aplikace: appInfo(),
      zarizeni: Object.assign(
        {
          os: S.os.n,
          os_kod: S.os.k,
          os_verze: S.os.verze,
          model: S.os.model,
          prohlizec: S.os.prohlizec,
          trida: deviceClass().n,
          trida_kod: deviceClass().k,
          dotykove_body: navigator.maxTouchPoints,
          jazyk: navigator.language,
          ua: navigator.userAgent,
        },
        screens()
      ),
      klavesa: KEY(),
      dvojklik_ms: S.o.dvojklik_ms,
      znacka: ZNACKA,
      tony_hz: { start: [1200, 1200, 2600], konec: [2600, 1200], serie: [1000] },
      pip_od_startu_s: tp ? rel(tp) : null,
      format: S.o.format,
      ulozeni: S.dir ? 'slozka' : 'pamet',
    });
    konzole(`[scr] ▶ nahrávám${S.info ? ' · ' + S.info : ''} → ${where()} · ${KEY() === 'AltRight' ? 'pravý Option' : 'pravý Ctrl'} = snímek, 2× rychle = série`, 8000);
    S.info = '';
    renderPanel();
  }
  async function stop() {
    if (!S.on) return;
    const tp = tony(TONY.konec);
    logEv({ typ: 'konec', snimku: S.n, pip_od_startu_s: tp ? rel(tp) : null });
    await hotovo();
    S.on = false;
    S.konec = true;
    nemer();
    if (S.stream) S.stream.getTracks().forEach((t) => t.stop());
    S.stream = null; /* track.stop() událost „ended“ nevyvolá */
    await flushLog();
    konzole(`[scr] ⏹ relace ${S.id} ukončena (${S.n} snímků) · podrž 📷 → zabalit`, 8000);
  }
  const hotovo = () => Promise.all([S.busy, S.serieP]).then(() => flushLog());
  /* vypni(): ukončí relaci (běží-li), odpojí posluchače, odstraní ikonu a panel, zastaví záznam karty a zvuk.
     Soubory relace zůstanou (složka nebo paměť prohlížeče); další start() začne novou relaci a starou nabídne k zabalení. */
  async function vypni() {
    if (S.on) await stop();
    await hotovo();
    disposeAll();
    wired = false;
    armed = 0;
    posledniSnimek = null;
    nemer();
    if (S.stream) S.stream.getTracks().forEach((t) => t.stop());
    S.stream = null;
    if (S.ac) {
      const a = S.ac;
      S.ac = null;
      setTimeout(() => a.close().catch(() => {}), 400); /* dohrát tón konce relace */
    }
    clearTimeout(tTimer);
    clearTimeout(spiTimer);
    if (ui) ui.host.remove();
    ui = null;
    schovana = false;
    if (S.o.poVypnuti) S.o.poVypnuti();
  }

  const api = {
    VERSION,
    start,
    vypni,
    begin,
    stop,
    shot,
    serie: () => serie(shot('api')),
    hotovo,
    log: (typ, data) => (S.on ? logEv(Object.assign({ typ }, data)) : null),
    toast: konzole,
    packZip,
    shareZip,
    zip: zipBlob,
    files: listFiles,
    useFolder,
    pickFolder,
    enableTabCapture,
    panel: togglePanel,
    state: () => ({
      zapnuto: wired /* ikona a klávesa jsou aktivní (popisek položky menu „Zapnout / Vypnout“) */,
      on: S.on,
      id: S.id,
      n: S.n,
      ulozeni: S.dir ? 'slozka' : 'pamet',
      kam: where(),
      karta: !!S.stream,
      serie: !!S.serie,
      klavesa: KEY(),
      os: S.os,
    }),
    _test: { S, P, describe, composite, svgCapture, domSvg, toPNG, sXmp, uiHidden, crc32: (u8) => crcEnd(crc32(u8)) },
  };
  root.Screenshoter = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
