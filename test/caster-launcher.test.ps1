param([string]$NodeExe = (Get-Command node.exe -ErrorAction Stop).Source)
Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
. (Join-Path $repo 'caster-kit\launcher.ps1')
function Assert-Caster($Condition, [string]$Message) { if (-not $Condition) { throw ('ASSERT: ' + $Message) } }
function New-TestPort {
    $listener = New-Object Net.Sockets.TcpListener([Net.IPAddress]::Loopback, 0)
    $listener.Start()
    try { return $listener.LocalEndpoint.Port } finally { $listener.Stop() }
}
$fixture = Join-Path ([IO.Path]::GetTempPath()) ("Shark caster O'Brien " + [Guid]::NewGuid().ToString('N'))
$manual = $null
$port = New-TestPort
$foreignPort = New-TestPort
try {
    foreach ($folder in @('runtime','scripts','lib')) { [IO.Directory]::CreateDirectory((Join-Path $fixture $folder)) | Out-Null }
    Copy-Item -LiteralPath $NodeExe -Destination (Join-Path $fixture 'runtime\node.exe')
    Copy-Item -LiteralPath (Join-Path $repo 'scripts\stats-server.mjs') -Destination (Join-Path $fixture 'scripts\stats-server.mjs')
    foreach ($file in @('local-stats-http.js','live-client-stats.js','local-access.js')) { Copy-Item -LiteralPath (Join-Path $repo ('lib\' + $file)) -Destination (Join-Path $fixture ('lib\' + $file)) }
    [IO.File]::WriteAllText((Join-Path $fixture 'package.json'), '{"type":"module"}')
    $paths = Get-CasterPaths $fixture $port

    Invoke-CasterStats Start $fixture $port
    Assert-Caster (Test-CasterStats $port) 'Owned stats health is available on an isolated port.'
    $first = ConvertFrom-Json ([IO.File]::ReadAllText($paths.Record))
    Invoke-CasterStats Start $fixture $port
    $second = ConvertFrom-Json ([IO.File]::ReadAllText($paths.Record))
    Assert-Caster ($first.Pid -eq $second.Pid) 'Starting twice must reuse the owned child.'
    Assert-Caster ($first.ExePath -ieq (Join-Path $fixture 'runtime\node.exe')) 'Portable Node was used in a path containing spaces and an apostrophe.'

    # A stale PID/start-time record must not terminate even our fixture process.
    $bad = $first | Select-Object *
    $bad.StartedAtUtcTicks = '1'
    [IO.File]::WriteAllText($paths.Record, (ConvertTo-Json $bad))
    Invoke-CasterStats Stop $fixture $port
    Assert-Caster (Test-CasterStats $port) 'Mismatched creation time must not kill a live process.'
    $first | ConvertTo-Json | Set-Content -LiteralPath $paths.Record -Encoding UTF8
    $bad = $first | Select-Object *
    $bad.ExePath = 'C:\unrelated\node.exe'
    [IO.File]::WriteAllText($paths.Record, (ConvertTo-Json $bad))
    Invoke-CasterStats Stop $fixture $port
    Assert-Caster (Test-CasterStats $port) 'Mismatched executable must not kill a live process.'
    $first | ConvertTo-Json | Set-Content -LiteralPath $paths.Record -Encoding UTF8
    Invoke-CasterStats Stop $fixture $port
    Assert-Caster (-not (Test-CasterStats $port)) 'Only the matching owned process is stopped.'
    Assert-Caster (-not (Test-Path -LiteralPath $paths.Record)) 'Owned state is removed after stopping.'

    # A failure to persist ownership must not leave an invisible orphan process.
    $saveDefinition = ${function:Save-CasterProcess}
    $script:failedChildId = $null
    function Save-CasterProcess { param($Paths,$Port,$Process) $script:failedChildId = $Process.Id; throw 'Simulated ownership write failure.' }
    $saveFailed = $false
    try { Invoke-CasterStats Start $fixture $port } catch { $saveFailed = $_.Exception.Message -like '*Simulated ownership write failure*' }
    finally { Set-Item -Path Function:\Save-CasterProcess -Value $saveDefinition }
    Assert-Caster $saveFailed 'Ownership write failure is reported.'
    Assert-Caster ($null -ne $script:failedChildId -and $null -eq (Get-Process -Id $script:failedChildId -ErrorAction SilentlyContinue)) 'A child without an ownership record is cleaned up.'

    # A manually started real helper is usable, but ownership is never adopted.
    $manual = Start-Process -FilePath $paths.Node -ArgumentList (Join-CasterArguments @($paths.Script,'--port',[string]$port)) -WindowStyle Hidden -PassThru
    for ($i=0; $i -lt 20 -and -not (Test-CasterStats $port); $i++) { Start-Sleep -Milliseconds 100 }
    Assert-Caster (Test-CasterStats $port) 'Manual fixture helper started.'
    Invoke-CasterStats Start $fixture $port
    Assert-Caster (-not (Test-Path -LiteralPath $paths.Record)) 'Manual helper has no ownership record.'
    Invoke-CasterStats Stop $fixture $port
    Assert-Caster (Test-CasterStats $port) 'Stop leaves a manual helper running.'
    $manual.Kill(); $manual.WaitForExit(5000) | Out-Null; $manual = $null

    # Generic health on an occupied port must never be treated as this service.
    $other = Join-Path $fixture 'other-service.mjs'
    [IO.File]::WriteAllText($other, "import http from 'node:http';http.createServer((q,s)=>{s.setHeader('content-type','application/json');s.end(JSON.stringify({status:'ok',service:'other'}));}).listen($foreignPort,'127.0.0.1');")
    $manual = Start-Process -FilePath $paths.Node -ArgumentList (Join-CasterArguments @($other)) -WindowStyle Hidden -PassThru
    for ($i=0; $i -lt 20 -and -not (Test-CasterPort $foreignPort); $i++) { Start-Sleep -Milliseconds 100 }
    $refused = $false
    try { Invoke-CasterStats Start $fixture $foreignPort } catch { $refused = $_.Exception.Message -like '*Port*andet program*' }
    Assert-Caster $refused 'Generic health does not qualify as Shark stats.'
    Invoke-CasterStats Stop $fixture $foreignPort
    Assert-Caster (Test-CasterPort $foreignPort) 'Unrelated listener survives start and stop.'
    $manual.Kill(); $manual.WaitForExit(5000) | Out-Null; $manual = $null

    # UI tests replace process launch entirely: no Chrome/LHM window is opened.
    $script:opened = @()
    function Start-Process { param($FilePath,$ArgumentList) $script:opened += @{FilePath=$FilePath; Arguments=$ArgumentList} }
    Open-CasterChrome 'C:\Fake Chrome\chrome.exe' @('http://178.83.164.129:3000','chrome://extensions')
    Assert-Caster ($script:opened.Count -eq 1) 'Chrome is launched once for all requested tabs.'
    Assert-Caster ($script:opened[0].Arguments -notmatch 'profile-directory|user-data-dir') 'Chrome keeps its normal current-profile behavior.'
    Assert-Caster ($script:opened[0].Arguments -match 'chrome://extensions') 'First-time setup can open the extension page.'

    function Get-CasterJson { param($Url,$Timeout) return $script:testHuds }
    $script:testHuds = @([pscustomobject]@{name='Shark Gaming Ligaen LoL HUD';game='leagueoflegends';dir='safe-hud-id';version='1.3.2'})
    Assert-Caster ((Get-CasterHudDirectory) -eq 'safe-hud-id') 'One matching imported HUD is selectable.'
    $script:testHuds += $script:testHuds[0]
    Assert-Caster ($null -eq (Get-CasterHudDirectory)) 'Ambiguous imports require manual selection.'
    $script:testHuds = @([pscustomobject]@{name='Shark Gaming Ligaen LoL HUD';game='leagueoflegends';dir='..\foreign'})
    Assert-Caster ($null -eq (Get-CasterHudDirectory)) 'A path cannot masquerade as an internal HUD directory.'
    Write-Host 'PASS: PS5.1 launcher ownership, idempotency, quoting, occupied-port and mocked UI checks.'
} finally {
    if ($manual) { try { $manual.Kill(); $manual.WaitForExit(5000) | Out-Null } catch {} }
    # Clean only child PIDs whose full identity belongs to this isolated fixture.
    foreach ($testPort in @($port,$foreignPort)) {
        $known = Get-CasterOwnedProcess (Get-CasterPaths $fixture $testPort) $testPort
        if ($known) { $known.Kill(); $known.WaitForExit(5000) | Out-Null }
    }
    $resolved = [IO.Path]::GetFullPath($fixture)
    $tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
    if ($resolved.StartsWith($tempRoot,[StringComparison]::OrdinalIgnoreCase) -and (Split-Path -Leaf $resolved).StartsWith("Shark caster O'Brien ")) {
        Remove-Item -LiteralPath $resolved -Recurse -Force -ErrorAction SilentlyContinue
    }
}
