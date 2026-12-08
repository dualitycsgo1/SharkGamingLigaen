# LHM HUD ændringer

## 1.5.0 · 8. december 2026

- Scoreboardet er reduceret fra 900×300 til 900×240 px. Det viser kun de ti spillere, K/D/A/CS og seks items plus trinket. Holdnavne, holdtal, division, game-nummer, overskrifter og farvede linjer er fjernet fra bunden. Topbaren, 16 px tekst, item-størrelser, ind-/udanimation og den uigennemsigtige baggrund er bevaret.
- Bekræftede champion-locks får en kort portræt- og lysanimation. Hover, første snapshot, genforbindelse og gentagne opdateringer genafspiller ikke tidligere locks. Billeder og animationers DOM-noder bevares under løbende opdateringer; reduced-motion respekteres.
- Studio-draften viser den observerede resttid ved det aktive hold med PICK/BAN. Chrome-bridgen læser kun synlige timer-/slotmarkeringer; der opfindes ingen varighed eller fritløbende nedtælling. Ukendte og mere end fem sekunder gamle timerdata skjules. Draftens tidsopdateringer udløser ikke revisionskonflikter i controlleren.
- LHM's champion select bruger klientens egne timer- og actionfelter. Hvis timerens hold ikke kan bestemmes sikkert, vises den centralt med fasen. Manglende/ugyldige/uendelige eller gamle timere skjules.
- Windows-pakke 1.2.0 indeholder Chrome-bridge 1.2.0 og en opdateret billedguide. Udvidelsen og Drafter-fanen skal genindlæses efter opdatering; Studio-browserkilden genindlæses for at hente den nye renderer.

## 1.4.0 · 7. december 2026

- Scoreboardet viser seks items og trinket pr. spiller med lokale Riot-ikoner, antal og faste slots. Køb, salg og flytninger følger den lokale Live Client API. Ukendt itemdata markeres særskilt og forveksles ikke med tomt inventory.
- Scoreboardet er fortsat 900 px bredt ved skærmens bund, nu 300 px højt med en helt uigennemsigtig baggrund. Navne og statistik bevarer deres 16 px tekst; ind- og udanimationer er bevaret.
- CS kan opdateres enkeltvis fra LHM's eksisterende OCR, når det native scoreboard kan aflæses. Tallet skal passe til Riots friske interval på ti CS. Ellers vises Riots værdi; ingen ekstra API-kald eller OCR startes. LHM har ikke et særskilt tidsstempel på hvert OCR-tal, så præcis løbende CS kan ikke garanteres ved skjult scoreboard eller replayhop.
- Windows-pakke 1.1 genbruger en åben LHM og starter HUD via dens lokale API. Opstart er beskyttet mod dobbelklik og starter ikke en ekstra instans, når porte 1349, 1386 eller 10086 er optaget.
- Den illustrerede guide forklarer opdatering af både HUD og statistikdel. Stop den gamle statistikdel før start af den nye pakke; VPS'en skal ikke genstartes for disse ændringer.

Verificeret med 273 automatiske tests, Windows PowerShell 5.1-opstartstest inklusive samtidige starter og browserkontrol af scoreboardet i 1920×1080. Live-kampen var ikke tilgængelig under denne test; import og endelig spilkontrol foretages af produceren.

## 1.3.1 · 5. december 2026

- Ctrl+Alt+F6 viser/skjuler objective-timere, og der er en tilsvarende LHM-indstilling. Tracking fortsætter, mens de er skjult.
- Ukendte og udløbne objective-timere vises ikke længere som tomme bokse. Kun gyldige fremtidige spawns får en nedtælling, beregnet fra kampuret.
- Divisionsboksen flyttes øverst til højre ved Dragon-timeren. Begge er 72 px høje; området over minimappet er frigjort til spillets native timere og LHM-aflæsning.
- Smalle opake bagplader dækker spillets synlige guldramme, ikoner og timerflap omkring topbaren. Målt på video i 1920×1080; topbarens egne bokse forbliver 72 px høje.
- Scoreboardet er 900×240 px og står helt ved skærmens bund. Det kan være permanent synligt, med 16 px navne/statistik og 28 px championportrætter. Riot-ID-suffix skjules kun i visningen.
- Controlleren har separat global grafiknedtælling, som kan rettes straks og bevares ved TAKE, grafikskift, skjul/vis og genstart. Tydeligt Blue/Red-skift bevarer holdenes serieresultater.

