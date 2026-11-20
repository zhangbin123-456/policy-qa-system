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
  {
    doc_no: "国务院令第350号", title: "住房公积金管理条例",
    issuing_org: "国务院", publish_date: "2002-03-24",
    validity_status: "现行有效", policy_level: "国家",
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

/** 参数感知 mock：按 (category, validity, page, keyword) 路由响应 */
function parseParams(url: string): Record<string, string> {
  const q = url.split("?")[1] ?? "";
  const out: Record<string, string> = {};
  for (const pair of q.split("&")) {
    const [k, v] = pair.split("=");
    if (k) out[k] = decodeURIComponent(v ?? "");
  }
  return out;
}

function installFetch() {
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    const p = parseParams(url);
    if (p.page_size === "1") {
      // 计数请求：各分类在现行时效口径下的总数
      const counts: Record<string, number> = {
        all: 4, 公积金: 3, 医保: 1, 落户: 0,
      };
      return json(countBody(counts[p.category] ?? 0));
    }
    if (p.keyword === "不存在") return json(listBody([]));
    const all = p.validity === "all";
    let rows = ROWS;
    if (p.category !== "all") {
      rows = rows.filter((r) =>
        p.category === "医保" ? r.title.includes("医保") || r.doc_no.includes("医保")
          : p.category === "公积金" ? r.doc_no.includes("公积金") || r.doc_no === "国务院令第350号"
            : false);
    }
    if (!all) {
      const status = p.validity === "repealed" ? "已废止" : "现行有效";
      rows = rows.filter((r) => r.validity_status === status);
    }
    if (p.keyword) {
      rows = rows.filter((r) => r.title.includes(p.keyword) || r.doc_no.includes(p.keyword));
    }
    const page = Number(p.page ?? "1");
    const size = 20;
    const total = rows.length;
    const lastPage = Math.max(1, Math.ceil(total / size));
    const outOfRange = page > lastPage;
    const eff = outOfRange ? lastPage : page;
    const items = rows.slice((eff - 1) * size, eff * size);
    return json({ items, total, page, page_size: size, out_of_range: outOfRange });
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
  // 审查三轮 #2：syncUrl 使点击类测试也写 URL——复位必须文件级
  // （断言失败也不泄漏给后续测试/describe）
  window.history.replaceState({}, "", "/");
  window.sessionStorage.clear();
});

describe("PolicyLibrary 政策库页", () => {
  test("渲染非官方产品声明（FR-008）", async () => {
    const w = await mountPage();
    expect(w.text()).toContain("非官方声明");
    expect(w.text()).toContain("学术研究项目");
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
    expect(text).toContain("全部 (4)");
    expect(text).toContain("公积金 (3)");
    expect(text).toContain("落户 (0)");
  });

  test("默认口径：无参数 → 全部 × 现行有效（仅现行有效行）", async () => {
    const w = await mountPage();
    const rows = w.findAll('[data-testid="row-docno"]');
    expect(rows.length).toBe(3);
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
    expect(lastCall).toContain(`category=${encodeURIComponent("医保")}&validity=current`);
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

  test("标题链接指向阅读页路径（/policies/<doc_no>，005 路由改造）", async () => {
    const w = await mountPage();
    const link = w.find('[data-testid="row-title-link"]');
    expect(link.attributes("href")).toBe(
      "/policies/" + encodeURIComponent("郑医保办〔2024〕1号"),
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

describe("T009 分页（FR-004）", () => {
  /** 25 条数据（>20 → 2 页）的专用 mock */
  function installBigFetch() {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const p = parseParams(url);
      if (p.page_size === "1") return json(countBody(25));
      const rows = Array.from({ length: 25 }, (_, i) => ({
        ...ROWS[0],
        doc_no: `郑医保办〔2024〕${i + 1}号`,
        title: `医保政策第${i + 1}号文件`,
      }));
      const page = Number(p.page ?? "1");
      const size = 20;
      const lastPage = Math.ceil(25 / size);
      const outOfRange = page > lastPage;
      const eff = outOfRange ? lastPage : page;
      return json({
        items: rows.slice((eff - 1) * size, eff * size),
        total: 25, page, page_size: size, out_of_range: outOfRange,
      });
    }));
  }

  test("分页器渲染页码与总数（EP 基底）", async () => {
    installBigFetch();
    const w = mount(PolicyLibrary);
    await flushPromises();
    await flushPromises();
    expect(w.find(".el-pagination").exists()).toBe(true);
    expect(w.text()).toContain("共匹配 25 条");
  });

  test("翻页 → 携带 page 参数重新拉取（第二页 5 条）", async () => {
    installBigFetch();
    const w = mount(PolicyLibrary);
    await flushPromises();
    await flushPromises();
    await w.find(".el-pagination .btn-next").trigger("click");
    await flushPromises();
    const calls = vi.mocked(fetch).mock.calls.map((c) => String(c[0]));
    const listCalls = calls.filter((u) => u.includes("page_size=20"));
    const last = listCalls.at(-1)!;
    expect(last).toContain("page=2");
    expect(w.findAll('[data-testid="row-docno"]').length).toBe(5);
  });

  test("API 返回 out_of_range → 显示「已回到最后一页」提示", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const p = parseParams(url);
      if (p.page_size === "1") return json(countBody(0));
      return json({ items: [ROWS[0]], total: 1, page: 99, page_size: 20, out_of_range: true });
    }));
    const w = mount(PolicyLibrary);
    await flushPromises();
    await flushPromises();
    expect(w.text()).toContain("已回到最后一页");
  });
});

