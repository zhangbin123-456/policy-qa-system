# 郑州政策智能问答系统

> 聚合郑州公积金 / 医保 / 落户三类官方政策，以问答形式直接回答，每条答案附带**条款级官方原文引用溯源**与**时效状态标签**。

![Vue](https://img.shields.io/badge/Vue-3.5-42b883) ![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178c6) ![Bun](https://img.shields.io/badge/Bun-1.4-000000) ![FastAPI](https://img.shields.io/badge/FastAPI-0.115-009688) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16+pgvector-4169e1) ![Docker](https://img.shields.io/badge/Docker_Compose-5服务-2496ed)

**在线演示**：http://120.53.3.217/ （个人服务器部署，学术研究用途）

**源码仓库**：https://github.com/zhangbin123-456/policy-qa-system （Gitee 镜像：https://gitee.com/zhangbin123456/policy-qa-system ）

---

## 为什么做这个项目

郑州官方 AI 问答服务全部内嵌在 App / 小程序内，**Web 端是结构性空白**；且官方存在公开的"引用过期政策作答"翻车案例——政策时效管理是政务问答的刚需，也是本项目要解决的核心问题。

一句话定位：**5 分钟内可验证的 RAG 全链路实践——从官方政策采集到条款级引用溯源，每个环节都有可量化的指标。**

---

## 界面预览

![首页：分类导航 + 三域入口 + 高频问题集锦](docs/screenshots/home.png)

---

## 核心功能（5 个 P0）

1. **政策问答**——SSE 流式输出，多轮追问（历史意图识别，无主语追问自动拼接上下文）
2. **引用溯源**——每条答案条款级定位到官方原文，前端引用角标 ↔ 溯源侧栏联动
3. **时效标签与过滤**——全部政策标注时效状态（现行有效 / 已被替代 / 已废止 / 未确认），废止政策**零引用**：废止文件直接拦截、被替代文件剥离正文只保留"已被替代：现行版本为《X》"提示
4. **分类导航首页**——公积金 / 医保 / 落户三域入口 + 已收录计数
5. **政策库浏览**——按关键词 / 时效状态 / 发文机关筛选，支持全文阅读与条款导航

---

## 量化指标（评测集驱动，九轮迭代）

自建 **69 题评测集**（含 9 道过期政策陷阱题 + 真实性断言比对），每轮迭代以评测数据驱动，不拍脑袋调参：

| 指标 | 初版 | 当前 |
|---|---|---|
| 检索命中率 Hit@5 | 80.3% | **95.5%** |
| 过期政策陷阱题拦截 | 5/9（55.6%） | **9/9 全通过** |
| 编造类错误（答案数字与原文程序化比对） | 19 题 | **6 题** |

工程与成本：

- **时效溯源**：131 份入库文件的时效状态全部溯源至官方清理公告（如郑政〔2025〕14 号），从源头杜绝"废止文件被引用"
- **性能标定**：实测三模型首 token 延迟（qwen-plus 0.48s / glm-4.5-air 2.84s / deepseek-flash 3.19s）确定主备通道，答案首字符 **p95 < 2s**
- **成本**：单次问答生成成本约 **0.003 元**

---

## 系统架构

```
官方政策公开渠道（多源采集，CJK 编码嗅探）
        │
        ▼
MinerU 云端解析（PDF / 网页 → 结构化文本）
        │
        ▼
PostgreSQL 16 + pgvector（条款级分块入库，含文号 / 发文机关 / 时效状态元数据）
        │
        ▼
检索管线：Embedding 向量 + BM25 混合检索 → bge-reranker-v2-m3 重排
        │          （时效过滤：废止拦截 / 被替代剥离正文）
        ▼
生成管线：LLM 生成（引用溯源约束）→ SSE 流式 → 前端打字机渲染 + 引用侧栏
```

### 技术栈

| 层 | 组件 |
|---|---|
| 前端 | Vue 3 + TypeScript + Element Plus + Vite（SSE 流式渲染、引用溯源侧栏、时效对比卡等 5 个交互组件） |
| API 服务 | Hono（Bun，TypeScript）——问答编排、流式转发、时效守卫 |
| RAG 服务 | FastAPI + psycopg + pgvector——embedding、混合检索、时效过滤、重排 |
| 存储 | PostgreSQL 16 + pgvector（条款级向量 + 结构化元数据） |
| 文档解析 | MinerU 云端 API |
| 生成模型 | qwen-plus 主 / deepseek-flash、glm-4.5-air 备（实测延迟标定主备顺序） |
| Embedding | text-embedding-v4 主 / bge-m3 备 |
| Rerank | bge-reranker-v2-m3 主 / qwen3-rerank 备 |
| 编排 | Docker Compose（postgres → migrate → rag → backend → frontend 五服务一键起） |

---

## 快速开始

```bash
# 生产形态：一键起全栈（需部署目录 .env 提供 POSTGRES_PASSWORD 与四家模型 API key，参考 backend/.env.example）
docker compose up -d

# 开发形态：本地默认口令 + 127.0.0.1 端口，无 .env 可起
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d
```

开发端口：前端 5173 / API 3000 / RAG 8100 / PostgreSQL 55432。生产形态前端服务 80 端口。

镜像构建与推送（含体积门 100/300/500MB 与镜像逐层密钥扫描门）：

```bash
bash scripts/build-push.sh          # 本地验证加 SKIP_PUSH=1
bash scripts/verify-stack.sh        # 真栈断言（健康 / 端口 / 页面与 API 分流）
```

---

## 项目结构

```
backend/   Hono API 服务——问答编排、SSE 流式、时效守卫、多轮上下文
frontend/  Vue 3 前端——问答页 / 首页 / 政策库 / 引用溯源侧栏 / 时效对比卡
rag/       FastAPI 检索服务——embedding、向量 + BM25 混合检索、时效过滤、重排
docker/    PostgreSQL + pgvector 镜像、迁移脚本
data/      69 题评测集（含 9 道陷阱题）、采集清单、断言比对报告
scripts/   采集 / 解析 / 入库 / 评测 / 构建推送脚本
specs/     PRD、市场调研、各 feature 规格（speckit 全流程：specify → plan → tasks → 测试）
```

---

## 数据与评测

- **数据来源**：郑州市住房公积金 / 医保局等政府部门**公开渠道**，全部政策原文 + 官方废止清理公告（数据采集管线可复现：`scripts/`）
- **评测方法**：评测集题目 → 检索命中（Hit@5）→ 答案关键断言与引用原文**程序化比对**（阿拉伯数字 + 中文数字变体两轮查证）→ 陷阱题拦截
- **时效管理**：131 份文件的时效状态均溯源至官方清理公告，废止文件不进入生成上下文

## 声明

- 本项目为**个人学习研究作品**（学术研究用途，非官方产品），由个人开发者独立构建
- 全部数据采集自政府公开渠道，不采集用户个人信息，不逆向政务 App
- 政策内容以官方原文为准，本项目不构成任何办事依据
