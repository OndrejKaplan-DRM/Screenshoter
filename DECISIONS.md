# DECISIONS.md – deník rozhodnutí

## 2026-12-05 22:30 · sw-standardy 1.2.0: typ `library` (Ondřej)

- `project.json` → `std.type: "library"`; smazané výjimky E1, E3, F1, F2, F3, F5, H2, G4, D4, D5 (skill je teď u knihovny
  nepočítá, podněty Screenshoteru zpracované v 1.2.0). Zůstává B1. Křivka beze změny 91/94/97 %, ráčna bez regrese.
- Ondřej souhlasil se sloučením `standardy` → `main`.

## 2026-12-05 noc · verze 0.2.0 (zapínání z menu aplikace + standardy S2)

- **`vypni()`** (Ondřej: v S200 bude položka menu „zapnout Screenshoter“): ukončí relaci, odpojí posluchače okna, odstraní 📷
  a panel, zastaví záznam karty a zavře AudioContext; soubory zůstanou a další `start()` nabídne starou relaci k zabalení.
  V panelu tlačítko **⏻ Vypnout**, volba `poVypnuti`, `state().zapnuto` pro popisek položky menu. Posluchače přes `on()` /
  `disposeAll()` (vzor std-core). Bez toho by každé zapnutí přidalo 8 posluchačů a jeden stisk by dal několik snímků.
  Zkouška cyklu (`t_screenshoter` část 5): 10× zapnout → snímek → vypnout, posluchače okna 14 → 14, každý stisk 1 snímek.
- **`tools/build.py`**: ukázka na flashku jedním příkazem (`dist/`, neverzuje se), kontrola verze na 5 místech
  (hlavička, `VERSION` v kódu, soubor `VERSION`, README, `project.json`), `--kopie` = přesná kopie do projektu.
- **Standardy (sw-standardy 1.1, etapa S2)**: `project.json`, `.std/` (deník, výjimky, atestace). Etapa S2: vlastní repo,
  3 sešny, 3 sady zkoušek, používá ho jiný projekt. Výjimky do 2027-06-05 pro standardy her a aplikací s vykreslovací
  smyčkou (E1, E3, F1–F5, H2, D4, D5, G4) a pro délku souboru (B1, jeden soubor záměrně). Záznam verzí = tento soubor
  (`std.changelog`). Licenci (H1) určí Ondřej.
- Metadata snímku ve vlastní funkci `metaFor()` (`doShot` měl 89 ř.); π přes `TAU`.
- Práce od teď na větvi `standardy`, do `main` jen se souhlasem Ondřeje (0.1.1 šla na `main` ještě podle dřívějšího pravidla).

## 2026-12-05 večer · verze 0.1.1 (revize před první skutečnou relací)

Chyby 0.1.0 nalezené čtením kódu a potvrzené zkouškou (`t_screenshoter` část 4; na 0.1.0 selže 5 kontrol):
- **Pohyb myši rušil snímek** (každý `pointermove` nuloval spoušť): stačil posun o 3 px mezi stiskem a puštěním pravého Ctrl.
  Teď ruší jen jiná klávesa, klik (`pointerdown`) a nově **kolečko** (Ctrl+kolečko je zoom stránky, dřív udělalo snímek).
- **Opakovaný keydown** (Windows posílá při držení klávesy po ~0,5 s `repeat`) spoušť nuloval → stisk 0,5–0,9 s nic neudělal.
  Opakování téže klávesy se teď přeskočí; mez 0,9 s od prvního stisku platí dál.
- **Po „Ukončit relaci“ zmizelo Zabalit i Sdílet** → na telefonu (paměť prohlížeče) nešel zip dostat ven. Panel teď po konci
  ukazuje Zabalit, Sdílet a **▶ Nová relace**.
- **Začít po Ukončit pokračovalo ve staré relaci** (stejné id, číslování, `t0`). Teď nová relace: nové id (v téže minutě
  s příponou `-2`), číslování od 1, nová podsložka, nový `relace.jsonl`. Záznam karty se po ukončení nuluje (`S.stream = null`).
- **Pípnutí až po uložení předchozího snímku**: dva rychlé stisky → druhé pípnutí o 0,3 s později (zkouška s uložením
  zpomaleným na 250 ms). Pípnutí, čas a název se teď berou v okamžiku stisku; snímek se uloží, až na něj dojde fronta.
  Mez zkoušky 60 ms (naměřeno 20 ms = plánovaný náběh tónu).
- Zkoušky si Playwright najdou samy (v novém kontejneru ležel v `/opt/npm-tools/node_modules/playwright`).
- Velikost zipu nevadí: chat claude.ai bere soubory do 500 MB (support.claude.com, ověřeno 2026-12-05); do znalostí projektu jen 30 MB.

## 2026-12-05 · verze 0.1.0 (zadání Ondřeje téhož dne)

