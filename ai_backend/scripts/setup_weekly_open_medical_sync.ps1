param(
    [string]$PythonExe = "python",
    [string]$Query = "clinical guidelines evidence based medicine review",
    [int]$PubmedMax = 500,
    [int]$PubmedBatchSize = 100,
    [string]$TaskName = "MedAI-Weekly-Open-Medical-Sync",
    [string]$DayOfWeek = "Sunday",
    [string]$Time = "03:00"
)

$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = Resolve-Path (Join-Path $scriptDir "..\..")
$collectorPath = Resolve-Path (Join-Path $scriptDir "collect_open_medical_knowledge.py")

$pythonArgs = "`"$collectorPath`" --pubmed-max $PubmedMax --pubmed-batch-size $PubmedBatchSize --include-guideline-pages --pubmed-query `"$Query`""

$action = New-ScheduledTaskAction -Execute $PythonExe -Argument $pythonArgs -WorkingDirectory $repoRoot
$trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek $DayOfWeek -At $Time
$principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited

try {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
} catch {
}

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal | Out-Null
Write-Output "Scheduled task '$TaskName' created. Runs weekly on $DayOfWeek at $Time."
Write-Output "Command: $PythonExe $pythonArgs"
