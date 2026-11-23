# 008 T004: backend 镜像
# 多阶段：deps 层 frozen-lockfile 安装生产依赖 → 运行层只带 node_modules+src
# 基座固定 tag（本机 bun 1.4.3 实测），禁 latest；
# 体积门实测：1.4.3(debian) 基座 324MB 直接超 300MB 上限 → alpine 变体 145MB
# （hono/pg 均纯 JS，无 musl 原生依赖风险）
FROM oven/bun:1.4.3-alpine AS deps
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

FROM oven/bun:1.4.3-alpine
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
ENV BACKEND_PORT=3000
EXPOSE 3000
# index.ts 导出 { port, fetch }，bun 自动起 HTTP 服务（入口零新文件）
CMD ["bun", "src/index.ts"]
