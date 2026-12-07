param([ValidateSet('Setup','Start','Controller','Stop')][string]$Action = 'Start')

# Windows PowerShell 5.1. The CMD wrappers bypass policy for this process only.
Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'

function Join-CasterArguments([string[]]$Values) {
    $quoted = foreach ($value in $Values) {
        if ($value.Contains('"') -or $value.Contains([char]0)) { throw 'Ugyldigt tegn i en programsti.' }
        # Windows command-line quoting; apostrophes are ordinary filename characters.
        $tail = [regex]::Match($value, '\\+$').Value
        '"' + $value + $tail + '"'
    }
    return ($quoted -join ' ')
}

function Get-CasterJson([string]$Url, [int]$Timeout = 1000) {
    $response = $null
    try {
        $request = [Net.HttpWebRequest]::Create($Url)
        $request.Proxy = $null
        $request.Timeout = $Timeout
        $request.ReadWriteTimeout = $Timeout
        $request.AllowAutoRedirect = $false
        $response = $request.GetResponse()
        $reader = New-Object IO.StreamReader($response.GetResponseStream())
        try { $text = $reader.ReadToEnd() } finally { $reader.Dispose() }
        if ($text.Length -gt 262144) { return $null }
        return (ConvertFrom-Json -InputObject $text)
    } catch { return $null } finally { if ($response) { $response.Dispose() } }
}

function Test-CasterStats([int]$Port) {
    $health = Get-CasterJson "http://127.0.0.1:$Port/health"
    return ($null -ne $health -and $health.PSObject.Properties['service'] -and $health.service -eq 'shark-liga-statistik' -and $health.PSObject.Properties['status'] -and $health.status -eq 'ok')
}

function Test-CasterPort([int]$Port) {
    $client = New-Object Net.Sockets.TcpClient
    try {
        $pending = $client.BeginConnect('127.0.0.1', $Port, $null, $null)
        if (-not $pending.AsyncWaitHandle.WaitOne(400)) { return $false }
        $client.EndConnect($pending)
        return $true
    } catch { return $false } finally { $client.Close() }
}

function Get-CasterPaths([string]$Root, [int]$Port) {
    $rootPath = [IO.Path]::GetFullPath($Root)
    $stateDir = Join-Path $rootPath '.state'
    return @{
        Root = $rootPath; Node = Join-Path $rootPath 'runtime\node.exe'
        Script = Join-Path $rootPath 'scripts\stats-server.mjs'
        StateDir = $stateDir; Record = Join-Path $stateDir "stats-$Port.json"
        OutLog = Join-Path $stateDir "stats-$Port.out.log"
        ErrorLog = Join-Path $stateDir "stats-$Port.err.log"
    }
}

function Get-CasterOwnedProcess($Paths, [int]$Port) {
    if (-not (Test-Path -LiteralPath $Paths.Record -PathType Leaf)) { return $null }
    try {
        $record = ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($Paths.Record))
        if ($record.Schema -ne 1 -or $record.Port -ne $Port -or $record.Pid -le 0 -or
            $record.ExePath -ine $Paths.Node -or $record.ScriptPath -ine $Paths.Script) { return $null }
        $process = Get-Process -Id $record.Pid -ErrorAction Stop
        if ($process.Path -ine $Paths.Node -or
            $process.StartTime.ToUniversalTime().Ticks.ToString() -cne [string]$record.StartedAtUtcTicks) { return $null }
        return $process
    } catch { return $null }
}

function Save-CasterProcess($Paths, [int]$Port, $Process) {
    $record = @{ Schema = 1; Port = $Port; Pid = $Process.Id
        StartedAtUtcTicks = $Process.StartTime.ToUniversalTime().Ticks.ToString()
        ExePath = $Process.Path; ScriptPath = $Paths.Script }
    $temp = $Paths.Record + '.tmp'
    [IO.File]::WriteAllText($temp, (ConvertTo-Json $record), (New-Object Text.UTF8Encoding($false)))
    Move-Item -LiteralPath $temp -Destination $Paths.Record -Force
}

function Remove-CasterRecord($Paths) {
    if (Test-Path -LiteralPath $Paths.Record -PathType Leaf) { Remove-Item -LiteralPath $Paths.Record -Force }
}

