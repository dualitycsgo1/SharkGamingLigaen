# Shark Gaming Ligaen · LHM HUD

**Til castere:** Brug den [samlede Windows-pakke fra HUD-releasen](https://github.com/dualitycsgo1/SharkGamingLigaen/releases/tag/HUD). **Pakke 1.2.0 / HUD 1.5.0 · 8. december 2026** indeholder HUD, Chrome-bridge, lokal statistik, portable Node og en billedguide. Pak ud, kør `01-Foerste-gang.cmd` én gang og derefter `02-Start-kamp.cmd` på observer-pc’en. Statistik kører i baggrunden og stoppes med `04-Stop-statistik.cmd`. En separat producer-pc bruger `03-Aabn-controller.cmd`.

1920×1080 LoL HUD i Sharks CVI. Transparent game-overlay, uigennemsigtigt scoreboard og champion select. LHM's LoL-addon på port 1350 leverer kampdata. Streamserveren leverer spillerparringer, hold, logoer og seriescore via SSE. En lokal læseadapter på spil-pc'en leverer K/D/A, items og Riots CS i trin på 10 fra Live Client API. HUD’en supplerer CS med brugbare tal fra LHM’s eksisterende OCR; den bruger ikke OCR-nuldata som erstatning for de øvrige stats. Spillerstatistik gemmes ikke i produktionstilstanden eller sendes via metadata-SSE.

## Importér

1. Download [SharkGamingLigaen-LoL-HUD.zip fra HUD-releasen](https://github.com/dualitycsgo1/SharkGamingLigaen/releases/download/HUD/SharkGamingLigaen-LoL-HUD.zip), eller brug filen i Windows-pakkens `HUD`-mappe. Behold ZIP-filen samlet.
2. I Lexogrine HUD Manager: **HUDs → Add new HUD**, vælg ZIP-filen (eller træk filen ind).
3. Åbn HUD-indstillingerne. Under **Shark Gaming Ligaen** sættes **Streamserver URL**, fx `http://127.0.0.1:3000` eller jeres VPS-adresse.
4. Aktivér LHM's indbyggede League of Legends-integration på spil-/observermaskinen. Følg LHM's krav til spilopløsning og synlige scoreboard/objective timers.
5. Vælg kampen i streamafviklerens Setup, og tryk **Klargør produktion**. HUD'en bruger straks den valgte kamp uden TAKE. Kampen gemmes uafhængigt af preview, program og blackout. **Byt blue / red side** i Studio opdaterer HUD'en straks; Studio-grafikken i OBS skifter fortsat først ved TAKE.
6. Åbn **Indstillinger → LHM spillerparring** i streamafvikleren. Indtast spillerens in-game navn/Riot ID, hvis det afviger fra det tag, der skal vises. Samme tag bruges automatisk, hvis feltet er tomt.
7. Start HUD'en fra LHM. Slå scoreboard til i HUD-indstillingerne, når det skal vises.

**Opdatér til HUD 1.5.0:** Kør den gamle pakkes `04-Stop-statistik.cmd`, importér den nye `HUD/SharkGamingLigaen-LoL-HUD.zip`, og luk derefter hele LHM. Kør den nye pakkes `02-Start-kamp.cmd`. En gammel statistikservice på port 3000 bliver ellers genbrugt, så nye datafunktioner kan mangle. En manuelt startet `Start-statistik.cmd` stoppes med Ctrl+C i sit vindue. Casterne skal ikke selv genstarte VPS’en ved pakkeopdatering.

LHM 7.1.1 kan beholde gamle HUD-filer i sin RAM-cache, selvom listen viser det nye versionsnummer. Stop/start af overlayet alene rydder ikke denne cache. Windows-pakkens startfiler genbruger en kørende LHM-instans og starter HUD’en gennem dens lokale API. Gentagne klik starter ikke endnu en LHM-proces og undgår dermed dobbelte instanser på port 1386/10086. Hvis en port er optaget af et andet program, vises en fejl; programmet stoppes ikke automatisk.

Fra **1.3.2** er lokal spiltelemetri og VPS-metadata uafhængige: et udfald på VPS’en dæmper ikke friske spildata eller skjuler lokale respawntal. Seriescore og blue/red-byt nulstiller heller ikke kendte objective-timere. Nyt game, ny kampopsætning og hop i replayet behandles fortsat som nye tidslinjer.

## Tastaturgenveje

Standard-HUD'en indeholder globale LHM-genveje:

| Genvej | Funktion |
| --- | --- |
| Ctrl+Alt+F1 | Vis/skjul scoreboard |
| Ctrl+Alt+F2 | Vis/skjul draft |
| Ctrl+Alt+F3 | Vis/skjul hele HUD'en |
| Ctrl+Alt+F4 | Vis/skjul spillerpaneler |
| Ctrl+Alt+F5 | Vis/skjul partnerlogoer |
| Ctrl+Alt+F6 | Vis/skjul objective-timere |

Kombinationerne kan ændres i LHM's keybind-indstillinger; eksisterende brugerbindings har forrang. Brug venstre Ctrl og venstre Alt. HUD'en skal være startet. LHM kan registrere flere actions på samme kombination, så undgå at genbruge en kombination fra en anden aktiv HUD. Genvejene ændrer den aktive visning, mens indstillingspanelets checkbokse viser de gemte startværdier. Ændrer du en checkbox, anvendes dens nye værdi straks. Genindlæsning starter igen fra panelindstillingerne; ændring af en server-URL nulstiller ikke de aktive genvejsvalg. Flere separat åbnede visninger har hver deres midlertidige valg og kan derfor have forskellige udgangstilstande.

Brug standard-HUD'en for at kunne skifte alle fem visninger. De særskilte `scoreboard`- og `draft`-varianter er fastlåst til deres navngivne visning. Champion select skifter automatisk til draft som før. LHM's keybind-format og eventhåndtering er verificeret, og toggle-logikken er regressionstestet; native tastetryk under spillet skal afprøves efter import.

Spillere matches på identitet og side, aldrig på placeringen i API-listen. Hvis et navn ikke kan matches entydigt, vises API-navnet. Champions og kampstatistik følger altid spillets data. I champion select bruger spillerkort, bans og timer samme verificerede blue/red-fordeling. Hvis klientens holddata ikke entydigt angiver siderne, beholdes `myTeam` til venstre og `theirTeam` til højre, mens timeren vises neutralt centralt. Kontrollér sidesætningen i en testdraft inden udsendelse.

## Draft-timer og låste valg

Fra **1.5.0** får nye, bekræftede champion-select-valg en kort lock-animation. I LHM kræver det en afsluttet action fra klienten; hover, første snapshot og genforbindelse genafspiller ikke tidligere locks. LHM's draft-timer bruger klientens egen resttid. Ved verificeret sidefordeling og kendt aktiv side vises den ved holdet; ellers vises en neutral faseklokke centralt. Der er ingen ny indstilling.

Et vellykket svar fra LHM er ikke alene bevis på friske klientdata: addon kan returnere en gammel session fra sin cache. Timeren skjules derfor, hvis hverken målt resttid, fase eller kildens tidsstempel ændrer sig i mere end fem sekunder. Det kan også ske under pause, hvis klienten ikke fornyer tidsstemplet. En ny måling viser timeren igen uden at starte en gættet nedtælling.

Studio-grafikkens Drafter-feed bruger **Chrome-bridge 1.2.0** eller serverens draft-worker. Den viser observeret resttid med **PICK/BAN** ved en entydigt aktiv holdside. Manglende, ukendt eller over fem sekunder gammel timer skjules. Der startes ingen selvstændig nedtælling, så pause og genåbning følger kildens viste tid. Lock-animationer kræver Drafter's bekræftede låsemarkering; mobillayout uden lock-bevis viser champion uden en opdigtet lock-animation. Ved pakkeopdatering skal udvidelsen opdateres/genindlæses, og både Drafter-fanen og controlleren genindlæses.

## Grafik og objective-hændelser

Topbaren fylder 1120×72 px. Kills, guld, spillernavne og statistik beholder tydelig skrift. Sidepanelernes bredde er 132 px med uændret højde, så de stadig dækker spillets native paneler.

Fra **1.5.0** er scoreboardet **900×240 px**, centreret helt ved skærmens bund, med en helt uigennemsigtig baggrund. Det viser kun spillerrækker med K/D/A, CS, items og trinket. Holdnavne, hold-guld, hold-kills, division, game-nummer, overskrifter og farvede topstreger er fjernet fra bundpanelet. Topbaren er uændret. Scoreboardet kan stå fremme via Ctrl+Alt+F1, indtil produceren skjuler det igen. Spillernavne og statistik er 16 px, portrætter 28 px; Riot-ID'ets `#tag` udelades kun visuelt, mens den fulde identitet bevares til matching. Divisionsboksen står øverst til højre, lige ved siden af Dragon-timeren med 10 px mellemrum. Begge bokse er 72 px høje og flugter med topbaren. Timerens plads er fast, så divisionsboksen ikke flytter sig, når timeren skjules.

Topbaren viser originale LoL-ikoner, holdenes guld og guldforskel samt tårne og kills. Under hvert hold vises optagne drake-typer, baron, herald og void grubs. Scoreboardet bruger spejlede spillerrækker med rolleikon, championportræt, level, spillernavn og separate K/D/A/CS-kolonner. Under hver spiller vises **seks item-slots og en trinket**, med antal på stakke over én. Slots og billeder genbruges, når spilleren køber eller sælger; en opdatering starter ikke ind-animationen igen. Tomme slots er mørke. Ukendte eller forældede inventory-data vises som **ITEMS —**, så de ikke ligner et tomt inventory. Ukendte item-ID’er får et neutralt spørgsmålstegn. Item-ikoner forbliver tydelige, også når spilleren er død. Scoreboardet animeres ind og ud i det centrale bundområde.

Nye drakes, barons, heralds, grubs og ødelagte tårne udløser en kort markering og en **7-sekunders** holdmeddelelse. Det numeriske `dragonCount`, også 0, afgør drake-antallet, når feltet findes; ikonlisten bruges kun til type, når den stemmer med antallet. Tidligere registrerede antal huskes gennem OCR-udsving, manglende frames og forbindelsesfejl, så samme objective ikke annonceres igen ved et fald efterfulgt af en stigning. Meddelelser afspilles ikke bagud ved opstart, genindlæsning, afbrudt addon-forbindelse, nyt game eller hop i replayet. Et hold viser højst én meddelelse ad gangen, og de to sides animationer har separate faste DOM-containere. Billeder og øvrige DOM-elementer genbruges ved statistikopdateringer for at undgå blink. Reduceret bevægelse i systemindstillingerne respekteres.

Ikonerne følger med ZIP'en og kræver ikke adgang til en ekstern billedserver under udsendelsen. Riot/CommunityDragon-kilderne står i `assets/objectives/NOTICE.md`; item-kilderne står i `assets/items/NOTICE.md`.

## Objective-timere

To kompakte timerfelter flankerer topbaren. Venstre felt viser det nærmeste kendte objective på Baron-siden (Grubs → Herald → Baron); højre felt viser Dragon eller Elder. Kun gyldige kommende nedtællinger vises: ved spawn eller manglende data forsvinder feltet helt. En nedtælling under 30 sekunder får en rolig markering. Første spawns er mærket **FIRST SPAWN**. **Ctrl+Alt+F6** eller **Skjul objective-timere** i LHM skjuler/viser felterne uden at stoppe deres tracking. Vis igen genskaber kun timere med et fortsat gyldigt fremtidigt tidspunkt.

LHM's `nextBaronTime` og `nextDragonTime` er absolutte tidspunkter i kampuret, ikke resterende sekunder. HUD'en trækker det aktuelle kampur fra, så pause og replayhastighed følges. Udløbne, manglende eller forældede værdier vises som **—**, aldrig som et ubevist LIVE. Ved replayhop sættes uændrede OCR-tidspunkter i karantæne, indtil kilden leverer et nyt tidspunkt. Opdateringer genbruger DOM og billeder.

Første spawns bruger standardreglerne for **Summoner's Rift 2026** i `CLASSIC` / `Map11`: Dragon 5:00, Grubs 8:00, Herald 15:00 og Baron 20:00. Direkte LHM-tidspunkter har forrang. Grubs-/Herald-felter forsvinder, når den planlagte første spawn er passeret; addon leverer ikke deres faktiske respawn- eller live-status. Gamle replays og alternative køer kan have andre spawnregler. LHM oplyser ikke en pålidelig patch-/køidentitet, så denne standardprofil er beregnet til aktuelle turneringskampe. Brug **Slå planlagte førstespawns fra** i LHM-indstillingerne ved ældre replays eller andre køer; direkte LHM-timere forbliver aktive.

Senere Baron-/Dragon-spawns kræver, at LHM kan aflæse spillets synlige objective-timere. Native timerdata kan mangle, selvom andre kampdata fungerer. `nextBaronTime` og `nextDragonTime` er absolutte tidspunkter i kampuret; de trækkes fra `gameTime`, så pauser og replayhastighed respekteres. Der udledes ikke nye respawntidspunkter fra ustabile OCR-tællere eller popup-tidspunktet. Elder følger det faktiske `nextDragon`-felt. Slå **Neutral Timers** til i spillet og frihold timerområdet over minimappet til aflæsning; divisionsboksen er derfor placeret øverst til højre fra 1.3.1. Kravet om synlige native paneler er beskrevet i [LHM's guide](https://guide.lhm.gg/docs/lhm-basics/league-of-legends-premium-hud/#using-second-pc-for-data-read).

Regelkilder: [Riot 25.09: Grubs og Herald](https://www.leagueoflegends.com/en-us/news/game-updates/patch-25-09-notes/), [Riot 26.1: Baron og øvrige epic spawns](https://www.leagueoflegends.com/en-gb/news/game-updates/patch-26-1-notes/), [Riot 9.23: Dragon](https://www.leagueoflegends.com/en-us/news/game-updates/patch-9-23-notes/).

## Spillerpaneler og partnerrotation

To spejlede spillerpaneler ligger over spillets native sidepaneler ved 1920×1080. De viser champion, nick, rolle, level og de to valgte summoner spells. Spillerparring bruger fuldt Riot ID og side; visningen af nick udelader Riot-tagget. Ved dødsfald vises det faktiske `respawnTimer` fra addon. Forældede data viser ikke en fortsat nedtælling.

Det verificerede LHM 7.1.1 spectator-feed sender **ikke** resterende summoner-cooldowns, ultimate-readiness eller HP/mana for alle spillere. Spell-ikonerne angiver valg, ikke om en spell er klar. Ingen timere eller healthbars estimeres. De dækkede native health-/manafelter erstattes derfor ikke. Brug **Skjul spillerpaneler**, hvis spillets egne felter skal være synlige.

En fast 200×78-boks øverst til venstre, over spillerpanelet og ved siden af topbaren, roterer mellem Esport Danmark, Shark Gaming Ligaen og Esportligaen hvert niende sekund med bløde overgange. Den bliver stående, når scoreboardet vises. Billednoder genbruges gennem telemetri-opdateringer. **Skjul partnerlogoer** slår boksen fra. Logoerne er hentet fra organisationernes officielle sider og følger med ZIP'en; kilder står i `assets/partners/NOTICE.md`.

Datakilder: [Lexogrines offentlige spillertyper](https://github.com/lexogrine/league_of_legends_react_hud/blob/main/src/api/interfaces.ts), [Riot Live Client Data API](https://developer.riotgames.com/docs/lol#game-client-api_live-client-data-api). Statiske cooldown-værdier i Data Dragon er ikke en spillers resterende cooldown og bruges ikke som sådan.

## Forbindelser

LHM Socket.IO: samme host, standardport **1349**. LoL-addon: samme host, **1350**. Query-parametrene `port` og `addonPort` kan ændre disse. `server` kan sætte streamserverens URL uden HUD-panelet.

**Lokal scoreboard-statistik:** Brug normalt Windows-pakkens **`02-Start-kamp.cmd`** på spil-/observer-pc'en. Den inkluderede Node-runtime starter statistik i baggrunden. Alternativt kan **`Start-statistik.cmd`** eller `npm run stats` fra projektroden bruges manuelt; her kræves Node.js 22.9+ og et åbent terminalvindue. Servicen kræver ingen npm-pakker, `.env`, login eller VPS-forbindelse. Controlleren og de øvrige grafiske browserkilder bliver på VPS'en.

HUD’en læser `http://127.0.0.1:3000/api/lol/player-stats` hvert halve sekund. Brug HUD **1.5.0** og statistikservicen fra pakke **1.2.0** sammen; pollingfrekvensen er uændret. `/health` viser, om statistikservicen kører. Ved en optaget port kan den startes med `npm run stats -- --port 3001`; sæt derefter **Lokal statistikserver** til `http://127.0.0.1:3001`. Query-parameteren `statsServer` kan også vælge porten. **Streamserver URL** skal fortsat pege på VPS'en. LHM-addon, alle in-game-tal og objektivtimere forbliver lokale.

Adapteren læser kun den faste `https://127.0.0.1:2999/liveclientdata/allgamedata`, som bruger Riots lokale selvsignerede certifikat. Den accepterer ingen eksterne upstream-adresser og leverer kun spilleridentitet, hold, champion, kampur, scores og normaliserede item-ID’er, slots og antal. Endpointet tillader kun loopback-klienter og de tilladte HUD-origins. Data skal være friske og passe til kampuret; spillere matches entydigt på identitet, hold og champion. Manglende, forældede eller tvetydige data vises som **—**, ikke 0. En fejl her blokerer ikke LHM's øvrige grafik eller telemetri.

Statistikservicen binder kun `127.0.0.1` og afviser fremmed Host, ukendte browser-origins samt alle `X-Forwarded-*`, `Forwarded` og `X-Real-IP`-headers. Kun `http://localhost:1349` og `http://127.0.0.1:1349` tillades som browser-origins, også ved preflight/PNA. Hvis observer-pc'en har en offentlig reverse proxy, skal den blokere `/api/lol/player-stats` eksplicit; en transparent lokal proxy uden headers kan ikke skelnes fra lokale kald. HUD'en skal kontakte statistikservicen direkte på loopback-adressen. Den har ingen indstilling til eksternt bind eller ændret upstream.

Streamserveren på VPS tillader som standard metadata-læsning fra `http://localhost:1349` og `http://127.0.0.1:1349`. Ved en anden LHM-host kan `LOL_HUD_ORIGINS` ændre VPS'ens liste; det ændrer ikke den lokale statistikservices faste origins. Produktionsnøgler skal aldrig sættes i HUD-URL'en. VPS'en leverer kun metadata til in-game-HUD'en; LHM og spilforbindelsen forbliver lokale hos produceren.

## Datadækning og verificering

Hold-kills, tårne, drakes, barons, heralds, spilur, champion og level følger felterne i Lexogrines offentlige LoL-template. Spilleres K/D/A, items og CS-grundtal hentes fra Riot via den lokale adapter. Tårne beregnes efter template-konventionen, hvor ødelagte tårne registreres under den ejende side.

**CS pr. 1:** Riots Live Client leverer CS afrundet ned til nærmeste 10. Når spillets native scoreboard er synligt, kan LHM’s eksisterende OCR levere et mere præcist tal. HUD’en bruger kun en brugbar aflæsning fra frisk LHM-telemetri, som ligger i samme interval på 10 som det friske Riot-tal. Ellers vises Riot-tallet. LHM leverer ikke et tidsstempel per OCR-tal, så et tal kan stå stille frem til næste aflæsning. Der startes ingen ekstra OCR-proces, og hverken LHM’s eller statistikservicens polling øges. At vise vores HUD-scoreboard alene gør ikke spillets native scoreboard synligt for aflæsning.

HUD'en understøtter et numerisk `statistics.blue.gold` / `statistics.red.gold`. Felterne og deres visning er verificeret med LoL-observeren i LHM 7.1.1. Hvis et felt mangler, vises `—`; der estimeres ikke guld. Grubs vises kun, når addon leverer det understøttede felt. Dette er ikke dokumenteret feature-paritet med Sapphire/Premium.

Ved afbrudt addon-forbindelse bevares sidste komplette frame, og en diskret ravfarvet prik markerer forældede data. Ved mistet VPS-forbindelse bevares den senest modtagne holdopsætning, mens lokale spildata fortsætter. ZIP-struktur, build, automatiske tests, native import og synlig HUD over LoL-observeren er verificeret med LHM 7.1.1.

## Byg ZIP

```sh
npm ci --prefix lhm
npm run pack --prefix lhm
node scripts/build-stats-helper.mjs
npm test
```

Buildet skriver `releases/SharkGamingLigaen-LoL-HUD.zip`. Manifest, HTML, JS, CSS, panel, keybinds og thumbnail ligger direkte i ZIP-roden. Ingen Node-server installeres i LHM.

Kilder: [officiel LoL-template](https://github.com/lexogrine/league_of_legends_react_hud), [HUD-import](https://guide.lhm.gg/docs/lhm-basics/huds/), [LoL-konfiguration](https://guide.lhm.gg/docs/lhm-basics/games-configurations/league-of-legends/).
