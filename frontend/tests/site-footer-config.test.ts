import { describe, test, expect } from "vitest";
import { siteFooter, type SiteFooterConfig } from "../src/config/site-footer";

// 006 T005 验证（FR-003）：全站 footer 配置
// 链接组三个条目：评测数据集/知识产权（站内锚点）+ 开源代码库（项目无远程仓库，
// url 空串=不可点文本，FR-008 决议口径）；基准日=评测集标定完成日 2026-11-11。

describe("site-footer 配置（FR-003）", () => {
  test("版权行与基准日齐全", () => {
    expect(siteFooter.copyright).toContain("© 2026");
    expect(siteFooter.copyright).toContain("郑州政策问答实验项目");
    expect(siteFooter.baselineDate).toBe("数据校验基准日：2026-11-11");
  });

  test("链接组三条：评测数据集/知识产权/开源代码库", () => {
    expect(siteFooter.links).toHaveLength(3);
    expect(siteFooter.links.map((l) => l.label)).toEqual([
      "评测数据集与 Benchmark",
      "知识产权及免责条款",
      "系统开源代码库",
    ]);
  });

  test("前两条为站内锚点链接，第三条不可点（无远程仓库，url 空串）", () => {
    expect(siteFooter.links[0].url).toBe("#metrics");
    expect(siteFooter.links[1].url).toBe("#disclaimer");
    expect(siteFooter.links[2].url).toBe("");
  });

  test("结构符合 SiteFooterConfig 类型", () => {
    const c: SiteFooterConfig = siteFooter;
    expect(typeof c.copyright).toBe("string");
    expect(typeof c.baselineDate).toBe("string");
    expect(Array.isArray(c.links)).toBe(true);
  });
});
