import fs from 'fs';
import path from 'path';

const KB_ROOT = path.resolve(import.meta.dirname, '..');

const KB_DIRS = [
  '00_品牌基础资料',
  '01_套餐价格与优惠',
  '02_节点与线路资料',
  '03_客户端使用教程',
  '04_常见故障排查',
  '05_退款与售后政策',
  '06_客服常见问题FAQ',
];

export function loadKnowledgeBundle() {
  const instPath = path.join(KB_ROOT, '10_Crisp导入资料包', 'TXT', '07_Crisp_Guidance_Instructions.txt');
  const instructions = fs.existsSync(instPath) ? fs.readFileSync(instPath, 'utf8').trim() : '';

  const docs = [];
  for (const dir of KB_DIRS) {
    const fullDir = path.join(KB_ROOT, dir);
    if (!fs.existsSync(fullDir)) continue;
    const files = fs.readdirSync(fullDir).filter((f) => f.endsWith('.md')).sort();
    for (const f of files) {
      const content = fs.readFileSync(path.join(fullDir, f), 'utf8').trim();
      docs.push({ title: `${dir}/${f}`, content });
    }
  }

  const combinedKb = docs
    .map((d) => `===== 文档：${d.title} =====\n${d.content}`)
    .join('\n\n');

  const systemPrompt = `${instructions}\n\n==================== 光年梯官方知识库（唯一事实依据） ====================\n${combinedKb}`;

  return {
    docCount: docs.length,
    docNames: docs.map((d) => d.title),
    instructionsLength: instructions.length,
    totalLength: systemPrompt.length,
    systemPrompt,
  };
}
