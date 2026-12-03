# 光年梯 Crisp AI 智能客服知识库导入与运营指南

- **适用平台**：Crisp（Hugo AI Agent）
- **资料更新时间**：2026-12-03
- **核验状态**：已就绪（请先补全知识库中的 `【待补充】` 业务事实，再正式切换至生产环境）

---

## 一、目录结构总览

| 目录 / 文件 | 内容说明 | 对应 Crisp 模块 |
| :--- | :--- | :--- |
| `00_品牌基础资料/` | 品牌概况、官方入口、人工在线时间、账号基础说明 | **Train（知识库训练）** |
| `01_套餐价格与优惠/` | 套餐总览表、周期、流量、续费升级、支付与优惠规则 | **Train（知识库训练）** |
| `02_节点与线路资料/` | 节点概况、地区倍率、IP 类型与第三方平台访问说明 | **Train（知识库训练）** |
| `03_客户端使用教程/` | 全平台客户端指南、Clash Verge Rev 专项教程、移动端与热点指南 | **Train（知识库训练）** |
| `04_常见故障排查/` | 7 大类高频故障的六步结构化排查手册 | **Train（知识库训练）** |
| `05_退款与售后政策/` | 退款条款、流程、恢复时间规范与投诉处理边界 | **Train（知识库训练）** |
| `06_客服常见问题FAQ/` | 14 项核心高频问答（含提问变体、标准答案、兜底与转人工判定） | **Train（知识库训练）** |
| `07_AI客服行为指令/` | Hugo AI Agent 独立行为指令 + Routing 人工转接与路由规则 | **Guidance → Instructions** & **Routing** |
| `08_真实客服案例/` | 真实工单脱敏规范与标准登记模板（当前 0 条，严禁虚构） | **内部沉淀 → 核验后导入 Train** |
| `09_AI测试题库/` | 60 条多场景测试题（含防幻觉、多语言、退款投诉与安全越界） | **上线前 QA 测试（勿导入 Train）** |
| `10_Crisp导入资料包/` | 按分类导出的独立 `TXT`、`CSV`、`PDF` 文件包 | **直接用于 Crisp 导入与测试** |
| `PROJECT-DELIVERY.md` | 工程交付清单、待补充事项汇总、导入顺序与验收建议 | **项目管理交付报告** |

---

## 二、Crisp 后台分区导入映射表（核心）

> **核心原则**：**事实资料放 Train，行为规范放 Guidance → Instructions，转接逻辑放 Routing，测试题库绝不放 Train！**

### 1. 放入 `Train`（知识库训练素材）

建议优先上传 `10_Crisp导入资料包/PDF/` 中的按分类独立 PDF 文件（或对应 Markdown / TXT 文件）：

1. `00_品牌基础资料.pdf`（或 `.md` / `.txt`）
2. `01_套餐价格与优惠.pdf`（**补全价格后再上传**）
3. `02_节点与线路资料.pdf`（**补全节点与倍率后再上传**）
4. `03_客户端使用教程_合集.pdf`（或 `03_客户端使用教程/` 下 3 份独立文件）
5. `04_常见故障排查手册.pdf`
6. `05_退款与售后政策.pdf`（**补全退款门槛后再上传**）
7. `06_客服常见问题FAQ.pdf`（也可将 `10_Crisp导入资料包/CSV/06_客服常见问题FAQ_Crisp问答导入表.csv` 用于问答对整理与核对）

**导入方式（Crisp 后台路径）**：
- 进入 Crisp Dashboard → **AI / Hugo AI Agent** → **Train / Knowledge Sources** → 选择 **Upload Documents (PDF / TXT)** 或 **Snippets / Helpdesk Articles**，按分类逐一上传并等待索引完成。
- **注意**：每次修改 `00`~`06` 目录中的 Markdown 源文档后，需重新导出/替换 Crisp 中对应的旧文件，避免新旧版本价格或政策冲突。

---

### 2. 放入 `Guidance → Instructions`（AI 行为指令）

- **来源文件**：
  - Markdown 版：`07_AI客服行为指令/01_Crisp_Hugo_AI_Agent_行为指令.md`
  - 纯文本即拷版：`10_Crisp导入资料包/TXT/07_Crisp_Guidance_Instructions.txt`
- **导入方式**：
  1. 进入 Crisp Dashboard → **AI / Hugo AI Agent** → **Guidance** → **Instructions**。
  2. 全选复制 `07_Crisp_Guidance_Instructions.txt` 的内容粘贴保存。
  3. **严禁**把套餐价格表、节点清单或长篇 FAQ 塞进 Instructions，以免超出指令长度预算并降低指令遵循度。

---

### 3. 设置为 `Routing`（人工转接与会话分流）

- **来源文件**：
  - 规则文档：`07_AI客服行为指令/02_Crisp_Routing_人工转接与路由规则.md`
  - 结构化表格：`10_Crisp导入资料包/CSV/07_Crisp_Routing_路由规则表.csv`
- **配置方式**：
  1. 进入 Crisp Dashboard → **AI / Hugo AI Agent** → **Routing / Handover**（以及 **Automations / Routing Rules**）。
  2. 开启 **未知问题/无法回答时自动转人工（Handover to operator）**。
  3. 按 `07_Crisp_Routing_路由规则表.csv` 建立优先级与分组标签：
     - **P0 紧急**：支付未到账/重复扣款（`billing-urgent`）、强烈投诉/情绪升级（`escalation-vip`）
     - **P1 高**：退款申请（`refund-review`）、疑似大面积节点故障（`tech-incident`）
     - **P2 中**：两轮排查无效技术问题（`tech-support`）、账号异常（`account-ops`）、未补全售前/定制咨询（`presales-human`）
     - **P3 常规**：客户主动要求人工（`general-human`）
  4. 配置非工作时间离线表单，自动收集注册邮箱与问题摘要。

---

### 4. 禁止导入 `Train` 的文件

- `09_AI测试题库/` 及 `10_Crisp导入资料包/CSV/09_AI测试题库_60题评测表.csv`：仅用于测试验收，**切勿导入 Train**，否则会污染测试真实性。
- `08_真实客服案例/01_真实客服案例脱敏与录入规范.md` 及空模板：仅待录入并脱敏核验真实案例后，再将脱敏案例导入 Train。
- `README.md` 与 `PROJECT-DELIVERY.md`：项目说明与交付文档，勿导入 Train。

---

## 三、推荐上线顺序

1. **补全业务事实**：优先补齐 `00`、`01`、`02`、`05` 中标有 `【待补充】` 的字段（官网、价格、流量、设备数、节点清单、退款门槛、人工工作时间）。
2. **重新同步导入包**：更新 Markdown 后，同步更新 Crisp 中的 PDF/TXT 文件。
3. **配置 Instructions 与 Routing**：先导入行为指令与路由分流规则。
4. **运行 60 题验收测试**：在 Crisp 测试窗口（Playground / Test Chat）逐一抽测或全测 `09_AI测试题库_60题评测表.csv`，记录通过率并重点核验“防幻觉”与“转人工”表现。
5. **灰度上线与真实案例沉淀**：上线后首周每日抽查 Crisp 对话日志，将高质量真实工单按 `08_真实客服案例` 规范脱敏归档并持续迭代知识库。
