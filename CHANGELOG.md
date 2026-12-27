# 更新记录

## 0.2.0

- 新增[在线示例](https://guoqingpi.github.io/CSV-DiffKit/#demo)和 Excel、WPS 文本粘贴。可以一侧粘贴、另一侧选文件。粘贴优先按制表符分列，保留前导零和末列空单元格。
- 可把新版转为下次原版。共有列集合不变时，在同一页面沿用核对设置。
- 新增英文命令行，支持 UTF-8 文件、计数摘要、JSON 报告、CSV 明细和用于自动检查的 `--check` 退出码。

- Try the [live demo](https://guoqingpi.github.io/CSV-DiffKit/#demo) or paste from Excel or WPS on either side. Pasting prioritizes tabs and preserves leading zeros and trailing empty cells.
- Reuse the revised table as the next baseline. The page retains comparison settings when the shared columns stay the same.
- Use the new English CLI with UTF-8 files, summary counts, JSON or CSV output and `--check` exit codes for automation.

## 0.1.0

首次发布。支持多列匹配、按字段展示差异、隔离重复及空白匹配值、检查日期覆盖、按筛选结果导出 CSV。提供可离线运行的单文件页面、虚构样例和自动化测试。

Initial release with composite keys, field-level changes, duplicate isolation, date coverage and filtered CSV export. Includes a standalone offline page, fictional sample data and tests.
