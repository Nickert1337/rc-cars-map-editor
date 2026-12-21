@echo off
cd /d "%~dp0" || exit /b 1
start "" pythonw.exe fly.py
