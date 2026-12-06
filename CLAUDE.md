# CLAUDE.md – instrukce pro AI

**Screenshoter**: snímky obrazovky s metadaty a pípnutím pro testovací relace Ondřeje Kaplana (vibe-coding). Česky,
tyká se, oslovení „Ondro“, AI vystupuje jako „Kristína“. Uživatelská dokumentace a kontrolní seznam relace: `README.md`.
Proč je co tak: `DECISIONS.md`. První a hlavní uživatel: repo `SlunecniSoustava2026` (kopie v `src/vendor/screenshoter.js`).

## Struktura (soubory)
- `screenshoter.js` – celý nástroj (klasický skript i CommonJS; bez knihoven, bez sítě). Verze v hlavičce a v `VERSION`.
- `demo/index.html` – ukázka (WebGL + 2D vrstva + okno), na ní běží zkoušky.
- `tools/build.py` – kontrola verze na 5 místech, ukázka do jednoho souboru (`dist/`), `--kopie` do projektu.
- `project.json`, `.std/` – manifest a deník standardů (viz Standardy).
- `tools/zpracuj_relaci.py` – zip relace + hlasovky → `RELACE.md`, náhledy, mřížky, přepis (faster-whisper).
- `tools/test/` – `t_screenshoter.mjs` (Chromium bez displeje), `t_karta.mjs` (Chrome pod `xvfb-run`, i věrnost vykreslení),
  `t_zpracovani.py` (umělé relace 0.2 a 0.3 s hlasovkami).
- `vzkazy/` (jen na větvích `vzkaz-*`) – podklady z jiných sešen; do `standardy`/`main` se nepřebírají celé.

## Pravidla
1. Commituj často (kontejner se umí restartovat). Commit končí řádky `Co-Authored-By` a `Claude-Session` podle pokynu sešny.
   Odesílej `git -c push.negotiate=true push -q origin <větev>`. Od 2026-12-05 večer na větvi `standardy`; do `main` jen se
   souhlasem Ondřeje.
2. Změna `screenshoter.js` = nové číslo verze (hlavička, `VERSION`, `README.md`, `project.json`; `tools/build.py` hlídá shodu) a zápis do `DECISIONS.md`. Projekty mají kopii;
   do projektu se nová verze nese vědomě (zkopírovat soubor, spustit zkoušky projektu).
3. Všechny tři zkoušky musí projít. Meze zkoušek se odvozují z měření (ne z odhadu) a v `DECISIONS.md` je napsané z čeho.
4. Nic nenačítat z cizích serverů; žádné knihovny ve `screenshoter.js`.
5. Rozhraní a texty česky; drobné, nesmí překážet aplikaci (stínový DOM, `z-index` nahoře, vlastní prvky se do snímku nedostanou).

## Zpracování relace od Ondřeje
1. Zip(y) z uploads zkopíruj do pracovní složky; `python3 -I tools/zpracuj_relaci.py <zipy> --out /tmp/relace --napoveda "<témata>"`.
   Přepis běží dlouho – pouštěj na pozadí a mezitím čti `mrizky/` a `RELACE.md` bez řeči (`--prepis none` je hotové za pár sekund).
2. Čti mřížky (12 snímků na list) místo jednotlivých PNG; detail až u snímků, o kterých Ondřej mluví.
3. Z relace vyrob úkoly do `TODO.md` projektu s čísly `Z-MMDD-NNN` (NNN = pořadí snímku) a do repa projektu ulož jen
   `RELACE.md` a náhledy: `python3 -I tools/zpetna_vazba.py uloz /tmp/relace <repo>/zpetna-vazba/RRRR-MM-DD` (plné PNG ani mřížky ne).
4. **Hlídání velikosti (Ondřej 2026-12-05: repo nesmí bobtnat megabajty ani tisíci souborů):** po každém uložení spusť
   `python3 -I tools/zpetna_vazba.py prehled <repo>/zpetna-vazba`. Limit 15 MB, 600 souborů, náhledy jen 3 posledních relací.
   Když vypíše „⚠ ZEPTEJ SE ONDŘEJE“, zeptej se ho (jednou za relaci, rychlou otázkou ano/ne), zda smazat náhledy starších relací;
   po „ano“ `uklid … --ano` (RELACE.md zůstanou, odkazy na obrázky se nahradí poznámkou). Bez souhlasu nemazat.
5. Nejisté přepisy (zkomoleniny) označ a rozhodni podle snímku a stavu aplikace; viz skill `prepis-hlasove-zpravy`.

## Kde se používá
- Sluneční soustava 200: od větve `iterace-30` (2.5) kopie **0.2.0** v `src/vendor/screenshoter.js` (`src/vendor/` je
  v `.prettierignore`, kopie se nesmí přeformátovat), zapíná se položkou ☰ „📷 Zapnout Screenshoter“, sonda pod kurzorem
  `S.probe` v `src/ui/udalosti.js`. První skutečná relace 6. 12. → vzkaz na větvi `vzkaz-z-s200` → 0.3.0.
  Pro 0.3.0: `slozka`/`kotva`, `poloha`, `skryt`, `vybratSlozku: false` u `?nahravani`, vložené ikony jako data URL.

## Otevřené (0.3.0)
- [ ] Skutečná relace 0.3.0 na T460 (**Windows 10 Pro 22H2**, build 19045, i5-6300U, 8 GB; Chrome) s hlasovkou: cinknutí
      v hlasovce z WhatsAppu (ffprobe, spektrum), časy fází `ms` na T460, věrnost vykreslení S200; telefon a tablet.
