import { Pool } from "pg";
import { createApp } from "./app";

const pool = new Pool({
  host: process.env.POSTGRES_HOST || "127.0.0.1",
  port: Number(process.env.POSTGRES_HOST_PORT || 55432),
  user: process.env.POSTGRES_USER || "postgres",
  password: process.env.POSTGRES_PASSWORD || "policy_dev_pw",
  database: process.env.POSTGRES_DB || "postgres",
  connectionTimeoutMillis: 3000,  // DB 不可达时快速失败（I2）
  query_timeout: 5000,
  statement_timeout: 5000,
  idleTimeoutMillis: 30000,
});

const app = createApp(pool);
const port = Number(process.env.BACKEND_PORT || 3000);

export default {
  port,
  fetch: app.fetch,
};
