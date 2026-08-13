@echo off
chcp 65001 >nul
title JP N3 EDU
echo [JP N3 EDU] Starting local study site...
echo.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Start-JP_N3_EDU.ps1"
if errorlevel 1 (
  echo.
  echo [FAILED] JP N3 EDU could not start.
  pause
  exit /b 1
)
echo.
echo [READY] JP N3 EDU is open in your browser.
ping -n 3 127.0.0.1 >nul
exit /b 0