describe("T010 列表内搜索（FR-005/003）", () => {
  test("输入关键词搜索 → fetch 携带 keyword 参数", async () => {
    const w = await mountPage();
    const input = w.find('[data-testid="search-input"]');
    await input.setValue("门诊");
    await w.find('[data-testid="search-btn"]').trigger("click");
    await flushPromises();
    const calls = vi.mocked(fetch).mock.calls.map((c) => String(c[0]));
    const last = calls.filter((u) => u.includes("page_size=20")).at(-1)!;
    expect(last).toContain("keyword=" + encodeURIComponent("门诊"));
  });

  test("搜索无结果 → 「未找到匹配的政策文件」", async () => {
    const w = await mountPage();
    await w.find('[data-testid="search-input"]').setValue("不存在");
    await w.find('[data-testid="search-btn"]').trigger("click");
    await flushPromises();
    expect(w.text()).toContain("未找到匹配的政策文件");
  });

  test("筛选无结果（非搜索）→ 仍显示「该条件下暂无政策文件」", async () => {
    const w = await mountPage();
    const chips = w.findAll('[data-testid="category-chip"]');
    await chips.find((c) => c.text().includes("落户"))!.trigger("click");
    await flushPromises();
    expect(w.text()).toContain("该条件下暂无政策文件");
  });
});

describe("T011 上位政策标识（FR-009）", () => {
  test("列表行显示政策层级徽标（国家/省/市，自绘小徽标）", async () => {
    const w = await mountPage();
    const badges = w.findAll('[data-testid="level-badge"]');
    expect(badges.length).toBe(3);
    const texts = badges.map((b) => b.text());
    expect(texts).toContain("省");
    expect(texts).toContain("市");
    expect(texts).toContain("国家");
  });

  test("按域筛选可命中上位文件（国务院令第350号 归公积金域）", async () => {
    const w = await mountPage();
    const chips = w.findAll('[data-testid="category-chip"]');
    await chips.find((c) => c.text().includes("公积金"))!.trigger("click");
    await flushPromises();
    expect(w.text()).toContain("住房公积金管理条例");
    expect(w.text()).toContain("国务院令第350号");
    const badges = w.findAll('[data-testid="level-badge"]');
    expect(badges.map((b) => b.text())).toContain("国家");
  });
});

