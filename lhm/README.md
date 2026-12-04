# Shark Gaming Ligaen · LHM HUD

1920×1080 LoL HUD i Sharks CVI. Transparent game-overlay, scoreboard og champion select. Live-data læses direkte fra LHM's LoL-addon på port 1350. Streamserveren leverer spillerparringer, hold, logoer og seriescore via SSE; den modtager ikke spiltelemetri.

## Importér

1. Download `releases/SharkGamingLigaen-LoL-HUD.zip`. Behold ZIP-filen samlet.
2. I Lexogrine HUD Manager: **HUDs → Add new HUD**, vælg ZIP-filen (eller træk filen ind).
3. Åbn HUD-indstillingerne. Under **Shark Gaming Ligaen** sættes **Streamserver URL**, fx `http://127.0.0.1:3000` eller jeres VPS-adresse.
4. Aktivér LHM's indbyggede League of Legends-integration på spil-/observermaskinen. Følg LHM's krav til spilopløsning og synlige scoreboard/objective timers.
5. Vælg kampen i streamafviklerens Setup, og tryk **Klargør produktion**. HUD'en bruger straks den valgte kamp uden TAKE. Kampen gemmes uafhængigt af preview, program og blackout. **Byt blue / red side** i Studio opdaterer HUD'en straks; Studio-grafikken i OBS skifter fortsat først ved TAKE.
6. Åbn **Indstillinger → LHM spillerparring** i streamafvikleren. Indtast spillerens in-game navn/Riot ID, hvis det afviger fra det tag, der skal vises. Samme tag bruges automatisk, hvis feltet er tomt.
7. Start HUD'en fra LHM. Slå scoreboard til i HUD-indstillingerne, når det skal vises.

Spillere matches på identitet og side, aldrig på placeringen i API-listen. Hvis et navn ikke kan matches entydigt, vises API-navnet. Champions og kampstatistik følger altid spillets data. Champion select følger LHM-standardens `myTeam` til venstre og `theirTeam` til højre; kontrollér sidesætningen i en testdraft inden udsendelse.

## Grafik og objective-hændelser

Topbaren viser originale LoL-ikoner, holdenes guld og guldforskel samt tårne og kills. Under hvert hold vises optagne drake-typer, baron, herald og void grubs. Scoreboardet bruger spejlede holdtabeller med rolleikon, championportræt, level, spillernavn og separate K/D/A/CS-kolonner. Logoet står over minimappet; scoreboardet animeres ind og ud i det centrale bundområde.

Nye drakes, barons, heralds, grubs og ødelagte tårne udløser en kort markering og en 4,2-sekunders holdmeddelelse. Draketypen vises kun, når LHM leverer den. Meddelelser afspilles ikke bagud ved opstart, genindlæsning, afbrudt addon-forbindelse, nyt game eller hop i replayet. Et hold viser højst én meddelelse ad gangen. Billeder og øvrige DOM-elementer genbruges ved statistikopdateringer for at undgå blink. Reduceret bevægelse i systemindstillingerne respekteres.

Ikonerne følger med ZIP'en og kræver ikke adgang til en ekstern billedserver under udsendelsen. Riot/CommunityDragon-kilderne står i `assets/objectives/NOTICE.md`.

## Forbindelser

LHM Socket.IO: samme host, standardport **1349**. LoL-addon: samme host, **1350**. Query-parametrene `port` og `addonPort` kan ændre disse. `server` kan sætte streamserverens URL uden HUD-panelet.

Streamserveren tillader som standard læsning fra `http://localhost:1349` og `http://127.0.0.1:1349`. Ved en anden LHM-host sættes `LOL_HUD_ORIGINS` til en kommasepareret liste over præcise origins. Produktionsnøgler skal aldrig sættes i HUD-URL'en. En VPS leverer kun metadata; LHM og spilforbindelsen forbliver lokale hos produceren.

## Datadækning og verificering

Kills, tårne, drakes, barons, heralds, spilur, champion, level, K/D/A og CS følger felterne i Lexogrines offentlige LoL-template. Tårne beregnes efter template-konventionen, hvor ødelagte tårne registreres under den ejende side.

HUD'en understøtter et numerisk `statistics.blue.gold` / `statistics.red.gold`. Felterne og deres visning er verificeret med LoL-observeren i LHM 7.1.1. Hvis et felt mangler, vises `—`; der estimeres ikke guld. Grubs vises kun, når addon leverer det understøttede felt. Dette er ikke dokumenteret feature-paritet med Sapphire/Premium.

Ved afbrudt addon-forbindelse bevares sidste komplette frame, og en diskret ravfarvet prik markerer forældede data. En manglende metadataforbindelse markeres også. ZIP-struktur, build, automatiske tests, native import og synlig HUD over LoL-observeren er verificeret med LHM 7.1.1.

## Byg ZIP

```sh
npm ci --prefix lhm
npm run pack --prefix lhm
npm test
```

Buildet skriver `releases/SharkGamingLigaen-LoL-HUD.zip`. Manifest, HTML, JS, CSS, panel, keybinds og thumbnail ligger direkte i ZIP-roden. Ingen Node-server installeres i LHM.

Kilder: [officiel LoL-template](https://github.com/lexogrine/league_of_legends_react_hud), [HUD-import](https://guide.lhm.gg/docs/lhm-basics/huds/), [LoL-konfiguration](https://guide.lhm.gg/docs/lhm-basics/games-configurations/league-of-legends/).
