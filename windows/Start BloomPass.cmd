@echo off
setlocal
title BloomPass Fruit - Local SAM 3
if not exist "%~dp0local\start.py" (
  echo Extract the whole ZIP first. Keep the local folder beside this file.
  pause
  exit /b 1
)
py -3.13 -I -X utf8 "%~dp0local\start.py"
if errorlevel 1 (
  echo.
  echo Please keep the error above for troubleshooting. Never share your token.
  pause
  exit /b 1
)
endlocal