- [ ] Skill `screenshoter` (krátký, odkaz na repo) navrhnout po první skutečné relaci.
- [ ] Složený obraz: SVG, `::before`/`::after`, přechody barev a stíny chybí (zatím stačí).
- [ ] Soubory relací v paměti prohlížeče (telefon) se po zabalení nemažou – IndexedDB časem roste.
- [ ] `screenshoter.js` má 1 861 ř. (B1 tvrdá mez 1 500): zdroj rozdělit do `src/*.js` a `tools/build.py` ho skládá do
      jednoho `screenshoter.js` (projekty dál kopírují jeden soubor). Udělat před dalším větším přírůstkem.
- [ ] Předtáčení série (posledních 1,5 s před stiskem) – jen jako volba, až bude potřeba (stojí výkon).
- [ ] P9 (později): malé rozšíření Chromu (`captureVisibleTab`), jen když vykreslení přes SVG nebude stačit.
- [ ] Licence: rozhodne Ondřej (standard H1).
- [ ] Neověřeno: výběr složky a „Povolit při každé návštěvě“ ze `file://` na T460, přepis české řeči s cinknutím.

## Standardy
Repo je připojené ke skillu sw-standardy: github.com/OndrejKaplan-DRM/STANDARDS (etapa S2, `project.json`, deník `.std/`).
- Začátek sešny: `python3 STANDARDS/scripts/std.py session start "co dnes" --repo .`; audit `std.py check . --eslint`.
- Konec: `std.py session end "shrnutí" --repo .`, zkopírovat `.std/journal.jsonl` do `STANDARDS/denik/journal/screenshoter.jsonl`,
  `std.py digest --global STANDARDS/denik/journal --out STANDARDS/denik/global.md`, commit a push obou rep (STANDARDS: `git pull --rebase`).
- Typ projektu `library` (`project.json` → `std.type`, od std 1.2.0): standardy her a aplikací (panel, dev režim, profily,
  rozpočet snímku, WebGL) se nepočítají a `demo/` se nebere jako kód knihovny. Jediná výjimka: B1 (jeden soubor záměrně).

## Pasti
- OPFS a IndexedDB ze `file://` v Chromiu bez displeje hlásí SecurityError → zkoušky servírují ukázku přes vlastní http server.
- `getDisplayMedia` v Chromiu bez displeje „Not supported“; skutečný Chrome pod `xvfb-run` s `--auto-accept-this-tab-capture` jde.
- Záznam karty má zpoždění: po skrytí tlačítka čekat na snímek s `captureTime` o > 120 ms později, jinak je 📷 ve snímku.
- WebGL bez `preserveDrawingBuffer` se dá přečíst jen ve stejném snímku po vykreslení: skládání běží v `requestAnimationFrame`
  a aplikace, která v klidu nekreslí, musí dodat `vykresli`.
- `waitForFunction(n === 1)` nestačí – soubory se teprve zapisují; čekej `Screenshoter.hotovo()`.
- Pípnutí přes řeč: hledá se úzký vrchol spektra nad okolím (ne podíl celkové energie). Čas se zpřesňuje středem plató.
  V umělé zkoušce se najde ~70 % pípnutí; zbytek snímků se spáruje posunem (`audio.pipnuti: false`).
- Ozvěna v umělé zkoušce: `np.convolve(mode='full')[:len]`; `mode='same'` posune signál o polovinu odezvy (75 ms) → falešná chyba.
- Chrome při zápisu do složky dělá `<soubor>.crswap`: při procházení vynechat a soubory číst hned (jinak `NotReadableError`/`NotFoundError`).
- Spoušť: ruší ji jen jiná klávesa, klik a kolečko; pohyb myši a opakovaný keydown (Windows po ~0,5 s) ne.
- **Okamžik stisku**: v `shot()` se hned zmrazí kurzor, `pod`, `stav`, cvak a obraz (nejbližší `requestAnimationFrame`);
  fronta `S.busy` řadí jen kódování a zápis (Z2: v 0.2 se obraz bral až na řadě, 1–21 s po stisku).
- Záznam `relace.jsonl` se zapisuje řazeně (`flushLog`) a nejvýš jednou za 1,5 s; souběžné zápisy přepisovaly novější starším (Z4).
- Vykreslení přes foreignObject: animace a přechody se ze stylů vyhazují (jinak se v obraze přehrají od nuly);
  rodiče pláten a `body` dostanou průhledné pozadí (plátna se kreslí pod DOM); `overflow:auto` bez přetečení → `hidden`
  (posuvníky mají v obraze jinou šířku); výchozí styly z neviditelného iframe; data URL obrázků v mezipaměti.
- Chrome řízený Playwrightem hlásí i bez kliknutí `userActivation.isActive` → `start()` by otevřel skutečný dialog složky
  a zkouška pod xvfb by visela; ukázka s `?hned` proto `vybratSlozku: false`.
- `zpracuj_relaci.py`: přípony hlasovek zahrnují `.webm`; klipy série (`*_klip.webm` ve složce relace) se za hlasovky neberou.
- Umělá ozvěna ve zkoušce: přímá cesta 1 + dozvuk se stejnou energií (DRR 0 dB). Při DRR −16,5 dB cinknutí nenajde nic
  (pípnutí ano) – reálně telefon do 1 m od notebooku.
- `track.stop()` nevyvolá „ended“ → po vlastním ukončení záznamu karty nulovat `S.stream` ručně.
- Playwright se v kontejnerech hledá na více místech (`najdiPW` ve zkouškách); bez displeje jen Chromium z Playwrightu.
- `pkill -f` zabije i vlastní shell – procesy ukončovat podle PID. Hláška „This repository moved… Screenshoter.git“ při push
  je jen přesměrování velikosti písmen; push prošel (ověř `git ls-remote`).
