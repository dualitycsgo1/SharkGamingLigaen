# LHM HUD ændringer

## 1.2.0 · 4. december 2026

- Spejlede sidepaneler med championportrætter, nicks, roller, level og de to faktiske summoner spells. Dødsstatus og respawn-timer følger LHM; manglende cooldown-, HP-, mana- og ultimate-data opfindes ikke.
- Fast logoboks øverst til venstre med Esport Danmark, Shark Gaming Ligaen og Esportligaen. Logoerne roterer hvert niende sekund og krydsfader uden at blive genindlæst ved hvert telemetry-frame. Boksen forbliver synlig sammen med scoreboardet.
- Nye panelindstillinger kan skjule spillerpaneler og partnerlogoer hver for sig.
- Originale summoner-spell-ikoner og officielle partnerlogoer er pakket i ZIP'en med kildeangivelser.
- Dokumenteret LHM 7.1.1-cachefejl: genstart hele LHM efter opdatering af en importeret HUD, så den aktive filversion følger versionsnummeret i listen.

Verificeret med 57 automatiske tests, syntakskontrol, ZIP-build og browserlayout med live-data: 10 spillere, 20 spell-ikoner, ingen manglende billeder og roterende partnerlogo. Den nye ZIP importeres og testes i spillet af produceren.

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
