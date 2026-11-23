# 008 T006: frontend 镜像
# 多阶段：build 层 bun+vite 构建静态产物 → 运行层 nginx:stable-alpine（无构建工具链）
FROM oven/bun:1.4.3 AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build

FROM nginx:stable-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