function Invoke-CasterStats([ValidateSet('Start','Stop')][string]$Operation, [string]$Root, [int]$Port = 3000) {
    if ($Port -lt 1 -or $Port -gt 65535) { throw 'Ugyldig lokal statistikport.' }
    $paths = Get-CasterPaths $Root $Port
    $hash = [Security.Cryptography.SHA256]::Create()
    try { $digest = [BitConverter]::ToString($hash.ComputeHash([Text.Encoding]::UTF8.GetBytes($paths.Root.ToLowerInvariant() + ':' + $Port))).Replace('-', '') } finally { $hash.Dispose() }
    $mutex = New-Object Threading.Mutex($false, ('Local\SharkLigaStats-' + $digest))
    $locked = $false
    try {
        try { $locked = $mutex.WaitOne(15000) } catch [Threading.AbandonedMutexException] { $locked = $true }
        if (-not $locked) { throw 'En anden start/stop-handling koerer. Vent et oejeblik og proev igen.' }
        $owned = Get-CasterOwnedProcess $paths $Port
        if ($Operation -eq 'Stop') {
            if ($owned) {
                # Identity was checked by PID, executable path and exact creation time.
                $owned.Kill()
                if (-not $owned.WaitForExit(5000)) { throw 'Statistikprocessen afslutter stadig. Proev Stop igen.' }
                Remove-CasterRecord $paths
                Write-Host 'Pakkens lokale statistikproces er stoppet. LHM, Chrome og VPS er ikke stoppet.'
            } else {
                Remove-CasterRecord $paths
                if (Test-CasterStats $Port) { Write-Host 'Statistikken er startet uden for denne pakke. Den er ikke stoppet. Brug Ctrl+C i dens eget vindue.' }
                else { Write-Host 'Ingen statistikproces startet af denne pakke er aktiv. Andre processer er ikke beroert.' }
            }
            return
        }
        if (Test-CasterStats $Port) {
            if ($owned) { Write-Host "Pakkens statistik koerer allerede paa http://127.0.0.1:$Port." }
            else { Remove-CasterRecord $paths; Write-Host "Statistik koerer allerede paa http://127.0.0.1:$Port, startet uden for pakken. Stop-knappen overtager den ikke." }
            return
        }
        if ($owned) { throw 'Pakkens statistikproces svarer ikke. Koer 04-Stop-statistik og derefter 02-Start-kamp. Se .state-logfilerne.' }
        Remove-CasterRecord $paths
        if (Test-CasterPort $Port) { throw "Port $Port bruges af et andet program. Luk det program selv; pakken stopper det ikke." }
        if (-not (Test-Path -LiteralPath $paths.Node -PathType Leaf) -or -not (Test-Path -LiteralPath $paths.Script -PathType Leaf)) {
            throw 'Pakken er ikke komplet. Pak hele ZIP-filen ud igen; runtime\node.exe og scripts\stats-server.mjs skal vaere med.'
        }
        [IO.Directory]::CreateDirectory($paths.StateDir) | Out-Null
        $arguments = Join-CasterArguments @($paths.Script, '--port', [string]$Port)
        $child = Start-Process -FilePath $paths.Node -ArgumentList $arguments -WorkingDirectory $paths.Root -WindowStyle Hidden -PassThru -RedirectStandardOutput $paths.OutLog -RedirectStandardError $paths.ErrorLog
        $startedAtTicks = $null
        try {
            $startedAtTicks = $child.StartTime.ToUniversalTime().Ticks.ToString()
            Save-CasterProcess $paths $Port $child
            for ($attempt = 0; $attempt -lt 30; $attempt++) {
                $child.Refresh()
                if ($child.HasExited) { throw 'Statistikprocessen stoppede under opstart.' }
                if (Test-CasterStats $Port) { Write-Host "Lokal statistik er startet skjult paa http://127.0.0.1:$Port. Stop med 04-Stop-statistik.cmd. Logs: .state"; return }
                Start-Sleep -Milliseconds 200
            }
            throw 'Statistikprocessen svarede ikke efter opstart.'
        } catch {
            $failureMessage = $_.Exception.Message
            $failed = Get-CasterOwnedProcess $paths $Port
            # Saving the ownership record can fail (for example a read-only folder).
            # The just-created child is still ours, but recheck its complete identity.
            if (-not $failed -and $startedAtTicks) {
                try {
                    $candidate = Get-Process -Id $child.Id -ErrorAction Stop
                    if ($candidate.Path -ieq $paths.Node -and $candidate.StartTime.ToUniversalTime().Ticks.ToString() -ceq $startedAtTicks) { $failed = $candidate }
                } catch {}
            }
            if ($failed) { $failed.Kill(); $failed.WaitForExit(5000) | Out-Null }
            Remove-CasterRecord $paths
            throw "Statistik kunne ikke starte. Se $($paths.ErrorLog). $failureMessage"
        }
    } finally { if ($locked) { $mutex.ReleaseMutex() }; $mutex.Dispose() }
}

