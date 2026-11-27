@echo off
cd /d "%~dp0"
where py >nul 2>nul
if not errorlevel 1 (
  py -3 "%~dp0wifi_tool.py"
) else (
  python "%~dp0wifi_tool.py"
)
pause
