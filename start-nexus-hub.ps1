# Standalone launcher: AI-Nexus-Hub server on port 5000 plus Cloudflare quick tunnel.
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File start-nexus-hub.ps1
# Stops the tunnel when the server exits; press Ctrl+C to stop both.

$ErrorActionPreference = 'Stop'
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

    node server.mjs
    Write-Host "SERVER STOPPED (exit $LASTEXITCODE)"
}
finally {
    if ($tunnel -and -not $tunnel.HasExited) { Stop-Process -Id $tunnel.Id -Force -ErrorAction SilentlyContinue }
}
