import { describe, test, expect, vi } from "vitest";
import { mount } from "@vue/test-utils";
import QaSubHeader from "../src/components/QaSubHeader.vue";

// 007 T005 验证（FR-003/005）：操作副栏——免登录游客会话徽章 +
// 多轮记忆真实轮数（0 轮整个徽章不渲染）+ 清空重置会话（中文 confirm → emit reset）。

describe("QaSubHeader 操作副栏", () => {
  test("免登录游客会话徽章常驻（仅中文，无英文标签）", () => {
    const w = mount(QaSubHeader, { props: { turnCount: 1 } });
    expect(w.text()).toContain("免登录游客会话");
    expect(w.text()).not.toContain("SESSION");
  });

  test("多轮记忆：turnCount>0 显示「多轮记忆：N 轮上下文激活中」", () => {
    const w = mount(QaSubHeader, { props: { turnCount: 3 } });
    const badge = w.find('[data-testid="qa-subheader-turns"]');
    expect(badge.exists()).toBe(true);
    expect(badge.text()).toContain("多轮记忆：");
    expect(badge.text()).toContain("3 轮上下文激活中");
  });

  test("0 轮时多轮记忆徽章整个不渲染（不展示虚假轮数）", () => {
    const w = mount(QaSubHeader, { props: { turnCount: 0 } });
    expect(w.find('[data-testid="qa-subheader-turns"]').exists()).toBe(false);
  });

  test("清空重置会话：中文 confirm 确认后 emit reset；取消不 emit", async () => {
    const w = mount(QaSubHeader, { props: { turnCount: 2 } });
    const confirmSpy = vi.fn(() => true);
    vi.stubGlobal("confirm", confirmSpy);
    await w.find('[data-testid="qa-subheader-reset"]').trigger("click");
    expect(confirmSpy).toHaveBeenCalled();
    expect(w.emitted("reset")).toHaveLength(1);

    confirmSpy.mockReturnValue(false);
    await w.find('[data-testid="qa-subheader-reset"]').trigger("click");
    expect(w.emitted("reset")).toHaveLength(1); // 不增加
    vi.unstubAllGlobals();
  });
});
