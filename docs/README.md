# Guide og Windows-pakke

Castere bruger [PDF-guiden](SharkGamingLigaen-Guide.pdf) eller `START-HER.html` fra [den samlede release](https://github.com/dualitycsgo1/SharkGamingLigaen/releases/tag/HUD).

## Vedligeholdelse

PDF-kilden er `build-guide.py`; skærmbillederne i `guide-assets` indeholder ingen adgangskoder eller bridge-nøgler. Controllerbillederne viser den eksisterende brugerflade. HUD-billedet bruger fiktive spillere og testtal, og popup-billedet er en markeret illustration af udvidelsens layout.

Generér på Windows med Python, ReportLab og Pillow: `python docs/build-guide.py`. Scriptet bruger Windows' Calibri og Consolas og skriver til `output/pdf/SharkGamingLigaen-Guide.pdf`. Render og gennemgå alle sider, og kopiér den godkendte PDF til `docs/SharkGamingLigaen-Guide.pdf`, før den publiceres. CI pakker den godkendte PDF; den genererer ikke nye billeder fra produktionen.

Byg Windows-pakken efter `npm ci --prefix lhm` og `npm run pack --prefix lhm` med `node scripts/build-caster-kit.mjs`. Build henter den fastlåste officielle Node-runtime, verificerer SHA256 og pakker en eksplicit filliste. Runtime/ZIP-cache og genererede releases ligger uden for Git. `BUILD-INFO.json` i pakken indeholder versioner og checksums for alle payload-filer.

Kør `npm test` samt `powershell -NoProfile -File test/caster-launcher.test.ps1`. Windows-testen bruger isolerede mapper og porte og åbner ikke LHM/Chrome eller produktionens port3000. Releasejobbet venter på både Node-testene og Windows PowerShell-testen.
