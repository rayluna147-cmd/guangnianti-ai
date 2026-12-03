import http from 'http';
import fs from 'fs';
import path from 'path';
import { loadKnowledgeBundle } from './knowledge.mjs';
import { matchHardRule } from './rules.mjs';
import { askLLM, getActiveLLMConfig } from './llm.mjs';
import { sendCrispReply } from './crisp.mjs';

// 轻量读取 server/.env（零依赖）
function loadEnv() {
  const envPath = path.join(import.meta.dirname, '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const k = line.slice(0, eq).trim();
    const v = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (!(k in process.env)) process.env[k] = v;
  }
}

loadEnv();

const PORT = Number(process.env.PORT || 3000);
const HUMAN_PAUSE_MINUTES = Number(process.env.HUMAN_PAUSE_MINUTES || 60);

let kb = loadKnowledgeBundle();

// 内存会话状态：history / pausedUntil / lastMessageIds
const sessions = new Map();
const processedMessageIds = new Set();

function getSession(sessionId) {
  if (!sessions.has(sessionId)) {
    sessions.set(sessionId, { history: [], pausedUntil: 0, handoffReason: '' });
  }
  return sessions.get(sessionId);
}

function isPaused(session) {
  return session.pausedUntil > Date.now();
}

function pauseSession(session, reason) {
  session.pausedUntil = Date.now() + HUMAN_PAUSE_MINUTES * 60 * 1000;
  session.handoffReason = reason;
}

