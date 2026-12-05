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

`DATA_DIR` indeholder `state.json` med kampopsætning, serie, global nedtælling og spillerparringer, `league-*.json` med Sheets-cache samt `champions/` med billedcache. `auth-users.json` indeholder brugere/password-hashes, og `service-config.json` indeholder private runtime-indstillinger, herunder Sheets-nøgle og eventuel bridge-override. De private JSON-filer skal være `0600`, ejet af servicebrugeren. Data må ikke ligge i Git-checkoutet. Serveren skriver state via en midlertidig fil og et atomisk rename; kun én server må skrive i samme datakatalog.

## Konfiguration

Opret miljøfilen med nedenstående felter og opret login-brugere før drift. `CONTROL_TOKEN` kan beholdes som privat Bearer-adgang til administrative scripts; brug en kryptografisk tilfældig værdi på mindst 24 tegn. Browseren bruger brugerlogin i stedet for denne nøgle.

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
AUTH_SECURE_COOKIE=false
AUTH_PUBLIC_ORIGIN=
```

Sheets-nøglen bruges til ligaopslag; en eventuel IP-begrænsning skal tillade VPS'ens udgående adresse. Admin kan ændre den under **Forbindelse & OBS → Google Sheets**, uden genstart. En gemt runtime-nøgle har forrang for miljøfilen, og UI'et viser kun konfigurationsstatus. Drafter-nøglen er kun nødvendig til den officielle import af afsluttede drafts. En fast, privat `BRIDGE_TOKEN` bevarer Chrome-bridgens tilkobling over genstarter, medmindre en nyere runtime-nøgle er gemt. Læg aldrig nøgler i HUD-/OBS-URL'er eller Git.

Kontrolpanel, `/lhm.html`, samlet state/controller-feed og preview kræver login. **Producer** kan afvikle og styre bridge; **Admin** kan også administrere brugere og Sheets-nøgle. Sessioner varer 12 timer, ligger kun i hukommelsen og bruger en HttpOnly/SameSite-cookie. Cookie-baserede ændringer kræver samme origin og `X-CSRF-Token`. Logout, udløb og tilbagekaldt brugeradgang lukker private SSE-forbindelser. Servergenstart kræver nyt login.

Programoutput for OBS og LHM-metadata er offentlige. `/api/output/state` og `/api/output/events` kræver `channel=pause|studio|ingame|interview`; `bus=program` er offentligt, `bus=preview` kræver login. Outputfeedet indeholder kun den valgte kanals renderdata, ingen setup/preview/draft-room/credentials. Blackout sender en tom scene. LHM's `/api/lol/state` og `/api/lol/events` beholder deres origin-regler; `/api/lol/player-stats` forbliver lokalt.

Port 3000 bruger HTTP. Loginoplysninger og cookies er derfor ikke transportkrypterede på denne direkte adresse. Brug et betroet VPN/netværk eller HTTPS til fjernlogin. Denne opsætning installerer ikke en proxy og ændrer ikke firewallregler. Ved HTTPS sættes `AUTH_SECURE_COOKIE=true` og `AUTH_PUBLIC_ORIGIN` til kontrolpanelets præcise origin, fx `https://produktion.example.org`. Brug ikke Secure-cookie på en almindelig HTTP-adresse, hvor browseren ikke sender den.

En HTTPS-proxy skal bevare den oprindelige `Host`, deaktivere buffering for `/api/events`, `/api/output/events` og `/api/lol/events` og tillade lange SSE-forbindelser. Behold appens `HOST=0.0.0.0`, og begræns direkte portadgang ved firewall. Appen stoler ikke automatisk på `X-Forwarded-Proto`; brug den eksplicitte cookie/origin-konfiguration. Ved en offentlig proxy på observer-pc'en skal `/api/lol/player-stats` blokeres i proxyen.

## Opret første login-brugere

Der følger ingen standardkonti med. `scripts/bootstrap-auth.mjs` læser et JSON-array fra standard input; hvert element har `username`, `role` (`admin` eller `producer`) og en privat `password`. Forbered filen uden for checkoutet med rettigheder `0600`, og opret mindst én admin. Put ikke adgangskoder i kommandoargumenter eller shellhistorik. Kør som root; ved en eksisterende installation stoppes servicen først:

```sh
set -eu
systemctl stop shark-liga.service
cd /opt/shark-liga/app
/usr/local/bin/node --env-file=/etc/shark-liga.env scripts/bootstrap-auth.mjs < /root/shark-users.json
chown shark-liga:shark-liga /var/lib/shark-liga/auth-users.json
chmod 0600 /var/lib/shark-liga/auth-users.json
rm -- /root/shark-users.json
```

Ved første installation, før servicefilen findes, springes stop-kommandoen over. Scriptet hasher adgangskoderne og afviser at overskrive eksisterende brugere. Fjern kun inputfilen efter en vellykket bootstrap. Efter serviceinstallationen/genstarten åbnes serveradressen i browseren, og Admin kan håndtere senere konti under **Forbindelse & OBS → Login-brugere**. Adgangskoder og hashfilen skal aldrig i Git eller udleveres sammen med releasefilerne.

