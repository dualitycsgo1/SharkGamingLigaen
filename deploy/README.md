# VPS med systemd

Denne opsætning kører Node-serveren på port **3000**, uden Docker eller en installeret reverse proxy. Den ændrer ikke LHM-installationen. Servicefilen er beregnet til Ubuntu 24.04 med en almindelig servicebruger.

## Stier og runtime

| Indhold | Placering og ejer |
| --- | --- |
| Git-checkout | `/opt/shark-liga/app`, ejet af `root`, læsbart for servicebrugeren |
| Node | `/usr/local/bin/node`, root-administreret symlink til den installerede Node-version |
| Servicebruger og gruppe | `shark-liga`, uden interaktivt login |
| Konfiguration | `/etc/shark-liga.env`, `root:root`, rettigheder `0600` |
| Vedvarende data | `/var/lib/shark-liga`, `shark-liga:shark-liga`, rettigheder `0750` |
| Service | `/etc/systemd/system/shark-liga.service` |
| Private backups | `/var/backups/shark-liga`, kun læsbart for root |

Appen kræver **Node 22.9 eller nyere**. Brug en vedligeholdt [LTS-version](https://nodejs.org/en/about/previous-releases); denne systemd-opsætning er anvendt med Node 24.23.0. Der kræves hverken build eller npm-installation for at starte selve serveren. Den fulde testsuite kræver HUD'ens udviklingsafhængigheder: `npm ci --prefix lhm --ignore-scripts`.

`DATA_DIR` indeholder `state.json` med kampopsætning, serie, global nedtælling og spillerparringer, `league-*.json` med Sheets-cache samt `champions/` med billedcache. Data må ikke ligge i Git-checkoutet. Serveren skriver state via en midlertidig fil og et atomisk rename; kun én server må skrive i samme datakatalog.

## Konfiguration

Opret miljøfilen med nedenstående felter. Udfyld `CONTROL_TOKEN` med en privat, kryptografisk tilfældig værdi på mindst 24 tegn, gerne 32 tilfældige bytes som 64 hextegn. En tom nøgle får serveren til at afvise ekstern binding.

```dotenv
HOST=0.0.0.0
PORT=3000
CONTROL_TOKEN=
DATA_DIR=/var/lib/shark-liga
GOOGLE_SHEETS_API_KEY=
DRAFTER_API_KEY=
BRIDGE_TOKEN=
DRAFT_WORKER_ENABLED=false
LOL_HUD_ORIGINS=http://localhost:1349,http://127.0.0.1:1349
```

Sheets-nøglen bruges til ligaopslag; en eventuel IP-begrænsning skal tillade VPS'ens udgående adresse. Drafter-nøglen er kun nødvendig til den officielle import af afsluttede drafts. En fast, privat `BRIDGE_TOKEN` bevarer Chrome-bridgens tilkobling over genstarter; er den tom, oprettes en ny nøgle ved hver serverstart. Læg aldrig nøgler i HUD-/OBS-URL'er eller Git.

Producentnøglen indtastes under **Forbindelse & OBS** i kontrolpanelet. POST-handlinger kræver nøglen. Læsning af state, metadata og OBS-output er offentligt for dem, der kan nå serveren. Port 3000 bruger HTTP; producentnøglen transporteres derfor uden TLS. Begræns adgang med firewall/VPN, eller tilføj HTTPS, når en passende adresse er valgt. Denne opsætning installerer ikke en proxy og ændrer ikke firewallregler.

Hvis en HTTPS-proxy tilføjes senere, skal den bevare den oprindelige `Host`, deaktivere buffering for `/api/events` og `/api/lol/events` og tillade lange SSE-forbindelser. Behold appens `HOST=0.0.0.0`, og begræns direkte portadgang ved firewall. Appens loopback-Host-kontrol afviser ellers offentlige proxy-hostnavne ved `HOST=127.0.0.1`; omskrivning af Host til localhost giver i stedet Origin-fejl ved POST.

## Installer servicen

Forudsætter, at Node, checkout, servicebruger, miljøfil og eventuelle importerede data allerede findes. Kør som root:

```sh
install -d -o shark-liga -g shark-liga -m 0750 /var/lib/shark-liga
chown root:root /etc/shark-liga.env
chmod 0600 /etc/shark-liga.env
install -m 0644 /opt/shark-liga/app/deploy/systemd/shark-liga.service /etc/systemd/system/shark-liga.service
systemd-analyze verify /etc/systemd/system/shark-liga.service
systemctl daemon-reload
systemctl enable --now shark-liga.service
```

Importerede data skal også være ejet af `shark-liga`. `ProtectSystem=strict` holder kode og systemfiler skrivebeskyttede; systemd gør `StateDirectory` skrivbar. Node kører uden root/capabilities, med privat `/tmp` og uden adgang til hjemmekataloger. `MemoryDenyWriteExecute` bruges ikke, fordi det blokerer JIT-motorer; se [systemd-dokumentationen](https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html). Logning går til journalen, og servicen genstarter ved procesfejl.

## Healthcheck

`/api/state` er healthcheck-endpointet; repoet har ikke et særskilt `/health`. Kontrollér både processen og den faktiske HTTP-respons:

```sh
systemctl is-active --quiet shark-liga.service
curl --fail --silent --show-error --max-time 5 --retry 5 --retry-connrefused --retry-delay 1 http://127.0.0.1:3000/api/state |
  /usr/local/bin/node --input-type=module -e 'let raw=""; for await (const chunk of process.stdin) raw+=chunk; const s=JSON.parse(raw); if(s.version!==1 || !Number.isInteger(s.revision) || s.protected!==true || !s.countdown) process.exit(1); console.log("OK, revision",s.revision);'
curl --fail --silent --show-error --max-time 5 http://127.0.0.1:3000/output/pause -o /dev/null
curl --fail --silent --show-error --max-time 5 http://127.0.0.1:3000/countdown-controls.js -o /dev/null
```

En POST uden nøgle skal svare `401`; følgende ændrer ikke produktionen:

```sh
code=$(curl --silent --show-error --max-time 5 -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' --data '{}' http://127.0.0.1:3000/api/action)
test "$code" = 401
```

Kontrollér derefter kontrolpanel og OBS-URL fra producentens computer. Ved fejl: `journalctl -u shark-liga.service -n 100 --no-pager`. Del ikke hele miljøfilen eller nøgler i logs. En aktiv service beviser ikke, at Sheets-adgang, draft-bridge eller lokal spillerstatistik virker.

## Opdatering med backup

Kør i et aftalt produktionsstop som root. Kommandoerne henter main, fastholder dens konkrete commit og afviser lokale ændringer før opdatering. En fejl efter `systemctl stop` efterlader servicen stoppet; brug rollback nedenfor.

```sh
set -eu
app=/opt/shark-liga/app
test -z "$(git -C "$app" status --porcelain)"
git -C "$app" fetch --prune origin
target=$(git -C "$app" rev-parse --verify 'origin/main^{commit}')
stamp=$(date -u +%Y%m%dT%H%M%SZ)
backup=/var/backups/shark-liga/$stamp
install -d -m 0700 /var/backups/shark-liga "$backup"
git -C "$app" rev-parse HEAD > "$backup/commit"
/usr/local/bin/node --version > "$backup/node-version"
install -m 0600 /etc/shark-liga.env "$backup/environment"
install -m 0644 /etc/systemd/system/shark-liga.service "$backup/service"
systemctl stop shark-liga.service
tar --create --file="$backup/data.tar" --directory=/var/lib/shark-liga .
git -C "$app" checkout --detach "$target"
cd "$app"
npm ci --prefix lhm --ignore-scripts
npm test
npm run check
install -m 0644 deploy/systemd/shark-liga.service /etc/systemd/system/shark-liga.service
systemd-analyze verify /etc/systemd/system/shark-liga.service
systemctl daemon-reload
systemctl start shark-liga.service
```

Kør healthcheck igen, og kontrollér den viste kamp/serie/nedtælling. Nedtællingen gemmer et absolut sluttidspunkt og nulstilles ikke ved genstart; en kørende timer fortsætter derfor gennem nedetiden. Notér backupstien og den deployede commit. Git-checkoutet må forblive ejet af root; servicebrugeren skal ikke kunne ændre koden.

## Rollback

Til en kodeændring, som er kompatibel med den aktuelle `state.json`, beholdes de nyeste produktionsdata. Angiv den konkrete backupmappe fra opdateringen; kør som root:

```sh
set -eu
backup=/var/backups/shark-liga/REPLACE_WITH_BACKUP_TIMESTAMP
test -f "$backup/commit"
test -f "$backup/service"
test -z "$(git -C /opt/shark-liga/app status --porcelain)"
previous=$(cat "$backup/commit")
systemctl stop shark-liga.service
tar --create --file="$backup/before-rollback-$(date -u +%Y%m%dT%H%M%SZ).tar" --directory=/var/lib/shark-liga .
git -C /opt/shark-liga/app checkout --detach "$previous"
install -m 0644 "$backup/service" /etc/systemd/system/shark-liga.service
systemd-analyze verify /etc/systemd/system/shark-liga.service
systemctl daemon-reload
systemctl start shark-liga.service
```

Kør healthcheck. Miljøfil og Node-version ændres ikke automatisk ved kode-rollback. Hvis også datatilstanden skal føres tilbage, stopper du servicen igen, tager en ekstra backup og gendanner `data.tar` til `/var/lib/shark-liga` med ejerskab `shark-liga:shark-liga`. Det fjerner senere registreringer fra den aktive state og skal være et bevidst valg. Miljøfilens private backup kan gendannes særskilt med `install -m 0600 "$backup/environment" /etc/shark-liga.env`. Gendan ikke en gammel producentnøgle utilsigtet.

## LHM og lokal statistik

I LHM sættes **Streamserver URL** til VPS-adressen. **Lokal statistikserver** skal fortsat være `http://127.0.0.1:3000` på observer-pc'en eller en anden lokal port, hvor Node-serveren kører. VPS'en kan levere metadata, aliases og billeder, men kan ikke læse League-klienten på observer-pc'en.

K/D/A/CS kommer fra den lokale server, der læser `https://127.0.0.1:2999/liveclientdata/allgamedata`. `/api/lol/player-stats` afviser eksterne forbindelser og forwarding-headers. Flyt ikke denne URL til VPS'en, og eksponér ikke League-porten. Hvis den lokale Node-server stoppes, forsvinder denne supplerende statistik, indtil den startes lokalt igen; HUD'en må ikke opfinde erstatningstal. LHM's addon på 1349/1350 forbliver lokalt.

`LOL_HUD_ORIGINS` skal indeholde LHM-browserens præcise origin, normalt de to localhost-adresser ovenfor. Chrome-fallback-bridgen kræver også, at VPS-adressen får tilladelse i udvidelsens popup.

## Valgfri draft-worker

Basisdeployet bruger `DRAFT_WORKER_ENABLED=false`; serveren og Chrome-fallback fungerer uden Playwright. Automatisk adgang til Drafter fra en VPS er ikke garanteret: projektets tidligere test blev afvist med HTTP 418.

Aktivering kræver `npm ci --prefix worker --ignore-scripts`, browserinstallation med samme Playwright-version, Chromium-systempakker og fungerende Linux user namespaces. Brug et fast `PLAYWRIGHT_BROWSERS_PATH`, fx `/opt/shark-liga/browsers`, både ved installation og i miljøfilen; browserne kan installeres som root og gøres læsbare/eksekverbare for servicebrugeren. Standardstien følger ellers checkoutets `.data/browsers`, ikke `DATA_DIR`. Kør `node worker/node_modules/playwright/cli.js install --with-deps chromium` med den valgte browsersti sat i miljøet; se [Playwrights installationsguide](https://playwright.dev/docs/browsers#install-system-dependencies).

Behold Chromium-sandboxen. Tilføj ikke `RestrictNamespaces=true` eller syscallfiltre, der blokerer dens namespaces. Verificér browseren og Drafter-adgang særskilt, før workeren bruges til produktion. Hvis browserlaunch fejler, skal serveren fortsat kunne drives med Chrome-fallback; deaktiver workeren igen og genstart servicen.