function Find-CasterChrome {
    $candidates = @()
    foreach ($base in @($env:LOCALAPPDATA, $env:ProgramFiles, ${env:ProgramFiles(x86)})) {
        if ($base) { $candidates += Join-Path $base 'Google\Chrome\Application\chrome.exe' }
    }
    foreach ($key in @('HKCU:\Software\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe', 'HKLM:\Software\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe')) {
        if (Test-Path -LiteralPath $key) { $candidates += [Environment]::ExpandEnvironmentVariables((Get-Item -LiteralPath $key).GetValue('')) }
    }
    foreach ($candidate in $candidates) { if ($candidate -and (Test-Path -LiteralPath $candidate -PathType Leaf)) { return $candidate } }
    throw 'Google Chrome mangler. Installer Chrome fra https://www.google.com/chrome/ og koer startfilen igen. Draft Bridge kraever Chrome; pakken aabner ikke en anden browser.'
}

function Open-CasterChrome([string]$Chrome, [string[]]$Urls) {
    Start-Process -FilePath $Chrome -ArgumentList (Join-CasterArguments $Urls) | Out-Null
    Write-Host 'Brug samme Chrome-profil til controlleren, Draft Bridge og Drafter-fanen.'
}

function Get-CasterHudDirectory {
    $items = @(Get-CasterJson 'http://127.0.0.1:1349/api/huds' 600)
    $matching = @($items | Where-Object { $_ -and $_.PSObject.Properties['name'] -and $_.name -ceq 'Shark Gaming Ligaen LoL HUD' -and $_.PSObject.Properties['game'] -and $_.game -ceq 'leagueoflegends' -and $_.PSObject.Properties['dir'] -and $_.dir -match '^[A-Za-z0-9][A-Za-z0-9._ -]{0,159}$' })
    if ($matching.Count -eq 1) { return [string]$matching[0].dir }
    return $null
}

function Get-CasterLhmProcess([string]$Executable) {
    $name = [IO.Path]::GetFileNameWithoutExtension($Executable)
    foreach ($candidate in @(Get-Process -Name $name -ErrorAction SilentlyContinue)) {
        try { if ($candidate.Path -ieq $Executable -and -not $candidate.HasExited) { return $candidate } } catch {}
    }
    return $null
}

function Start-CasterLhmHud([string]$Directory) {
    # LHM 7.2.1 exposes this same start route to its own UI. It opens the HUD
    # inside the existing app; launching another EXE can bind addons too early.
    if ($Directory -notmatch '^[A-Za-z0-9][A-Za-z0-9._ -]{0,159}$') { return $false }
    $response = $null
    try {
        $url = 'http://127.0.0.1:1349/api/huds/' + [Uri]::EscapeDataString($Directory) + '/start'
        $request = [Net.HttpWebRequest]::Create($url)
        $request.Proxy = $null
        $request.Method = 'POST'
        $request.AllowAutoRedirect = $false
        $request.Timeout = 1500
        $request.ReadWriteTimeout = 1500
        $request.ContentLength = 0
        $response = $request.GetResponse()
        return ([int]$response.StatusCode -eq 200)
    } catch { return $false } finally { if ($response) { $response.Dispose() } }
}

