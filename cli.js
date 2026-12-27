#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const { parse, compare, exportCsv } = require('./core.js');

const LIMIT = 10 * 1024 * 1024;
const HELP = `CSV DiffKit | Compare two local UTF-8 tables (Node.js 20+)

Usage: node cli.js BEFORE AFTER --key COLUMN [options]

  --key COLUMN      Match by this column. Repeat for a composite key.
  --numeric COLUMN  Compare decimals exactly. Repeat for more columns.
  --date COLUMN     Check the coverage of non-empty date strings.
  --check           Exit 1 for differences, column changes or rows to review.
  --json            Print the complete comparison, including raw differences.
  --csv             Print event rows as UTF-8 CSV with BOM. For column and
                    date coverage use --json. Choose one output format.
  -h, --help        Show help.

Inputs: up to 10 MiB each. Comma, semicolon or tab detected from headers.
Use exact header names. Match keys are always text, including leading zeros.
Only counts go to stdout by default. Explicit exports can contain source
data. Keep them out of public CI logs. No files are written by this tool.
Exit: 0 on success, 1 for --check findings, 2 for input or output errors.

Example (run from the repository root):
  node cli.js examples/before.csv examples/after.csv --key 日期 --key 代码 --numeric 数量 --numeric 金额 --date 日期
`;

class InputError extends Error {}

function options(args) {
  const files = [], keys = [], numeric = [];
  let date = '', output = '', check = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--key' || arg === '--numeric' || arg === '--date') {
      const name = args[++i];
      if (!name || !name.trim() || name.startsWith('-')) {
        throw new InputError(arg + ' requires a column name.');
      }
      if (arg === '--date') {
        if (date) throw new InputError('Supply --date only once.');
        date = name;
      } else {
        const list = arg === '--key' ? keys : numeric;
        if (list.includes(name)) throw new InputError('Duplicate column for ' + arg + '.');
        list.push(name);
      }
    } else if (arg === '--json' || arg === '--csv') {
      if (output) throw new InputError('Choose --json or --csv only once.');
      output = arg;
    } else if (arg === '--check') {
      if (check) throw new InputError('Supply --check only once.');
      check = true;
    } else if (arg.startsWith('-') || !arg.trim()) {
      throw new InputError('Unknown option or empty filename. See --help.');
    } else {
      files.push(arg);
    }
  }
  if (files.length !== 2 || !keys.length) {
    throw new InputError('Supply two files and at least one --key. See --help.');
  }
  if (keys.some(key => numeric.includes(key))) {
    throw new InputError('A match key cannot also be a --numeric column.');
  }
  return { files, keys, numeric, date, output, check };
}

function readTable(path, side) {
  let fd, bytes;
  try {
    fd = fs.openSync(path, fs.constants.O_RDONLY | fs.constants.O_NONBLOCK);
    const stat = fs.fstatSync(fd);
    if (!stat.isFile()) throw new InputError(side + ' must be a regular file.');
    if (stat.size > LIMIT) throw new InputError(side + ' exceeds 10 MiB.');
    // Bound reads even if another process appends to the file during a run.
    bytes = Buffer.alloc(stat.size + 1);
    let used = 0;
    while (used < bytes.length) {
      const n = fs.readSync(fd, bytes, used, bytes.length - used, null);
      if (!n) break;
      used += n;
    }
    if (used !== stat.size) throw new InputError(side + ' changed size while reading.');
    bytes = bytes.subarray(0, used);
  } catch (err) {
    if (err instanceof InputError) throw err;
    throw new InputError('Cannot read ' + side + '. Check its path and permissions.');
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new InputError(side + ' is not valid UTF-8.');
  }
  try {
    return parse(text);
  } catch {
    // Parser errors can contain private header text. Do not echo it to CI.
    throw new InputError(side + ' is invalid. Check headers, quoting, row widths and table limits.');
  }
}

function main(args) {
  if (args.length === 1 && ['-h', '--help'].includes(args[0])) {
    process.stdout.write(HELP);
    return;
  }
  const opts = options(args);
  const before = readTable(opts.files[0], 'BEFORE');
  const after = readTable(opts.files[1], 'AFTER');
  for (const name of [...opts.keys, ...opts.numeric, ...(opts.date ? [opts.date] : [])]) {
    if (!before.headers.includes(name) || !after.headers.includes(name)) {
      throw new InputError('Every selected column must occur in both headers.');
    }
  }
  const r = compare(before, after, opts);
  if (opts.check && (r.events.length || r.added.length || r.removed.length ||
      r.missingDates.length || r.newDates.length)) process.exitCode = 1;
  if (opts.output === '--json') process.stdout.write(JSON.stringify(r) + '\n');
  else if (opts.output === '--csv') process.stdout.write(exportCsv(r.events));
  else process.stdout.write([
    'same=' + r.same, 'changed=' + r.changed, 'inserted=' + r.inserted,
    'deleted=' + r.deleted, 'issues=' + r.issues, 'addedColumns=' + r.added.length,
    'removedColumns=' + r.removed.length, 'missingDates=' + r.missingDates.length,
    'newDates=' + r.newDates.length
  ].join(' ') + '\n');
}

process.stdout.on('error', () => {
  process.exitCode = 2;
  process.stderr.write('CSV DiffKit: could not write output.\n');
});
try {
  main(process.argv.slice(2));
} catch (err) {
  process.exitCode = 2;
  const reason = err instanceof InputError ? err.message : 'Comparison failed. Check table and output limits.';
  process.stderr.write('CSV DiffKit: ' + reason + '\n');
}
