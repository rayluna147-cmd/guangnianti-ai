/**
 * Gemini API 调用客户端（原生 fetch，零依赖）
 * 支持官方接口或任意反代 GEMINI_BASE_URL
 */

export async function askGemini({ apiKey, model, baseUrl, systemPrompt, history, userMessage }) {
  if (!apiKey || apiKey === 'YOUR_GEMINI_API_KEY') {
    throw new Error('未配置 GEMINI_API_KEY，请在 server/.env 中填入你的 Gemini API Key');
  }

  const cleanBase = (baseUrl || 'https://generativelanguage.googleapis.com').replace(/\/+$/, '');
  const targetModel = model || 'gemini-2.5-flash';
  const url = `${cleanBase}/v1beta/models/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const contents = [];
  for (const item of history.slice(-10)) {
    contents.push({
      role: item.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: item.text }],
    });
  }
  contents.push({
    role: 'user',
    parts: [{ text: userMessage }],
  });

  const payload = {
    system_instruction: {
      parts: [{ text: systemPrompt }],
    },
    contents,
    generationConfig: {
      temperature: 0.25,
      maxOutputTokens: 700,
    },
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const errMsg = data?.error?.message || `HTTP ${res.status}`;
      throw new Error(`Gemini API 请求失败: ${errMsg}`);
    }

    const parts = data?.candidates?.[0]?.content?.parts || [];
    const reply = parts.map((p) => p.text || '').join('').trim();
    if (!reply) {
      throw new Error('Gemini 返回内容为空');
    }
    return reply;
  } finally {
    clearTimeout(timer);
  }
}
