# 10bonds credit worker: one-click update (started by update-worker.bat, as administrator).
#  1. Downloads install-service.ps1 and the three pinned worker files (worker.mjs, package.json, run-worker.ps1) from the repository into a new temporary folder
#     (a random address each time, so no stale cached copy is used), in an administrator-only folder.
#  2. Reads the SHA-256 pins out of that install-service.ps1 (the same pins lib/creditWorkerService.test.ts checks against the repository) and refuses to go on
#     unless every downloaded file matches. Nothing on this computer is changed before that check passes.
#  3. Runs that install-service.ps1: it re-checks the pins, keeps the stored (encrypted) worker token, swaps the files, registers the task and restarts it.
#  Trust: the pins catch a partial, cached or inconsistent publish. They do NOT protect against a compromised main: whatever is on main is trusted
#  (it reaches main only through a pull request, CI and the owner's approval; branch protection is UNVERIFIED / NOT APPLIED).
#  4. Waits for the website to show the new worker version and prints it.
# No secret is stored here. This script never pulls, loads or warms any model and never changes how the local model server is reached.
#Requires -RunAsAdministrator
param(
  [string]$Ref = 'main',
  [switch]$AllowSleep
)
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$Raw = "https://raw.githubusercontent.com/1903978-prog/10bonds/$Ref/scripts/credit-worker"
$Status = 'https://10bonds.com/api/credit-worker/status'
$Dir = Join-Path $env:USERPROFILE '10bonds-worker'
$Files = @('install-service.ps1', 'worker.mjs', 'package.json', 'run-worker.ps1')
$PinNames = @('worker.mjs', 'package.json', 'run-worker.ps1')
$PinRegex = "'{0}'\s*=\s*'([0-9a-f]{{64}})'"
New-Item -ItemType Directory -Force -Path (Join-Path $Dir 'logs') | Out-Null
try { Start-Transcript -Path (Join-Path $Dir 'logs\update-worker.log') -Append | Out-Null } catch { }

function Get-Sha([string]$path) { (Get-FileHash -Algorithm SHA256 $path).Hash.ToLower() }
function Get-WorkerVersion([string]$file) {
  if (-not (Test-Path $file)) { return $null }
  $m = Select-String -Path $file -Pattern 'WORKER_VERSION\s*=\s*"([^"]+)"' | Select-Object -First 1
  if ($m) { return $m.Matches[0].Groups[1].Value } else { return $null }
}
function Stop-Here([string]$why) {
  Write-Host ''
  Write-Host "NOT UPDATED: $why" -ForegroundColor Red
  Write-Host 'Nothing on this computer was changed by this check. The worker keeps running as before.'
  try { Stop-Transcript | Out-Null } catch { }
  exit 1
}

# Downloads are staged in a folder only SYSTEM and administrators can write (ProgramData), never in the user-writable temp folder: a program running as an
# ordinary user cannot swap a file between the pin check and the install.
$root = Join-Path $env:ProgramData '10bonds-update'
New-Item -ItemType Directory -Force -Path $root | Out-Null
icacls $root /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' | Out-Null
if ($LASTEXITCODE -ne 0) { Stop-Here 'could not restrict the update folder to administrators.' }
$stage = Join-Path $root ([guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force -Path $stage | Out-Null
$before = Get-WorkerVersion (Join-Path $Dir 'worker.mjs')
Write-Host "Worker version installed now: $(if ($before) { $before } else { 'none found' })"

# 1. Download.
foreach ($name in $Files) {
  try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 60 -Uri ("$Raw/$name" + '?nocache=' + [guid]::NewGuid().ToString('N')) -OutFile (Join-Path $stage $name) }
  catch { Stop-Here "could not download $name ($($_.Exception.Message)). Check the internet connection and double-click update-worker.bat again." }
}

# 2. Check every pinned file against the pins inside the downloaded installer.
$installer = Join-Path $stage 'install-service.ps1'
$installerText = Get-Content -Raw $installer
foreach ($name in $PinNames) {
  $m = [regex]::Match($installerText, ($PinRegex -f [regex]::Escape($name)))
  if (-not $m.Success) { Stop-Here "the downloaded installer has no SHA-256 pin for $name." }
  $got = Get-Sha (Join-Path $stage $name)
  if ($got -ne $m.Groups[1].Value) { Stop-Here "$name does not match its SHA-256 pin (expected $($m.Groups[1].Value), got $got). If a release was published a few minutes ago, wait 5 minutes and try again." }
  Write-Host "  checked $name  $got"
}
$after = Get-WorkerVersion (Join-Path $stage 'worker.mjs')
if (-not $after) { Stop-Here 'the downloaded worker.mjs has no version.' }
Write-Host "All files match their pins. Installing worker version $after ..."

# 3. Reinstall (keeps the stored token, swaps files, registers the task, restarts it).
$args2 = @{ Ref = $Ref }
if ($AllowSleep) { $args2['AllowSleep'] = $true }
& $installer @args2

# 4. Confirm on the website (up to 3 minutes).
Write-Host ''
Write-Host "Waiting for the website to show version $after ..."
$seen = $null
for ($i = 0; $i -lt 18; $i++) {
  try { $seen = Invoke-RestMethod -UseBasicParsing -TimeoutSec 20 -Uri ($Status + '?nocache=' + [guid]::NewGuid().ToString('N')) } catch { $seen = $null }
  if ($seen -and $seen.connected -and $seen.version -eq $after) { break }
  Start-Sleep -Seconds 10
}
Write-Host ''
if ($seen -and $seen.connected -and $seen.version -eq $after) {
  Write-Host "DONE. The worker runs version $($seen.version) (model $($seen.model), stage $($seen.stage)). Jobs finished in the last hour: $($seen.jobsDoneLastHour). Queued: $($seen.queued)." -ForegroundColor Green
} else {
  Write-Host "Installed version on this computer: $(Get-WorkerVersion (Join-Path $Dir 'worker.mjs')). The website has not shown it yet (it shows: $(if ($seen) { $seen.version } else { 'no answer' })). The worker may still be starting; check $Status in a few minutes." -ForegroundColor Yellow
}
Remove-Item -Recurse -Force $stage -ErrorAction SilentlyContinue
try { Stop-Transcript | Out-Null } catch { }
