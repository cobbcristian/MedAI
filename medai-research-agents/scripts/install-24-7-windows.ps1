# Install MedAI Corp to run 24/7 via Windows Task Scheduler
# Run once: Right-click -> Run with PowerShell (or in PowerShell: .\install-24-7-windows.ps1)

$ProjectRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$Python = (Get-Command python -ErrorAction SilentlyContinue).Source
if (-not $Python) { $Python = (Get-Command py -ErrorAction SilentlyContinue).Source }
if (-not $Python) { Write-Host "Python not found. Install Python and try again."; exit 1 }

$ScriptPath = Join-Path $ProjectRoot "scripts\run_scheduled.py"
$TaskName = "MedAI_Corp_24_7"
$Description = "Runs MedAI Corp agentic team (research, product, GTM, etc.) on a schedule."

# Unregister if already exists
Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue

# Run every 12 hours for 10 years (effectively 24/7)
$Action = New-ScheduledTaskAction -Execute $Python -Argument "`"$ScriptPath`"" -WorkingDirectory $ProjectRoot
$RepetitionDuration = (New-TimeSpan -Days 3650)  # ~10 years
$Trigger = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Hours 12) -RepetitionDuration $RepetitionDuration
$Settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable
Register-ScheduledTask -TaskName $TaskName -Action $Action -Trigger $Trigger -Settings $Settings -Description $Description | Out-Null

Write-Host "Installed. MedAI Corp will run every 12 hours."
Write-Host "Task name: $TaskName"
Write-Host "To check: Task Scheduler -> Task Scheduler Library -> $TaskName"
Write-Host "To remove: Unregister-ScheduledTask -TaskName $TaskName"
