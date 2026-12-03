/**
 * Crisp REST API 发送回复与会话状态管理
 */

export async function sendCrispReply({ websiteId, identifier, key, tier, sessionId, text }) {
  if (!websiteId || !identifier || !key) {
    throw new Error('Crisp API 参数未配置完整（CRISP_WEBSITE_ID / CRISP_IDENTIFIER / CRISP_KEY）');
  }

  const auth = Buffer.from(`${identifier}:${key}`).toString('base64');
  const url = `https://api.crisp.chat/v1/website/${encodeURIComponent(websiteId)}/conversation/${encodeURIComponent(sessionId)}/message`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Basic ${auth}`,
      'X-Crisp-Tier': tier || 'website',
    },
    body: JSON.stringify({
      type: 'text',
      from: 'operator',
      origin: 'chat',
      content: text,
      user: {
        nickname: process.env.BOT_NICKNAME || '光年梯在线客服',
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Crisp 发送失败 HTTP ${res.status}: ${errText}`);
  }
  return true;
}
