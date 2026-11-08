import { test, expect } from "vitest";
import { homeConfig } from "../src/config/home-config";

/**
 * 005 T003 RED→GREEN：首页配置（FR-005/006）。
 * 验证口径（data-model.md + spec Assumptions）：
 * - categories：固定三域（公积金/医保/落户）
 * - subcategories：三域各 3 词，共 9，与 spec Assumptions 词表一致
 * - faq：12 条（10-20 范围），三域各 4 条（均衡），问题文本 = PRD 附录 A
 *   原文（#1/2/3/4 + #8/9/10/12 + #14/15/16/17），不得改写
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

test("faq 12 条且三域均衡（各 4 条）", () => {
  expect(homeConfig.faq.length).toBe(12);
  const count = (d: string) => homeConfig.faq.filter((f) => f.domain === d).length;
  expect(count("公积金")).toBe(4);
  expect(count("医保")).toBe(4);
  expect(count("落户")).toBe(4);
});

test("faq 问题文本 = PRD 附录 A 原文（逐字）", () => {
  const questions = homeConfig.faq.map((f) => f.question);
  expect(questions).toEqual([
    // 公积金 #1/2/3/4
    "租房提取公积金需要什么材料、能提多少？",
    "离职后公积金怎么提取？",
    "郑州公积金贷款最高额度是多少？",
    "商转公现在还能办吗？需要什么条件？",
    // 医保 #8/9/10/12
    "门诊看病医保能报销吗，比例多少？",
    "住院报销起付线和封顶线是多少？",
    "异地就医怎么备案？",
    "医保个人账户能给家人用吗（家庭共济）？",
    // 落户 #14/15/16/17
    "人才落户郑州需要什么条件？",
    "买房能落户吗，有没有面积要求？",
    "配偶/子女随迁怎么办理？",
    "集体户是什么意思，怎么落？",
  ]);
});

test("faq 每条含附录 A 编号与域（供跳转与展示溯源）", () => {
  for (const f of homeConfig.faq) {
    expect(f.id).toMatch(/^a\d+$/);
    expect(["公积金", "医保", "落户"]).toContain(f.domain);
  }
});

test("searchPlaceholder 非空且含三域提示", () => {
  const p = homeConfig.searchPlaceholder;
  expect(p.length).toBeGreaterThan(0);
  for (const d of ["公积金", "医保", "落户"]) {
    expect(p).toContain(d);
  }
});
