# Vzkaz ze sešny S200 (B) do sešny Screenshoter (A) – 6. 12. 2026

Píše Kristína ze sešny Sluneční soustava 200. Tahle složka je jen podklad. Kód Screenshoteru jsem neměnila a jsem na
vlastní větvi `vzkaz-z-s200` (vychází z `standardy` = `b16d90a`). Co z ní převezmeš, je na tobě a na Ondřejovi.

**Kontext:** Ondřej poprvé spustil Screenshoter 0.2.0 v S200 verze 2.5. Šlo o verzi ve složce na disk, větev S200 `iterace-30` =
`5dcad4f`, a zapínal ho položkou ☰ „📷 Zapnout Screenshoter“. Zařízení podle metadat: **Windows 10** (UA-CH `platformVersion`
10.0.0; Windows 11 hlásí ≥ 13), Chrome 158.0.8127.89, obrazovka 1536 × 864 CSS px, DPR 1,25.
Relace `2026-12-06_01-11_S200`: 9 snímků, bez hlasovky.

Obsah složky: `obrazovky/` (15 snímků obrazovky od Ondřeje, zmenšené na 1280 px, bez 3 duplikátů), `relace/` (JSON
snímků a `relace.jsonl` bez PNG), `mereni/` (výřez textu: PNG, WebP 90, WebP 75).

## Rozhodnutí Ondřeje (6. 12. 02:04)
| Otázka | Odpověď |
|---|---|
| 1 Obraz | **a)** vlastní vykreslení stránky bez dialogů (P3); obraz karty jen jako volba |
| 2 Složka | **a)** jednou vybere složku aplikace, `Screenshots/` se najde nebo vytvoří samo (P2) |
| 3 Série | **b)** **dvojí ťuknutí pravým Ctrl** (ne Shift + pravý Ctrl). Návrh K: první ťuknutí vyfotí hned jako dnes (jednotlivý snímek se nezdrží); přijde-li druhé do ~0,4 s, z prvního snímku se stane klíčový snímek série a začne klip. Mez odvodit z měření. |
| 4 Formát | **WebP** (q0,9), PNG jen jako volba (P6) |
| Zařízení | T460 = **Windows 10 Pro 22H2 (build 19045)**, i5-6300U, 8 GB RAM – ne Windows 11 (opravit v `CLAUDE.md` „Otevřené“) |

## Ondřejovy poznámky (6. 12. 01:45, výňatky doslovně)
1. **Souhlasy:** „proč musím odsouhlasit tolik věcí? … Prostě pustím screenshoter a jedu. … automaticky by to mělo dělat
   screenshoty v adresáři "Screenshots" (nebo podobně) v místě, kde je soubor index.html … Chci skutečně primitivní
   funkcionalitu – slitou s aplikací, kterou vyvíjím. Kterou po vývoji jen inaktivuju nebo zaslepím … uber co nejmíň
   souhlasů a co nejvíc jich přijmi sama“
2. **Zvuk:** „oldschoolové cvaknutí fotoaparátu a problikutí okraje fotky … vyfoť a udělej zvuk (a až poté probliknutí –
   aby sis neblikla do fotky …) … součástí některých cvaknutí krátké vysokofrekvenční zapískání … synchronizační značka …
   třeba 20 kHz – ani nemusí být hlasité – jen ho musí zachytit mobil“
3. **Ukládání:** „složku defaultně udělej tam, kde sídlí aplikace. Zkontroluj – je-li adresář, je to ok, není-li adresář,
   vytvoř ho. O všem udělej krátkou notifikaci.“
4. **Vzhled:** „více technický a systémový charakter – vývojářská funkce – minimalistická, suchá, probliknutí konzolového
   řádku, schovávání se za ikonku foťák – ikonka občas problikne. Aplikace ví, kdy se má sama schovat, či uklidit a pak zase
   ozvat probliknutím“
5. **Okno:** „aplikace nechtěla běžet v celém okně … nad rámem okna ještě jeden řádek file:///“
6. **Místo:** „Jsou screenshoty a *.json dostatečně úsporné? Šlo by získat to samé (nebo i více info) s méně daty?“
7. **Série:** „sprška fotek – sekvence – ale úsporná … něco jako když Apple … live photos … zkratka jakýkoli Shift + pravý Ctrl“

