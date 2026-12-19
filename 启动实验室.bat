@echo off
chcp 65001 >nul
title 知行 · 高中物理实验室 本地服务 (127.0.0.1:8765)
cd /d "%~dp0"
echo 正在启动 知行 · 高中物理实验室 本地服务...
echo 启动后请保持本窗口打开；浏览器访问：http://127.0.0.1:8765/
start "" "http://127.0.0.1:8765/"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1"
pause
