/* Offline CSV reconciliation. No file, network or DOM access. */
(function (root) {
  'use strict';

  const separators = [',', '\t', ';'];
  const blank = value => value.trim() === '';

  // Check the first nonempty logical record, ignoring punctuation inside quotes.
  function detect(text) {
    const counts = [0, 0, 0];
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === '"') {
        if (quoted && text[i + 1] === '"') i++;
        else quoted = !quoted;
      } else if (!quoted) {
        if (ch === '\r' || ch === '\n') break;
        const j = separators.indexOf(ch);
        if (j !== -1) counts[j]++;
      }
    }
    // Spreadsheet selections are tab-separated even when the headers and
    // displayed amounts contain unquoted commas (e.g. "Qty, units" / 1,000).
    if (counts[1]) return '\t';
    return separators[counts.indexOf(Math.max(...counts))];
  }

  function parse(text, sep = 'auto') {
    if (typeof text !== 'string') throw new Error('请输入 CSV 文本。');
    text = text.replace(/^\uFEFF/, '');
    if (text.includes('\0')) throw new Error('文件含空字符，请检查编码，或另存为 UTF-8 CSV。');
    if (sep === 'auto') sep = detect(text.replace(/^[\r\n]+/, ''));
    if (!separators.includes(sep)) throw new Error('分隔符只支持逗号、制表符或分号。');
    let headers, line = 1, start = 1;
    let values = [], field = '', quoted = false, closed = false;
    const rows = [];

    function finishField() {
      if (values.length >= 500) throw new Error('单份文件最多支持 500 列，请拆分后核对。');
      values.push(field);
      field = '';
      closed = false;
    }
    function finishRow() {
      // Ignore truly empty lines only. A quoted empty value is still a record.
      if (!values.length && !field && !closed) return;
      finishField();
      if (!headers) {
        const seen = new Set();
        headers = values.map((v, i) => {
          const title = v.trim();
          if (!title) throw new Error(`第 ${start} 行第 ${i + 1} 列的标题为空。`);
          if (seen.has(title)) throw new Error(`第 ${start} 行的列标题重复：${title}。`);
          seen.add(title);
          return title;
        });
      } else {
        if (values.length !== headers.length) {
          throw new Error(`第 ${start} 行有 ${values.length} 列，表头有 ${headers.length} 列。请检查分隔符和引号。`);
        }
        if (rows.length >= 100000 || (rows.length + 1) * headers.length > 1000000)
          throw new Error('单份文件最多支持 10 万行、100 万个数据单元格，请拆分后核对。');
        rows.push({ line: start, values });
      }
      values = [];
    }

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === '\r' || ch === '\n') {
        const eol = ch === '\r' && text[i + 1] === '\n' ? '\r\n' : ch;
        i += eol.length - 1;
        if (quoted) field += eol;
        else finishRow();
        line++;
        if (!quoted) start = line;
      } else if (quoted) {
        if (ch !== '"') field += ch;
        else if (text[i + 1] === '"') { field += '"'; i++; }
        else { quoted = false; closed = true; }
      } else if (ch === sep) finishField();
      else if (closed) throw new Error(`第 ${line} 行的结束引号后应为分隔符或换行。`);
      else if (ch === '"') {
        if (field) throw new Error(`第 ${line} 行的字段中出现未转义的引号。`);
        quoted = true;
      } else field += ch;
    }
    if (quoted) throw new Error(`第 ${start} 行开始的引号未闭合。`);
    finishRow();
    if (!headers) throw new Error('文件为空，找不到表头。');
    return { headers, rows, sep };
  }

  // Never round large integers or decimals through a floating-point conversion.
  function decimal(value) {
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)) return value;
    const [integer, fraction = ''] = value.replace(/^[+-]/, '').split('.');
    const whole = integer.replace(/^0+/, '') || '0';
    const part = fraction.replace(/0+$/, '');
    const sign = value.startsWith('-') && (whole !== '0' || part) ? '-' : '';
    return sign + whole + (part ? '.' + part : '');
  }

  function compare(a, b, { keys, numeric = [], date = '' } = {}) {
    if (!Array.isArray(keys) || !keys.length) throw new Error('请至少选择一个匹配键。');
    if (new Set(keys).size !== keys.length) throw new Error('匹配键中有重复列。');
    const positions = [a, b].map(t => new Map(t.headers.map((name, i) => [name, i])));
    const [left, right] = positions;
    for (const name of [...keys, ...numeric, ...(date ? [date] : [])]) {
      if (!left.has(name) || !right.has(name)) throw new Error(`两份文件必须都包含列「${name}」。`);
    }
    const numberFields = new Set(numeric);
    const fields = a.headers.filter(name => right.has(name) && !keys.includes(name));
    const result = {
      added: b.headers.filter(name => !left.has(name)),
      removed: a.headers.filter(name => !right.has(name)),
      missingDates: [], newDates: [],
      same: 0, changed: 0, inserted: 0, deleted: 0, issues: 0, events: []
    };
    // Cap the expanded result, especially when a large composite key is repeated.
    let displaySize = 0;
    function addEvent(event) {
      displaySize += event.key.length + event.before.length + event.after.length + event.field.length;
      if (result.events.length >= 100000 || displaySize > 20000000)
        throw new Error('生成的差异明细过大，请按匹配字段将文件拆分后重试。');
      result.events.push(event);
    }
    const dates = [new Set(), new Set()];
    const groups = new Map();
    for (const [side, table] of [a, b].entries()) {
      const pos = positions[side];
      for (const row of table.rows) {
        const parts = keys.map(name => row.values[pos.get(name)]);
        // A structured key prevents delimiter collisions and keeps leading zeros.
        const id = JSON.stringify(parts);
        if (!groups.has(id)) groups.set(id, [[], []]);
        groups.get(id)[side].push(row);
        if (date) {
          const value = row.values[pos.get(date)];
          if (!blank(value)) dates[side].add(value);
        }
      }
    }
    result.missingDates = [...dates[0]].filter(d => !dates[1].has(d));
    result.newDates = [...dates[1]].filter(d => !dates[0].has(d));
    const summary = (table, row) => table.headers.map((h, i) => h + '：' + row.values[i]).join(' ｜ ');
    for (const [id, sides] of groups) {
      const parts = JSON.parse(id);
      const key = parts.length === 1 && !blank(parts[0]) ? parts[0] : id;
      const [oldRows, newRows] = sides;
      const [oldRow] = oldRows, [newRow] = newRows;
      const empty = keys.filter((name, i) => blank(parts[i]));
      const noDate = (row, side) => date && blank(row.values[positions[side].get(date)]);
      if (empty.length || sides.some((rows, side) => rows.length > 1 || (rows.length && noDate(rows[0], side)))) {
        // A bad key on one side makes the entire group ambiguous on both sides.
        for (const [side, rows] of sides.entries()) {
          for (const row of rows) {
            const problems = [];
            if (empty.length) problems.push('匹配键为空（' + empty.join('、') + '）');
            if (noDate(row, side) && !empty.includes(date)) problems.push('日期为空（' + date + '）');
            if (rows.length > 1) problems.push('匹配键重复');
            if (!problems.length) problems.push(sides[1 - side].length > 1 ? '另一份文件的匹配键重复' : '另一份文件的日期为空');
            result.issues++;
            addEvent({
              kind: 'issue', key, field: problems.join('，'),
              before: side ? '' : summary(a, row), after: side ? summary(b, row) : '',
              left: side ? null : row.line, right: side ? row.line : null
            });
          }
        }
      } else if (!oldRow || !newRow) {
        result[oldRow ? 'deleted' : 'inserted']++;
        addEvent({
          kind: oldRow ? 'delete' : 'insert', key, field: '整行',
          before: oldRow ? summary(a, oldRow) : '', after: newRow ? summary(b, newRow) : '',
          left: oldRow ? oldRow.line : null, right: newRow ? newRow.line : null
        });
      } else {
        let changed = false;
        for (const field of fields) {
          const before = oldRow.values[left.get(field)], after = newRow.values[right.get(field)];
          if (before === after || (numberFields.has(field) && decimal(before) === decimal(after))) continue;
          changed = true;
          addEvent({ kind: 'change', key, field, before, after, left: oldRow.line, right: newRow.line });
        }
        result[changed ? 'changed' : 'same']++;
      }
    }
    return result;
  }

  function exportCsv(events) {
    const labels = { change: '变更', insert: '新增', delete: '删除', issue: '异常' };
    function quote(value) {
      const s = String(value ?? '');
      const unsafe = /^[\s\u0000-\u001f\u200b]*[=+@\-＝＋＠－]|^[\t\r\n]/u.test(s);
      return '"' + (unsafe ? "'" : '') + s.replace(/"/g, '""') + '"';
    }
    const lines = [['类型', '匹配键', '字段', '旧值', '新值', '旧表行号', '新表行号'].map(quote).join(',')];
    for (const e of events) {
      lines.push([labels[e.kind], e.key, e.field, e.before, e.after, e.left, e.right].map(quote).join(','));
    }
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }

  const api = Object.freeze({ parse, compare, exportCsv });
  root.DiffKit = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(globalThis);