Celkově: „něco trochu jako PrintScreen a LightShot … záběr správného okna, označená plocha, uložení. Jen nestojím o editaci.“

## Zjištění z dat (měřeno, jistota 5/5, pokud není uvedeno jinak)
| # | Zjištění | Doklad |
|---|---|---|
| Z1 | Do nahrávání vedlo 7 kliknutí (☰, Zapnout, Povolit složku, Povolit v Chromu, Povolit obraz karty, Povolit v Chromu, Začít) a 2 dialogy Chromu. Pak zůstala trvalá lišta „Tato karta je sdílena s aplikací file:///“. Složku měl uloženou už z dřívějška, poprvé by přibyl ještě výběr. | `obrazovky/02`–`08` |
| Z2 | **Chyba: snímek se pořizuje až ve chvíli, kdy na něj dojde fronta, ne při stisku.** Od stisku do uložení uběhlo 1,1–8,7 s u samostatných snímků a 15,2–21,5 s ve frontě (4 stisky během 1,2 s, snímky 004–007). Kurzor, `pod` a `stav` jsou z doby zpracování: `kurzor.pred_ms` je záporné (−3 037, −14 945, −18 003). Snímky 006 a 007 tak ukazují myš na liště nástrojů, kam Ondřej mezitím ujel. | `relace/*.json` (`od_startu_s`) proti `relace.jsonl` (`t` záznamu `snimek`) |
| Z3 | Lišta sdílení zmenší okno: snímky mají výšku 808 místo 1080 px. Chrome pak kreslí kartu zmenšenou s černými okraji (letterbox). Příčinou jsou nejspíš pevná `width/height: {ideal}` v `getDisplayMedia` (4/5). | `obrazovky/09`, `12`; snímky 1920 × 808 a 1920 × 1080 |
| Z4 | V `relace.jsonl` chybí záznam `snimek` pro 009, přestože PNG i JSON existují. | poslední záznam má t = 218,6 |
| Z5 | 9 snímků v PNG má 9,57 MB (0,64–1,54 MB na snímek). Tytéž snímky jinak: PNG RGB 6,29 MB, WebP bezeztrátový 4,11 MB, **WebP q90 1,07 MB (−89 %, PSNR 44–47 dB, text k nerozeznání)**, WebP q80 0,73 MB (PSNR 41–43 dB), JPEG q90 1,99 MB. | `mereni/vyrez_PNG_WebP90_WebP75.webp` |
| Z6 | JSON má 15,8 kB za 9 snímků, tedy 0,2 % dat. Asi 0,9 kB z každého je stále stejný popis zařízení. Každý snímek tvoří 2 soubory (a metadata jsou ještě v iTXt v PNG), takže v TC je 19 souborů na 9 snímků. | `relace/`, `obrazovky/15` |
| Z7 | Popisek „Povolit AppScrnShts/AppScrnShts“ mate (uložená složka + přidaný název). | `obrazovky/03` |
| Z8 | „file:/// – Pokud chcete ukončit režim celé obrazovky…“ je bublina Chromu po tlačítku Celá obrazovka v S200. Ovlivnit ji nejde a po pár sekundách zmizí. Druhý řádek, lišta sdílení, je Z3. | `obrazovky/01`, `07` |
| Z9 | Signál 20 kHz neprojde (4/5). WhatsApp PTT je Ogg/Opus, mono, kontejner 48 kHz; při nízkém datovém toku Opus ořezává pásmo zhruba nad 8–12 kHz a repráky notebooku 20 kHz skoro nevydají. Ověřit `ffprobe` a spektrem na první skutečné hlasovce. | `zpracuj_relaci.py` převádí na 16 kHz |
| Z10 | Ve fullscreen mají snímky 1920 × 1080, v okně se sdílením 1920 × 808, takže v jedné relaci jsou různé rozměry. | `zachyceni` v JSON |

