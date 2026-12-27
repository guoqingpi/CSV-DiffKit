# CSV DiffKit

Compare two versions of a CSV file locally in a browser. Match records using one or more columns, review changed fields with their source line numbers, and catch missing dates. The interface is in Simplified Chinese.

[Download the standalone HTML file](https://github.com/guoqingpi/CSV-DiffKit/raw/refs/heads/main/index.html) · [中文说明](README.md) · [MIT license](LICENSE)

## Quick start

1. Save `index.html` to your device. Open it in a modern browser. No server, installation or network connection is required.
2. Click **试用示例** to try the fictional inventory example, or choose your original file on the left and the revised one on the right.
3. Select columns that uniquely identify a record. For daily data this can be a date and a product code. Optionally choose a date column for comparing date coverage. Use **数值比较设置** to compare selected decimal fields numerically.
4. Click **开始核对**. Review **待查** first. Duplicate keys, empty key fields and missing date values isolate the affected group on both sides. These records never count as ordinary additions or deletions.
5. Search or filter by category, then click **导出筛选明细** to export all matching detail rows across pages.

## Interpretation

The sample has one changed record with two different fields, two insertions, two deletions, two unchanged records and three quarantined rows. It has nine detail rows in total. April 1 is absent in the revised version and April 4 is new.

Column and row order do not affect matching. Key fields are always text. Decimal normalization does not use floating-point conversion. Blank cells are distinct from zero. Date coverage compares the two sets of nonblank strings. It cannot detect a day missing from both inputs. Column and date notices appear separately from the exported details.

Use UTF-8, GB18030 or UTF-16 LE text with headers. Delimiters can be commas, tabs or semicolons. Input is limited to 10 MiB, 100,000 records, 500 columns and 1 million data cells per file. Split large comparisons by key if the detail limit is reached. Exported values with spreadsheet formula prefixes may have an apostrophe added. Keep source files for exact round trips.

## Development

Use Node.js 20 or newer. No third-party packages are needed.

```sh
node --test test.js
node build.js
```

Run the example after rebuilding. Report unexpected behavior in [Issues](https://github.com/guoqingpi/CSV-DiffKit/issues) with a small fictional input, browser version, chosen keys and expected result. Do not include private data or original business records.
