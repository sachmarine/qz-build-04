@echo off
title THE LAST TRAIN - development server
cd /d "%~dp0"
where node >nul 2>nul || (echo. & echo Node.js is not installed. Download the LTS version from https://nodejs.org , install it, then run this again. & echo. & pause & exit /b)
start "" http://localhost:5173
node tools\server.mjs dev
pause
