'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { parse } = require('./core.js');

function run(...args) {
  const result = spawnSync(process.execPath, ['cli.js', ...args], {
    cwd: __dirname, encoding: 'utf8', timeout: 15000
  });
  assert.ifError(result.error);
  assert.equal(result.signal, null);
  return result;
}

function pair(t, before, after) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'diffkit-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return [before, after].map((body, index) => {
    const file = path.join(dir, '虚构 样例 ' + index + '.csv');
    fs.writeFileSync(file, body);
    return file;
  });
}

function fails(...args) {
  const { status, stdout, stderr } = run(...args);
  assert.equal(status, 2);
  assert.equal(stdout, '');
  assert.match(stderr, /^CSV DiffKit: /);
  assert.doesNotMatch(stderr, /SENSITIVE|虚构|\n\s+at /);
  return stderr;
}

const sample = ['examples/before.csv', 'examples/after.csv', '--key', '日期',
  '--key', '代码', '--numeric', '数量', '--numeric', '金额', '--date', '日期'];

test('help gives a runnable example and the default output contains only counts', () => {
  const help = run('--help');
  assert.equal(help.status, 0);
  assert.ok(help.stdout.includes('node cli.js ' + sample.join(' ')));
  const result = run(...sample);
  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  assert.equal(result.stdout, 'same=2 changed=1 inserted=2 deleted=2 issues=3 ' +
    'addedColumns=0 removedColumns=0 missingDates=1 newDates=1\n');
});

test('--json with --check emits the complete report before exiting 1', () => {
  const result = run(...sample, '--json', '--check');
  assert.equal(result.status, 1);
  assert.equal(result.stderr, '');
  const data = JSON.parse(result.stdout);
  assert.equal(data.events.length, 9);
  assert.deepEqual(data.missingDates, ['2026-04-01']);
  assert.deepEqual(data.newDates, ['2026-04-04']);
  assert.equal(data.issues, 3);
});

test('a BOM, mixed delimiters, leading zeros and decimal comparison work in CI', t => {
  const files = pair(t, '\uFEFFid\tn\r\n001\t12.00\r\n1\t3', 'n;id\n3;1\n12;001');
  const args = [...files, '--key', 'id', '--check'];
  assert.equal(run(...args).status, 1);
  const result = run(...args, '--numeric', 'n');
  assert.equal(result.status, 0);
  assert.match(result.stdout, /^same=2 changed=0 /);
});

test('column-only and duplicate-only findings fail --check', t => {
  const columns = pair(t, 'id,n\n1,2', 'id\n1');
  const result = run(...columns, '--key', 'id', '--check', '--json');
  assert.equal(result.status, 1);
  assert.deepEqual(JSON.parse(result.stdout).events, []);
  assert.deepEqual(JSON.parse(result.stdout).removed, ['n']);
  const duplicates = pair(t, 'id\n1\n1', 'id\n1');
  const review = run(...duplicates, '--key', 'id', '--check');
  assert.equal(review.status, 1);
  assert.match(review.stdout, /issues=3 /);
});

test('--csv preserves formula protection and never modifies input files', t => {
  const before = 'id,n\n1,=1+1', after = 'id,n\n1,"a,b"';
  const files = pair(t, before, after);
  const result = run(...files, '--key', 'id', '--csv');
  assert.equal(result.status, 0);
  assert.equal(result.stdout.charCodeAt(0), 0xfeff);
  const csv = parse(result.stdout);
  assert.equal(csv.rows.length, 1);
  assert.deepEqual(csv.rows[0].values.slice(3, 5), ["'=1+1", 'a,b']);
  assert.deepEqual(files.map(f => fs.readFileSync(f, 'utf8')), [before, after]);
});

test('missing, unknown, conflicting or repeated arguments fail without output', () => {
  fails();
  fails(...sample.slice(0, 2));
  for (const extra of [['--key'], ['--key', '--check'], ['--numeric', ' '],
    ['--key', '代码'], ['--numeric', '金额'], ['--numeric', '代码'],
    ['--check', '--check'], ['--date', '日期'], ['--json', '--csv'],
    ['--csv', '--csv'], ['--SENSITIVE'], ['third.csv'], ['--key', 'SENSITIVE']]) {
    fails(...sample, ...extra);
  }
});

test('invalid UTF-8, malformed input, directories and missing files stay private', t => {
  const files = pair(t, Buffer.from([0x69, 0x64, 10, 0xc3]), 'SENSITIVE,SENSITIVE\nA,B');
  const other = sample[0];
  assert.match(fails(files[0], other, '--key', 'id'), /UTF-8/);
  assert.match(fails(other, files[1], '--key', 'id', '--json'), /AFTER/);
  fails(path.dirname(files[0]), other, '--key', 'id');
  fails(files[0] + '.SENSITIVE', other, '--key', 'id');
});

test('the 10 MiB cap applies separately to both inputs', t => {
  const files = pair(t, 'id\n1', 'id\n1');
  fs.truncateSync(files[0], 10 * 1024 * 1024 + 1);
  assert.match(fails(...files, '--key', 'id'), /BEFORE exceeds 10 MiB/);
  assert.match(fails(files[1], files[0], '--key', 'id'), /AFTER exceeds 10 MiB/);
});