describe("005 T009：keyword URL 预填（FR-005 消费端）", () => {
  test("?keyword=提取 → 搜索框预填且首次列表请求带 keyword", async () => {
    window.history.replaceState({}, "", "/policies?keyword=" + encodeURIComponent("提取"));
    installFetch();
    const w = mount(PolicyLibrary);
    await flushPromises();
    await flushPromises();
    const input = w.find('[data-testid="search-input"]');
    expect((input.element as HTMLInputElement).value).toBe("提取");
    // 首次列表请求 URL 带 keyword（挂载即执行搜索）
    const listCalls = vi.mocked(fetch).mock.calls
      .map((c) => String(c[0]))
      .filter((u) => u.includes("page_size=20"));
    expect(listCalls.length).toBeGreaterThan(0);
    expect(listCalls[0]).toContain("keyword=" + encodeURIComponent("提取"));
  });

  test("?keyword= 与 ?category= 组合预选（005 双参数场景）", async () => {
    window.history.replaceState({}, "",
      "/policies?category=" + encodeURIComponent("公积金") +
      "&keyword=" + encodeURIComponent("贷款"));
    installFetch();
    const w = mount(PolicyLibrary);
    await flushPromises();
    await flushPromises();
    expect((w.find('[data-testid="search-input"]').element as HTMLInputElement).value).toBe("贷款");
    const listCalls = vi.mocked(fetch).mock.calls
      .map((c) => String(c[0]))
      .filter((u) => u.includes("page_size=20"));
    expect(listCalls[0]).toContain("category=" + encodeURIComponent("公积金"));
    expect(listCalls[0]).toContain("keyword=" + encodeURIComponent("贷款"));
  });

  test("?validity=all 预选（005 T009 子类跳转时效口径）", async () => {
    window.history.replaceState({}, "",
      "/policies?keyword=" + encodeURIComponent("贷款") + "&validity=all");
    installFetch();
    mount(PolicyLibrary);
    await flushPromises();
    await flushPromises();
    const listCalls = vi.mocked(fetch).mock.calls
      .map((c) => String(c[0]))
      .filter((u) => u.includes("page_size=20"));
    expect(listCalls[0]).toContain("validity=all");
  });

  test("?validity=非法值 → 回落默认 current（防御性）", async () => {
    window.history.replaceState({}, "", "/policies?validity=xyz");
    installFetch();
    mount(PolicyLibrary);
    await flushPromises();
    await flushPromises();
    const listCalls = vi.mocked(fetch).mock.calls
      .map((c) => String(c[0]))
      .filter((u) => u.includes("page_size=20"));
    expect(listCalls[0]).toContain("validity=current");
  });

  test("审查三轮 #2：筛选变化 replaceState 同步 URL（F5 可恢复）", async () => {
    window.history.replaceState({}, "", "/policies");
    installFetch();
    const w = mount(PolicyLibrary);
    await flushPromises();
    await flushPromises();
    // 切分类（chip 文本含计数，用 contains 匹配）
    const catChip = w.findAll('[data-testid="category-chip"]')
      .find((c) => c.text().includes("医保"));
    expect(catChip).toBeDefined();
    await catChip!.trigger("click");
    await flushPromises();
    expect(window.location.search).toContain("category=" + encodeURIComponent("医保"));
    // 切时效
    const valChip = w.findAll('[data-testid="validity-chip"]')
      .find((c) => c.text().includes("全部时效"));
    expect(valChip).toBeDefined();
    await valChip!.trigger("click");
    await flushPromises();
    expect(window.location.search).toContain("validity=all");
    // 搜索
    await w.find('[data-testid="search-input"]').setValue("贷款");
    await w.find('[data-testid="search-btn"]').trigger("click");
    await flushPromises();
    expect(window.location.search).toContain("keyword=" + encodeURIComponent("贷款"));
  });

  test("审查三轮 #2：?page=N 挂载恢复页码", async () => {
    window.history.replaceState({}, "", "/policies?page=3");
    installFetch();
    mount(PolicyLibrary);
    await flushPromises();
    await flushPromises();
    const listCalls = vi.mocked(fetch).mock.calls
      .map((c) => String(c[0]))
      .filter((u) => u.includes("page_size=20"));
    expect(listCalls[0]).toContain("page=3");
  });

  test("无 ?keyword= → 搜索框空（004 回归）", async () => {
    window.history.replaceState({}, "", "/policies");
    const w = await mountPage();
    expect((w.find('[data-testid="search-input"]').element as HTMLInputElement).value).toBe("");
  });
});

describe("响应式容器（用户裁决 2026-11-08：仅兼容 ≥768px）", () => {
  test("列表容器横向滚动包裹（768px 视口表格溢出时容器内滚动，页面无横向滚动）", async () => {
    const w = await mountPage();
    const wrap = w.find('[data-testid="table-wrap"]');
    expect(wrap.classes()).toContain("overflow-x-auto");
  });
});

