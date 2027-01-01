@echo off
rem 10bonds credit worker: ONE-CLICK UPDATE for the Lenovo. Double-click this file (it asks for administrator once).
rem It contains no secret and no worker code. It restarts itself as administrator, downloads update-worker.ps1 from the repository into a folder only
rem administrators can write (ProgramData, not the user-writable temp folder) and runs it; that script downloads the current worker files, checks every one against
rem the SHA-256 pins, reinstalls the service, restarts it and prints the new version. The stored encrypted worker token is kept. No model is touched.
setlocal
net session >nul 2>&1
if errorlevel 1 (
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
set "ROOT=%ProgramData%\10bonds-update"
if not exist "%ROOT%" mkdir "%ROOT%"
icacls "%ROOT%" /inheritance:r /grant:r "*S-1-5-18:(OI)(CI)F" "*S-1-5-32-544:(OI)(CI)F" >nul
if errorlevel 1 (
  echo Could not restrict the update folder to administrators. Nothing was changed.
  pause
  exit /b 1
)
set "WORKDIR=%ROOT%\%RANDOM%%RANDOM%"
mkdir "%WORKDIR%"
echo Downloading the update script ...
powershell -NoProfile -ExecutionPolicy Bypass -Command "[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; Invoke-WebRequest -UseBasicParsing -TimeoutSec 60 -Uri ('https://raw.githubusercontent.com/1903978-prog/10bonds/main/scripts/credit-worker/update-worker.ps1?nocache=' + [guid]::NewGuid().ToString('N')) -OutFile '%WORKDIR%\update-worker.ps1'"
if errorlevel 1 (
  echo.
  echo Could not download the update script. Check the internet connection and double-click this file again. Nothing was changed.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -NoExit -File "%WORKDIR%\update-worker.ps1"
