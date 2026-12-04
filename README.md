# Shark Gaming Ligaen · Stream Control

Browserbaseret streamafvikler til OBS med tre faste browserkilder, separat preview/program og Shark Gaming Ligaens CVI. Kører på Node.js 22.9+ uden npm-afhængigheder og uden buildtrin.

## Start på to minutter

1. Installér **Node.js 22.9 eller nyere** fra [nodejs.org](https://nodejs.org/).
2. Hent repository via **Code → Download ZIP**, pak det ud, eller klon:
   ```sh
   git clone https://github.com/dualitycsgo1/SharkGamingLigaen.git
   cd SharkGamingLigaen
   npm start
   ```
3. Åbn **http://127.0.0.1:3000**. Behold terminalen åben under produktionen.

Windows: dobbeltklik `Start-Shark.bat`. macOS: kør `./Start-Shark.command` fra Terminal (eller `npm start`). Ingen `npm install` er nødvendig. `Ctrl+C` stopper serveren.

## OBS

Opret tre scener med hver sin **Browser Source**, bredde **1920**, højde **1080**, 30 FPS:

| OBS-scene | Browser-URL | Indhold |
| --- | --- | --- |
| Pause | `http://127.0.0.1:3000/output/pause` | Holding, kampkort, stilling, kampprogram og countdown |
| Studio | `http://127.0.0.1:3000/output/studio` | Eget Shark-layout til hold, score, fem picks og fem bans per side |
| In Game | `http://127.0.0.1:3000/output/ingame` | Sponsor-playlist på transparent baggrund |

Slå **“Luk kilde, når den ikke er synlig” fra**. De faste URL'er ændrer sig ikke fra kamp til kamp. Brug ikke `?bus=preview` i OBS. In Game lægges oven på gameplay. Studio er en fuldskærmsgrafik. Kilderne sender grafik, ikke video eller lyd.

**TAKE skifter ikke scene i OBS.** Det publicerer preview til program for den valgte browserkilde. OBS-scener skiftes i OBS/Stream Deck som normalt. Der er ikke en obs-websocket-integration i denne version.

## Afvikling

1. Vælg Pause, Studio eller In Game.
2. Ret felterne, og tryk **Opdatér preview**. Pause-cues går direkte til preview.
3. Kontrollér preview. Tryk **TAKE** eller **Ctrl/Cmd+Enter** for at sende det til program.
4. **Skjul output** gør den valgte kilde transparent. Den ændrer ikke de gemte grafikker. TAKE viser output igen.

Timerknapperne styrer program direkte. TAKE på Pause nulstiller timeren til den valgte varighed og holder den stoppet, indtil **Start / fortsæt** trykkes. Timeren bruger en absolut sluttid og fortsætter korrekt ved genindlæsning eller servergenstart. Den stopper ved 00:00.

In Game roterer valgte grafikker i den viste rækkefølge. TAKE genstarter rotationen. Placering, størrelse og creator code er redigerbare. **Fullscreen CTA dækker hele billedet**, hvis den vælges. En tom playlist eller fravalgt aktivering giver transparent output.

Flere producenter kan være forbundet til samme server. En revisionskontrol afviser forældede redigeringer. Hvis en anden producent ændrer noget, mens du skriver, skal du vælge **Genindlæs felter** og indtaste ændringen igen. OBS holder sidste gyldige frame ved forbindelsesbrud og genforbinder automatisk; panelet viser forbindelsesfejl og deaktiverer TAKE.

## Liga, hold, stillinger og kampprogram

De fire divisionsark er konfigureret i `config/leagues.json`. Kopiér `.env.example` til `.env`, sæt `GOOGLE_SHEETS_API_KEY` og genstart serveren. Google Sheets API skal være aktiveret for nøglen, og arkene skal kunne læses med den. Nøglen bruges kun på serveren og må ikke lægges i Git. Den lokale udviklingsopsætning er allerede konfigureret; andre castere skal selv konfigurere deres `.env`.

1. Vælg **Pause** eller **Studio**, og vælg først **Liga**.
2. Vælg **Hold 1 / Hold 2**, eller vælg en kamp i **Kamp fra kampprogram**. Kampvalget udfylder begge hold og kampinfo; i Studio også score. Runde og hold filtrerer kamp-dropdownen.
3. På Pause vælges **Holdinggrafik**, **Kampkort**, **Stilling** eller **Kampprogram**. Stilling viser op til 10 hold per side; kampprogram viser 8 kampe per side og kan filtreres efter runde. Holdvalget fremhæver hold i stillingen.
4. Tryk **Opdatér preview**, kontrollér grafikken, og tryk **TAKE**. Data gemmes som et snapshot i grafikken. Nye resultater ændrer ikke program af sig selv.

**Opdatér fra Sheets** henter friske data til kontrolpanelet. Tryk derefter **Opdatér preview → TAKE** for at sende dem ud. Normale læsninger bruger op til 60 sekunders cache; ved API-fejl bruges seneste gyldige data med en tydelig advarsel. Uden API-nøgle eller cache kan manuel betjening stadig bruges. Appen skriver aldrig til arkene.

Integrationen læser `Gruppetabel`, `Kampoverblik` og holdnavn/tri-code fra `Holdkort`, ikke spillernes roster. Placeringer, point og rækkefølge følger arket, også delte placeringer. `OVERSIDDER` og tilhørende frirunder udelades. De fire ark indeholder ved integrationen 39 hold og 171 kampe. En kamp vises som afsluttet, når en side har opnået det nødvendige antal sejre i dens Bo-format.

**Logoer:** De indlejrede billeder i arkene udleveres ikke som billed-URL'er af Sheets API. Derfor følger de aktuelt viste holdlogoer med i `public/assets/teams`, koblet til holdnavne i `config/team-logos.json`. De er snapshots fra 4. december 2026 og opdateres ikke automatisk med Sheets. Nogle ark bruger et standardlogo, og kildebillederne har lav opløsning. Udskift fil/mapping med en bedre original efter behov, og genstart serveren. Nye ligaer tilføjes i `config/leagues.json` med samme arkstruktur og logo-mapping.

I Studio har live draft-data forrang for holdnavne. Hvis navnet fra Drafter ikke matcher det valgte ligahold, skjules det pågældende holds logo og statistik, så der ikke vises data for et forkert hold.

## Drafter.lol: live browser-bridge

Den [officielle Drafter API](https://drafter.lol/api-docs) leverer **afsluttede** drafts. Live-visning bruger derfor en medfølgende Chrome/Edge-udvidelse, som læser de **synlige DOM-felter** på et åbent draft-room og sender dem til Shark-serveren. Ingen cookies eller private Drafter-tokens læses, og udvidelsen trykker ikke på draft-knapper.

### Første opsætning

1. Åbn `chrome://extensions` eller `edge://extensions`.
2. Slå udviklertilstand til, vælg **Indlæs udpakket**, og vælg repository-mappen **extension**.
3. I Shark Control: **Forbindelse & OBS → Vis bridge-nøgle**. Kopiér nøglen.
4. Åbn udvidelsens popup. Indsæt serveradresse, bridge-nøgle, draft-link/ID og game. Aktivér **Send live-data**, og gem. Giv kun adgang til den serveradresse, I bruger.
5. Åbn det valgte room i **samme Chrome/Edge-profil**. Hvis fanen allerede var åben under installationen, genindlæs den. Hold fanen åben; undtag gerne drafter.lol fra browserens Memory Saver/Sleeping Tabs.
6. I Studio: vælg **Live browser-bridge**, samme room-ID og game, og tryk **Opdatér preview**. Data ankommer cirka hvert andet sekund.
7. Kontrollér hold, picks og bans. Tryk **TAKE**.

**Følg live i program efter TAKE** bestemmer opdateringsformen:

- Fra: nye data vises kun i preview. Producenten trykker TAKE for hver publicering.
- Til: efter TAKE opdateres program løbende fra præcis samme room og game. Ændringer af room, game, source eller follow i preview kræver stadig TAKE for at påvirke program.

På næste game ændres game både i udvidelsen, draft-fanen og Studio. Et nyt room går aldrig automatisk i program.

Bridge-nøglen kan kun sende draft-data. Den genereres på ny ved hver serverstart. Gentag nøglekopieringen efter genstart, eller angiv en privat `BRIDGE_TOKEN` i `.env` for en stabil nøgle. Del ikke bridge- eller producentnøgler i repository.

### Begrænsninger og teststatus

- Dette er en **DOM-adapter**, ikke en officiel live-API. Ændringer hos Drafter kan kræve opdatering af `extension/extract.js`.
- Det angivne test-room `X3MGLG_S`, game 1, var ved inspektion 4. december 2026 på **Waiting for drafters** med tomme slots. Holdnavne og slot-markering blev verificeret på siden. Et helt aktivt draft og installation/transport i en rigtig Chrome/Edge-udvidelse er endnu ikke verificeret end-to-end.
- Adapter, tomme slots, nummererede bans, servertransport, room/game-filter, preview/program og live-follow dækkes af automatiserede tests med fixtures.
- Ved manglende DOM-felter sender adapteren ikke en tom erstatning; sidste grafik beholdes. Panelets bridge-status bliver forældet efter 10 sekunder. En browser, der suspenderer fanen, stopper opdateringer.
- Picks og bans vises med **champion-navne** i eget layout; champion-portrætter og rollefordeling er ikke inkluderet.
- Manuel redigering kan altid bruges. Skift til Manuel, opdatér preview og TAKE for at stoppe live-follow i program.

## Importér afsluttet draft via den officielle API

Kopiér `.env.example` til `.env`, sæt `DRAFTER_API_KEY` til jeres nøgle og genstart. Indsæt draft-link og game i Studio, og tryk **Importér afsluttet draft**. Importen udfylder felterne; **Opdatér preview** og **TAKE** er stadig nødvendige.

Produktions-API kræver abonnement hos Drafter. Test uden nøgle med `test-draft-id` eller `test-series-id`. Fejl og ikke-afsluttede drafts vises i kontrolpanelet. API-nøglen forbliver på serveren. Den offentlige `test-draft-id` blev verificeret gennem API → formular → preview → program i browseren den 4. december 2026.

## Flere computere / online drift

Start kun **én server per produktion**. Producent og OBS skal bruge samme server. Lokal standardbinding er `127.0.0.1`.

For adgang på jeres netværk, kopiér `.env.example` til `.env`:

```dotenv
HOST=0.0.0.0
PORT=3000
CONTROL_TOKEN=indsæt-en-tilfældig-hemmelighed-på-mindst-24-tegn
```

Åbn `http://OBS-MASKINENS-IP:3000` fra producentens computer og angiv producentnøglen under **Forbindelse & OBS**. Den gemmes kun for fanens session. OBS på servermaskinen kan fortsat bruge localhost. Firewall skal tillade port 3000 fra producentens computer.

På en internetserver: kør bag HTTPS/reverse proxy, slå buffering fra for `/api/events`, og brug en vedvarende disk til `.data`. OBS og panel peger begge på serverens HTTPS-adresse. **Output-URL'er og læsning af state er offentligt tilgængelige for alle, der kan nå serveren**; læg en VPN/adgangsproxy foran ved private produktioner. Kontrolhandlinger er beskyttet af CONTROL_TOKEN. Dette repository indeholder ikke en allerede hostet tjeneste.

Docker er inkluderet. Eksempel (opret først `CONTROL_TOKEN` i `.env`):

```sh
docker build -t shark-control .
docker run --rm -p 3000:3000 --env-file .env -e HOST=0.0.0.0 -v shark-state:/app/.data shark-control
```

## Data, grafikker og vedligeholdelse

- `.data/state.json`: preview, program, timer og sidste draft-data; atomisk gemt, ikke i Git. Tag backup inden ændringer. Stop serveren før gendannelse.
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

GitHub Actions kører test og syntakskontrol ved push og pull requests.
