@echo off
cd /d "%~dp0"
if not exist ".env" goto setup
if not exist "node_modules\express\package.json" goto setup
if not exist "frontend\dist\index.html" goto setup
call npm.cmd start
goto end
:setup
call npm.cmd run first-run
:end
pause
