import { describe, test, expect } from "bun:test";

describe("backend 依赖冒烟", () => {
  test("hono 可导入并实例化", async () => {
    const { Hono } = await import("hono");
    expect(new Hono()).toBeTruthy();
  });

  test("pg 可导入", async () => {
    const pg = await import("pg");
    expect(pg.Client).toBeTruthy();
  });
});
