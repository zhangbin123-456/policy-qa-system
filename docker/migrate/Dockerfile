# 008 T003: 迁移钩子镜像
# 复用 pgvector 镜像自带 psql（零新增基座）；COPY 迁移 SQL 与入口脚本，镜像自包含
# 契约：specs/008-dockerize-and-deploy/contracts/migrations.md
FROM pgvector/pgvector:0.8.7-pg16
COPY rag/migrations/ /migrations/
COPY docker/migrate/migrate.sh /usr/local/bin/migrate.sh
# 用 sh 显式执行，规避 Windows 构建上下文丢失 exec 位的问题
ENTRYPOINT ["sh", "/usr/local/bin/migrate.sh"]
