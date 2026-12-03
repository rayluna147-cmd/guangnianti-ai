# 光年梯自建 Crisp + Gemini AI 客服部署与对接教程

- **适用方案**：方案二（零 Crisp 月租，使用自有 Gemini API + Crisp 免费私有插件）
- **运行要求**：Node.js v22+（本机已安装 v24，零第三方依赖，无需 `npm install`）

---

## 第一步：填入 Gemini API Key（2 分钟）

1. 打开 Google AI Studio 获取你的 Gemini API Key：`https://aistudio.google.com/apikey`
2. 打开本地文件 `server/.env`，把 `YOUR_GEMINI_API_KEY` 替换为你的真实 Key：
   ```env
   GEMINI_API_KEY=AIzaSy你的真实Key
   GEMINI_MODEL=gemini-2.5-flash
   ```
   > 如果你的运行环境在国内直连 Google 不通，可以把 `GEMINI_BASE_URL` 改成你的 Gemini 反代地址，或者部署到海外云服务器（香港/新加坡/美国等）。
3. 双击根目录下的 **`一键启动光年梯AI客服.bat`**，浏览器会自动打开 `http://localhost:3000`。
4. 点上方的快捷测试按钮（测价格+优惠码、测客户端公告、测退款硬规则、测英文），确认 AI 回答精准！

---

## 第二步：获取 Crisp 免费私有插件凭证（5 分钟）

1. **查看 `CRISP_WEBSITE_ID`**：
   - 登录 Crisp 后台 `https://app.crisp.chat/` → 左下角 **設定（Settings）** → **網站設定（Website Settings）** → 选择「光年梯」 → **設定說明（Setup Instructions）**，复制里面的 `CRISP_WEBSITE_ID`（一串类似 `xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx` 的字符）。
2. **创建 Crisp 免费 Private Plugin**：
   - 登录 Crisp Marketplace：`https://marketplace.crisp.chat/`（用同一个 Crisp 账号登录）。
   - 点击 **New Plugin（新建插件）** → 选择 **Private（私有插件）**，名称填 `光年梯AI客服`。
   - 进入插件的 **Tokens（令牌）** → **Production / Development Token**，勾选以下权限（Scopes）：
     - `website:conversation:messages`（Read + Write）
     - `website:conversation:sessions`（Read）
   - 生成后复制 **Identifier** 和 **Key**，填入 `server/.env` 的 `CRISP_IDENTIFIER` 和 `CRISP_KEY`。
   - 回到 Crisp 插件页，点击 **Install on my website（安装到我的网站）**，选择「光年梯」完成授权绑定。

---

## 第三步：配置公网 Webhook 地址（让 Crisp 把消息推送到你的程序）

你的服务端 Webhook 路径为：
```text
https://你的公网域名/webhook/crisp
```

### 方式 A：本地 Windows 电脑快速测试（使用免费 Cloudflare Tunnel）
1. 下载安装 `cloudflared`（或使用你已有的内网穿透工具）。
2. 启动光年梯 AI 客服后，在命令行运行：
   ```powershell
   cloudflared tunnel --url http://localhost:3000
   ```
3. 会得到一个临时的 `https://xxxx.trycloudflare.com` 公网地址，拼接成：
   `https://xxxx.trycloudflare.com/webhook/crisp`

### 方式 B：长期 24 小时稳定运行（推荐海外轻量云服务器 / Docker）
将整个 `d:\Users\asus\Desktop\guangnianti\ai客服` 目录上传到你的海外服务器（如新加坡/香港/美国 VPS，直连 Gemini 极快），运行：
```bash
docker build -f server/Dockerfile -t guangnianti-ai .
docker run -d --name guangnianti-ai --restart always -p 3000:3000 --env-file server/.env guangnianti-ai
```
配合 Nginx / Caddy 绑定 HTTPS 域名即可得到永久地址 `https://ai.你的域名.com/webhook/crisp`。

### 在 Crisp Marketplace 填写 Webhook
1. 打开你的 Private Plugin → **Settings → Webhooks**。
2. 填入你的公网地址 `https://你的域名/webhook/crisp`。
3. 勾选两个事件：
   - `message:send`（访客发消息 → 触发 AI 回复）
   - `message:received`（人工坐席回复 → 触发 AI 自动静默防抢答）
4. 保存后，去你官网发一条测试消息，AI 就会自动秒回！

---

## 常用运维技巧

- **改了知识库 Markdown 怎么办？** 打开 `http://localhost:3000` 点一下 **「📚 热重载知识库」**，无需重启立即生效！
- **人工客服回复后会抢答吗？** 不会！一旦 Crisp 人工坐席在某个会话发了消息，程序会自动对该会话静默 60 分钟（可在 `server/.env` 调整 `HUMAN_PAUSE_MINUTES`）。
- **硬规则优先**：退款、付了钱未到账、转人工都会绕过大模型直接毫秒级命中标准话术并静默转人工，0 幻觉、0 延迟。
