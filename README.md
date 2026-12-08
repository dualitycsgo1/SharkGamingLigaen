# Shark Gaming Ligaen · Stream Control

Browserbaseret streamafvikler til OBS med fire faste browserkilder, separat preview/program og Shark Gaming Ligaens CVI. Kører på Node.js 22.9+ uden npm-afhængigheder og uden buildtrin.

## Castere og producere: hent den samlede Windows-pakke

Hent **[SharkGamingLigaen-Casterpakke-Windows.zip fra HUD-releasen](https://github.com/dualitycsgo1/SharkGamingLigaen/releases/tag/HUD)**. Pak hele ZIP-filen ud med **Udpak alle**, og behold mappen et fast sted. Pakken indeholder HUD, Chrome-bridge, lokal statistik, en SHA256-verificeret portable Node-runtime og [billedguiden](docs/SharkGamingLigaen-Guide.pdf). Ingen separat Node-installation eller npm-kommandoer er nødvendige. Kræver Windows 10/11 x64 samt League, LHM og Google Chrome.

| Dobbeltklik | Brug |
| --- | --- |
| `01-Foerste-gang.cmd` | Åbner engangsvejledningen, LHM og Chromes udvidelser. Importér HUD-ZIP’en, indlæs `Chrome-bridge`, og godkend serveradgang som beskrevet i guiden. |
| `02-Start-kamp.cmd` | På League/observer-pc’en: starter lokal statistik i baggrunden og åbner LHM + VPS-controlleren. Vælg selv kampen/replayet og start HUD’en i LHM, hvis nødvendigt. |
| `03-Aabn-controller.cmd` | Åbner kun controlleren i Chrome - fx på producerens separate pc. |
| `04-Stop-statistik.cmd` | Stopper den lokale statistikproces, som denne pakke har startet. VPS’en, LHM og Chrome bliver kørende. |

**Nyt i Windows-pakke 1.2.0 / HUD 1.5.0 · 8. december 2026:** Scoreboardet er nu **900×240 px**, centreret helt ved bunden på en uigennemsigtig baggrund. Det viser kun spillere, K/D/A, CS, seks items og en trinket per spiller. Holdnavne, holdtotaler, division, game-nummer og overskrifter er fjernet fra bundpanelet; topbaren er uændret. CS kan vises pr. 1, når spillets native scoreboard er synligt, og LHM aflæser et brugbart tal. Ellers bruges Riots CS i trin på 10. Der tilføjes ingen OCR-proces, og pollingfrekvensen ændres ikke.

**Draft:** Bekræftede, låste valg får en kort animation. Det aktive hold får en **PICK/BAN-timer** med resttiden fra kilden. Manglende, ukendt eller over fem sekunder gammel timer skjules; der gættes ikke en ny nedtælling. Hover, første visning og genforbindelse afspiller ikke gamle lock-animationer. Opdatér **Chrome-bridge** fra den nye pakke, klik **Genindlæs** på `chrome://extensions`, og genindlæs både Drafter og controlleren.

LHM’s **Streamserver URL** sættes til `http://178.83.164.129:3000`; **Lokal statistikserver** sættes til `http://127.0.0.1:3000`. Startvinduet kan lukkes, mens statistik fortsætter. Startfilerne genbruger en kørende LHM-instans og starter HUD’en gennem den, så gentagne klik ikke åbner flere LHM-processer med konflikter på port 1386/10086. En allerede kørende statistikservice genbruges også; andre programmer på port 3000 stoppes aldrig automatisk.

**Opdatér fra en tidligere pakke:** Kør den gamle pakkes `04-Stop-statistik.cmd`, importér den nye `HUD/SharkGamingLigaen-LoL-HUD.zip` i LHM, og luk derefter hele LHM for at rydde cachen. Kør den nye pakkes `02-Start-kamp.cmd`. En gammel statistikservice på port 3000 bliver ellers genbrugt, så nye datafunktioner kan mangle, selvom HUD’en er opdateret. En manuelt startet `Start-statistik.cmd` stoppes med Ctrl+C i sit vindue. Casterne skal ikke selv genstarte VPS’en ved pakkeopdatering. Chrome kræver manuel engangsgodkendelse og genindlæsning af udvidelsen efter opdatering.

## Teknisk: start en controller-server

1. Installér **Node.js 22.9 eller nyere** fra [nodejs.org](https://nodejs.org/).
2. Hent repository via **Code → Download ZIP**, pak det ud, eller klon:
   ```sh
   git clone https://github.com/dualitycsgo1/SharkGamingLigaen.git
   cd SharkGamingLigaen
   ```
3. Ved en ny installation: opret første login-brugere med `scripts/bootstrap-auth.mjs` som beskrevet nedenfor. Har administratoren allerede oprettet konti, springes dette over.
4. Kør `npm start`, åbn **http://127.0.0.1:3000**, og log ind. Behold terminalen åben under produktionen.

Windows: dobbeltklik `Start-Shark.bat`. macOS: kør `./Start-Shark.command` fra Terminal (eller `npm start`). Ingen `npm install` er nødvendig. `Ctrl+C` stopper serveren.

## Teknisk: separat statistik uden Windows-pakken

Castere bør bruge Windows-pakken ovenfor. Følgende er den manuelle mulighed for udviklere og alternative installationer.

På observer-pc'en køres League, LHM og den lille statistikservice. Dobbeltklik **`Start-statistik.cmd`** på Windows, eller kør **`npm run stats`** fra projektmappen. Node.js 22.9+ er det eneste krav; der kræves ingen installation af npm-pakker, login, `.env` eller forbindelse til VPS'en. Behold vinduet åbent under kampen. Den lokale controller skal ikke startes.

Statistikservicen lytter kun på `http://127.0.0.1:3000` og leverer `GET /api/lol/player-stats` til den allerede importerede HUD. `/health` viser, om servicen kører; uden en aktiv League-klient svarer statistik-endpointet med 503. Hvis porten er optaget, vælg fx `npm run stats -- --port 3001`, og sæt **Lokal statistikserver** i LHM til `http://127.0.0.1:3001`. Brug fortsat VPS-adressen som **Streamserver URL**.

Alle in-game-data forbliver lokale: LHM-addon på port 1350 leverer blandt andet spilur, objectives og timerfelter; statistikservicen læser K/D/A, items og Riots CS i trin på 10 fra League på port 2999. HUD’en kan supplere CS med en brugbar aflæsning fra LHM’s eksisterende OCR. VPS'en leverer hold-/seriemetadata og afvikler controlleren og de øvrige grafiske browserkilder. Statistikservicen har ingen controller, konti eller private nøgler og accepterer kun direkte loopback-kald samt browserkald fra `http://localhost:1349` og `http://127.0.0.1:1349`.

## Login og administration

Kontrolpanelet og LHM-spillerparring kræver login. **Producer** kan klargøre og afvikle produktionen, styre bridge og hente HUD'en. **Admin** kan desuden administrere login-brugere og Google Sheets-nøglen under **Forbindelse & OBS**. Der følger ingen standardbrugere eller standardadgangskoder med repositoryet.

Første konti oprettes lokalt på serveren med `scripts/bootstrap-auth.mjs`. Scriptet læser et JSON-array fra standard input; hvert element skal have `username`, `role` (`admin` eller `producer`) og en privat `password` på 12–256 tegn. Forbered input i en fil uden for repositoryet, som kun administratoren kan læse. På macOS/Linux:

```sh
node --env-file-if-exists=.env scripts/bootstrap-auth.mjs < /privat/shark-users.json
```

På Windows/PowerShell:

```powershell
Get-Content -Raw -LiteralPath 'C:\privat\shark-users.json' | node --env-file-if-exists=.env scripts/bootstrap-auth.mjs
```

Scriptet gemmer password-hashes i `DATA_DIR/auth-users.json` og overskriver ikke eksisterende brugere. Fjern den private inputfil efter brug; adgangskoder må ikke skrives i kommandoargumenter, Git eller logs. Senere konti håndteres under **Login-brugere**. Se [VPS-guiden](deploy/README.md) for serviceejerskab og bootstrap på en installeret server.

Login bruger en 12-timers serversession med HttpOnly-cookie. Browseren gemmer ikke producentnøgler i sessionStorage. Logout, udløb eller ændring af en brugers adgang lukker brugerens private feeds; log ind igen for at fortsætte. **Hent LHM HUD** linker til [HUD-releasen med import-ZIP](https://github.com/dualitycsgo1/SharkGamingLigaen/releases/tag/HUD).

Under **Google Sheets** kan Admin gemme en ny servernøgle uden genstart. Feltet viser kun, om en nøgle er konfigureret, aldrig den eksisterende nøgle. Ændringen gemmes privat i `DATA_DIR/service-config.json`; `.env` er fallback for en installation uden en gemt runtime-nøgle. Sheets-nøglen skal have adgang til divisionsarkene og tillade serverens udgående adresse, hvis den er IP-begrænset.

## OBS

Opret fire scener med hver sin **Browser Source**, bredde **1920**, højde **1080**, 60 FPS:

| OBS-scene | Browser-URL | Indhold |
| --- | --- | --- |
| Pause | `http://127.0.0.1:3000/output/pause` | Holding, kampkort, stilling, kampprogram og countdown |
| Studio | `http://127.0.0.1:3000/output/studio` | Transparent draft med billeder, lineups og kampbar |
| Interview | `http://127.0.0.1:3000/output/interview` | Fuldskærm med spillertag, rolleikon og holdlogo |
| In Game | `http://127.0.0.1:3000/output/ingame` | Sponsor-playlist på transparent baggrund |

Slå **“Luk kilde, når den ikke er synlig” fra**. De faste URL'er ændrer sig ikke fra kamp til kamp. Brug ikke `?bus=preview` i OBS. In Game lægges oven på gameplay. Studio er et transparent lag efter Setup. Kilderne sender grafik, ikke video eller lyd.

Programkilder kræver ikke login. De modtager kun renderdata for den valgte kanal via `/api/output/events?channel=…&bus=program`; setup, preview, draft-room og loginoplysninger følger ikke med. Blackout sender ikke den skjulte scenes indhold. `?bus=preview` og det tilsvarende preview-feed kræver en aktiv session. LHM's `/api/lol/state` og `/api/lol/events` er fortsat offentlige metadatafeeds med den eksisterende origin-begrænsning; lokale spillerstats beholder deres loopback-begrænsning.

**TAKE skifter ikke scene i OBS.** Det publicerer preview til program for den valgte browserkilde. OBS-scener skiftes i OBS/Stream Deck som normalt. Der er ikke en obs-websocket-integration i denne version.

## Setup og afvikling

1. Åbn **Setup** i venstremenuen.
2. Vælg division og derefter kamp fra kampprogrammet. Serieformatet læses fra **Kampoverblik, kolonne H**. Hvis det mangler eller er ugyldigt, skal du vælge **BO1, BO3 eller BO5** i Setup.
3. Indsæt draft-URL, inklusive `?game=1` (eller det aktuelle game), og vælg sekunder per indslag.
4. Tryk **Klargør produktion**. LHM-HUD'en får straks kampens hold, logoer, spillere og seriescore og kræver ikke TAKE. Pause og Studio klargøres i preview, og Interview får kampens spillerliste; OBS-program ændres ikke.

**Pause:** Preview står stille på det valgte indslag. Aktivér **Automatisk rotation**, tryk **Opdatér preview → TAKE**. Program roterer herefter gennem:

- Næste kamp.
- Divisionens stilling med de to hold fremhævet.
- Øvrige kampe på dagens dato i **Europe/Copenhagen**; den valgte kamp udelades. Ved ingen kampe vises en tydelig tom oversigt.
- Begge holds teoretiske placering ved sejr/nederlag.
- Holdkort for hold 1 og hold 2.

Et klik på et enkelt indslag klargør en fast grafik i preview og slår rotation fra i dette preview. Den igangværende programrotation fortsætter indtil næste TAKE. Alle OBS-klienter deler samme rotationsstart.

**Global nedtælling** er tilgængelig på alle controllerens faner. Skriv minutter:sekunder og vælg **Anvend tid**; det ændrer straks den fælles tid i preview og program uden TAKE. Start, Pause og Nulstil styrer samme ur. Anvend tid bevarer Kører/Pause; Nulstil sætter uret på pause og gendanner senest anvendte tid. TAKE, grafikskift, skjul/vis, Setup og servergenstart nulstiller aldrig nedtællingen. Et kørende ur fortsætter også, mens grafikken er skjult eller genindlæses. Vis/skjul timer på en grafik ændrer kun synligheden. Tiden gemmes i serverens produktionstilstand; en eksisterende timer bevares ved opgraderingen. Dette ur er uafhængigt af LoL-kampuret og objective-timerne.

Scenarier giver **3 point for sejr og 0 for nederlag**. Regel 6.5 afgør pointlighed: to hold sammenlignes på indbyrdes opgør, tre eller flere på en intern pointstilling. Derefter bruges samlet map-difference fra alle afsluttede kampserier. Når en gruppe deles, starter de resterende pointlige hold forfra med indbyrdes opgør/intern stilling. Uafgjorte grupper vises som interval; administratorerne fastsætter tiebreaker-kampe. Alle mulige slutscorer medregnes (fx 2–0 og 2–1 i BO3), begrænset af allerede spillede maps. Derfor kan et interval også skyldes den endnu ukendte mapscore. Øvrige kampe fastholdes, og afsluttede kampe får ikke point igen. Manglende mapresultater giver ingen projektion. Den almindelige stillingsgrafik viser fortsat placeringerne fra Google Sheets.

**Studio:** Et transparent lag til kamerabilledet med live draft, holdkort, kampbar eller rent kamera. Vælg grafik → kontrollér preview → TAKE. Live picks og bans fortsætter efter TAKE, men skifter aldrig automatisk grafik. Holdnavne og logoer kommer fra Setup. Hold 1 sættes som blue side; **Byt blue / red side** opdaterer LHM-HUD'en straks og klargør Studio-grafikkens sidefordeling i preview. Studio-grafikken kræver fortsat TAKE. Draft-slotnumre er pick-slots, ikke bekræftede spillerroller.

**Skjul output** gør den valgte browserkilde transparent. TAKE viser den igen. TAKE skifter ikke scene i OBS. In Game er uændret.

## Serieresultater og HUD-markeringer

I **Pause** og **Studio** findes **Serie & game-resultat** for den aktive kamp:

1. Vælg det game, der skal afvikles.
2. Efter kampen: tryk **[hold] vandt game N**. HUD'ens sejrmarkeringer og serieresultat opdateres straks uden TAKE.
3. Brug **Fortryd registrering**, hvis resultatet skal fjernes, eller vælg det andet hold for at rette vinderen.
4. Tryk **Næste game**, når næste draft/game skal begynde. Kampnummer og draft-link skifter sammen; gamle picks og bans ryddes i preview.

BO1 har én sejrmarkering, BO3 har to, og BO5 har tre under hvert hold. Resultater gemmes per game og hold-ID, så dobbeltklik ikke giver ekstra sejre, og sejrene følger holdet ved blue/red-byt. Når et hold når det krævede antal sejre, markeres serien som afgjort. En registrering kan stadig rettes eller fortrydes.

Format fra Sheetet har forrang. Alle 171 kampe i de fire divisionsark var BO3 ved kontrollen den 5. december 2026; BO5 understøttes også. Ukendt format bliver ikke automatisk til BO3. De oprindelige totalscorer fra Sheetet indgår som seriens udgangspunkt; games i det importerede resultat kan ikke registreres igen. Nye registreringer gemmes lokalt og bevares efter servergenstart og fornyet Setup af samme kamp. En ny kamp starter sin egen serie. Der skrives **ikke** resultater tilbage til Google Sheets.

Seriekontrol opdaterer LHM direkte og klargør grafikkerne i preview. OBS-program ændres fortsat kun ved TAKE. Den eksisterende HUD 1.3.0 understøtter markeringerne; denne controllerfunktion kræver opdateret/genstartet Node-server og genindlæsning af kontrolpanelet.

**Byt Blue / Red** findes under **Serie & game-resultat** i Pause/Studio og under **Aktiv kamp** i Setup. Den viste sidefordeling og HUD'en ændres straks. Serieresultater følger holdets ID ved sideskift; de nulstilles ikke. Studio-grafikken opdateres ved TAKE.

## Data og holdkort

De fire ark står i `config/leagues.json`. Sæt `GOOGLE_SHEETS_API_KEY` i `.env` og genstart. Nøglen forbliver på serveren og er ikke inkluderet i GitHub. Andre producenter skal konfigurere deres egen `.env`.

Integrationen læser stilling, kampdata og de fem registrerede spilleres **rolle og gamertag**. Riot-ID'er, kontaktdata og holdstab hentes ikke. Holdkortene er registrerede lineups, ikke en bekræftelse af dagens eventuelle udskiftninger. Manglende gamertags vises som **Ikke oplyst**.

Der er 39 hold og 171 kampe i de fire divisionsark; `OVERSIDDER`/frirunder udelades. Rækkefølge og placeringer følger kilden. Normale læsninger bruger op til 60 sekunders cache; Setup henter frisk data. Ved fejl beholdes seneste gyldige data. Grafikker er snapshots, så opdateringer skal klargøres og tages på igen. Appen skriver ikke til Sheets.

Holdlogoer er lokale snapshots fra de indlejrede billeder i arkene, mappet i `config/team-logos.json`. Nogle er standardlogoer eller har lav kildeopløsning. Udskift med bedre originalfiler efter behov; genstart bagefter. Nye ligaer kan tilføjes med samme arkstruktur.

## Drafter: automatisk server-browser

Den [officielle API](https://drafter.lol/api-docs) og dens webhooks leverer afsluttede drafts, ikke en løbende pick/ban-strøm. Derfor indeholder projektet en valgfri Chromium-worker, som åbner det valgte room og læser den offentligt viste DOM én gang per sekund. Den foretager ikke draft-valg og læser ikke cookies eller private applikationstokens.

Installér én gang på servermaskinen:

```sh
npm run setup:bridge
npm start
```

På Linux uden browserens systempakker: `npm run setup:bridge -- --with-deps`. Installationsscriptet kræver netværk og cirka 300 MB browserdownload. Serveren starter derefter workeren automatisk. Sæt `DRAFT_WORKER_ENABLED=false` for at bruge Chrome-fallback alene. Grundappen kan stadig køre uden installationen.

**Aktuel testbegrænsning:** Den 4. december 2026 svarede Drafter **HTTP 418** til den automatiske Chromium-browser på `X3MGLG_S`, mens samme draft kunne læses i en almindelig browser. Workeren viser derfor **AFVIST AF DRAFTER** og stopper gentagne opslag mod det afviste room. Automatisk adgang fra en VPS er ikke dokumenteret fungerende. Få serveradgang afklaret med Drafter eller brug Chrome-bridgen. Der anvendes ingen stealth-/CAPTCHA-omgåelse.

Workeren genforbinder med stigende ventetid ved almindelige netværksfejl. Manglende/ændret DOM-layout giver ingen tom erstatning; sidste grafik beholdes. 401/403/418/429 stopper forsøg mod det aktuelle room indtil genstart eller et andet room. En afvisning er aldrig et signal om, at draften er tom.

### Chrome/Edge som fallback

1. Åbn `chrome://extensions` eller `edge://extensions`, slå udviklertilstand til og indlæs repository-mappen `extension`. Efter opdatering: genindlæs udvidelsen og kontrolpanelet.
2. Åbn kontrolpanelet i **samme browser**. Ved localhost er tilladelsen allerede med. Ved en VPS: åbn udvidelsens popup, skriv serverens HTTPS-adresse, og tryk **Giv kontrolpanelet adgang til automatisk Setup**. Giv adgang til den serveradresse, I bruger.
3. Gennemfør Setup og tryk i Studio **Brug Chrome-bridge**. Room, game og bridge-nøgle overføres automatisk fra kontrolpanelet til udvidelsen.
4. Åbn draft-linket i samme Chrome/Edge. Hold fanen åben og undtag den fra Memory Saver/Sleeping Tabs.
5. Kontrollér bridge-status og preview, og tryk TAKE.

Udvidelsen læser aktive picks og bans cirka hvert andet sekund. Fra version **1.2.0** læser den også den synlige draft-timer og en entydigt markeret aktiv pick/ban-plads. Grafikken viser den observerede resttid ved det aktive hold med **PICK/BAN**; tiden tæller ikke frit mellem aflæsningerne. Ved pause fastholdes kildens tid. Manglende eller over fem sekunder gamle data skjuler timeren, også hvis forbindelsen afbrydes. TAKE eller genåbning nulstiller ingen selvstændig nedtælling.

Lock-animation kræver en bekræftet låsemarkering fra Drafter. Hover og eksisterende valg ved første visning eller genforbindelse animeres ikke. Et mobillayout uden en entydig låsemarkering kan stadig vise champions, men udløser ingen lock-animation. Room/game følger Setup automatisk. Manuelle forbindelsesfelter i popup er stadig tilgængelige. Bridge-nøglen kan kun sende draft-data og læse aktivt room/game; den fungerer uafhængigt af browserens login-session. Hvis ingen privat `BRIDGE_TOKEN` eller runtime-nøgle findes, genereres og gemmes en nøgle, som bevares over genstarter. **Skift bridge-nøgle** tilbagekalder den gamle; tilkobl udvidelsen igen bagefter. **Server-worker** og bridge-nøglen administreres under **Forbindelse & OBS → Live draft-bridge**.

Adapteren er kontrolleret mod det aktive desktop-layout: pick-navne, nummererede bans, SVG-tomme slots og numeriske champion-ID'er. Den fulde transport via installeret Chrome-udvidelse er endnu ikke afprøvet i denne session. Grafiktest med den observerede draft blev kørt isoleret som snapshot; den må ikke forveksles med en fungerende live-worker.

## Design, billeder og motion

- Baggrundspladen er en tekstfri, billedredigeret udgave af Sharks `01-Starting-Soon.png`, gemt som `public/assets/shark-cvi-clean.png`. Den oprindelige PNG er bevaret. Originale Shark/Liga-logoer ligger i separate lag.
- Et periodisk WebGL-lag laver blå røg og lys over pladen. Det tegnes via `requestAnimationFrame` og har en 40 sekunders sømløs cyklus. Brug **60 FPS i OBS** til den tilsigtede bevægelse; den faktiske billedrate afhænger af maskinens GPU. Uden WebGL beholdes den statiske CVI-plade.
- Logo-wipe mellem fuldskærmsgrafikker varer 920 ms og skifter indhold under fuld dækning. Preview skifter direkte. Logoer, navne, rækker og billeder har forskudte ind-animationer inspireret af den angivne PGL-reference; PGL-assets er ikke kopieret.
- Draften bruger Riots originale champion-portrætter og ban-ikoner med navne. En tilladt champion-liste fra Data Dragon 16.23.1 styrer billedopslag. Billeder hentes fra Riot og caches i `.data/champions`; OBS bruger kun samme serveradresse. Første visning kræver netværk. Navnet bliver stående ved manglende billede.

## Importér afsluttet draft via den officielle API

Kopiér `.env.example` til `.env`, sæt `DRAFTER_API_KEY` til jeres nøgle og genstart. Indsæt draft-link og game i Studio, og tryk **Importér afsluttet draft**. Importen udfylder felterne; **Opdatér preview** og **TAKE** er stadig nødvendige.

Produktions-API kræver abonnement hos Drafter. Test uden nøgle med `test-draft-id` eller `test-series-id`. Fejl og ikke-afsluttede drafts vises i kontrolpanelet. API-nøglen forbliver på serveren. Den offentlige `test-draft-id` blev verificeret gennem API → formular → preview → program i browseren den 4. december 2026.

## Flere computere / online drift

Start kun **én server per produktion**. Producent og OBS skal bruge samme server. Lokal standardbinding er `127.0.0.1`.

**VPS uden Docker:** Se [systemd-opsætningen](deploy/README.md). Den kører som servicebrugeren `shark-liga` på port 3000 med automatisk opstart og genstart. Koden ligger i `/opt/shark-liga/app`, mens nøgler og vedvarende data ligger uden for checkoutet. Guiden beskriver også opdatering direkte fra GitHub, backup og rollback.

For adgang på jeres netværk, kopiér `.env.example` til `.env`:

```dotenv
HOST=0.0.0.0
PORT=3000
CONTROL_TOKEN=indsæt-en-tilfældig-hemmelighed-på-mindst-24-tegn
```

Opret login-brugere som beskrevet ovenfor. `CONTROL_TOKEN` kan beholdes som privat Bearer-adgang til administrative scripts; browseren bruger brugernavn og adgangskode. Åbn `http://OBS-MASKINENS-IP:3000` fra producentens computer og log ind. OBS på servermaskinen kan fortsat bruge localhost. Firewall skal tillade port 3000 fra producentens computer.

På en internetserver: brug HTTPS/reverse proxy, `AUTH_SECURE_COOKIE=true`, en præcis `AUTH_PUBLIC_ORIGIN` og en vedvarende disk til `DATA_DIR`. Slå buffering fra for `/api/events`, `/api/output/events` og `/api/lol/events`. OBS og panel peger på samme serveradresse. **Programoutput og LHM-metadata er offentlige**, mens kontrolpanel, samlet `/api/state`, controllerens `/api/events` og preview kræver login. Cookie-baserede ændringer kræver også CSRF-token og samme origin. Brug VPN/adgangsproxy, hvis også programoutput skal være privat.

Til VPS med worker følger `Dockerfile.worker` og `compose.yaml` med. Angiv en lang `CONTROL_TOKEN`, en privat `BRIDGE_TOKEN` og Sheets-nøglen i `.env`, og kør:

```sh
docker compose up --build -d
```

Compose eksponerer kun `127.0.0.1:3000` på VPS'en; sæt HTTPS/reverse proxy foran. `.data` gemmes i en vedvarende volume. Chromium kører som almindelig bruger med sandbox og Playwrights officielle seccomp-profil. Linux-værten skal understøtte user namespaces. Docker/VPS-opsætningen er ikke afprøvet på en konkret VPS i denne session. Den oprindelige `Dockerfile` kan bruges til appen uden Chromium.

## Data, grafikker og vedligeholdelse

- `.data/state.json`: preview, program, timer og sidste draft-data; atomisk gemt, ikke i Git. Tag backup inden ændringer. Stop serveren før gendannelse.
- `.data/auth-users.json`: login-brugere og password-hashes. `.data/service-config.json`: private runtime-indstillinger, herunder Sheets-nøgle. Begge skal beskyttes sammen med øvrige backups; aktive sessioner ligger kun i hukommelsen og ophører ved servergenstart.
- `public/assets`: medfølgende PNG-grafikker fra de tre ønskede Creator Pack-mapper samt Liga-logoer. Grafikkerne er kopieret med originale filnavne; castere behøver ikke den oprindelige projektmappe.
- `lib/state.js`: validering, TAKE, countdown og API-normalisering.
- `server.js`: Node HTTP-server, SSE, persistens og API/bridge.
- `public/control.*`: kontrolpanel. `public/output.*`: fælles renderer for OBS-kilder.
- `extension/`: live-bridge til Chrome/Edge.

Grafikker og varemærker tilhører deres respektive ejere og er medtaget til denne Liga-produktion. Der er ikke givet en generel open source-licens til grafikkerne.

```sh
npm test       # state-, adapter- og HTTP-integrationstest
npm run check  # syntakskontrol
npm run dev    # genstart Node ved serverændringer; genindlæs browseren manuelt
```

GitHub Actions kører test, syntakskontrol, HUD-build og `npm audit` for HUD- og worker-afhængigheder ved push og pull requests. Jobbet har kun læseadgang til repoets indhold; nye moderate eller alvorligere dependency-advarsler får kontrollen til at fejle.

### Sikkerhedsgennemgang · 4. december 2026

Alle 184 repo-filer, inklusive release-ZIP, matchede GitHub ved gennemgangens start. Server, HUD, browserudvidelse, worker, dependencies og Git-historik blev gennemgået. Ingen aktuelle konfigurationsnøgler eller de scannede kendte credential-formater blev fundet i historikkens 290 blobs og 157 ZIP-indholdsfiler. `.env`, `.data` og installerede dependencies er ikke publiceret.

Følgende fund er rettet i denne udgave:

- BO-format fra Sheets kunne skabe ubundne beregninger på serveren og for store arrays i HUD'en. Kun BO1/3/5/7/9 bruges nu til beregning; ugyldige formater giver ingen resultatprojektion.
- HUD'ens kampnummer accepterer kun tal. Et manipuleret metadata-endpoint kan ikke længere indsætte HTML gennem dette felt.
- Langsomme SSE-klienter har højst én ventende snapshot og afbrydes efter 15 sekunder uden fremdrift. Heartbeats kan ikke overskrive ventende kampdata.
- Den gamle `parseuri`-parser med [CVE-2024-36751](https://github.com/advisories/GHSA-6fx8-h7jm-663j) er erstattet af en [lokal kompatibilitetsadapter](lhm/vendor/parseuri-compat/README.md) baseret på native `URL`. Socket.IO 2-protokollen er bevaret og testet mod lokal LHM. Det er vores egen adapter, ikke en ny upstream-version.
- Workerens HTTP- og WebSocket-requests begrænses til HTTPS/WSS på `drafter.lol:443`, også i iframes. Popups, andre hosts og HTTP-redirects blokeres. Den begrænsning kan blokere legitime nye CDN-afhængigheder eller streaming; en live Drafter-session er fortsat ikke verificeret. En 8 MiB leveringsgrænse er ikke et hårdt hukommelsesloft, da Playwright buffer responsen først. Fuld DNS/WebRTC-/ressourceisolation kræver netværks- og containergrænser.

Statistik-endpointet afviser både eksterne forbindelser og requests med `Forwarded`, `X-Forwarded-For` eller `X-Real-IP`. En transparent lokal proxy uden disse headers kan ikke skelnes fra en lokal klient. En offentlig reverse proxy på observer-pc'en skal derfor **blokere `/api/lol/player-stats`**. Eksempel for Nginx:

```nginx
location = /api/lol/player-stats { return 404; }
```

Auth-, Origin-/Host- og traversal-kontroller blev afprøvet i isolerede servere; ingen omgåelse blev bekræftet. Den aktuelle adgangsmodel giver offentligt programoutput og LHM-metadata, mens controller-state og preview kræver login, som beskrevet under netværksopsætning. Gennemgangen fra 4. december omfattede ikke en faktisk VPS/reverse proxy, containerimage-scanning eller en garanti mod ukendte sårbarheder. Versionshistorik og tests erstatter ikke de beskyttelser, der skal være på den konkrete host.

Efter rettelserne og de nye HUD-genveje består 119 automatiske tests og syntakskontrollen. `npm audit` rapporterer 0 kendte sårbarheder for både HUD og worker, inklusive deres transitive dependencies. Det er en datobundet kontrol, ikke en garanti om fremtidige advisories eller fejlfri kode.

### Grafikkomposition

Pausegrafikker bruger Sharks blå baggrund, logoer og cyan accent. Stillinger og program står i åbne rækker; holdkort viser holdmærke og rolle/navn uden tomme portrætfelter. “På spil” sammenligner mulige placeringer ved sejr/nederlag. Placeringsintervallet angiver variation mellem mulige mapscorer eller en pointlighed, som regel 6.5 ikke afgør. Studio har en samlet transparent grafikflade med navnestriber og championbilleder.

### Interview · separat browserkilde

Tilføj `/output/interview` som en separat OBS-browserkilde i **1920 × 1080**.
Vælg kampen i **Setup**, åbn **Interview** i venstremenuen, vælg en spiller,
tryk **Opdatér preview** og derefter **TAKE**. Dropdownen grupperer de registrerede
spillere efter kampens to hold. Serveren afviser spillere fra andre hold.
Grafikken er fuldskærm i Sharks CVI og viser **INTERVIEW**, spillerens tag,
rolle med ikon samt holdnavn og holdlogo. Interview har eget program og blackout;
TAKE påvirker ikke Pause, Studio eller In Game. Ny Setup nulstiller kun
interviewvalget i preview, så et igangværende interview bevares i program.
Eksisterende gemte produktioner opgraderes automatisk med den nye kilde.

## Lexogrine HUD Manager

[Download LoL-HUD ZIP](https://github.com/dualitycsgo1/SharkGamingLigaen/releases/download/HUD/SharkGamingLigaen-LoL-HUD.zip) · [Import og spillerparring](lhm/README.md). Live-kampdata kommer direkte fra LHM; streamserveren leverer spiller- og holdmetadata fra den gennemførte Setup. HUD'ens aktive kamp gemmes uafhængigt af preview, program og blackout. Ny Setup opdaterer HUD'en med det samme. Native import og visning med kampur og guld er verificeret i LHM 7.1.1.

HUD 1.5.0 indeholder originale LoL-objective-ikoner, drake-typer, guldforskel og animationer på 7 sekunder ved nye objectives. Allerede registrerede objectives gentages ikke ved ustabile OCR-tællere. Scoreboardets spejlede spillerrækker viser rolle, champion, level, K/D/A/CS samt seks items og en trinket per spiller. Den uigennemsigtige **900×240 px** flade ligger helt ved bunden; holdnavne, guld, hold-kills, division, game-nummer og overskrifter er fjernet fra bundpanelet. Topbaren er uændret. Spillerstatistik og items kommer fra den lokale statistikservice på observer-pc'en; kampmetadata kommer fortsat fra VPS'en. CS kan suppleres af LHM's eksisterende OCR, når det native scoreboard kan aflæses. Divisionsboksen står øverst til højre ved Dragon-timeren, og live-opdateringer genbruger billederne for at undgå blink. Sidepaneler viser champions, nicks, valgte summoner spells og respawn-timere. En fast boks øverst til venstre roterer de tre partnerlogoer. Spell-cooldowns og HP/mana findes ikke i det aktuelle feed. Opdatér både HUD og statistikservice efter vejledningen øverst. [Ændringer og teststatus](lhm/CHANGELOG.md).
