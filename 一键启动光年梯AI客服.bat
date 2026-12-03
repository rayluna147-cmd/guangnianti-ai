@echo off
chcp 65001 >nul
title 光年梯 Crisp + Gemini AI 客服服务
cd /d "%~dp0"
echo 正在启动光年梯 Crisp + Gemini AI 客服服务...
echo 提示：首次使用请先在 server\.env 中填入你的 GEMINI_API_KEY 和 Crisp 参数。
echo.
start "" "http://localhost:3000"
node server\index.mjs
pause
