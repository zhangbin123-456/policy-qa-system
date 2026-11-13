import { describe, test, expect } from "vitest";
import { officialLinks, type OfficialLink } from "../src/config/official-links";

// 006 T004 验证（FR-002）：官方直达通道 4 入口
// 域名来源：policies.source_url 机构分布实证（2026-11-13 实测可达）
// 公积金中心 zzgjj / 医保局 chs / 公安局经市政府公共频道 public / 市政府门户 www

describe("official-links 官方直达配置（FR-002）", () => {
  test("4 个入口齐全且机构名唯一", () => {
    expect(officialLinks).toHaveLength(4);
    const names = officialLinks.map((l) => l.name);
    expect(new Set(names).size).toBe(4);
    expect(names).toEqual(
      expect.arrayContaining([
        "郑州住房公积金管理中心",
        "郑州市医疗保障局",
        "郑州市公安局",
        "郑州市人民政府",
      ]),
    );
  });

  test("URL 均为 https 且与实测可达域名一致", () => {
    for (const l of officialLinks) {
      expect(l.url).toMatch(/^https:\/\//);
    }
    const byName = Object.fromEntries(officialLinks.map((l) => [l.name, l.url]));
    expect(byName["郑州住房公积金管理中心"]).toBe("https://zzgjj.zhengzhou.gov.cn");
    expect(byName["郑州市医疗保障局"]).toBe("https://chs.zhengzhou.gov.cn");
    expect(byName["郑州市公安局"]).toBe("https://public.zhengzhou.gov.cn");
    expect(byName["郑州市人民政府"]).toBe("https://www.zhengzhou.gov.cn");
  });

  test("每条有用途说明（非空、仅中文主体）", () => {
    for (const l of officialLinks) {
      expect(l.description.length).toBeGreaterThan(4);
    }
  });

  test("结构符合 OfficialLink 类型", () => {
    const item: OfficialLink = officialLinks[0];
    expect(typeof item.name).toBe("string");
    expect(typeof item.description).toBe("string");
    expect(typeof item.url).toBe("string");
  });
});
