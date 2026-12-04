# LHM HUD ændringer

## 1.1.0 · 4. december 2026

- Topbar med originale Riot-ikoner for guld, tårne og objectives; optagne drake-typer og guld-forskel vises direkte fra LHM-data.
- Nye drakes, barons, heralds, void grubs og tårne giver en kort markering og en meddelelse ved det relevante hold. Historiske hændelser gentages ikke efter genindlæsning, forbindelsesfejl, nyt game eller hop i replayet.
- Scoreboard med spejlede holdtabeller, rolle-/championikoner, level, dødsstatus og separate K/D/A/CS-kolonner. Ind- og udanimationer fortsætter uafbrudt gennem live-opdateringer.
- Logo placeret over minimappet, uden overlap med det centrale scoreboard.
- Stabil opdatering af DOM, billeder og tekst fjerner genopbygningen af logo og kampur ved hver frame.
- Gennemført Setup leverer straks en separat, gemt HUD-kamp. TAKE, preview, grafikvalg og blackout afgør ikke længere, om HUD'en er synlig. Spillerparring følger samme aktive kamp. Eksisterende gemt Setup migreres ved serverstart.
- Blue/red, game og seriescore for den aktive kamp opdaterer HUD'en uden TAKE. Grafikskift bevarer seriescoren.

Kør den opdaterede streamserver sammen med ZIP'en. Ikonkilder og rettigheder står i `hud/assets/objectives/NOTICE.md` og følger med den byggede ZIP.

Automatisk verificering: 48 tests, syntakskontrol og ZIP-build. Det nye layout og objective-animationerne afventer producentens visuelle test i LHM. Grundlæggende native import, visning over LoL og live-kampur/guld er tidligere verificeret i LHM 7.1.1.
