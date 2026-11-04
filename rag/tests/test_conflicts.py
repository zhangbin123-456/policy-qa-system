"""T016：同文号多源冲突判定断言（FR-008：以最新清单为准 + 追加冲突日志）

用法：cd rag && uv run python tests/test_conflicts.py
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

from rag.ingest.annotate_validity import resolve_sources, write_conflict_log  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), "..", "..")


def main():
    # 模拟双清单（来源文号带年份，升序传入；条目为合成样例数据）
    old_list = {
        "source": "郑政〔2022〕6号",
        "entries": {
            "郑政〔1982〕86号": "废止",      # 与新版冲突
            "郑政〔2000〕5号": "继续有效",    # 两版一致，不算冲突
            "郑政〔1999〕9号": "继续有效",    # 仅旧版有
        },
    }
    new_list = {
        "source": "郑政〔2025〕14号",
        "entries": {
            "郑政〔1982〕86号": "继续有效",   # 冲突：新版翻案
            "郑政〔2000〕5号": "继续有效",
            "郑政〔2024〕88号": "继续有效",   # 仅新版有
        },
    }

    merged, log_lines = resolve_sources([old_list, new_list])

    # 以最新清单为准
    assert merged["郑政〔1982〕86号"] == ("继续有效", "郑政〔2025〕14号"), \
        f"冲突文号应以最新清单为准: {merged.get('郑政〔1982〕86号')}"
    assert merged["郑政〔1999〕9号"][0] == "继续有效"
    assert merged["郑政〔2024〕88号"][0] == "继续有效"
    print("[OK] 冲突文号落最新清单值；无冲突文号正常合并")

    # 冲突日志：恰好 1 条（一致项不算冲突）
    assert len(log_lines) == 1, f"应恰好 1 条冲突，实际 {len(log_lines)}"
    line = log_lines[0]
    assert "郑政〔1982〕86号" in line and "郑政〔2022〕6号" in line \
        and "郑政〔2025〕14号" in line and "以 郑政〔2025〕14号 为准" in line, f"日志内容: {line}"
    print("[OK] 冲突日志内容：文号 + 双来源 + 裁决依据")

    # 追加写文件
    log_path = os.path.join(ROOT, "data", ".test-validity-conflicts.log")
    if os.path.exists(log_path):
        os.remove(log_path)
    write_conflict_log(log_path, log_lines)
    write_conflict_log(log_path, log_lines)  # 追加第二次
    with open(log_path, encoding="utf-8") as f:
        content = f.read().splitlines()
    assert len(content) == 2, f"追加式日志应 2 行，实际 {len(content)}"
    os.remove(log_path)
    print("[OK] 冲突日志追加写入")

    print("ALL PASS")


if __name__ == "__main__":
    main()
