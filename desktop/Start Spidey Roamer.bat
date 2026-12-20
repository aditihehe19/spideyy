@echo off
title Spidey Desktop Roamer
cd /d "%~dp0"
where pythonw >nul 2>nul
if %errorlevel%==0 (
  start "" pythonw "%~dp0spidey_roamer.py"
) else (
  python "%~dp0spidey_roamer.py"
)
