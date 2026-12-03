/**
 * 光年梯硬规则匹配引擎（高优先级：退款 / 扣款未到账 / 转人工）
 * 命中后直接返回标准话术，并标记 handoff = true 暂停该会话 AI 自动回复
 */

const REFUND_PATTERNS = [
  /退[款钱单]/,
  /要退/,
  /能退吗/,
  /可以退吗/,
  /怎么退/,
  /不想用了.*退/,
  /\brefund\b/i,
];

const BILLING_URGENT_PATTERNS = [
  /没到账/,
  /未到账/,
  /扣款了没/,
  /付了.*没(到|开通|显示)/,
  /支付[过了].*(未支付|没到|没开通|待支付)/,
  /重复扣[款费]/,
  /扣了两[笔次]/,
  /paid.*not\s*active/i,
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
  /\bhuman\s*agent\b/i,
  /\blive\s*support\b/i,
];

export function matchHardRule(text) {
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