- **Repo nesmí bobtnat** (Ondřej, 17:24: „nechci, aby repozitáře neadekvátně bobtnaly co do megabajtů … ani co do tisíců
  uložených souborů“): do repa projektu jen `RELACE.md` a náhledy WebP 640 px, kvalita 60 (snímek S200 ≈ 34 kB; 50 snímků
  ≈ 2 MB). Limit `zpetna-vazba/` 15 MB a 600 souborů, náhledy jen 3 posledních relací; `tools/zpetna_vazba.py prehled`
  hlídá, při překročení se AI zeptá a po souhlasu `uklid --ano` smaže staré náhledy (text zůstane). Plné PNG má Ondřej u sebe.

- **Spoušť: samotný pravý Ctrl** (Mac: pravý Option), stisk a puštění bez jiné klávesy do 0,9 s. Ondřejovy návrhy nešly:
  PrintScreen ve Windows 11 otevírá Výstřižky (prohlížeč dostane nanejvýš puštění klávesy), Alt+Mezerník otevře nabídku okna,
  Ctrl+Mezerník přepíná jazyk klávesnice (Mac, některé vstupní metody Windows). Klávesa pod Esc má v Soustavě 200 tajné menu;
  F8 je na T460 bez Fn nejspíš režim letadlo (neověřeno). AltGr posílá levý Ctrl, takže psaní @ snímek nespustí.
- **Telefon a tablet: tlačítko 📷** (přetahovací, podržení = nabídka). Gesto, které s ničím nekoliduje, neexistuje
  (tři prsty: iOS kopírovat/vrátit, Android snímek obrazovky). Poloha „kurzoru“ = poslední dotyk mimo tlačítko.
- **Pípnutí** jako značka v hlasovce: snímek 1 800 → 2 600 Hz (2 × 70 ms, rozestup 0,1 s), začátek 1 200, 1 200, 2 600,
  konec 2 600 → 1 200. Tóny pod 4 kHz přežijí Opus z WhatsAppu (16 kHz). Ondřej potvrdil: bez sluchátek, nahlas.
- **Párování**: každá dvojice pípnutí × snímek je kandidát posunu; vybere se posun s nejvíc shodami (±0,15 s jedna k jedné),
  zpřesní mediánem. Pak dostanou čas v hlasovce všechny snímky v jejím rozsahu, i ty s neslyšným pípnutím. Hodiny telefonu
  a počítače se nemusí shodovat. Měření (umělá relace, řeč a hudba aplikace přes pípnutí, Opus 24 kbit/s, ozvěna):
  14/14 snímků správně, chyba 18–31 ms; nalezeno 10 ze 14 pípnutí. Mez zkoušky 50 ms.
- **Hledání tónu**: úzký vrchol spektra (±24 Hz) nad mediánem okolí (120–450 Hz vedle), práh 8, okno 64 ms. První verze
  (podíl celkové energie pásma 300–4 000 Hz) nenašla pod řečí nic.
- **Název** podle Ondřeje + pořadí v relaci a kódy systému a zařízení (`ScrnSht-RRRR-MM-DD_HH-MM-SSa_NNN_APP_s-z.png`);
  místní čas, `a` vždy. Kurzor do názvu ne (dlouhé) – je v metadatech a dokreslený terčíkem.
- **Metadata dvakrát**: JSON vedle snímku (čte AI) a iTXt uvnitř PNG (UTF-8, přežije přejmenování; tEXt neumí češtinu).
- **Relace = podsložka** `AppScrnShts/<RRRR-MM-DD_HH-MM_APP>/` (vlastní výklad zadání „ukládat do AppScrnShts“: jedna relace
  = jedna složka = jeden zip).
- **Zachycení**: přednostně přesný obraz karty (`getDisplayMedia`, `preferCurrentTab`, jednou za relaci „Sdílet“), jinak
  složení z obsahu stránky (plátna včetně WebGL ve stejném snímku po vykreslení, obrázky, pozadí, okraje, text po slovech).
  `html2canvas` a podobné knihovny ne (velké, cizí kód).
- **Ukládání**: Chrome a Edge na počítači do vybrané složky (File System Access, úchyt uložený v IndexedDB, příště „Povolit“);
  jinde do IndexedDB a na konci zip bez komprese (PNG už komprimované je). Sdílení zipu až druhým klepnutím (prohlížeč
  dovolí sdílet jen přímo z klepnutí).
- **Souhlasy na začátku**: úvodní panel s tlačítky Složka / Obraz karty / Monitory / Začít – prohlížeč každé povolení chce
  z klepnutí, nejde je spojit do jednoho. Ondřej tak nemusí nic hledat v nastavení Chromu.
- **Jeden soubor, klasický skript + CommonJS**: Ondřejovy hry běží často ze souboru na disku, kde Chrome moduly (`type="module"`)
  nepustí. Do projektů se kopíruje soubor s číslem verze; git submodul ne (proxy, sestavení do jednoho HTML).
- **„Install as app“ zatím ne**: desktopová aplikace z artefaktu by uměla globální zkratku (na Windows jen Ctrl+Shift nebo
  Alt+Shift + klávesa) a zápis na disk, ale chce přihlášení ke Claude a internet. Ondřej: „téma nechme být“.
