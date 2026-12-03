import { askGemini } from './gemini.mjs';

/**
 * 统一大模型调用入口（默认 DeepSeek / OpenAI 兼容接口，同时保留 Gemini 支持）
 */

async function askOpenAICompatible({ apiKey, model, baseUrl, systemPrompt, history, userMessage }) {
  if (!apiKey || apiKey.startsWith('YOUR_')) {
    throw new Error('未配置 DEEPSEEK_API_KEY，请在 server/.env 中填入你的 DeepSeek API Key');
  }

  const cleanBase = (baseUrl || 'https://api.deepseek.com').replace(/\/+$/, '');
  const endpoint = cleanBase.endsWith('/v1')
    ? `${cleanBase}/chat/completions`
    : `${cleanBase}/v1/chat/completions`;

  const messages = [{ role: 'system', content: systemPrompt }];
  for (const item of history.slice(-10)) {
    messages.push({
      role: item.role === 'assistant' ? 'assistant' : 'user',
      content: item.text,
    });
  }
  messages.push({ role: 'user', content: userMessage });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: model || 'deepseek-chat',
        messages,
        temperature: 0.25,
        max_tokens: 700,
      }),
      signal: controller.signal,
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const errMsg = data?.error?.message || data?.message || `HTTP ${res.status}`;
      throw new Error(`DeepSeek API 请求失败: ${errMsg}`);
    }

    const reply = (data?.choices?.[0]?.message?.content || '')
      .replace(/\*\*(.*?)\*\*/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/^#{1,6}\s+/gm, '')
      .trim();
    if (!reply) {
      throw new Error('DeepSeek 返回内容为空');
    }
    return reply;
  } finally {
    clearTimeout(timer);
  }
}

export function getActiveLLMConfig() {
  const provider = (process.env.AI_PROVIDER || 'deepseek').toLowerCase();
  if (provider === 'gemini') {
    const apiKey = process.env.GEMINI_API_KEY || '';
    return {
      provider: 'gemini',
      model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
      baseUrl: process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com',
      apiKey,
      configured: Boolean(apiKey && !apiKey.startsWith('YOUR_')),
    };
  }
  const apiKey = process.env.DEEPSEEK_API_KEY || '';
  return {
    provider: 'deepseek',
    model: process.env.DEEPSEEK_MODEL || 'deepseek-chat',
    baseUrl: process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com',
    apiKey,
    configured: Boolean(apiKey && !apiKey.startsWith('YOUR_')),
  };
}

export async function askLLM({ systemPrompt, history, userMessage }) {
  const cfg = getActiveLLMConfig();
  if (cfg.provider === 'gemini') {
    return askGemini({
      apiKey: cfg.apiKey,
      model: cfg.model,
      baseUrl: cfg.baseUrl,
      systemPrompt,
      history,
      userMessage,
    });
  }
  return askOpenAICompatible({
    apiKey: cfg.apiKey,
    model: cfg.model,
    baseUrl: cfg.baseUrl,
    systemPrompt,
    history,
    userMessage,
  });
}
