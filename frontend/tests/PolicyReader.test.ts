import { describe, test, expect, vi, afterEach } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import PolicyReader from "../src/pages/PolicyReader.vue";

/**
 * T007 RED→GREEN：政策阅读页（FR-006/009）。
 * 契约：contracts/policy-library-api.md §2 详情形状；视觉：DESIGN.md
 * §Typography（headline-md 标题/body 正文/label-badge 元信息）+ §Elevation
 * （Level 1：1px 边框面板）+ _2（open_in_new 原文链接形态）。
 * 路由：history /policies/<doc_no>（005 路由改造）；文号取 pathname 末段 URL 解码。
 */

const DETAIL = {
  doc_no: "郑公积金〔2023〕3号",
  title: "公积金缴存基数调整通知",
  issuing_org: "郑州住房公积金管理中心",
  publish_date: "2023-01-10",
  effective_date: "2023-02-01",
  repeal_date: null,
  validity_status: "已修订",
  policy_level: "市",
  content: "郑州住房公积金管理中心 2023-01-10\n\n第一条 基数内容。",
  attachment_kind: "text",
  supersedes: { doc_no: "郑公积金〔2025〕1号", title: "公积金贷款额度通知" },
  source_url: "https://zzgjj.zhengzhou.gov.cn/zcfg/1.jhtml",
  parse_warning: false,
};

function json(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

function installFetch(detail: unknown, status = 200) {
  vi.stubGlobal("fetch", vi.fn(async () => json(detail, status)));
}

async function mountReader(path: string) {
  window.history.replaceState({}, "", path);
  installFetch(DETAIL);
  const w = mount(PolicyReader);
  await flushPromises();
  await flushPromises();
  return w;
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState({}, "", "/");
  window.sessionStorage.clear();
});

describe("PolicyReader 政策阅读页", () => {
  test("元信息区：发文机关/文号/发布日期/施行日期/时效角标/政策层级（FR-006）", async () => {
    const w = await mountReader("/policies/" + encodeURIComponent("郑公积金〔2023〕3号"));
    const meta = w.find('[data-testid="reader-meta"]');
    expect(meta.text()).toContain("郑州住房公积金管理中心");
    expect(meta.text()).toContain("郑公积金〔2023〕3号");
    expect(meta.text()).toContain("2023-01-10");
    expect(meta.text()).toContain("2023-02-01");
    expect(meta.text()).toContain("市");
    expect(w.find('[data-testid="validity-badge"]').text()).toContain("已修订");
  });

  test("已修订政策显示现行版本信息（001 FR-009）", async () => {
    const w = await mountReader("/policies/" + encodeURIComponent("郑公积金〔2023〕3号"));
    expect(w.text()).toContain("现行版本");
    expect(w.text()).toContain("郑公积金〔2025〕1号");
    expect(w.text()).toContain("公积金贷款额度通知");
  });

  test("全文经 PolicyMarkdown 渲染（含条款号等宽）", async () => {
    const w = await mountReader("/policies/" + encodeURIComponent("郑公积金〔2023〕3号"));
    expect(w.find('[data-testid="clause-no"]').exists()).toBe(true);
    expect(w.text()).toContain("基数内容");
  });

  test("文号/日期等宽样式（D7）", async () => {
    const w = await mountReader("/policies/" + encodeURIComponent("郑公积金〔2023〕3号"));
    const docNo = w.find('[data-testid="reader-docno"]');
    expect(docNo.classes()).toContain("font-mono");
    const date = w.find('[data-testid="reader-date"]');
    expect(date.classes()).toContain("font-mono");
  });

  test("查看官方原文：新窗口打开（target=_blank + open_in_new 图标，D10）", async () => {
    const w = await mountReader("/policies/" + encodeURIComponent("郑公积金〔2023〕3号"));
    const link = w.find('[data-testid="source-link"]');
    expect(link.attributes("href")).toBe("https://zzgjj.zhengzhou.gov.cn/zcfg/1.jhtml");
    expect(link.attributes("target")).toBe("_blank");
    expect(link.attributes("rel")).toBe("noreferrer");
    expect(w.text()).toContain("查看官方原文");
  });

  test("文号不存在（404）→ 「政策文件不存在」+ 返回政策库入口", async () => {
    window.history.replaceState({}, "", "/policies/" + encodeURIComponent("不存在"));
    installFetch({ error: "政策文件不存在" }, 404);
    const w = mount(PolicyReader);
    await flushPromises();
    expect(w.text()).toContain("政策文件不存在");
    const back = w.find('[data-testid="back-link"]');
    expect(back.attributes("href")).toBe("/policies");
  });

  test("请求文号与 hash 参数一致（URL 编码往返）", async () => {
    await mountReader("/policies/" + encodeURIComponent("郑公积金〔2023〕3号"));
    const url = String(vi.mocked(fetch).mock.calls[0][0]);
    expect(url).toContain("/policies/" + encodeURIComponent("郑公积金〔2023〕3号"));
  });

  test("审查二轮 #5：尾斜杠 URL 不当 404（文号 trim 尾斜杠）", async () => {
    await mountReader("/policies/" + encodeURIComponent("郑公积金〔2023〕3号") + "/");
    const url = String(vi.mocked(fetch).mock.calls[0][0]);
    expect(url).toContain("/policies/" + encodeURIComponent("郑公积金〔2023〕3号"));
    expect(url).not.toContain("%2F");
  });
});

