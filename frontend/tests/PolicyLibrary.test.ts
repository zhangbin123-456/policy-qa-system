import { describe, test, expect, vi, afterEach } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import PolicyLibrary from "../src/pages/PolicyLibrary.vue";

/**
 * T004 RED→GREEN：政策库页（AC-F5-01 组合筛选 + FR-001 列表行 + FR-008 声明）。
 * 契约：contracts/policy-library-api.md §1；视觉：DESIGN.md §CategoryFilterMatrix
 * + §PolicyStatusBadge + stitch-export/_2（filter chips 带计数 / 表格列 / 声明顶栏）。
 * fetch URL 契约（组件固定）：/policies?category=X&validity=Y&page=N&page_size=20
 * （计数请求 page_size=1）。
 */

const ROWS = [
  {
    doc_no: "郑医保办〔2024〕1号", title: "医保门诊共济实施细则",
    issuing_org: "郑州市医疗保障局", publish_date: "2024-05-20",
    validity_status: "现行有效", policy_level: "省",
  },
  {
    doc_no: "郑医保办〔2019〕2号", title: "旧医保报销办法",
    issuing_org: "郑州市医疗保障局", publish_date: "2019-05-20",
    validity_status: "已废止", policy_level: "市",
  },
  {
    doc_no: "郑公积金〔2025〕1号", title: "公积金贷款额度通知",
    issuing_org: "郑州住房公积金管理中心", publish_date: "2025-01-10",
    validity_status: "现行有效", policy_level: "市",
  },
];

function json(body: unknown) {
  return {
    ok: true,
    status: 200,
    json: async () => body,
  } as Response;
}

function listBody(items: unknown[]) {
  return { items, total: items.length, page: 1, page_size: 20, out_of_range: false };
}

function countBody(n: number) {
  return { items: [], total: n, page: 1, page_size: 1, out_of_range: false };
}

const YB = encodeURIComponent("医保");
const GJ = encodeURIComponent("公积金");
const LH = encodeURIComponent("落户");

function installFetch() {
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    // 列表请求
    if (url.includes("category=all&validity=current&page=1&page_size=20")) {
      return json(listBody([ROWS[0], ROWS[2]]));
    }
    if (url.includes("category=all&validity=repealed&page=1&page_size=20")) {
      return json(listBody([ROWS[1]]));
    }
    if (url.includes(`category=${YB}&validity=current&page=1&page_size=20`)) {
      return json(listBody([ROWS[0]]));
    }
    // 计数请求（page_size=1）
    if (url.includes("category=all&validity=current&page_size=1")) return json(countBody(3));
    if (url.includes(`category=${GJ}&validity=current&page_size=1`)) return json(countBody(2));
    if (url.includes(`category=${YB}&validity=current&page_size=1`)) return json(countBody(1));
    if (url.includes(`category=${LH}&validity=current&page_size=1`)) return json(countBody(0));
    if (url.includes("validity=repealed&page_size=1")) return json(countBody(1));
    return json(listBody([]));
  }));
}

