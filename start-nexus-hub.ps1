# Standalone launcher: AI-Nexus-Hub server on port 5000 plus Cloudflare quick tunnel.
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File start-nexus-hub.ps1
# Stops the tunnel when the server exits; press Ctrl+C to stop both.

$ErrorActionPreference = 'Stop'

# Server and tunnel live in a job object with KILL_ON_JOB_CLOSE: when this
# script's process ends for any reason (including a forced kill), Windows
# closes the handle and terminates both children.
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class NexusJob {
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr CreateJobObject(IntPtr attrs, string name);
  [DllImport("kernel32.dll")] public static extern bool SetInformationJobObject(IntPtr job, int infoClass, IntPtr info, uint length);
  [DllImport("kernel32.dll")] public static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
}
"@
$JOB_OBJECT_EXTENDED_LIMIT_INFORMATION = 9
$KILL_ON_JOB_CLOSE = 0x2000
$limitSize = 144   # sizeof(JOBOBJECT_EXTENDED_LIMIT_INFORMATION) on x64
$job = [NexusJob]::CreateJobObject([IntPtr]::Zero, $null)
if ($job -eq [IntPtr]::Zero) { throw 'could not create job object' }
$limits = [Runtime.InteropServices.Marshal]::AllocHGlobal($limitSize)
for ($o = 0; $o -lt $limitSize; $o++) { [Runtime.InteropServices.Marshal]::WriteByte($limits, $o, 0) }
[Runtime.InteropServices.Marshal]::WriteInt32($limits, 16, $KILL_ON_JOB_CLOSE)  # LimitFlags offset
if (-not [NexusJob]::SetInformationJobObject($job, $JOB_OBJECT_EXTENDED_LIMIT_INFORMATION, $limits, $limitSize)) { throw 'could not configure job object' }
function Add-ToJob($proc) {
  if (-not [NexusJob]::AssignProcessToJobObject($job, $proc.Handle)) { throw "could not attach PID $($proc.Id) to job" }
}
$Port = 5000
$Dir = Join-Path $HOME 'My Drive\AI-Nexus-Hub'

function Fail($msg) { Write-Host "ERROR: $msg" -ForegroundColor Red; exit 1 }

if (-not (Test-Path (Join-Path $Dir 'server.mjs'))) { Fail "folder not found: $Dir" }
Set-Location $Dir

cmd /c "git pull --ff-only origin main 2>nul"
if ($LASTEXITCODE -ne 0) { Write-Host 'WARN: update failed, starting current version' -ForegroundColor Yellow }

$busy = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
if ($busy) { Fail "port $Port already in use by PID $(($busy.OwningProcess | Sort-Object -Unique) -join ',') - stop it first" }

if (-not (Get-Command cloudflared -ErrorAction SilentlyContinue)) { Fail 'cloudflared not installed' }

$env:PORT = "$Port"
$tunnelLog = Join-Path $env:TEMP 'nexus-tunnel.log'
$tunnel = Start-Process cloudflared -ArgumentList "tunnel --url http://localhost:$Port" `
    -RedirectStandardError $tunnelLog -PassThru -WindowStyle Hidden
Add-ToJob $tunnel

$server = $null
try {
    $url = $null
    for ($i = 0; $i -lt 30 -and -not $url; $i++) {
        Start-Sleep -Seconds 1
        if (Test-Path $tunnelLog) {
            $m = Select-String -Path $tunnelLog -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' -ErrorAction SilentlyContinue | Select-Object -First 1
            if ($m) { $url = $m.Matches[0].Value }
        }
    }
    if ($url) { Write-Host "Tunnel: $url  (API needs REMOTE_API_TOKEN from .env)" -ForegroundColor Green }
    else { Write-Host "WARN: tunnel URL not found yet, see $tunnelLog" -ForegroundColor Yellow }

    $server = Start-Process node -ArgumentList 'server.mjs' -NoNewWindow -PassThru
    Add-ToJob $server
    $server.WaitForExit()
    Write-Host "SERVER STOPPED (exit $($server.ExitCode))"
}
finally {
    if ($server -and -not $server.HasExited) { Stop-Process -Id $server.Id -Force -ErrorAction SilentlyContinue }
    if ($tunnel -and -not $tunnel.HasExited) { Stop-Process -Id $tunnel.Id -Force -ErrorAction SilentlyContinue }
}