describe("T013 审查修复：韧性（超时 + 竞态守卫）", () => {
  test("fetch 携带超时 signal（AbortSignal）", async () => {
    installFetch();
    mount(PolicyLibrary);
    await flushPromises();
    const opts = vi.mocked(fetch).mock.calls[0][1] as RequestInit | undefined;
    expect(opts?.signal).toBeInstanceOf(AbortSignal);
  });

  test("筛选连点竞态：后发请求先回，过期响应不覆盖新结果", async () => {
    const resolvers: Array<(v: unknown) => void> = [];
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      // 2026-11-20：header 统一后挂载多一次 /policies/meta（立即返回，不进挂起队列）
      if (url.includes("/policies/meta")) return json({ last_updated: "2026-11-20", total: 131 });
      const p = parseParams(url);
      if (p.page_size === "1") return json(countBody(0));
      return new Promise((resolve) => {
        resolvers.push((v) => resolve(v));
      });
    }));
    const w = mount(PolicyLibrary);
    await flushPromises();
    const chips = w.findAll('[data-testid="category-chip"]');
    await chips.find((c) => c.text().includes("医保"))!.trigger("click");
    await chips.find((c) => c.text().includes("公积金"))!.trigger("click");
    await flushPromises();
    // 挂载请求（过期）后回 → 丢弃
    resolvers[0](json(listBody([ROWS[1]])));
    await flushPromises();
    expect(w.text()).not.toContain("旧医保报销办法");
    // 医保请求（过期）后回 → 丢弃
    resolvers[1](json(listBody([ROWS[0]])));
    await flushPromises();
    expect(w.text()).not.toContain("医保门诊共济实施细则");
    // 公积金请求（最新）回 → 生效
    resolvers[2](json(listBody([ROWS[2]])));
    await flushPromises();
    expect(w.text()).toContain("公积金贷款额度通知");
    expect(w.text()).not.toContain("医保门诊共济实施细则");
  });
});

describe("切片③ 接缝粘合：503→UI 映射（与 fullstack-slice 真栈断言同口径）", () => {
  test("后端非 2xx → UI 显示「加载失败，请稍后重试」", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: false,
      status: 503,
      json: async () => ({ error: "服务暂时不可用，请稍后重试" }),
    }) as Response));
    const w = mount(PolicyLibrary);
    await flushPromises();
    await flushPromises();
    expect(w.text()).toContain("加载失败，请稍后重试");
  });
});

describe("四轮审查修复（2026-11-09）", () => {
  test("四轮 #8：行点击前把当前库页 query 存入 sessionStorage（阅读页返回恢复筛选）", async () => {
    window.history.replaceState({}, "", "/policies?category=" + encodeURIComponent("医保"));
    const w = await mountPage();
    await w.find('[data-testid="row-title-link"]').trigger("click");
    expect(window.sessionStorage.getItem("policies-lib-query"))
      .toBe("?category=" + encodeURIComponent("医保"));
    expect(window.location.pathname).toContain("/policies/");
  });

  test("四轮 #4：?keyword= 预填先 trim 再码点安全截断（代理对不切裂）", async () => {
    const kw = "提".repeat(100) + "🏠";
    window.history.replaceState({}, "", "/policies?keyword=" + encodeURIComponent(kw));
    installFetch();
    const w = mount(PolicyLibrary);
    await flushPromises();
    await flushPromises();
    const val = (w.find('[data-testid="search-input"]').element as HTMLInputElement).value;
    expect(val).toBe("提".repeat(100)); // 截断到 100 个码点，emoji 整体丢弃
    expect(Array.from(val).length).toBe(100);
  });

  test("四轮 #5：?page=2abc 全数字校验——回落第 1 页（不部分解析）", async () => {
    window.history.replaceState({}, "", "/policies?page=2abc");
    installFetch();
    mount(PolicyLibrary);
    await flushPromises();
    await flushPromises();
    const listCalls = vi.mocked(fetch).mock.calls
      .map((c) => String(c[0]))
      .filter((u) => u.includes("page_size=20"));
    expect(listCalls[0]).toContain("page=1");
  });

  test("四轮 #6：?page=999 越界响应 → 钳制回最后一页并回写 URL（不依赖 EP 副作用）", async () => {
    window.history.replaceState({}, "", "/policies?page=999");
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("page_size=1")) return json(countBody(25));
      return json({ items: [ROWS[0]], total: 25, page: 999, page_size: 20, out_of_range: true });
    }));
    mount(PolicyLibrary);
    await flushPromises();
    await flushPromises();
    expect(window.location.search).toBe("?page=2"); // 25 条 → 最后一页 2
  });

  test("四轮 #6：total=0 且 ?page=999 → 钳制回 1（不再永久卡越界）", async () => {
    window.history.replaceState({}, "", "/policies?page=999");
    vi.stubGlobal("fetch", vi.fn(async () =>
      json({ items: [], total: 0, page: 999, page_size: 20, out_of_range: true })));
    mount(PolicyLibrary);
    await flushPromises();
    await flushPromises();
    expect(window.location.search).toBe(""); // page 钳制到 1，参数清除
  });

  test("四轮 #13：挂载非法参数回写干净 URL（category/validity/page 噪音清除）", async () => {
    window.history.replaceState({}, "", "/policies?category=xyz&validity=abc&page=2abc");
    installFetch();
    mount(PolicyLibrary);
    await flushPromises();
    expect(window.location.search).toBe("");
  });
});