describe("T008 降级路径（FR-007）", () => {
  test("图片附件：官方原文链接 + 「原文为图片格式」说明，不渲染解析文本", async () => {
    window.history.replaceState({}, "", "/policies/" + encodeURIComponent("郑医保办〔2025〕3号"));
    installFetch({ ...DETAIL, doc_no: "郑医保办〔2025〕3号", content: "", attachment_kind: "image" });
    const w = mount(PolicyReader);
    await flushPromises();
    await flushPromises();
    expect(w.text()).toContain("原文为图片格式");
    expect(w.find('[data-testid="clause-no"]').exists()).toBe(false);
    expect(w.find('[data-testid="source-link"]').exists()).toBe(true);
  });

  test("部分解析失败：可解析部分 + 顶部提示「部分内容解析异常，以官方原文为准」", async () => {
    window.history.replaceState({}, "", "/policies/" + encodeURIComponent("郑医保办〔2025〕4号"));
    installFetch({
      ...DETAIL,
      doc_no: "郑医保办〔2025〕4号",
      content: "第一条 可解析部分。",
      parse_warning: true,
    });
    const w = mount(PolicyReader);
    await flushPromises();
    await flushPromises();
    expect(w.text()).toContain("部分内容解析异常，以官方原文为准");
    expect(w.text()).toContain("可解析部分");
    expect(w.find('[data-testid="clause-no"]').exists()).toBe(true);
  });
});

describe("四轮审查修复（2026-11-09）", () => {
  test("四轮 #8：返回政策库保留上次筛选（PolicyLibrary 行点击存入 sessionStorage）", async () => {
    window.sessionStorage.setItem("policies-lib-query",
      "?category=" + encodeURIComponent("医保") + "&validity=all");
    const w = await mountReader("/policies/" + encodeURIComponent("郑公积金〔2023〕3号"));
    const back = w.find('[data-testid="back-link"]');
    expect(back.attributes("href")).toBe(
      "/policies?category=" + encodeURIComponent("医保") + "&validity=all");
    await back.trigger("click");
    expect(window.location.pathname).toBe("/policies");
    expect(window.location.search).toContain("category=" + encodeURIComponent("医保"));
    expect(window.location.search).toContain("validity=all");
  });

  test("四轮 #8：直接进入（无 sessionStorage 记录）→ 返回裸 /policies", async () => {
    const w = await mountReader("/policies/" + encodeURIComponent("郑公积金〔2023〕3号"));
    await w.find('[data-testid="back-link"]').trigger("click");
    expect(window.location.pathname).toBe("/policies");
    expect(window.location.search).toBe("");
  });
});

describe("T012 移动端响应式", () => {
  test("元信息栅格窄屏单列（sm:grid-cols-2），窄屏自适应", async () => {
    window.history.replaceState({}, "", "/policies/" + encodeURIComponent("郑公积金〔2023〕3号"));
    installFetch(DETAIL);
    const w = mount(PolicyReader);
    await flushPromises();
    const dl = w.find('[data-testid="reader-meta"] dl');
    expect(dl.classes()).toContain("sm:grid-cols-2");
    expect(dl.classes()).toContain("grid-cols-1");
  });
});

describe("T013 全场景回归补充：阅读页非官方声明（FR-008 全站）", () => {
  test("阅读页可见非官方产品声明", async () => {
    const w = await mountReader("/policies/" + encodeURIComponent("郑公积金〔2023〕3号"));
    expect(w.text()).toContain("非官方声明");
    expect(w.text()).toContain("学术与求职研发项目");
  });
});
