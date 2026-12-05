# Screenshoter

Snímky obrazovky s metadaty pro testování webových aplikací při vibe-codingu. Zkoušíš aplikaci, mluvíš do hlasové
zprávy a jednou klávesou děláš snímky. Každý snímek pípne, takže se dá v hlasovce najít a spárovat s tím, co jsi
k němu říkal. AI pak ke každému snímku ví, co aplikace ukazovala, co bylo pod kurzorem a co jsi k tomu řekl.

Verze **0.2.0** (5. 12. 2026). Jeden soubor [`screenshoter.js`](screenshoter.js) bez knihoven, funguje i ze souboru na disku.
Ladí se na [Sluneční soustavě 200](https://github.com/OndrejKaplan-DRM/SlunecniSoustava2026).

## Testovací relace – kontrolní seznam

1. Otevři aplikaci v **Chrome** v režimu nahrávání (Sluneční soustava 200: přidej k adrese `?nahravani`, nebo tajné menu → „📷 Nahrávání testu“).
2. Vlevo dole se ukáže panel Screenshoteru. **Vybrat složku**: vyber třeba Obrázky; uvnitř vznikne `AppScrnShts`.
   Příště stačí **Povolit** (Chrome si složku pamatuje).
3. **Povolit přesný obraz karty**: Chrome se zeptá „Sdílet tuto kartu?“ → Sdílet. Nahoře se objeví lišta sdílení – nevadí.
   Bez toho se snímek skládá z obsahu stránky (o něco méně věrně).
4. Nepovinně **Zjistit monitory** (u dvou obrazovek).
5. **Zvuk počítače nahlas** – pípnutí musí slyšet telefon.
6. **▶ Začít nahrávat** (zazní tři tóny), pak spusť hlasovku ve WhatsAppu. Hlasovky klidně 8–12 minut, víc za sebou.
7. **Snímek = samotný pravý Ctrl** (stisknout a pustit do 0,9 s; myš se mezitím hýbat smí, klik nebo kolečko snímek zruší).
   Na Macu pravý Option. Na telefonu a tabletu tlačítko 📷.
   Pípne a vlevo dole se drobně ukáže, co a kam se uložilo.
8. Na konci: podrž 📷 (nebo na něj klikni pravým) → **⏹ Ukončit relaci** → **🗜 Zabalit relaci**.
   Zip `relace_….zip` je ve složce `AppScrnShts`; na telefonu **📤 Sdílet** (WhatsApp, Soubory; Chrome na Androidu zip
   sdílet nedovolí, stáhne ho do Stažených). **▶ Nová relace** začne další relaci s vlastní složkou a číslováním.
9. Pošli AI zip relace a hlasovky (jak jsou: `.opus`, `.ogg`, `.m4a`; klidně v jednom zipu).

Tlačítko 📷 jde přetáhnout jinam (pamatuje si místo). Klávesa ani tlačítko nedělají nic jiného, aplikace je nevidí.

## Co se uloží

`AppScrnShts/<relace>/` – například `AppScrnShts/2026-12-05_16-01_S200/`:

| Soubor | Obsah |
|---|---|
| `ScrnSht-2026-12-05_16-01-35a_007_S200_w-p.png` | snímek; uvnitř PNG jsou metadata (blok iTXt „screenshoter“) |
| `ScrnSht-2026-12-05_16-01-35a_007_S200_w-p.json` | stejná metadata pro čtení |
| `relace.jsonl` | záznam relace: začátek, každý snímek, konec, chyby (jeden řádek JSON na událost) |

Název: `ScrnSht-RRRR-MM-DD_HH-MM-SS` (místní čas) + `a`–`z` (pořadí v jedné sekundě, `a` vždy) + `_007` (pořadí v relaci)
+ `_S200` (aplikace) + `_w-p` (systém: `w` Windows, `m` macOS, `a` Android, `i` iOS/iPadOS, `l` Linux, `c` ChromeOS,
`x` neznámo; zařízení: `p` počítač, `t` tablet, `m` mobil, `v` velká obrazovka, `x` neznámo).

Metadata: čas (místní, UTC, od začátku relace, čas pípnutí), aplikace (verze, adresa, **stav** – co aplikace ukazuje),
zařízení (systém a verze, prohlížeč, třída, okno, DPR, obrazovka, poloha okna, rozšířená plocha, seznam monitorů),
**kurzor** (poloha, typ, jak dávno se hýbal, prvek pod ním, popisek `data-co`, a co je pod ním podle aplikace),
způsob zachycení (`karta` = přesný obraz, `slozeni` = složeno z obsahu stránky, `aplikace` = dodala aplikace).
Kurzor je do snímku dokreslený terčíkem.

Pípnutí: snímek 1 800 Hz a po 0,1 s 2 600 Hz (2 × 70 ms), začátek relace 1 200 – 1 200 – 2 600 Hz, konec 2 600 → 1 200 Hz.

## Vložení do aplikace

```html
<script src="screenshoter.js"></script>
<script>
  if (/[?&]nahravani/.test(location.search))
    Screenshoter.start({
      app: 'S200',                         // krátký kód do názvu souboru
      nazev: 'Sluneční soustava 200',
      verze: '2.4b',
      stav: () => ({ okna: ['Úkazy'], teleso: 'Země' }),     // co aplikace právě ukazuje
      pod: async (x, y, el) => ({ co: 'pás úplného zatmění' }), // co je pod kurzorem z pohledu aplikace
      vykresli: () => renderer.render(scene, camera),          // WebGL: překreslit těsně před složením obrazu
    });
</script>
```

### Zapnout a vypnout z menu aplikace (od 0.2.0)

```js
// položka menu: popisek podle Screenshoter.state().zapnuto → „📷 Vypnout Screenshoter“ / „📷 Zapnout Screenshoter“
function prepniScreenshoter() {
  if (window.Screenshoter.state().zapnuto) return Screenshoter.vypni();
  Screenshoter.start({ app: 'S200', nazev: 'Sluneční soustava 200', verze: '2.5', stav, pod, vykresli,
                       poVypnuti: () => obnovMenu() });   // ⏻ Vypnout v panelu Screenshoteru
}
```

`start()` ukáže panel se souhlasy (složka, obraz karty, monitory) a **▶ Začít nahrávat**. `vypni()` ukončí běžící relaci,
odpojí všechny posluchače, odstraní 📷 a panel, zastaví záznam karty a zvuk; soubory zůstanou a další `start()` nabídne
dřívější relaci k zabalení. Zapnutí a vypnutí jde opakovat bez hromadění posluchačů (zkouška cyklu v `t_screenshoter`).

Bundler (esbuild): `import './vendor/screenshoter.js'` a pak `window.Screenshoter`. Do projektu se kopíruje celý soubor
(číslo verze je v hlavičce). Prvkům, které mají ve snímku dávat smysl, stačí přidat `data-co="…"`.

Další volby: `zarizeni: () => ({k: 't', n: 'tablet'})` (vlastní rozpoznání), `klavesa: 'ControlRight'`, `tlacitko: false | 'dotyk'`,
`hlasitost: 0.5`, `terc: false`, `zachyt: async () => canvas`, `hned: true` (bez úvodního panelu), `ui: false`,
`poSnimku: (meta) => …`, `poVypnuti: () => …`.
API: `start()`, `vypni()`, `shot()`, `hotovo()`, `log(typ, data)`, `stop()`, `packZip()`, `shareZip()`, `files()`, `state()`, `panel()`.

## Zpracování relace (pro AI)

```sh
pip install --break-system-packages -q faster-whisper     # jednou; potřebuje i ffmpeg
python3 -I tools/zpracuj_relaci.py relace.zip hlasovky.zip --out /tmp/relace --napoveda "Sluneční soustava, zatmění, Jupiter"
```

Výstup: `RELACE.md` (přehled a ke každému snímku stav, pod kurzorem a řeč ±30/20 s s ⟦📷⟧ na místě snímku), `nahledy/*.webp`,
`mrizky/*.jpg` (12 náhledů na list), `prepis/*.txt`, `relace.json`. Přepis je pomalý (12 min hlasovky ≈ 8–10 min modelem
`medium` na 2 jádrech); hotové přepisy se ukládají a znovu nepočítají. `--prepis none` přepis vynechá.

Do repa projektu jde jen `RELACE.md` a náhledy (`tools/zpetna_vazba.py uloz`); velikost hlídá `tools/zpetna_vazba.py prehled`
(limit 15 MB, 600 souborů, náhledy 3 posledních relací) a staré náhledy maže `uklid --ano` – jen se souhlasem.

## Build

```sh
python3 -I tools/build.py                                   # kontrola verze + dist/Screenshoter_<verze>_ukazka.html
python3 -I tools/build.py --kopie ../S200/src/vendor/screenshoter.js   # navíc přesná kopie do projektu
```

## Zkoušky

```sh
node tools/test/t_screenshoter.mjs /tmp/tsh          # Chromium bez displeje: klávesa, názvy, metadata, PNG, obraz, zip, telefon
xvfb-run -a node tools/test/t_karta.mjs /tmp/tk       # skutečný Chrome: přesný obraz karty bez tlačítka a hlášky
python3 -I tools/test/t_zpracovani.py /tmp/tzp        # umělá relace a dvě hlasovky (Opus, řeč, hudba): párování < 50 ms
```

## Omezení (0.2.0)

- Výběr složky a přesný obraz karty umí jen Chrome a Edge na počítači. Firefox, Safari a telefony ukládají do paměti
  prohlížeče a na konci se relace zabalí do zipu (stáhnout nebo sdílet).
- Složený obraz (telefon, nebo bez povolení karty) nemá stíny, přechody barev, SVG ani pseudo-prvky (`::before`).
- Ze souboru na disku (`file://`) Chrome složku i přesný obraz karty dovolí; paměť prohlížeče taky.
- Bez zvuku se snímky s hlasovkou spárují jen podle času v názvu hlasovky (na minutu přesně) – nech zvuk zapnutý.
- „Install as app“ (desktopová aplikace z artefaktu Claude) zatím ne: chce přihlášení ke Claude a internet.
