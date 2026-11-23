# 008 T005: rag 镜像
# 多阶段：build 层 uv frozen 安装（wheel 缺失时可在此层补编译）→ 运行层只带 .venv+源码
# PyPI 镜像：daemon 侧直连 PyPI 实测卡死（国内网络）→ 阿里云镜像直连可用（R-1 缓解）
FROM python:3.13-slim AS build
ENV PIP_INDEX_URL=https://mirrors.aliyun.com/pypi/simple \
    UV_DEFAULT_INDEX=https://mirrors.aliyun.com/pypi/simple
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN pip install --no-cache-dir uv && uv sync --frozen --no-dev

FROM python:3.13-slim
WORKDIR /app
COPY --from=build /app/.venv /app/.venv
# 构建上下文=rag/ 目录：复制到 /app/rag 保持包结构（serve.py 内部 import rag.retrieve.*）
COPY . /app/rag/
ENV PATH="/app/.venv/bin:$PATH"
# 容器内不挂载任何 env 文件：配置全走 compose 注入（load_env_file 找不到文件静默跳过）
CMD ["uvicorn", "rag.serve:create_app", "--factory", "--host", "0.0.0.0", "--port", "8100"]
