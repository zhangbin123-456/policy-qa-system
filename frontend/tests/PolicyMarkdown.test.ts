import { describe, test, expect } from "vitest";
import { mount } from "@vue/test-utils";
import PolicyMarkdown, {
  parsePolicyContent,
} from "../src/components/PolicyMarkdown";

/**
 * T006 RED→GREEN：章节级政策正文渲染器。
 * 输入 = content_md（标题块/文号/机关日期头 + 章/节/条款正文）。
 * 验证：三级标题样例渲染正确；文号/日期等宽样式生效（D7）。
 */

const SAMPLE_HEADER =
  "郑州市人民政府办公厅\n" +
  "关于做好驻郑大中专院校全日制在校学生参加\n" +
  "郑州市城乡居民基本医疗保险\n" +
  "有关工作的通知\n" +
  "郑政办〔2023〕26号\n" +
  "郑州市人民政府办公厅 2023-08-30\n" +
  "\n" +
  "各开发区管委会：正文第一段。\n" +
  "第一章 总 则第一条 为规范管理，制定本办法。第二条 本办法适用于本市。\n" +
  "第三条 本办法自发布之日起施行。\n" +
  "\n" +
  "第二章 提取\n" +
  "第四条 提取条件如下：\n" +
  "- 连续缴存满 6 个月\n" +
  "- 无未结清贷款";

describe("parsePolicyContent 块级解析", () => {
  test("标题块解析：多行标题 + 文号 + 机关日期", () => {
    const blocks = parsePolicyContent(SAMPLE_HEADER);
    expect(blocks[0]).toEqual({
      type: "meta",
      meta: {
        title: "郑州市人民政府办公厅 关于做好驻郑大中专院校全日制在校学生参加 郑州市城乡居民基本医疗保险 有关工作的通知",
        doc_no: "郑政办〔2023〕26号",
        org: "郑州市人民政府办公厅",
        date: "2023-08-30",
      },
    });
  });

  test("章标题 + 内联条款拆分：第一条/第二条独立成块", () => {
    const blocks = parsePolicyContent(SAMPLE_HEADER);
    const h2 = blocks.find((b) => b.type === "h2");
    expect(h2).toEqual({ type: "h2", text: "第一章 总 则" });
    const clauses = blocks.filter((b) => b.type === "clause");
    expect(clauses.map((c) => (c as any).no)).toEqual([
      "第一条", "第二条", "第三条", "第四条",
    ]);
    expect((clauses[0] as any).text).toBe("为规范管理，制定本办法。");
  });

  test("章标题独立成行同样识别", () => {
    const blocks = parsePolicyContent("第二章 提取\n第四条 提取条件如下：");
    expect(blocks[0]).toEqual({ type: "h2", text: "第二章 提取" });
    expect(blocks[1]).toEqual({ type: "clause", no: "第四条", text: "提取条件如下：" });
  });

  test("节标题识别为 h3", () => {
    const blocks = parsePolicyContent("第一节 缴存\n第一条 职工应当缴存。");
    expect(blocks[0]).toEqual({ type: "h3", text: "第一节 缴存" });
  });

  test("列表与段落：- 列表 + 普通段落", () => {
    const blocks = parsePolicyContent("正文段。\n- 甲\n- 乙");
    expect(blocks[0]).toEqual({ type: "p", text: "正文段。" });
    expect(blocks[1]).toEqual({ type: "ul", items: ["甲", "乙"] });
  });

  test("无文号头的内容整体按正文解析（无 meta 块）", () => {
    const blocks = parsePolicyContent("第一条 本办法自发布之日起施行。");
    expect(blocks.every((b) => b.type !== "meta")).toBe(true);
    expect(blocks[0]).toEqual({ type: "clause", no: "第一条", text: "本办法自发布之日起施行。" });
  });
});

describe("PolicyMarkdown 组件渲染", () => {
  const wrapper = mount(PolicyMarkdown, { props: { text: SAMPLE_HEADER } });

  test("文号等宽样式生效（D7：公文标识 mono）", () => {
    const docNo = wrapper.find('[data-testid="policy-docno"]');
    expect(docNo.exists()).toBe(true);
    expect(docNo.text()).toBe("郑政办〔2023〕26号");
    expect(docNo.classes()).toContain("font-mono");
  });

  test("日期等宽样式生效", () => {
    const date = wrapper.find('[data-testid="policy-date"]');
    expect(date.exists()).toBe(true);
    expect(date.text()).toBe("2023-08-30");
    expect(date.classes()).toContain("font-mono");
  });

  test("条款号等宽样式生效（code-clause 语义）", () => {
    const no = wrapper.find('[data-testid="clause-no"]');
    expect(no.exists()).toBe(true);
    expect(no.text()).toBe("第一条");
    expect(no.classes()).toContain("font-mono");
  });

  test("章标题渲染为标题层级", () => {
    const h2 = wrapper.find('[data-testid="policy-h2"]');
    expect(h2.exists()).toBe(true);
    expect(h2.text()).toBe("第一章 总 则");
  });

  test("条款正文渲染完整（跨条款分割不丢字）", () => {
    expect(wrapper.text()).toContain("为规范管理，制定本办法。");
    expect(wrapper.text()).toContain("本办法适用于本市。");
  });
});
