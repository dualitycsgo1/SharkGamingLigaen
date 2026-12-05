# Shark Gaming Ligaen · lokal statistik

Kør denne lille hjælper på den **samme Windows-pc som League of Legends og LHM**. Den leverer spillerens K/D/A og CS direkte fra Riots lokale Live Client. Controlleren med kampvalg, hold og seriescore kan fortsat køre på VPS’en.

1. Pak hele ZIP-filen ud i en mappe.
2. Node.js 22.9 eller nyere skal være installeret.
3. Dobbeltklik på **Start-statistik.cmd**, og lad vinduet stå åbent.
4. Start League-kampen eller replayet og din LHM-HUD.

I LHM sættes **Streamserver URL** til jeres VPS-adresse. **Lokal statistikserver** skal være tom eller `http://127.0.0.1:3000`. Det er to forskellige datakilder. Pakken skal ikke importeres som en HUD i LHM.

Kampuret, objectives, objective-timere, spillerstatus og øvrige in-game-data kommer stadig fra den lokale LHM-addon. Hjælperen leverer spillerstatistik; den opretter ingen controller og kræver ingen login- eller API-nøgler. Der installeres ingen npm-pakker, og hjælperen sender ikke kampdata til VPS’en.

Du kan kontrollere, at hjælperen kører, ved at åbne `http://127.0.0.1:3000/health` på samme pc. En kørende hjælper er ikke i sig selv bevis på, at League har en aktiv kamp. Statistik bliver først tilgængelig, når den lokale Live Client svarer. Manglende data vises som ukendte værdier i HUD’en.

Stop med **Ctrl+C** i vinduet. Hvis port 3000 er optaget af den gamle lokale Shark-controller, skal den stoppes først. Du kan alternativt starte `node scripts/stats-server.mjs --port 3001` fra pakkens mappe og sætte **Lokal statistikserver** til `http://127.0.0.1:3001` i LHM.

Hjælperen lytter kun på `127.0.0.1`. Åbn ingen firewallport, og brug ikke VPS-adressen som lokal statistikserver.
