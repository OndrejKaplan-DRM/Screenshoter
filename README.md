# Screenshoter

Snímky obrazovky s metadaty pro testování webových aplikací při vibe-codingu. Zkoušíš aplikaci, mluvíš do hlasové
zprávy a jednou klávesou děláš snímky. Každý snímek cvakne závěrkou s krátkým cinknutím, takže se dá v hlasovce najít
a spárovat s tím, co jsi k němu říkal. AI pak ke každému snímku ví, co aplikace ukazovala, co bylo pod kurzorem,
jaké chyby stránka hlásila a co jsi k tomu řekl.

Verze **0.3.0** (6. 12. 2026). Jeden soubor [`screenshoter.js`](screenshoter.js) bez knihoven, funguje i ze souboru na disku.
Ladí se na [Sluneční soustavě 200](https://github.com/OndrejKaplan-DRM/SlunecniSoustava2026). Licence [MIT](LICENSE).

## Testovací relace – kontrolní seznam

1. Otevři aplikaci v **Chrome** a v jejím menu zvol **📷 Zapnout Screenshoter** (S200: ☰).
2. **Poprvé** se otevře výběr složky: vyber **složku aplikace** (tu s `index.html`). Screenshoter v ní najde nebo vytvoří
   `Screenshots/` a vlevo dole to oznámí. Chrome se jednou zeptá, jestli smí do složky zapisovat → Upravit soubory.
   **Příště** už jen jedno „Povolit“ (nebo nic, když Chrome nabídne „Povolit při každé návštěvě“).
3. Nahrává se hned (zazní tři tóny). **Zvuk počítače nahlas, telefon do 1 m od notebooku** – cinknutí musí slyšet.
4. Spusť hlasovku ve WhatsAppu. Hlasovky klidně 8–12 minut, víc za sebou.
5. **Snímek = samotný pravý Ctrl** (stisknout a pustit do 0,9 s; myš se mezitím hýbat smí, klik nebo kolečko snímek zruší).
   Na Macu pravý Option, na telefonu a tabletu ikona 📷. Snímek se pořídí v okamžiku stisku; cvakne, okraj okna problikne
   a vlevo dole se drobně vypíše, co a kam se uložilo.
6. **Série = dvakrát rychle pravý Ctrl** (do 0,35 s): z prvního snímku je klíčový snímek a k němu se natočí 3s klip.
7. Na konci: podrž 📷 (nebo na ni klikni pravým) → **ukončit relaci**. Ve složce je hotovo; bez složky (telefon) ještě
   **zabalit** → **sdílet / stáhnout** (Chrome na Androidu zip sdílet nedovolí, stáhne ho do Stažených).
   **⏻ vypnout** schová 📷 a uklidí po sobě; **nová relace** začne další relaci s vlastní podsložkou.
8. Pošli AI složku relace jako zip (nebo zip z bodu 7) a hlasovky (jak jsou: `.opus`, `.ogg`, `.m4a`).

Ikona 📷 po 4 s zprůhlední, při snímku problikne a jde přetáhnout jinam (pamatuje si místo). Klávesa ani ikona nedělají
nic jiného a aplikace je nevidí.

## Co se uloží

`<složka aplikace>/Screenshots/<relace>/` – například `S200/Screenshots/2026-12-06_01-11_S200/`:

| Soubor | Obsah |
|---|---|
| `ScrnSht-2026-12-06_01-14-51a_004_S200_w-p.webp` | snímek WebP (kvalita 0,9; metadata uvnitř v bloku XMP) |
| `ScrnSht-…_005_S200_w-p_klip.webm` | klip série (VP9, 15 snímků/s, ~3 s) |
| `relace.jsonl` | záznam relace: začátek (zařízení jednou), každý snímek a série, chyby, konec (řádek JSON na událost) |

Název: `ScrnSht-RRRR-MM-DD_HH-MM-SS` (místní čas stisku) + `a`–`z` (pořadí v jedné sekundě, `a` vždy) + `_004` (pořadí
v relaci) + `_S200` (aplikace) + `_w-p` (systém: `w` Windows, `m` macOS, `a` Android, `i` iOS/iPadOS, `l` Linux,
`c` ChromeOS, `x` neznámo; zařízení: `p` počítač, `t` tablet, `m` mobil, `v` velká obrazovka, `x` neznámo).

Záznam snímku: čas stisku, čas značky, **kurzor** (poloha, typ, jak dávno se hýbal, prvek pod ním, popisek `data-co`
a co je pod ním podle aplikace), **stav** aplikace, způsob zachycení (`svg` = vykreslení stránky, `karta` = přesný obraz
karty, `slozeni` = záložní přiblížení, `aplikace` = dodala aplikace) a za kolik ms po stisku, časy fází (`zachyt`,
`kodovani`, `zapis`), **chyby stránky** od minulého snímku (`console.error`, výjimky, odmítnuté sliby), **výkon** (snímky
za sekundu, délka snímku p95, paměť) a okno, jen když se od minule změnilo. Kurzor je do snímku dokreslený terčíkem.

Zvuk: cvak závěrky (dvě klapky šumu 1–4 kHz 25 ms od sebe) s **cinknutím = značkou** (chirp 2 → 5 kHz, 30 ms).
Začátek relace 1 200 – 1 200 – 2 600 Hz, konec 2 600 → 1 200 Hz, začátek série 1 000 Hz.

## Vložení do aplikace

```js
// položka menu: popisek podle Screenshoter.state().zapnuto → „📷 Vypnout Screenshoter“ / „📷 Zapnout Screenshoter“
function prepniScreenshoter() {
  if (Screenshoter.state().zapnuto) return Screenshoter.vypni();
  Screenshoter.start({
    app: 'S200', nazev: 'Sluneční soustava 200', verze: '2.6',   // kód aplikace jde do názvu souboru
    slozka: 'Screenshots', kotva: ['index.html'],                 // výchozí hodnoty
    stav: () => ({ okna: ['Úkazy'], teleso: 'Země' }),           // co aplikace právě ukazuje
    pod: async (x, y, el) => ({ co: 'pás úplného zatmění' }),     // co je pod kurzorem z pohledu aplikace
    vykresli: () => renderer.render(scene, camera),               // WebGL: překreslit těsně před zachycením
    poloha: [-56, -140], skryt: () => kinoRezim,                  // kde je ikona 📷 a kdy se má schovat
    poVypnuti: () => obnovMenu(),                                 // ⏻ vypnout v panelu Screenshoteru
  });
}
```

`start()` se volá **přímo z kliknutí** (položka menu): v témže kliknutí otevře výběr složky nebo požádá o povolení uložené
složky, pak rovnou nahrává. Bez kliknutí (např. `?nahravani` při načtení) dej `vybratSlozku: false` – ukládá se do paměti
prohlížeče a složku jde vybrat podržením 📷. `vypni()` ukončí relaci, odpojí posluchače, odstraní 📷 a vrátí `console.error`;
zapnutí a vypnutí jde opakovat bez hromadění posluchačů (zkouška cyklu v `t_screenshoter`).

Bundler (esbuild): `import './vendor/screenshoter.js'` a pak `window.Screenshoter`. Do projektu se kopíruje celý soubor
(`tools/build.py --kopie`). Prvkům, které mají ve snímku dávat smysl, stačí přidat `data-co="…"`. Obrázky a pozadí
z adres `file://` se do vykreslení nedostanou (Chrome je bere jako cizí původ): vkládej je jako data URL.

Všechny volby a výchozí hodnoty jsou na jednom místě: `VYCHOZI` na začátku `screenshoter.js` (`format: 'png'`,
`kvalita`, `dvojklik_ms`, `serie_s`, `karta: true` = v panelu i přesný obraz karty, `napovedaSlozky`, `tlacitko`, `terc`, …).
API: `start()`, `vypni()`, `shot()`, `serie()`, `hotovo()`, `log(typ, data)`, `stop()`, `packZip()`, `shareZip()`, `files()`,
`state()`, `panel()`, `useFolder(handle)`, `enableTabCapture()`.

## Zpracování relace (pro AI)

```sh
pip install --break-system-packages -q faster-whisper     # jednou; potřebuje i ffmpeg
python3 -I tools/zpracuj_relaci.py relace.zip hlasovky.zip --out /tmp/relace --napoveda "Sluneční soustava, zatmění, Jupiter"
```

Výstup: `RELACE.md` (přehled a ke každému snímku stav, pod kurzorem, chyby, výkon, série a řeč ±30/20 s s ⟦📷⟧ na místě
snímku), `nahledy/*.webp` (i snímky z klipů po 0,5 s), `mrizky/*.jpg` (12 náhledů na list), `prepis/*.txt`, `relace.json`.
Značky se hledají korelací se vzorem chirpu; relace do 0.2 (pípnutí, PNG + JSON) se zpracují taky. Přepis je pomalý
(12 min hlasovky ≈ 8–10 min modelem `medium` na 2 jádrech); hotové přepisy se ukládají. `--prepis none` přepis vynechá.

Do repa projektu jde jen `RELACE.md` a náhledy (`tools/zpetna_vazba.py uloz`); velikost hlídá `tools/zpetna_vazba.py prehled`
(limit 15 MB, 600 souborů, náhledy 3 posledních relací) a staré náhledy maže `uklid --ano` – jen se souhlasem.

## Build

```sh
python3 -I tools/build.py                                   # kontrola verze + dist/Screenshoter_<verze>_ukazka.html
python3 -I tools/build.py --kopie ../S200/src/vendor/screenshoter.js   # navíc přesná kopie do projektu
```

## Zkoušky

```sh
node tools/test/t_screenshoter.mjs /tmp/tsh          # Chromium bez displeje: klávesa, zachycení při stisku, WebP+XMP, série, chyby, cyklus
xvfb-run -a node tools/test/t_karta.mjs /tmp/tk       # skutečný Chrome: obraz karty bez ikony; věrnost vykreslení proti obrazu karty
python3 -I tools/test/t_zpracovani.py /tmp/tzp        # umělé relace 0.2 a 0.3 s hlasovkami (Opus, řeč, hudba, ozvěna): párování < 50 ms
```

## Omezení (0.3.0)

- Výběr složky umí jen Chrome a Edge na počítači. Firefox, Safari a telefony ukládají do paměti prohlížeče a na konci
  se relace zabalí do zipu (stáhnout nebo sdílet). Úplně bez souhlasu zapisovat do složky stránka nesmí.
- Vykreslení stránky (výchozí) nezná `backdrop-filter`, obsah `iframe` a obrázky z jiného původu (i `file://`); u textu
  přímo v odrolovaném prvku je posun jen přibližný. Kde vykreslení přes SVG plátno znečistí (Safari), nastoupí
  záložní přiblížení (bez stínů, přechodů barev, SVG a pseudo-prvků); kde prohlížeč neumí kódovat WebP, uloží se PNG.
- Přesný obraz karty (`karta: true`) znamená dialog Chromu a lištu sdílení, která okno zmenší.
- Cinknutí se v hlasovce najde, když je telefon blízko (přímý zvuk aspoň tak silný jako ozvěna místnosti). Ve velké
  ozvěně (telefon daleko) se značky nenajdou a snímky se s hlasovkou nespárují (zbude jen čas v názvu hlasovky).
- „Install as app“ (desktopová aplikace z artefaktu Claude) zatím ne: chce přihlášení ke Claude a internet.