async function mountPage() {
  installFetch();
  const wrapper = mount(PolicyLibrary);
  await flushPromises();
  await flushPromises();
  return wrapper;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("PolicyLibrary 政策库页", () => {
  test("渲染非官方产品声明（FR-008）", async () => {
    const w = await mountPage();
    expect(w.text()).toContain("非官方声明");
    expect(w.text()).toContain("学术与求职研发项目");
  });

  test("渲染分类筛选 chips（三域 + 全部）", async () => {
    const w = await mountPage();
    for (const label of ["全部", "公积金", "医保", "落户"]) {
      expect(w.find('[data-testid="filter-chips"]').text()).toContain(label);
    }
  });

  test("chips 带计数（与 _2 参考一致）", async () => {
    const w = await mountPage();
    const text = w.find('[data-testid="filter-chips"]').text();
    expect(text).toContain("全部 (3)");
    expect(text).toContain("公积金 (2)");
    expect(text).toContain("落户 (0)");
  });

  test("默认口径：无参数 → 全部 × 现行有效（仅现行有效行）", async () => {
    const w = await mountPage();
    const rows = w.findAll('[data-testid="row-docno"]');
    expect(rows.length).toBe(2);
    expect(w.text()).toContain("医保门诊共济实施细则");
    expect(w.text()).toContain("公积金贷款额度通知");
    expect(w.text()).not.toContain("旧医保报销办法");
  });

  test("AC-F5-01：切换分类 医保 → 重新拉取并过滤", async () => {
    const w = await mountPage();
    const chips = w.findAll('[data-testid="category-chip"]');
    const yb = chips.find((c) => c.text().includes("医保"))!;
    await yb.trigger("click");
    await flushPromises();
    const fetchMock = vi.mocked(fetch);
    const lastCall = String(fetchMock.mock.calls.at(-1)![0]);
    expect(lastCall).toContain(`category=${YB}&validity=current`);
    const rows = w.findAll('[data-testid="row-docno"]');
    expect(rows.length).toBe(1);
    expect(w.text()).not.toContain("公积金贷款额度通知");
  });

  test("AC-F5-01：切换时效 已废止 → 列表全部带已废止角标", async () => {
    const w = await mountPage();
    const statusChips = w.findAll('[data-testid="validity-chip"]');
    const repealed = statusChips.find((c) => c.text().includes("已废止"))!;
    await repealed.trigger("click");
    await flushPromises();
    const rows = w.findAll('[data-testid="row-docno"]');
    expect(rows.length).toBe(1);
    expect(w.text()).toContain("旧医保报销办法");
    expect(w.find('[data-testid="validity-badge"]').text()).toContain("已废止");
  });

  test("列表行含：标题/发文机关/文号/发布日期/时效角标（FR-001）", async () => {
    const w = await mountPage();
    expect(w.text()).toContain("郑州市医疗保障局");
    expect(w.text()).toContain("郑医保办〔2024〕1号");
    expect(w.text()).toContain("2024-05-20");
    expect(w.find('[data-testid="validity-badge"]').exists()).toBe(true);
    expect(w.find('[data-testid="validity-badge"]').text()).toContain("现行有效");
  });

  test("文号等宽样式生效（D7）", async () => {
    const w = await mountPage();
    const docNo = w.find('[data-testid="row-docno"]');
    expect(docNo.classes()).toContain("font-mono");
  });

  test("标题链接指向阅读页锚点（#/policies/<doc_no>）", async () => {
    const w = await mountPage();
    const link = w.find('[data-testid="row-title-link"]');
    expect(link.attributes("href")).toBe(
      "#/policies/" + encodeURIComponent("郑医保办〔2024〕1号"),
    );
  });
});

describe("T005 默认口径与无结果提示", () => {
  test("筛选无结果 → 显示「该条件下暂无政策文件」（FR-003）", async () => {
    installFetch();
    const w = mount(PolicyLibrary);
    await flushPromises();
    await flushPromises();
    // 切换落户（mock 返回空列表）
    const chips = w.findAll('[data-testid="category-chip"]');
    const lh = chips.find((c) => c.text().includes("落户"))!;
    await lh.trigger("click");
    await flushPromises();
    expect(w.find('[data-testid="row-docno"]').exists()).toBe(false);
    expect(w.text()).toContain("该条件下暂无政策文件");
  });

  test("无参数进入默认全部 × 现行有效（不携带用户历史选择）", async () => {
    const w = await mountPage();
    const activeCat = w.findAll('[data-testid="category-chip"]')
      .find((c) => c.classes().includes("bg-[#1E40AF]"));
    expect(activeCat!.text()).toContain("全部");
    const activeVal = w.findAll('[data-testid="validity-chip"]')
      .find((c) => c.classes().includes("bg-[#1E40AF]"));
    expect(activeVal!.text()).toContain("现行有效");
  });
});
