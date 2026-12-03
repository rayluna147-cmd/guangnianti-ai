import fs from 'fs';
import path from 'path';
import { loadKnowledgeBundle } from './knowledge.mjs';

const kb = loadKnowledgeBundle();
const escapedPrompt = JSON.stringify(kb.systemPrompt);

const workerCode = `/**
 * 光年梯 Crisp + DeepSeek AI 客服 (Cloudflare Workers 单文件极速版)
 * 生成时间: ${new Date().toISOString()}
 * 已内嵌知识库: ${kb.docCount} 篇文档 (${kb.totalLength} 字符)
 * 特性：真人口语化纯文本（无反引号/星号）+ 人工接手后 10 分钟精准静默（实时核验 Crisp 记录）
 */

const SYSTEM_PROMPT = ${escapedPrompt};

const REFUND_PATTERNS = [
  /退[款钱单]/,
  /要退/,
  /能退吗/,
  /可以退吗/,
  /怎么退/,
  /不想用了.*退/,
  /\\brefund\\b/i,
];

const BILLING_URGENT_PATTERNS = [
  /没到账/,
  /未到账/,
  /扣款了没/,
  /付了.*没(到|开通|显示)/,
  /支付[过了].*(未支付|没到|没开通|待支付)/,
  /重复扣[款费]/,
  /扣了两[笔次]/,
  /paid.*not\\s*active/i,
];

const HUMAN_PATTERNS = [
  /转人工/,
  /找人工/,
  /人工客服/,
  /找真人/,
  /要真人/,
  /呼叫人工/,
  /活人/,
  /^人工$/,
  /\\bhuman\\s*agent\\b/i,
  /\\blive\\s*support\\b/i,
];

const memSessions = new Map();
const seenFingerprints = new Set();

function cleanPlainText(text) {
  return String(text || '')
    .replace(/\\*\\*(.*?)\\*\\*/g, '$1')
    .replace(/\`([^\`]+)\`/g, '$1')
    .replace(/^#{1,6}\\s+/gm, '')
    .replace(/^\\s*[-*]\\s+/gm, '')
    .trim();
}

function matchHardRule(text) {
  const msg = String(text || '').trim();
  if (!msg) return null;

  if (BILLING_URGENT_PATTERNS.some((re) => re.test(msg))) {
    return {
      ruleId: 'HARD_BILLING_URGENT',
      handoff: true,
      reply:
        '收到您的支付反馈。为确保您的资金安全，已为您转接在线人工客服核验订单，请提供您的付款账单详情截图及注册邮箱账号，我们将第一时间为您核实处理！',
    };
  }

  if (REFUND_PATTERNS.some((re) => re.test(msg))) {
    const mentionsDedicated = /独享|私人专线|680/.test(msg);
    return {
      ruleId: 'HARD_REFUND',
      handoff: true,
      reply: mentionsDedicated
        ? '独享私人专线节点属于独享资源，开通后不支持退款；如为常规套餐或有订单疑问，请发送您的支付订单号，我立即为您转接人工客服核实处理。'
        : '你好，支付订单号发我，帮你反馈后台审核退款，1到3天有结果，抱歉让您有不好的体验了。',
    };
  }

  if (HUMAN_PATTERNS.some((re) => re.test(msg))) {
    return {
      ruleId: 'HARD_HUMAN',
      handoff: true,
      reply: '好的，已为您转接人工客服，请稍等片刻，在线技术坐席会尽快为您处理！',
    };
  }

  return null;
}

/**
 * 实时向 Crisp 查询最近消息：
 * 1) 精准判断人工坐席是否在最近 N 分钟内回复过（跨节点 100% 不丢状态！）
 * 2) 同步最近几轮对话上下文给 DeepSeek
 */
async function fetchCrispRecentContext(env, websiteId, sessionId, pauseMinutes, botNick) {
  const auth = btoa((env.CRISP_IDENTIFIER || '') + ':' + (env.CRISP_KEY || ''));
  const url = 'https://api.crisp.chat/v1/website/' + encodeURIComponent(websiteId) + '/conversation/' + encodeURIComponent(sessionId) + '/messages';

  const res = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: 'Basic ' + auth,
      'X-Crisp-Tier': env.CRISP_TIER || 'website',
    },
  });

  if (!res.ok) return { humanRecentlyReplied: false, history: [] };
  const json = await res.json().catch(() => ({}));
  const list = Array.isArray(json?.data) ? json.data : [];

  const now = Date.now();
  const pauseMs = pauseMinutes * 60 * 1000;
  let humanRecentlyReplied = false;
  const history = [];

  for (const m of list.slice(-12)) {
    if (m?.type !== 'text' || !m?.content) continue;
    const text = String(m.content).trim();
    if (!text) continue;

    if (m.from === 'operator') {
      const nick = (m?.user?.nickname || '').trim();
      const isBot = nick === botNick || nick === '光年梯 AI 客服';
      const ts = Number(m.timestamp || 0);
      if (!isBot && m?.user?.user_id && ts > 0 && now - ts < pauseMs) {
        humanRecentlyReplied = true;
      }
      history.push({ role: 'assistant', text });
    } else if (m.from === 'user') {
      history.push({ role: 'user', text });
    }
  }

  return { humanRecentlyReplied, history };
}

async function askDeepSeek(env, history, userMessage) {
  const apiKey = env.DEEPSEEK_API_KEY;
  if (!apiKey) throw new Error('Missing DEEPSEEK_API_KEY');

  const baseUrl = (env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').replace(/\\/+$/, '');
  const endpoint = baseUrl.endsWith('/v1') ? baseUrl + '/chat/completions' : baseUrl + '/v1/chat/completions';

  const messages = [{ role: 'system', content: SYSTEM_PROMPT }];
  for (const h of history.slice(-8)) {
    messages.push({ role: h.role === 'assistant' ? 'assistant' : 'user', content: h.text });
  }
  // 避免最后一条重复
  const last = messages[messages.length - 1];
  if (!last || last.role !== 'user' || last.content !== userMessage) {
    messages.push({ role: 'user', content: userMessage });
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + apiKey,
    },
    body: JSON.stringify({
      model: env.DEEPSEEK_MODEL || 'deepseek-chat',
      messages,
      temperature: 0.25,
      max_tokens: 500,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error('DeepSeek HTTP ' + res.status + ': ' + (data?.error?.message || 'error'));
  }

  return cleanPlainText(data?.choices?.[0]?.message?.content || '');
}

async function sendCrispReply(env, websiteId, sessionId, text) {
  const auth = btoa((env.CRISP_IDENTIFIER || '') + ':' + (env.CRISP_KEY || ''));
  const url = 'https://api.crisp.chat/v1/website/' + encodeURIComponent(websiteId) + '/conversation/' + encodeURIComponent(sessionId) + '/message';

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Basic ' + auth,
      'X-Crisp-Tier': env.CRISP_TIER || 'website',
    },
    body: JSON.stringify({
      type: 'text',
      from: 'operator',
      origin: 'chat',
      content: text,
      user: {
        nickname: env.BOT_NICKNAME || '光年梯在线客服',
      },
    }),
  });

  if (!res.ok) {
    const err = await res.text().catch(() => '');
    throw new Error('Crisp HTTP ' + res.status + ': ' + err);
  }
}

async function handleCrispEvent(env, payload) {
  const event = payload?.event;
  const data = payload?.data || {};
  const sessionId = data?.session_id;
  const websiteId = data?.website_id || env.CRISP_WEBSITE_ID;
  if (!sessionId || !websiteId) return;

  const pauseMinutes = Number(env.HUMAN_PAUSE_MINUTES || 10);
  const botNick = env.BOT_NICKNAME || '光年梯在线客服';

  // 1. 监听真人人工坐席文本回复 -> 立即在内存中也记录 10 分钟静默
  if (event === 'message:received' && data?.from === 'operator' && data?.type === 'text') {
    const nick = (data?.user?.nickname || '').trim();
    const isRealHuman = Boolean(data?.user?.user_id) && nick !== botNick && nick !== '光年梯 AI 客服';
    if (isRealHuman) {
      memSessions.set(sessionId, { pausedUntil: Date.now() + pauseMinutes * 60 * 1000 });
    }
    return;
  }

  // 2. 监听访客消息
  if (event === 'message:send' && data?.from === 'user' && data?.type === 'text') {
    const fp = String(data?.fingerprint || sessionId + ':' + (data?.timestamp || Date.now()));
    if (seenFingerprints.has(fp)) return;
    seenFingerprints.add(fp);
    if (seenFingerprints.size > 2000) seenFingerprints.clear();

    const text = String(data?.content || '').trim();
    if (!text) return;

    // 内存快速检查
    const mem = memSessions.get(sessionId);
    if (mem && mem.pausedUntil > Date.now()) return;

    // 实时查 Crisp 最近消息：确保人工 10 分钟内回复过则 100% 静默不抢答
    const ctxData = await fetchCrispRecentContext(env, websiteId, sessionId, pauseMinutes, botNick);
    if (ctxData.humanRecentlyReplied) {
      memSessions.set(sessionId, { pausedUntil: Date.now() + pauseMinutes * 60 * 1000 });
      return;
    }

    let reply = '';
    let handoff = false;

    const hard = matchHardRule(text);
    if (hard) {
      reply = hard.reply;
      handoff = hard.handoff;
    } else {
      reply = await askDeepSeek(env, ctxData.history, text);
      handoff = /已为您转接人工客服|反馈给技术检查处理|反馈后台审核退款/.test(reply);
    }

    if (!reply) return;

    if (handoff) {
      memSessions.set(sessionId, { pausedUntil: Date.now() + pauseMinutes * 60 * 1000 });
    }

    await sendCrispReply(env, websiteId, sessionId, reply);
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/api/health')) {
      return new Response(
        JSON.stringify({
          ok: true,
          brand: '光年梯',
          runtime: 'Cloudflare Workers',
          botNickname: env.BOT_NICKNAME || '光年梯在线客服',
          humanPauseMinutes: Number(env.HUMAN_PAUSE_MINUTES || 10),
          deepseekConfigured: Boolean(env.DEEPSEEK_API_KEY),
          crispConfigured: Boolean(env.CRISP_WEBSITE_ID && env.CRISP_IDENTIFIER && env.CRISP_KEY),
          kbDocs: ${kb.docCount},
          kbChars: ${kb.totalLength},
        }),
        { headers: { 'Content-Type': 'application/json; charset=utf-8' } }
      );
    }

    if (request.method === 'POST' && url.pathname === '/webhook/crisp') {
      const payload = await request.json().catch(() => ({}));
      ctx.waitUntil(
        handleCrispEvent(env, payload).catch((err) => {
          console.error('[Crisp Worker Error]', err?.message || err);
        })
      );
      return new Response(JSON.stringify({ ok: true }), {
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      });
    }

    return new Response('Not Found', { status: 404 });
  },
};
`;

const outPath = path.join(import.meta.dirname, 'cf-worker.js');
fs.writeFileSync(outPath, workerCode, 'utf8');
console.log('Generated cf-worker.js:', workerCode.length, 'bytes');