function Open-CasterLhm([switch]$StartHud) {
    $executable = Join-Path $env:LOCALAPPDATA 'Programs\hud-manager\Lexogrine HUD Manager.exe'
    if (-not (Test-Path -LiteralPath $executable -PathType Leaf)) {
        Write-Host 'LHM er ikke installeret paa standardstien. Installer/aabn LHM som vist i START-HER og guiden.'
        return
    }
    $hash = [Security.Cryptography.SHA256]::Create()
    try { $digest = [BitConverter]::ToString($hash.ComputeHash([Text.Encoding]::UTF8.GetBytes($executable.ToLowerInvariant()))).Replace('-', '') } finally { $hash.Dispose() }
    # All extracted kit copies share this per-user LHM launch lock. A second
    # click must wait until the first has created its process, even before API readiness.
    $mutex = New-Object Threading.Mutex($false, ('Local\SharkLigaLhm-' + $digest))
    $locked = $false
    try {
        try { $locked = $mutex.WaitOne(15000) } catch [Threading.AbandonedMutexException] { $locked = $true }
        if (-not $locked) { Write-Host 'LHM er ved at starte fra et andet klik. Vent paa programmet; start ikke flere kopier.'; return }
        $existing = Get-CasterLhmProcess $executable
        if ($existing) {
            Write-Host 'LHM koerer allerede. Den eksisterende instans bruges.'
        } else {
            foreach ($port in @(1349, 1386, 10086)) {
                if (Test-CasterPort $port) {
                    Write-Host "LHM-port $port er allerede i brug. Der startes ikke en ekstra LHM-instans. Aabn den eksisterende LHM, eller luk den normalt og proev igen. Ingen processer er stoppet."
                    return
                }
            }
            # Use LHM's own folder for its relative companion/replay paths.
            Start-Process -FilePath $executable -WorkingDirectory (Split-Path -Parent $executable) -PassThru | Out-Null
            Write-Host 'LHM startes. Der aabnes kun en programinstans.'
        }
        if ($StartHud) {
            for ($attempt = 0; $attempt -lt 12; $attempt++) {
                $directory = Get-CasterHudDirectory
                if ($directory) {
                    if (Start-CasterLhmHud $directory) {
                        Write-Host 'Shark-HUD er startet gennem den eksisterende LHM. Kontroller overlayet i spillet.'
                    } else {
                        # The route also returns 404 when this HUD is already open.
                        Write-Host 'LHM er aaben. Hvis Shark-HUD ikke allerede vises, start den manuelt i LHM.'
                    }
                    return
                }
                if ($attempt -lt 11) { Start-Sleep -Milliseconds 300 }
            }
        }
        Write-Host 'I LHM: log ind, vaelg League of Legends, importer HUD\SharkGamingLigaen-LoL-HUD.zip og start HUD manuelt. Ved opdatering: luk hele LHM efter import og aabn det igen.'
    } finally {
        if ($locked) { $mutex.ReleaseMutex() }
        $mutex.Dispose()
    }
}

function Invoke-CasterAction([string]$SelectedAction, [string]$Root) {
    if ($SelectedAction -eq 'Stop') { Invoke-CasterStats Stop $Root; return }
    $chrome = Find-CasterChrome
    if ($SelectedAction -eq 'Controller') { Open-CasterChrome $chrome @('http://178.83.164.129:3000'); return }
    if ($SelectedAction -eq 'Setup') {
        $welcome = Join-Path $Root 'START-HER.html'
        if (-not (Test-Path -LiteralPath $welcome -PathType Leaf)) { throw 'START-HER.html mangler. Pak hele ZIP-filen ud igen.' }
        Open-CasterChrome $chrome @(([Uri]([IO.Path]::GetFullPath($welcome))).AbsoluteUri, 'chrome://extensions')
        Open-CasterLhm
        Write-Host 'Foerste gang: importer HUD-ZIP i LHM; indlaes Chrome-bridge som udpakket udvidelse og giv VPS-adressen adgang. Foelg START-HER.'
        return
    }
    Invoke-CasterStats Start $Root
    Open-CasterLhm -StartHud
    Open-CasterChrome $chrome @('http://178.83.164.129:3000')
    Write-Host 'Start selv League/kampen. Kontroller hold, HUD og KDA/CS. Efter nyt game skal det opdaterede Drafter-link aabnes i Chrome.'
}

# Dot-sourcing defines functions for isolated tests, without starting UI or stats.
if ($MyInvocation.InvocationName -ne '.') {
    try { Invoke-CasterAction $Action $PSScriptRoot }
    catch { Write-Host ('FEJL: ' + $_.Exception.Message) -ForegroundColor Red; exit 1 }
}
