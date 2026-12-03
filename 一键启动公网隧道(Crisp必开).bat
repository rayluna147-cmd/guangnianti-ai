@echo off
chcp 65001 >nul
title 光年梯 Crisp 公网隧道 (Cloudflare Tunnel)
cd /d "%~dp0"
echo 正在启动免费 Cloudflare 公网隧道，将把本机 http://localhost:3000 暴露为 HTTPS 公网地址...
echo 启动后，请复制屏幕上出现的 https://xxxx.trycloudflare.com 地址，
echo 在末尾加上 /webhook/crisp 填入 Crisp 后台的「網頁 Webhook」即可！
echo.
server\cloudflared.exe tunnel --url http://localhost:3000
pause
