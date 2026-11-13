import { test, expect } from "vitest";
import { homeConfig } from "../src/config/home-config";

/**
 * 005 T003 RED→GREEN：首页配置（FR-005/006）。
 * 验证口径（data-model.md + spec Assumptions）：
 * - categories：固定三域（公积金/医保/落户）
 * - subcategories：三域各 3 词，共 9，与 spec Assumptions 词表一致
 * - faq 12 条已于 006 T009 迁移至 tests/demo-questions-config.test.ts
 *   （20 题 4 tab 网格口径）
 * - searchPlaceholder：非空且含三域提示
 */

test("categories 固定三域", () => {
  expect(homeConfig.categories.map((c) => c.name)).toEqual(["公积金", "医保", "落户"]);
});

test("subcategories 三域各 3 词（spec Assumptions 词表 + 2026-11-08 用户裁决：随迁→居住证）", () => {
  const byName = Object.fromEntries(
    homeConfig.categories.map((c) => [c.name, c.subcategories]),
  );
  expect(byName).toEqual({
    公积金: ["提取", "贷款", "缴存"],
    医保: ["报销", "参保", "异地"],
    落户: ["人才", "购房", "居住证"],
  });
});

test("searchPlaceholder 非空且含三域提示", () => {
  const p = homeConfig.searchPlaceholder;
  expect(p.length).toBeGreaterThan(0);
  for (const d of ["公积金", "医保", "落户"]) {
    expect(p).toContain(d);
  }
});
