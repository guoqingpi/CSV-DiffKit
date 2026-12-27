# CSV DiffKit

[**Run the inventory demo**](https://guoqingpi.github.io/CSV-DiffKit/#demo) · [Open the tool](https://guoqingpi.github.io/CSV-DiffKit/) · [Download offline HTML](https://github.com/guoqingpi/CSV-DiffKit/releases/latest/download/CSV-DiffKit.html) · [Report a problem](https://github.com/guoqingpi/CSV-DiffKit/issues/new?template=bug_report.md) · [中文说明](README.md)

Compare two tables on your device, even if the rows and columns moved. Find changed cells, added or deleted records and missing date batches. Paste from Excel or WPS, open CSV files, or use the English command line. The browser interface is in Simplified Chinese.

## Try the sample

The [fictional inventory tables](examples/) use date and product code as a composite key. On April 2, item `0001` changes from 8 to 9 units and from 80 to 90 in value. Item `0003` appears twice in the revised table, so all three related rows need review. April 1 is missing and April 4 is new.

Expect nine detail rows covering two changed fields in one record, two insertions, two deletions and three rows for review. Two unchanged records are counted separately.

## Use your own data

1. Open the online tool or save the standalone HTML file and open it locally in a modern browser. Click **清空** to clear the demo.
2. Copy a rectangle with one header row in Excel or WPS. On each side, click **粘贴表格**, paste, then click **使用这份数据**. You can also drop a file on either side.
3. Select columns that uniquely identify each row, such as order ID and line number. Optionally select a date column to check coverage and decimal fields under **数值比较设置**.
4. Click **开始核对**. Check **待查** first. Filter by category or search, then use **导出筛选明细** to export matching details across all pages.
5. Click **新版作为下次原版** to make the revised table your next baseline. The page reuses your key, date and decimal settings if the set of shared columns stays the same. **清空** forgets the data and settings.

Pasting prioritizes tabs and preserves trailing empty cells and leading zeros present in the copied text. The tool reads plain text, without workbook formulas or formatting. It cannot recover zeros lost before copying. For file input, save workbooks as CSV first.

**复制示例链接** copies a fixed public demo URL. It never includes the current tables, filenames or search terms.

## Command line

Run from the repository root with Node.js 20 or newer. No packages are required. The CLI accepts UTF-8 files only and prints counts by default.

```sh
node cli.js examples/before.csv examples/after.csv --key 日期 --key 代码 --numeric 数量 --numeric 金额 --date 日期
```

Repeat `--key` or `--numeric` for additional columns. Use `--json` for the full report or `--csv` for detail rows. With `--check`, a difference in records, columns or date coverage, or any row needing review, results in exit code 1. Success returns 0 and argument, input or output errors return 2. See `node cli.js --help`.

## Rules and limits

- Use comma, tab or semicolon delimiters. The browser tries UTF-8 and then GB18030. UTF-16 LE can be selected manually. Headers are trimmed. Empty lines are skipped. Blank or duplicate headers, uneven row widths and malformed quotes stop the comparison. Line numbers refer to each record’s first line.
- Keys always match as text. Duplicate keys, blank key components or blank values in a selected date column flag the entire group on both sides. Only shared columns count towards changed records.
- Selected decimal fields compare exactly without floating-point rounding. Blank cells differ from zero. Scientific notation, percentages, thousands separators and date formats are not normalized. Date coverage compares nonblank strings and cannot detect a date missing on both sides.
- CSV details omit column and date coverage notices. Exports include a UTF-8 BOM. Formula-like values, including negative numbers, may receive a leading apostrophe. Keep the original tables.
- Each input is limited to 10 MiB, 100,000 records, 500 columns and 1 million data cells. Details are capped at 100,000 entries and 20 million UTF-16 code units across keys, fields and before/after values. Split larger tables by key.

## Privacy and contributions

The page processes tables locally without uploading or persistently storing them. [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) logs visitor IP addresses for security. For sensitive data, download the standalone file and disconnect before opening it. Exports and JSON may contain source data. Keep them out of public logs.

Fixes and tests are welcome. In [Issues](https://github.com/guoqingpi/CSV-DiffKit/issues), share a small fictional example, browser or Node.js version, encoding, delimiter, selected columns and expected versus actual results. Omit private screenshots and real records.

```sh
node --test test.js cli.test.js
node build.js
```

The browser and CLI share `core.js`. After editing the web app, rebuild `index.html` and check the demo results above.

[Changelog](CHANGELOG.md) · [MIT license](LICENSE)
