@echo off
title Push Guangnianti AI to GitHub
cd /d "%~dp0"
echo [1/3] Building server\cf-worker.js ...
node server\build_cf_worker.mjs
echo [2/3] Committing changes ...
git add .
git commit -m "update: sync knowledge base"
echo [3/3] Pushing to GitHub ...
git push -u origin main
echo.
echo Done! Press any key to close.
pause