Både Admin og Producer har **Hent LHM HUD** med link til [HUD-releasen og import-ZIP](https://github.com/dualitycsgo1/SharkGamingLigaen/releases/tag/HUD). OBS- og HUD-kilder skal ikke have loginoplysninger i deres URL'er.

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

Brug det offentlige, afgrænsede output-endpoint til healthcheck; `/api/state` kræver nu login. Kontrollér både processen og den faktiske HTTP-respons uden at udskrive produktionsdata:

```sh
systemctl is-active --quiet shark-liga.service
curl --fail --silent --show-error --max-time 5 --retry 5 --retry-connrefused --retry-delay 1 'http://127.0.0.1:3000/api/output/state?channel=pause&bus=program' |
  /usr/local/bin/node --input-type=module -e 'let raw=""; for await (const chunk of process.stdin) raw+=chunk; const s=JSON.parse(raw); if(!Number.isInteger(s.revision) || !Number.isFinite(s.serverTime) || !s.program?.pause || s.preview || s.setup || s.bridge) process.exit(1); console.log("OK, revision",s.revision);'
curl --fail --silent --show-error --max-time 5 http://127.0.0.1:3000/output/pause -o /dev/null
curl --fail --silent --show-error --max-time 5 http://127.0.0.1:3000/countdown-controls.js -o /dev/null
```

Privat state, preview og kontrolhandlinger uden login skal svare `401`; følgende ændrer ikke produktionen:

```sh
code=$(curl --silent --show-error --max-time 5 -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' --data '{}' http://127.0.0.1:3000/api/action)
test "$code" = 401
code=$(curl --silent --show-error --max-time 5 -o /dev/null -w '%{http_code}' http://127.0.0.1:3000/api/state)
test "$code" = 401
code=$(curl --silent --show-error --max-time 5 -o /dev/null -w '%{http_code}' 'http://127.0.0.1:3000/api/output/state?channel=pause&bus=preview')
test "$code" = 401
```

Kontrollér derefter login med begge roller, afvisning af producentens adgang til adminindstillinger, OBS uden login og preview med login. Log ud og kontrollér, at private feeds stopper, mens OBS og LHM fortsætter. Ved fejl: `journalctl -u shark-liga.service -n 100 --no-pager`. Del ikke hele miljøfilen eller nøgler i logs. En aktiv service beviser ikke, at Sheets-adgang, draft-bridge eller lokal spillerstatistik virker.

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

Kør healthcheck, inklusive de private endpoints' `401`-kontrol. En version fra før sessionlogin kan have offentligt state-feed; en sådan rollback ændrer adgangsmodellen og kræver afskærmet adgang. Miljøfil og Node-version ændres ikke automatisk ved kode-rollback. Hvis også datatilstanden skal føres tilbage, stopper du servicen igen, tager en ekstra backup og gendanner `data.tar` til `/var/lib/shark-liga` med ejerskab `shark-liga:shark-liga`. Det fjerner senere registreringer fra den aktive state og skal være et bevidst valg. Miljøfilens private backup kan gendannes særskilt med `install -m 0600 "$backup/environment" /etc/shark-liga.env`. Gendan ikke gamle brugeradgange eller nøgler utilsigtet.

## LHM og lokal statistik

I LHM sættes **Streamserver URL** til VPS-adressen. På observer-pc'en startes **`Start-statistik.cmd`** eller `npm run stats`; den starter kun statistikservicen, ingen controller. Node.js 22.9+ er det eneste krav, og servicen bruger hverken `.env`, login eller VPS-forbindelse. **Lokal statistikserver** forbliver `http://127.0.0.1:3000`, så den eksisterende HUD virker uden ny import. En anden port vælges fx med `npm run stats -- --port 3001` og samme adresseændring i HUD-indstillingerne.

K/D/A/CS kommer fra den lille lokale service, der læser den faste `https://127.0.0.1:2999/liveclientdata/allgamedata`. Den binder kun `127.0.0.1`; `/api/lol/player-stats` afviser fremmede Host-værdier, ukendte origins og forwarding-headers. Kun de to lokale LHM-origins er tilladt. `/health` viser servicestatus uden kampdata; stats svarer 503, hvis League-data mangler. Behold vinduet åbent under kampen. Flyt ikke statistik-URL'en til VPS'en, og eksponér ikke League-porten.

Alle in-game-data og timerfelter forbliver lokale via LHM-addon på 1349/1350 og Riot på2999. VPS'en leverer hold-/seriemetadata og afvikler controlleren og de øvrige grafiske browserkilder; den kan ikke læse observer-pc'ens League-klient. Hvis statistikservicen stoppes, vises K/D/A/CS som **—**, indtil den kører igen.

På VPS'en skal `LOL_HUD_ORIGINS` indeholde LHM-browserens præcise origin, normalt de to localhost-adresser ovenfor. Variablen ændrer ikke statistikservicens faste lokale origins. Chrome-fallback-bridgen kræver også, at VPS-adressen får tilladelse i udvidelsens popup.

## Valgfri draft-worker

Serveren og Chrome-fallback fungerer uden Playwright. En gemt **Server-worker**-indstilling har forrang for `DRAFT_WORKER_ENABLED` i miljøfilen. Aktiveringen styres under **Forbindelse & OBS → Live draft-bridge**. Automatisk adgang til Drafter fra en VPS er ikke garanteret.

Aktivering kræver `npm ci --prefix worker --ignore-scripts`, browserinstallation med samme Playwright-version, Chromium-systempakker og fungerende Linux user namespaces. Brug `PLAYWRIGHT_BROWSERS_PATH=/opt/shark-liga/browsers` både ved installation og i `/etc/shark-liga.env`. Browserne og alle overliggende mapper skal være root-ejede og uden skriveret for servicebrugeren. Standardstien følger ellers checkoutets `.data/browsers`, ikke `DATA_DIR`. Kør som root fra checkoutet:

```sh
npm ci --prefix worker --ignore-scripts
install -d -o root -g root -m 0755 /opt/shark-liga/browsers
PLAYWRIGHT_BROWSERS_PATH=/opt/shark-liga/browsers /usr/local/bin/node worker/node_modules/playwright/cli.js install --with-deps chromium
```

Playwright-versionen bestemmer browserbuildet; browserinstallationen skal derfor kontrolleres igen efter en afhængighedsopdatering. Se [Playwrights installationsguide](https://playwright.dev/docs/browsers#install-system-dependencies).

### Ubuntu 24.04 og AppArmor

Ubuntu begrænser unprivilegerede user namespaces via AppArmor. Uden en passende profil kan Chromium afslutte med `No usable sandbox`, `sys_admin`-afvisning eller `trap int3`, selv om user namespaces er aktiveret i kernens øvrige indstillinger. Projektets [AppArmor-profil](apparmor/shark-liga-chromium) følger [Ubuntus dokumenterede løsning](https://documentation.ubuntu.com/release-notes/24.04/#unprivileged-user-namespace-restrictions) med `userns,` for to konkrete browserfiler. Den ændrer ikke den globale begrænsning.

Profilen er bundet til Playwrights Chromium-build **1248**, anvendt med **Playwright 1.64.1**:

- `/opt/shark-liga/browsers/chromium-1248/chrome-linux64/chrome`
- `/opt/shark-liga/browsers/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell`

Kontrollér de præcise filer, installer profilen og indlæs den som root:

```sh
set -eu
test -x /opt/shark-liga/browsers/chromium-1248/chrome-linux64/chrome
test -x /opt/shark-liga/browsers/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell
namei -l /opt/shark-liga/browsers/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell
install -o root -g root -m 0644 deploy/apparmor/shark-liga-chromium /etc/apparmor.d/shark-liga-chromium
apparmor_parser -r /etc/apparmor.d/shark-liga-chromium
aa-status | grep shark-liga-chromium
sysctl kernel.apparmor_restrict_unprivileged_userns
```

Ved et andet browserbuild skal begge eksakte stier i profilen opdateres, før den indlæses. Brug ikke en bred wildcard-profil eller en browsersti under servicebrugerens skrivbare datamappe: en bruger, der kan erstatte den tilladte binærfil, kan også overtage dens undtagelse. Se [Chromiums forklaring af profilernes sti-afgrænsning](https://chromium.googlesource.com/chromium/src/+/main/docs/security/apparmor-userns-restrictions.md).

`flags=(unconfined)` giver de navngivne programmer en AppArmor-identitet med tilladelse til user namespaces; det er ikke en fuld AppArmor-isolationsprofil. Chromium kører fortsat med `chromiumSandbox:true`, og systemd beholder `NoNewPrivileges=yes`, `ProtectSystem=strict` og servicebrugeren uden rootrettigheder. Tilføj ikke `--no-sandbox`, og sæt ikke `kernel.apparmor_restrict_unprivileged_userns=0`.

Efter ændret browsersti kræves en aftalt servicegenstart; det afslutter aktive login-sessioner. Kontroller både browserlaunch og den faktiske draft-status. Hvis Drafter svarer **401/403/418/429**, stopper workeren forsøg mod det pågældende room/game og viser **AFVIST AF DRAFTER**. Genaktiver eller genstart ikke blot for at gentage afviste requests; brug Chrome-fallback eller få serveradgangen afklaret.

**VPS-kontrol 5. december 2026:** Chromium startede under den specifikke AppArmor-profil med servicebrugeren, `NoNewPrivileges=true`, ingen `--no-sandbox` og rendererens seccomp-filter i mode 2. Den globale AppArmor-userns-begrænsning forblev `1`. Workeren nåede derefter Drafter og blev afvist med en af de ovennævnte statuskoder; den leverede ikke draft-data. Sandbox-kontrollen blev gentaget på `about:blank` uden flere requests til det afviste target.

Behold Chromium-sandboxen. Tilføj ikke `RestrictNamespaces=true` eller syscallfiltre, der blokerer dens namespaces. Verificér browseren og Drafter-adgang særskilt, før workeren bruges til produktion. Hvis browserlaunch fejler, skal serveren fortsat kunne drives med Chrome-fallback; deaktiver workeren igen og genstart servicen.
