import { describe, test, expect } from "vitest";
import { mount } from "@vue/test-utils";
import SiteFooter from "../src/components/SiteFooter.vue";
import { siteFooter } from "../src/config/site-footer";
import { officialLinks } from "../src/config/official-links";

// 006 T008 验证（FR-003）：全站 footer（main.ts 全局挂载）
// 形态对齐 _1 footer：4 列网格（品牌 col-span-2 + 权威直达信源 + 研发与合规声明）
// + 底行（版权 + 基准日）；标签胶囊用真实口径（95.5% 而非设计图虚构 90%+）。

describe("SiteFooter 全站 footer", () => {
  test("品牌列：站名 + RAG 说明 + 真实口径标签胶囊", () => {
    const w = mount(SiteFooter);
    expect(w.text()).toContain("郑州本地政策 AI 问答平台");
    expect(w.text()).toContain("检索增强生成");
    expect(w.text()).toContain("检索命中率 95.5%");
    expect(w.text()).toContain("过期政策拦截 100%");
    expect(w.text()).not.toContain("90%+");
  });

  test("权威直达信源列：渲染 officialLinks 全部外链（新标签 noreferrer）", () => {
    const w = mount(SiteFooter);
    const links = w.findAll('[data-testid="footer-source-link"]');
    expect(links).toHaveLength(officialLinks.length);
    for (const l of links) {
      expect(l.attributes("target")).toBe("_blank");
      expect(l.attributes("rel")).toContain("noreferrer");
    }
  });

  test("研发与合规声明列：前两条站内锚点，第三条不可点文本", () => {
    const w = mount(SiteFooter);
    const anchors = w.findAll('[data-testid="footer-decl-link"]');
    expect(anchors).toHaveLength(2);
    expect(anchors[0].attributes("href")).toBe("#metrics");
    expect(anchors[1].attributes("href")).toBe("#disclaimer");
    const plain = w.find('[data-testid="footer-decl-text"]');
    expect(plain.exists()).toBe(true);
    expect(plain.text()).toContain("系统开源代码库");
  });

  test("底行：版权 + 数据校验基准日（config 值）", () => {
    const w = mount(SiteFooter);
    expect(w.text()).toContain(siteFooter.copyright);
    expect(w.text()).toContain(siteFooter.baselineDate);
  });
});
