'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parse, compare, exportCsv } = require('./core.js');

function diff(left, right, options = {}) {
  return compare(parse(left), parse(right), { keys: ['id'], ...options });
}

function totals(result) {
  const { same, changed, inserted, deleted, issues } = result;
  return { same, changed, inserted, deleted, issues };
}

test('BOM, CRLF, escaped quotes and multiline cells retain physical line numbers', () => {
  const csv = '\uFEFF代码,说明\r\n0001,"a,b ""x""\ny"\r\n0002,ok\r\n';
  const table = parse(csv);
  assert.equal(table.sep, ',');
  assert.deepEqual(table.headers, ['代码', '说明']);
  assert.deepEqual(table.rows.map(r => r.line), [2, 4]);
  assert.deepEqual(table.rows[0].values, ['0001', 'a,b "x"\ny']);
  assert.deepEqual(table.rows[1].values, ['0002', 'ok']);
});

test('automatic delimiter detection ignores punctuation in quoted headers', () => {
  for (const sep of [';', '\t', ',']) {
    const csv = ['id', '"x,y,z;v;w"', 'n'].join(sep) + '\n' +
      ['001', '"a,b;c"', ''].join(sep);
    const table = parse(csv, 'auto');
    assert.equal(table.sep, sep);
    assert.deepEqual(table.headers, ['id', 'x,y,z;v;w', 'n']);
    assert.deepEqual(table.rows[0].values, ['001', 'a,b;c', '']);
    assert.deepEqual(parse(csv, sep), table);
  }
});

test('duplicate and empty headers are rejected', () => {
  for (const csv of ['id,id\n1,2', 'id,,v\n1,2,3', 'id,""\n1,2']) {
    assert.throws(() => parse(csv, ','), csv);
  }
});

test('ragged rows and unterminated quoted fields are rejected', () => {
  for (const csv of ['a,b\n1', 'a,b\n1,2,3', 'a,b\n1,"unfinished\n2,text']) {
    assert.throws(() => parse(csv, ','), csv);
  }
});

test('row order and column order do not affect matching', () => {
  const result = diff('id,label,n\n1,A,4\n2,B,6', 'n,id,label\n6,2,B\n4,1,A');
  assert.deepEqual(totals(result), { same: 2, changed: 0, inserted: 0, deleted: 0, issues: 0 });
  assert.deepEqual(result.events, []);
});

test('schema changes are distinct from changes in shared fields', () => {
  const result = diff('id,old,n\n1,X,4', 'n,id,new\n4,1,Y');
  assert.deepEqual(result.added, ['new']);
  assert.deepEqual(result.removed, ['old']);
  assert.equal(result.same, 1);
  assert.equal(result.changed, 0);
});

test('composite keys preserve literal separators and leading zeros', () => {
  const result = diff(
    'id,sub,n\nA|B,C,1\nA,B|C,2\n01,Z,3\n1,Z,4',
    'sub,n,id\nZ,4,1\nB|C,8,A\nC,1,A|B\nZ,3,01',
    { keys: ['id', 'sub'] }
  );
  assert.deepEqual(totals(result), { same: 3, changed: 1, inserted: 0, deleted: 0, issues: 0 });
  assert.deepEqual(result.events.map(e => [e.field, e.before, e.after, e.left, e.right]),
    [['n', '2', '8', 3, 3]]);
});

test('one changed key can yield several field events with exact source lines', () => {
  const result = diff('id,a,b\nX,"one\ntwo",3\nY,p,9', 'a,b,id\nq,10,Y\n"one\ntwo",3,X');
  assert.equal(result.changed, 1);
  assert.equal(result.same, 1);
  assert.equal(result.events.length, 2);
  assert.deepEqual(result.events.map(e => e.field).sort(), ['a', 'b']);
  for (const event of result.events) {
    assert.equal(event.kind, 'change');
    assert.equal(event.left, 4);
    assert.equal(event.right, 2);
  }
});

test('added and removed records have one summary and one source side each', () => {
  const result = diff('id,name\nA,Alpha\nB,Beta', 'id,name\nB,Beta\nC,Gamma');
  assert.deepEqual(totals(result), { same: 1, changed: 0, inserted: 1, deleted: 1, issues: 0 });
  assert.equal(result.events.length, 2);
  const ins = result.events.find(e => e.kind === 'insert');
  const del = result.events.find(e => e.kind === 'delete');
  assert.deepEqual([ins.left, ins.right], [null, 3]);
  assert.deepEqual([del.left, del.right], [2, null]);
  assert.match(ins.after, /Gamma/);
  assert.match(del.before, /Alpha/);
});

test('duplicate keys on either side are quarantined without phantom additions or losses', () => {
  const many = 'id,n\nD,1\nD,2\nU,9';
  const one = 'id,n\nU,9\nD,1';
  for (const [left, right, side] of [[many, one, 'left'], [one, many, 'right']]) {
    const result = diff(left, right);
    // Both duplicates and their otherwise unique counterpart require review.
    assert.deepEqual(totals(result), { same: 1, changed: 0, inserted: 0, deleted: 0, issues: 3 });
    assert.ok(result.events.every(e => e.kind === 'issue'));
    const lines = which => result.events.map(e => e[which]).filter(n => n !== null).sort();
    assert.deepEqual(lines(side), [2, 3]);
    assert.deepEqual(lines(side === 'left' ? 'right' : 'left'), [3]);
  }
});