async function generateReply(sessionId, userMessage) {
  const session = getSession(sessionId);

  if (isPaused(session)) {
    return {
      skipped: true,
      reason: `人工已接管（${session.handoffReason || '手动静默'}），AI 保持静默`,
      reply: '',
      source: 'paused',
    };
  }

  // 1. 优先硬规则
  const hard = matchHardRule(userMessage);
  if (hard) {
    session.history.push({ role: 'user', text: userMessage });
    session.history.push({ role: 'assistant', text: hard.reply });
    if (hard.handoff) {
      pauseSession(session, hard.ruleId);
    }
    return {
      skipped: false,
      reply: hard.reply,
      source: hard.ruleId,
      handoff: hard.handoff,
    };
  }

  // 2. 调用大模型 API（默认 DeepSeek，可切换 Gemini）
  const llmCfg = getActiveLLMConfig();
  const reply = await askLLM({
    systemPrompt: kb.systemPrompt,
    history: session.history,
    userMessage,
  });

  session.history.push({ role: 'user', text: userMessage });
  session.history.push({ role: 'assistant', text: reply });
  if (session.history.length > 20) {
    session.history = session.history.slice(-20);
  }

  // 如果 AI 回复中明确包含转技术/转人工标准句，自动进入人工静默
  const autoHandoff = /已为您转接人工客服|反馈给技术检查处理|反馈后台审核退款/.test(reply);
  if (autoHandoff) {
    pauseSession(session, 'AI_ESCALATION');
  }

  return {
    skipped: false,
    reply,
    source: `${llmCfg.provider}:${llmCfg.model}`,
    handoff: autoHandoff,
  };
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 1024) {
        reject(new Error('Body too large'));
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  // 首页：本地网页测试台
  if (req.method === 'GET' && url.pathname === '/') {
    const htmlPath = path.join(import.meta.dirname, 'public', 'index.html');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(fs.readFileSync(htmlPath, 'utf8'));
    return;
  }

  // 健康检查与配置状态
  if (req.method === 'GET' && url.pathname === '/api/health') {
    const llmCfg = getActiveLLMConfig();
    sendJson(res, 200, {
      ok: true,
      brand: '光年梯',
      provider: llmCfg.provider,
      model: llmCfg.model,
      llmConfigured: llmCfg.configured,
      crispConfigured: Boolean(process.env.CRISP_WEBSITE_ID && process.env.CRISP_IDENTIFIER && process.env.CRISP_KEY),
      kbDocs: kb.docCount,
      kbChars: kb.totalLength,
      activeSessions: sessions.size,
    });
    return;
  }

  // 热重载知识库
  if (req.method === 'POST' && url.pathname === '/api/reload-kb') {
    kb = loadKnowledgeBundle();
    sendJson(res, 200, { ok: true, kbDocs: kb.docCount, kbChars: kb.totalLength });
    return;
  }

  // 恢复测试会话 AI 自动回复
  if (req.method === 'POST' && url.pathname === '/api/session/resume') {
    try {
      const body = await readJsonBody(req);
      const s = getSession(body.sessionId || 'local-test');
      s.pausedUntil = 0;
      s.handoffReason = '';
      if (body.clearHistory) s.history = [];
      sendJson(res, 200, { ok: true });
    } catch (e) {
      sendJson(res, 400, { ok: false, error: e.message });
    }
    return;
  }

  // 本地测试台对话接口
  if (req.method === 'POST' && url.pathname === '/api/test-chat') {
    try {
      const body = await readJsonBody(req);
      const sessionId = String(body.sessionId || 'local-test');
      const message = String(body.message || '').trim();
      if (!message) {
        sendJson(res, 400, { ok: false, error: '消息不能为空' });
        return;
      }
      const result = await generateReply(sessionId, message);
      sendJson(res, 200, { ok: true, ...result });
    } catch (e) {
      sendJson(res, 500, { ok: false, error: e.message });
    }
    return;
  }

  // Crisp Webhook 入口
  if (req.method === 'POST' && url.pathname === '/webhook/crisp') {
    try {
      const payload = await readJsonBody(req);
      const event = payload?.event;
      const data = payload?.data || {};
      const sessionId = data?.session_id;
      const websiteId = data?.website_id || process.env.CRISP_WEBSITE_ID;

      // 立即返回 200 给 Crisp，避免重试超时
      sendJson(res, 200, { ok: true });

      if (!sessionId) return;

      // 1. 监听真人人工坐席的文本回复（忽略 Crisp 系统自动弹出的留邮箱 picker 卡片及机器人自身消息）
      if (event === 'message:received' && data?.from === 'operator' && data?.type === 'text') {
        const nick = (data?.user?.nickname || '').trim();
        const botNick = process.env.BOT_NICKNAME || '光年梯在线客服';
        const isRealHumanOperator = Boolean(data?.user?.user_id) && nick !== botNick && nick !== '光年梯 AI 客服';
        if (isRealHumanOperator) {
          const s = getSession(sessionId);
          pauseSession(s, 'OPERATOR_REPLIED');
          console.log(`[Crisp] 检测到人工客服 (${nick || data.user.user_id}) 回复，已暂停会话 ${sessionId} AI 静默 ${HUMAN_PAUSE_MINUTES} 分钟`);
        }
        return;
      }

      // 2. 监听访客发消息 → 生成并发送回复
      if (event === 'message:send' && data?.from === 'user' && data?.type === 'text') {
        const fingerprint = String(data?.fingerprint || `${sessionId}:${data?.timestamp || Date.now()}`);
        if (processedMessageIds.has(fingerprint)) return;
        processedMessageIds.add(fingerprint);
        if (processedMessageIds.size > 5000) processedMessageIds.clear();

        const text = String(data?.content || '').trim();
        if (!text) return;

        console.log(`[Crisp] 收到访客消息 (${sessionId}): ${text}`);
        const result = await generateReply(sessionId, text);
        if (result.skipped || !result.reply) {
          console.log(`[Crisp] 跳过回复 (${sessionId}): ${result.reason}`);
          return;
        }

        await sendCrispReply({
          websiteId,
          identifier: process.env.CRISP_IDENTIFIER,
          key: process.env.CRISP_KEY,
          tier: process.env.CRISP_TIER || 'website',
          sessionId,
          text: result.reply,
        });
        console.log(`[Crisp] 已自动回复 (${sessionId}) [${result.source}]`);
      }
    } catch (e) {
      console.error('[Crisp Webhook Error]', e.message);
    }
    return;
  }

  sendJson(res, 404, { ok: false, error: 'Not Found' });
});

server.listen(PORT, () => {
  const llmCfg = getActiveLLMConfig();
  console.log(`\n================================================`);
  console.log(`  光年梯 Crisp + AI 客服服务已启动`);
  console.log(`  本地测试台: http://localhost:${PORT}`);
  console.log(`  Crisp Webhook: http://localhost:${PORT}/webhook/crisp`);
  console.log(`  已加载知识库: ${kb.docCount} 篇文档 (${kb.totalLength} 字符)`);
  console.log(`  当前大模型: ${llmCfg.provider} / ${llmCfg.model}`);
  console.log(`================================================\n`);
});
