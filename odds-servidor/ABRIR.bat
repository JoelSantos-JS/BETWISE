@echo off
title Painel Surebets - deixe aberta
cd /d "%~dp0"
start "" /min cmd /c "ping -n 4 127.0.0.1 >nul & start http://localhost:3000"
set ODDS_SEM_SENHA=1
node server.js
pause