test('incomplete composite keys are reported separately even if both files agree', () => {
  const csv = 'id,sub,n\nA,,3\nB,C,4';
  const result = diff(csv, csv, { keys: ['id', 'sub'] });
  assert.deepEqual(totals(result), { same: 1, changed: 0, inserted: 0, deleted: 0, issues: 2 });
  assert.ok(result.events.every(e => e.kind === 'issue'));
});

test('decimal equivalence is opt-in and does not extend to unselected columns', () => {
  const left = 'id,x,y\nA,1.000,007';
  const right = 'id,x,y\nA,1,7';
  assert.equal(diff(left, right).events.length, 2);
  const result = diff(left, right, { numeric: ['x'] });
  assert.deepEqual(result.events.map(e => e.field), ['y']);
});

test('decimal comparison does not round large integers or long fractions', () => {
  const result = diff(
    'id,n\n1,9007199254740992\n2,0.12345678901234567891\n3,-002.1000',
    'id,n\n1,9007199254740993\n2,0.12345678901234567892\n3,-2.1',
    { numeric: ['n'] }
  );
  assert.equal(result.same, 1);
  assert.equal(result.changed, 2);
  assert.deepEqual(result.events.map(e => e.before).sort(), ['0.12345678901234567891', '9007199254740992']);
});

test('empty, percent and exponent strings are not coerced to decimal numbers', () => {
  const result = diff('id,n\n1,\n2,10%\n3,1e2', 'id,n\n1,0\n2,0.1\n3,100', { numeric: ['n'] });
  assert.equal(result.changed, 3);
  assert.equal(result.events.length, 3);
});

test('date coverage uses distinct nonempty dates rather than individual record losses', () => {
  const result = diff(
    'id,date\nA,2026-01-01\nB,2026-01-01\nC,2026-01-02\nD,2026-01-02',
    'id,date\nC,2026-01-02\nE,2026-01-03\nF,2026-01-03',
    { date: 'date' }
  );
  assert.deepEqual(result.missingDates, ['2026-01-01']);
  assert.deepEqual(result.newDates, ['2026-01-03']);
  assert.deepEqual(totals(result), { same: 1, changed: 0, inserted: 2, deleted: 3, issues: 0 });
});

test('blank dates on otherwise valid records are issues outside the date sets', () => {
  const result = diff('id,date\nA,\nB,2026-01-02', 'id,date\nB,2026-01-02', { date: 'date' });
  assert.deepEqual(result.missingDates, []);
  assert.deepEqual(result.newDates, []);
  assert.deepEqual(totals(result), { same: 1, changed: 0, inserted: 0, deleted: 0, issues: 1 });
  assert.equal(result.events[0].left, 2);
});

test('export has a BOM, valid CSV quoting and readable source line references', () => {
  const csv = exportCsv([{ kind: 'change', key: 'A', field: '标题', before: 'x,"y"', after: '新值', left: 17, right: 42 }]);
  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.match(csv, /"x,""y"""/);
  const table = parse(csv, ',');
  assert.ok([6, 7].includes(table.headers.length));
  assert.equal(table.rows.length, 1);
  const values = table.rows[0].values;
  assert.ok(values.includes('x,"y"'));
  assert.ok(values.includes('新值'));
  for (const line of ['17', '42']) assert.ok(values.some(cell => cell.includes(line)));
});

test('spreadsheet formulas in exported keys, headers and values are escaped', () => {
  const csv = exportCsv([{ kind: 'change', key: '=1+2', field: '@risk', before: '+SUM(A1)', after: '-SUM(B1)', left: 2, right: 2 }]);
  const values = parse(csv, ',').rows[0].values;
  for (const token of ['=1+2', '@risk', '+SUM(A1)', '-SUM(B1)']) {
    const cell = values.find(value => value.includes(token));
    assert.ok(cell, 'missing text: ' + token);
    assert.doesNotMatch(cell, /^\s*[=+@-]/);
  }
});

test('a very wide row is rejected rather than silently split', () => {
  const api = require('./core.js');
  const boundary = Array.from({length:500}, (_,i) => 'col'+i).join(',');
  assert.equal(api.parse(boundary).headers.length,500);
  assert.throws(() => api.parse(boundary + ',extra'), /500/);
});
test('the row limit is checked while parsing', () => {
  const api = require('./core.js');
  assert.throws(() => api.parse('id\n'+'a\n'.repeat(100001)), /10 万/);
});

test('spreadsheet tabs take priority over commas in column titles and amounts', () => {
  const t = parse('编号\t金额(元,含税)\n0001\t1,000.00\n');
  assert.equal(t.sep, '\t');
  assert.deepEqual(t.headers, ['编号', '金额(元,含税)']);
  assert.deepEqual(t.rows[0].values, ['0001', '1,000.00']);
});

test('spreadsheet selections keep the final empty cell and literal spaces', () => {
  const t = parse('编号\t说明\t备注\r\n001\t"两行\n内容"\t\r\n002\t 前后 \t');
  assert.deepEqual(t.rows.map(r => r.values), [['001', '两行\n内容', ''], ['002', ' 前后 ', '']]);
});

test('a tab inside a quoted CSV column name does not change the delimiter', () => {
  assert.equal(parse('id,"name\talias"\n1,x').sep, ',');
  assert.deepEqual(parse('id,name\talias\n1,x', ',').headers, ['id','name\talias']);
});
