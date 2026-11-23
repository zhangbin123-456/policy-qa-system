# 008 T012 验证夹具：含「假密钥」的测试镜像
# 用法：docker build -f scripts/fixtures/secret-test/Dockerfile -t policy-secret-test scripts/fixtures/secret-test
# 配合 scripts/fixtures/secret-test/fake.env（FAKE_API_KEY=sk-…，假值非真密钥）
# bash scripts/check-image-secrets.sh policy-secret-test scripts/fixtures/secret-test/fake.env
# 期望：HIT + exit 1（命中门禁生效）
FROM nginx:alpine
RUN mkdir -p /app && echo "sk-testfake1234567890abcdef" > /app/key.txt