Verificeret med 191 automatiske tests, browserkontrol af controlleren og 1920×1080-layout, live datakontrol samt ZIP-build. Native import og afprøvning af tastetryk i LHM foretages af produceren. LHM's manglende objective-data opfindes ikke: uden gyldige `nextDragonTime`/`nextBaronTime` skjules timerne efter første spawn.

## 1.3.0 · 5. december 2026

- Kompakt topbar (1120×72), scoreboard (1100×300), partnerboks (200×78) og divisionslogo (210×60). Smallere sidepaneler dækker fortsat native spillerfelter med samme portræt- og nickstørrelse.
- To timerfelter viser næste topside-objective og Dragon/Elder. Første spawns følger verificerede 2026-regler for standard Summoner’s Rift; senere spawns bruger LHM’s absolutte OCR-tidspunkter.
- Timerne følger kampuret, afviser udløbne/ugyldige data og beskytter mod gamle OCR-tidspunkter efter replayhop. Manglende oplysninger vises som —.
- Scoreboardets ind-/udanimation, stabile billednoder, logorotation, genveje og 7-sekunders objective-meddelelser er bevaret.


Verificeret med 135 automatiske tests, syntakskontrol, ZIP-build og browserlayout i 1920×1080 med aktuelle spillerdata og særskilte timer-fixtures. Native import og afprøvning i LHM foretages af produceren.

## 1.2.2 · 4. december 2026

- Globale LHM-genveje Ctrl+Alt+F1–F5 til scoreboard, draft, hele HUD'en, spillerpaneler og partnerlogoer. Kombinationerne kan ændres i LHM. Ændring af URL-/uændrede panelindstillinger nulstiller ikke aktive genvejsvalg.
- Sikkerhedsrettelse: kampnummer fra metadata vises kun som tal, og serieformat kan ikke skabe ubundne arrays. Serverens tilsvarende BO-beregning er også afgrænset.
- Den kendte ReDoS-afhængighed `parseuri` er erstattet af en lokal adapter med native `URL`, længdegrænse og regressionstests. Socket.IO 2-kompatibilitet med LHM er bevaret; rene `npm ci`-installationer og både polling- og WebSocket-forbindelser verificeres.
- Node-serverens live-streams begrænser ventende data til langsomme klienter. Lokal spillerstatistik afviser proxy-markerede requests; en offentlig proxy skal selv blokere statistik-endpointet.
- Workerens netværksadgang er begrænset, og CI kontrollerer nu kendte dependency-sårbarheder. Se repoets README for omfang og testbegrænsninger.

Verificeret med 119 tests, syntakskontrol, ren HUD-installation, 0 dependency-advarsler for HUD/worker og lokale LHM-protokolforbindelser. Native HUD-import og tastetryk under spillet foretages af produceren.

## 1.2.1 · 4. december 2026

- Rettet gentagne drake-popups: LHM's separate draketæller bruges frem for længden af OCR-ikonlisten. Et falsk Ocean-ikon med `dragonCount: 0` kan ikke udløse en hændelse.
- Allerede registrerede objectives huskes gennem fald/stigninger i tællere, manglende data og genforbindelse. Kun en ny kamp eller et reelt hop i kampuret starter en ny tidslinje.
- Objective-meddelelser vises i 7 sekunder. En kort læsefejl forkorter ikke en aktiv visning, og udløb på én side flytter/genstarter ikke den anden sides animation.
- Rettet K/D/A/CS som stod på 0: den lokale Node-server læser Riots originale spillerstats, som LHM 7.1.1 ellers kan overskrive med OCR-nuldata. Friske data matches på spilleridentitet, hold og champion. Ukendte stats vises som —.
- Den opdaterede server skal køre på spil-/observer-pc'en sammen med HUD'en. Statistikforbindelsen er uafhængig af kampmetadata, så en VPS kan fortsat levere hold og grafikindstillinger.

Verificeret med automatiske regressionstests for ustabile drake-tællere, 7-sekunders køer, spillerparring, Neeko-forklædning og lokal HTTP-adapter. Browserkontrol med den igangværende kamp viste korrekte K/D/A- og CS-tal for alle 10 spillere. Den nye ZIP importeres og testes i LHM af produceren; den lokale Node-server skal genstartes for at aktivere statistikadapteren.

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
