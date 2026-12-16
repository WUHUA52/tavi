@echo off
setlocal
rem Open the adjacent offline demo in a browser app window. No installation.
if not exist "%~dp0Tavi.html" (
  echo Extract the entire ZIP first, then open Start-Tavi.cmd.
  pause
  exit /b 1
)
set "page=%~dp0Tavi.html"
set "page=%page:\=/%"
for %%B in ("%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" "%ProgramFiles%\Google\Chrome\Application\chrome.exe" "%LocalAppData%\Google\Chrome\Application\chrome.exe") do (
  if exist "%%~B" (
    start "" "%%~B" "--app=file:///%page%" --window-size=850,925
    exit /b
  )
)
start "" "%~dp0Tavi.html"
