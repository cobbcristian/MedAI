# Start MedAI Corp daemon in background - runs every 24h until you close the window
# Double-click or: powershell -ExecutionPolicy Bypass -File start-daemon.ps1

$ProjectRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
Set-Location $ProjectRoot
Start-Process python -ArgumentList "scripts\run_daemon.py", "--hours", "24" -NoNewWindow -PassThru
Write-Host "MedAI Corp daemon started (every 24h). Close this window to stop."