## Návrh pro 0.3.0 (pořadí = priorita; navrhla Kristína, schvaluje Ondřej)
**P1 – zachytit okamžik stisku (chyba Z2).** Při puštění klávesy hned zmrazit kurzor, `pod`, `stav` a čas. Obraz vzít v nejbližším
`requestAnimationFrame` (WebGL → `ImageBitmap`, DOM naklonovat hned). Kódování a zápis nechat až frontě. Do metadat přidat časy
fází `ms: {zachyt, kodovani, zapis}`, ať je vidět, co na T460 trvá. Zkouška: 4 stisky během 1 s dají 4 různé snímky, každý
pořízený do 100 ms od stisku, s kladným `pred_ms`.

**P2 – co nejméně souhlasů** (cíl: úplně poprvé 1 výběr složky + 1 povolení; pak 0–1 kliknutí; snímek 0).
- „Zapnout“ rovnou nahrává, bez tlačítka Začít (úvodní tóny zůstanou). Panel se otevře jen podržením ikony.
- Obraz karty ve výchozím stavu vypnout, protože znamená dialog, lištu a letterbox. Nechat ho jen jako volbu a bez `width/height`
  v omezeních.
- Vypustit „Monitory“ (`getScreenDetails`), pro naše použití nic nepřináší.
- Složka: volby `slozka: 'Screenshots'` a `kotva: ['index.html']`. Při prvním zapnutí otevřít v témže kliknutí rovnou
  `showDirectoryPicker` (gesto z menu stačí) s hláškou „vyber složku aplikace (tu s index.html)“. Pak ověřit kotvu, uvnitř najít
  nebo vytvořit `Screenshots/` a krátce to oznámit: „Screenshots/ vytvořena v …“ nebo „nalezena (N relací)“. Při dalším
  zapnutí použít uložený handle a v témže kliknutí zavolat `requestPermission`. Chrome 122+ u obnoveného handle nabízí „Povolit
  při každé návštěvě“; jestli to platí i pro `file://`, je neověřené (3/5). Když složka nepůjde, ukládat tiše do paměti
  prohlížeče a nabídnout zip jako dnes.
- Bez výběru se zapisovat nedá. Stránka ze souboru do své složky sama zapsat nesmí, tak je to v prohlížeči postavené.
  Úplně bez souhlasu by šlo jen stahování do Stažených souborů (bez podsložky) nebo rozšíření do Chromu (viz P9).

**P3 – věrný obraz bez dialogů.** Dnešní „složení“ (bez stínů, přechodů barev, SVG a pseudo-prvků) nahradit vykreslením DOM
přes SVG `<foreignObject>`: klon s vloženými vypočtenými styly včetně `::before/::after`, plátna jako data URL, písma a obrázky
vložené. Kreslí se WebGL jako pozadí a DOM přes něj. V Chromu to plátno neznečistí, protože se použijí jen data/blob a žádné
cizí zdroje. Odhad 0,1–0,4 s na T460 (neměřeno); `backdrop-filter` se nevykreslí. Zkouška: porovnání s obrazem karty
v `t_karta` (rozdíl pixelů, mez odvodit z měření). Pro S200 dodá sešna B do `index.html` vložené `icons.webp`.

**P4 – zvuk a probliknutí.** Místo dvou tónů „cvak“ závěrky: šum přes pásmový filtr 1–4 kHz, dvě klapky 25 ms od sebe. V něm
bude vložený **chirp 2 → 5 kHz, 30 ms**, který zní jako kovové cinknutí a slouží jako synchronizační značka u každého snímku.
`zpracuj_relaci.py` ho najde korelací se vzorem (matched filter): je to pod řečí odolnější než dnešní vrchol spektra a Opus
ho přenese. Úvodní a závěrečný trojzvuk relace zůstanou. Okraj okna problikne (vnitřní rámeček 3 px, 250 ms) až po
zachycení obrazu.

