import { describe, test, expect } from "vitest";
import { mount } from "@vue/test-utils";
import OfficialLinks from "../src/components/OfficialLinks.vue";
import { officialLinks } from "../src/config/official-links";

// 006 T007 验证（FR-002）：官方直达通道组件
// 形态对齐 _1「郑州市各行政服务机构官方直达通道」区：左卡（h3 + 说明 +
// 入口网格：机构名/open_in_new/域名小字）+ 热线行；右卡=合规说明。

describe("OfficialLinks 官方直达通道", () => {
  test("渲染全部入口且外链属性正确（新标签 noreferrer）", () => {
    const w = mount(OfficialLinks, { props: { items: officialLinks } });
    const links = w.findAll('[data-testid="official-link"]');
    expect(links).toHaveLength(4);
    for (const [i, l] of links.entries()) {
      expect(l.attributes("href")).toBe(officialLinks[i].url);
      expect(l.attributes("target")).toBe("_blank");
      expect(l.attributes("rel")).toContain("noreferrer");
    }
  });

  test("每入口显示机构名与域名小字", () => {
    const w = mount(OfficialLinks, { props: { items: officialLinks } });
    for (const item of officialLinks) {
      expect(w.text()).toContain(item.name);
      expect(w.text()).toContain(item.description);
    }
    expect(w.text()).toContain("zzgjj.zhengzhou.gov.cn");
  });

  test("热线行展示 12345 与 12329（设计图同款公开热线）", () => {
    const w = mount(OfficialLinks, { props: { items: officialLinks } });
    expect(w.text()).toContain("0371-12345");
    expect(w.text()).toContain("0371-12329");
  });

  test("标题对齐设计图 + 右侧法律说明卡存在（系统设计定位口径）", () => {
    const w = mount(OfficialLinks, { props: { items: officialLinks } });
    expect(w.text()).toContain("官方直达通道");
    expect(w.find('[data-testid="official-compliance"]').exists()).toBe(true);
    expect(w.text()).toContain("系统设计定位与法律说明");
    // 诚实口径：不照抄设计图"高校研究团队"
    expect(w.text()).toContain("个人开发者构建");
    expect(w.text()).not.toContain("高校研究团队");
  });

  test("重要提醒块：白底区分 + 加粗前缀 + 法律效力声明", () => {
    const w = mount(OfficialLinks, { props: { items: officialLinks } });
    const notice = w.find('[data-testid="legal-notice"]');
    expect(notice.exists()).toBe(true);
    // 白底（与灰底卡区分）
    expect(notice.classes()).toContain("bg-white");
    expect(notice.text()).toContain("重要提醒");
    expect(notice.text()).toContain("不具备行政公文法律效力");
    expect(notice.text()).toContain("以窗口具体核验证明为准");
    // 「重要提醒：」加粗
    expect(notice.find("span").classes()).toContain("font-semibold");
  });
});
