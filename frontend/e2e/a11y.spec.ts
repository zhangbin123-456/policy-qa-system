import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * L3 a11y：axe 审计关键页面（自绘 chips / EP 表格 / 降级块 / 元信息栅格）。
 * 发布门口径：critical + serious 违规 = 阻断（蓝本风险分级）；
 * moderate 输出为控制台清单供人审。
 */

const PAGES = [
  { name: "政策库列表页", hash: "/#/policies" },
  {
    name: "政策阅读页",
    hash: "/#/policies/" + encodeURIComponent("郑政办〔2023〕26号"),
  },
];

for (const p of PAGES) {
  test(`${p.name} 无 critical/serious a11y 违规`, async ({ page }) => {
    await page.goto(p.hash);
    await page.waitForLoadState("networkidle");
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa"])
      .analyze();
    const blocking = results.violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious");
    // moderate 供人审清单（不阻断）
    for (const v of results.violations.filter(
      (x) => x.impact !== "critical" && x.impact !== "serious")) {
      console.log(`[a11y-moderate] ${p.name}: ${v.id} x${v.nodes.length}`);
    }
    expect(blocking.map((v) => `${v.id}(${v.impact}) x${v.nodes.length}`))
      .toEqual([]);
  });
}
