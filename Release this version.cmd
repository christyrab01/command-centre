@echo off
setlocal EnableExtensions
title Release Command Centre
cd /d "%~dp0"

if not exist "scripts\publish.mjs" (
  echo Unzip the whole folder first, then open this file in the unzipped copy.
  goto end
)

rem Programs installed a moment ago aren't on this window's path yet.
set "PATH=%PATH%;%ProgramFiles%\nodejs;%ProgramFiles%\Git\cmd;%LocalAppData%\Programs\Git\cmd;%ProgramFiles%\GitHub CLI"

set MISSING=
call :need node "Node.js" OpenJS.NodeJS.LTS
call :need git "Git" Git.Git
call :need gh "GitHub CLI" GitHub.cli
if defined MISSING goto end

node "scripts\publish.mjs"
goto end

:need
where %1 >nul 2>nul
if not errorlevel 1 exit /b 0
echo.
echo This needs %~2, which isn't on this PC.
set ANSWER=
set /p ANSWER=Install it from its official source with Windows' own installer? Type yes: 
if /i not "%ANSWER:~0,3%"=="yes" (
  set MISSING=1
  exit /b 0
)
winget install --exact --id %3 --source winget
where %1 >nul 2>nul
if not errorlevel 1 exit /b 0
echo %~2 still can't be found. If it did install, close this window and open the file again.
set MISSING=1
exit /b 0

:end
echo.
pause
