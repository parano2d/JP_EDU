@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Stop-JP_N3_EDU.ps1"
if errorlevel 1 pause