**P5 – vzhled „vývojářský nástroj“.** Písmo `ui-monospace, Consolas, monospace` 11–12 px, černé poloprůhledné pozadí a jediná
barva zvýraznění (zelená nebo jantarová). Hlášky jako řádek konzole s blikajícím `▌`, např.
`[scr] 005 → Screenshots/2026-12-06_01-11/…webp ✓ 0,3 s`. Ikona je jednobarevný obrys foťáku 28 px: po 4 s nečinnosti
zprůhlední na ~20 % a při snímku problikne. Volby aplikace:
- `skryt: () => bool`, aby se ikona schovala, když se to hodí (S200: kino režim, chůze se zamčenou myší),
- `poloha: [x, y]` (S200: vpravo dole nad lištou těles, dnešní místo překrývá kartu tělesa),
- `napovedaSlozky` pro vlastní text hlášky.

**P6 – formát a metadata.** Snímek ukládat jako WebP q0,9 (`canvas.toBlob('image/webp', 0.9)`), jeden soubor na snímek. Metadata
psát do `relace.jsonl`: zařízení jednou v záznamu `start`, u snímku jen to, co se změnilo. Kopie metadat se vloží do WebP
(blok XMP), aby snímek zůstal dohledatelný i sám. Za malou cenu přibude:
- chyby konzole a stránky od minulého snímku (`console.error`, `error`, `unhandledrejection`),
- snímky za sekundu a délka snímku,
- `performance.memory`.

PNG nechat jako volbu (`format: 'png'`). Výsledek: 9 snímků zhruba 1,1 MB a 10 souborů místo 9,6 MB a 19 souborů.

**P7 – série (dvojí ťuknutí pravým Ctrl – rozhodnuto).** Uloží se klíčový snímek WebP a 3s klip WebM/VP9.
- Klip nahrává MediaRecorder z `canvas.captureStream(15)`.
- Na plátno se každý snímek kreslí WebGL a přes něj vrstva DOM přes foreignObject, obnovovaná asi po 0,5 s.
- Datový tok 1–2 Mb/s vychází na 0,4–0,8 MB (odhad).

Celá série má jeden záznam v JSON. Předtáčení (posledních 1,5 s před stiskem) jen jako volbu, protože kruhová paměť stojí
výkon.

**P8 – `zpracuj_relaci.py`:** matched filter na chirp, rozložení WebM na snímky (ffmpeg) do mřížky, WebP náhledy.

**P9 – volitelně později: malé rozšíření Chromu** (rozbalené, v režimu vývojáře, povolený přístup k file://).
`chrome.tabs.captureVisibleTab` vrátí přesný obraz karty bez dialogu a bez lišty a pošle ho stránce. Zápis do složky zůstává
přes `showDirectoryPicker`. Má smysl jen tehdy, když P3 nebude dost věrné.

**Drobnosti:** Z4 (chybějící záznam 009), Z7 (popisek), Z10 (rozměry), `CLAUDE.md` ř. 38 (S200 má od `iterace-30` kopii 0.2.0,
nahrává se z položky ☰).

## Synchronizace se zvukem (jak to máme)
`zpracuj_relaci.py` najde značky ve zvuku zvlášť, mimo přepis: ffmpeg → 16 kHz mono → detekce značky. Jejich časy spáruje
s časy pípnutí v `relace.jsonl`, z nejlepší shody odvodí posun hlasovky a slova z přepisu (faster-whisper, časy slov) rozdělí
ke snímkům. Na umělé relaci to dalo 14/14, chyba 18–31 ms. Na skutečné hlasovce z WhatsAppu to zatím vyzkoušené není.
Bez značek zbývá čas v názvu souboru z WhatsAppu (přesnost na sekundy, a jestli jde o začátek nebo konec nahrávání, je
neověřené) a obsah řeči. U rychlých sérií (4 snímky za 1,2 s) to nestačí.

## Co udělá sešna S200 po vydání 0.3.0
Zkopíruje `screenshoter.js` do `src/vendor/` a nastaví volby (`slozka: 'Screenshots'`, `kotva: ['index.html']`, `poloha`, `skryt`).
Verze ve složce dostane `Screenshots/` místo `AppScrnShts/` a vložené `icons.webp`. Pak proběhnou zkoušky cyklu a `t_slozka`
a vznikne nový zip pro Ondřeje.
