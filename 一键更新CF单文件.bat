@echo off
chcp 65001 >nul
title 一键重新打包 Cloudflare Worker 单文件
cd /d "%~dp0"
echo 正在将最新知识库打包进 server\cf-worker.js ...
node server\build_cf_worker.mjs
echo.
echo 打包完成！请用记事本打开 server\cf-worker.js 全选复制，
echo 粘贴到 Cloudflare Worker (guangnianti-ai) 的「编辑代码」中点击「部署」即可生效！
pause
