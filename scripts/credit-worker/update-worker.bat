@echo off
rem 10bonds credit worker: ONE-CLICK UPDATE for the Lenovo. Double-click this file (it asks for administrator once).
rem It contains no secret and no worker code. It only downloads update-worker.ps1 from the repository and starts it as administrator;
rem that script downloads the current worker files, checks every one against the SHA-256 pins, reinstalls the service, restarts it and prints the new version.
rem The worker token already stored (encrypted) on this computer is kept. No model is touched.
setlocal
set "WORKDIR=%TEMP%\10bonds-update-%RANDOM%%RANDOM%"
mkdir "%WORKDIR%" >nul 2>nul
echo Downloading the update script ...
powershell -NoProfile -ExecutionPolicy Bypass -Command "[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; Invoke-WebRequest -UseBasicParsing -TimeoutSec 60 -Uri ('https://raw.githubusercontent.com/1903978-prog/10bonds/main/scripts/credit-worker/update-worker.ps1?nocache=' + [guid]::NewGuid().ToString('N')) -OutFile '%WORKDIR%\update-worker.ps1'"
if errorlevel 1 (
  echo.
  echo Could not download the update script. Check the internet connection and double-click this file again. Nothing was changed.
  pause
  exit /b 1
)
powershell -NoProfile -Command "Start-Process powershell -Verb RunAs -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-NoExit','-File','\"%WORKDIR%\update-worker.ps1\"'"
