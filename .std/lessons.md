# Lekce projektu Screenshoter

- [spoušť samotnou klávesou] Ignorovat `repeat` téže klávesy (Windows opakuje keydown po ~0,5 s) a nerušit pohybem myši;
  rušit jen jinou klávesou, klikem a kolečkem. (0.1.0 → 0.1.1, `t_screenshoter` část 4, 2026-12-05)
- [nástroj zapínaný z menu aplikace] Co `start()` připojí, musí `vypni()` odpojit (on/disposeAll); jinak každé zapnutí
  zdvojí posluchače. Důkaz cyklem, ne pocitem. (0.2.0, část 5: 14 → 14 posluchačů po 10 cyklech, 2026-12-05)
- [zvuková značka v hlasovce] Pípnout při stisku, ne až když na snímek dojde fronta ukládání. (0.1.1, 2. pípnutí bylo o 318 ms později)
- [revize před první skutečnou zkouškou s člověkem] Čtení kódu + cílená zkouška našly 5 chyb, které by relaci pokazily.
  Ondřejův čas je dražší než hodina revize. (2026-12-05)
- [atestace sw-standardy] U standardu s jednou metrikou (D2) `std attest` bez `--key`; s klíčem `std check` spadne (podnět).
