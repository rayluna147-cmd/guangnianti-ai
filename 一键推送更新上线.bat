@echo off
chcp 65001 >nul
title 光年梯 AI 客服 - 一键推送更新上线 (GitHub -> Cloudflare)
cd /d "%~dp0"

echo [1/3] 正在将最新知识库打包进 server\cf-worker.js ...
node server\build_cf_worker.mjs
if errorlevel 1 (
    echo 打包失败，请检查报错！
    pause
    exit /b 1
)

echo [2/3] 正在提交更改到本地 Git ...
git add .
git commit -m "update: sync guangnianti knowledge base and worker"

echo [3/3] 正在推送到 GitHub（Cloudflare 将在 10 秒内自动部署上线）...
git push origin main

echo.
echo 完成！Cloudflare 正在自动构建并上线最新版本。
pause
