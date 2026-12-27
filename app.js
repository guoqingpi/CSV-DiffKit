'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const el = (tag, text, cls) => {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  const on = (id, fn) => { $(id).onclick = fn; };
  const book = [null, null];
  const slots = [];
  const names = {all:'全部', change:'变更', insert:'新增', delete:'删除', issue:'待查'};
  const pageSize = 40;
  const maxBytes = 10 * 1024 * 1024;
  let demo = false, carry = null, editing = null;
  const clip = $('clip'), dialog = $('pasteDialog');
  $('clipSep').options[1].value = '\t';
  let result, filter, matches = [], page = 0;
  function error(message = '') {
    $('error').textContent = message;
    $('error').hidden = !message;
  }
  function invalidate() {
    result = null;
    matches = [];
    $('rows').replaceChildren();
    $('cards').replaceChildren();
    $('count').textContent = '';
    $('results').hidden = true;
    $('search').value = '';
    $('warnings').textContent = '';
    $('label').textContent = '';
    error();
  }
  function decode(bytes, encoding) {
    if (encoding !== 'auto') return new TextDecoder(encoding, {fatal:true}).decode(bytes);
    try { return decode(bytes, 'utf-8'); } catch { return decode(bytes, 'gb18030'); }
  }
  function renderSlot(i) {
    const s = slots[i];
    const input = s.source;
    book[i] = null;
    s.err = '';
    s.enc.disabled = !!input?.paste;
    s.title.textContent = input ? input.name : '拖入文件或粘贴表格';
    s.caption.textContent = i ? '需要核对的新版数据' : '作为基准的原始数据';
    if (input) {
      try {
        const text = decode(input.bytes, s.enc.value);
        const table = DiffKit.parse(text, s.sep.value);
        book[i] = table;
        s.caption.textContent = table.rows.length.toLocaleString() + ' 行 · ' + table.headers.length + ' 列';
      } catch(e) {
        s.caption.textContent = '未能读取，请核对格式';
        s.err = (i ? '新版' : '原版') + '文件读取失败，请检查编码和分隔符。' + e.message;
      }
    }
    config();
  }
  async function chooseFile(s, file) {
    if (!file) return;
    if (demo) reset(false);
    const ticket = ++s.ticket;
    if (s.source?.paste) s.enc.value = s.sep.value = 'auto';
    s.source = null;
    renderSlot(s.i);
    if (file.size > maxBytes || /\.xlsx?$|\.xlsm$|\.ods$/i.test(file.name)) {
      s.err = '请粘贴带表头的表格，或选择 10 MiB 以内的 CSV 或 TSV 文本文件。';
      return config();
    }
    try {
      s.title.textContent = '正在读取…';
      const bytes = await file.arrayBuffer();
      if (ticket !== s.ticket) return;
      s.source = {name: file.name, bytes};
      renderSlot(s.i);
    } catch(e) {
      if (ticket === s.ticket) {
        s.title.textContent = '拖入文件或粘贴表格';
        s.err = '无法读取本地文件，请重新选择。';
        config();
      }
    }
  }
  function pasteInfo() {
    $('clipError').textContent = '';
    $('clipError').hidden = true;
    $('usePaste').disabled = !clip.value;
    $('sizeInfo').textContent = clip.value ? clip.value.length.toLocaleString() + ' 个字符' : '';
  }
  function openPaste(s) {
    editing = s;
    $('pasteHeading').textContent = '粘贴' + (s.i ? '新版' : '原版') + '表格';
    clip.value = '';
    $('clipSep').value = 'auto';
    pasteInfo();
    dialog.showModal();
    clip.focus();
  }
  function clearPaste() {
    clip.value = '';
    editing = null;
    pasteInfo();
  }
  function closePaste() {
    dialog.close();
    clearPaste();
  }
  function submitPaste() {
    if (!editing || !clip.value) return;
    const target = editing;
    const sep = $('clipSep').value;
    let bytes;
    // Prepare locally before replacing a known-good table, even in demo mode.
    try {
      if (clip.value.length > maxBytes ||
          (bytes = new TextEncoder().encode(clip.value)).byteLength > maxBytes)
        throw new Error('粘贴文本超过 10 MiB，请分批处理。');
      const t = DiffKit.parse(clip.value, sep);
      if (!t.rows.length) throw new Error('只读到表头。请至少再复制一行数据。');
    } catch (e) {
      $('clipError').textContent = e.message.slice(0, 260);
      $('clipError').hidden = false;
      return;
    }
    closePaste();
    if (demo) reset(false);
    target.ticket++;
    target.enc.value = 'utf-8';
    target.sep.value = sep;
    target.source = {name: '粘贴的表格', bytes, paste:true};
    renderSlot(target.i);
  }
  clip.oninput = pasteInfo;
  clip.onkeydown = e => {
    if (!e.isComposing && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      submitPaste();
    }
  };
  dialog.oncancel = clearPaste;
  on('usePaste', submitPaste);
  on('cancelPaste', closePaste);

  function makeSlot(i) {
    const node = el('div', null, 'file');
    const label = i ? '新版' : '原版';
    node.innerHTML = '<div class="row"><strong><span class="letter"></span><span></span></strong><div class="actions"><button>选择文件</button><button class="paste">粘贴表格</button></div><input type="file" accept=".csv,.tsv,.txt" hidden></div>' +
      '<p class="filename"></p><div class="light" role="status"></div><div class="row controls">' +
      '<label>编码 <select><option value="auto">自动</option><option value="utf-8">UTF-8</option><option value="gb18030">GB18030 / GBK</option><option value="utf-16le">UTF-16 LE</option></select></label>' +
      '<label>分隔符 <select><option value="auto">自动</option><option value=",">逗号</option><option value="tab">制表符</option><option value=";">分号</option></select></label></div>';
    const [enc,sep] = node.querySelectorAll('select');
    sep.options[2].value = '\t';
    const pick = node.querySelector('input');
    const btn = node.querySelector('button');
    const s = {i, ticket:0, enc, sep, pick, source:null, err:'', title:node.querySelector('.filename'), caption:node.querySelector('.light')};
    node.querySelector('.letter').textContent = i ? 'B' : 'A';
    node.querySelector('strong span:last-child').textContent = label;
    btn.setAttribute('aria-label','选择'+label+'文件');
    btn.onclick = () => pick.click();
    const paste = node.querySelector('.paste');
    paste.setAttribute('aria-label', '粘贴'+label+'表格');
    paste.onclick = () => openPaste(s);
    pick.onchange = () => { chooseFile(s, pick.files[0]); pick.value = ''; };
    enc.onchange = sep.onchange = () => renderSlot(i);
    node.ondragover = e => {e.preventDefault(); node.classList.add('over');};
    node.ondragleave = () => node.classList.remove('over');
    node.ondrop = e => { e.preventDefault(); node.classList.remove('over'); chooseFile(s,e.dataTransfer.files[0]); };
    slots.push(s);
    $('files').append(node);
  }
  function checked(id) {
    return Array.from($(id).querySelectorAll('input:checked')).map(n => n.value);
  }
  function tick(group, title, selected) {
    const l = el('label',null,'option');
    const c = el('input');
    c.type = 'checkbox';
    c.value = title;
    c.checked = selected;
    c.onchange = () => {invalidate(); if (group === 'keys') sync();};
    l.append(c,document.createTextNode(title));
    $(group).append(l);
  }
  function sync() {
    const keys = checked('keys');
    $('run').disabled = !keys.length;
    $('keyNote').hidden = !keys.length || keys.length !== $('keys').childElementCount;
    for (const c of $('numeric').querySelectorAll('input')) {
      c.disabled = keys.includes(c.value);
      if (c.disabled) c.checked = false;
    }
  }
  function config(sample = false) {
    invalidate();
    $('config').hidden = true;
    $('date').replaceChildren(new Option('不检查', ''));
    $('keys').replaceChildren();
    $('numeric').replaceChildren();
    error(slots.map(s => s.err).filter(Boolean).join(' '));
    $('carry').hidden = !carry;
    $('carry').textContent = carry ? '上一次的新版已移至原版，请在 B 栏提供下一版表格。' : '';
    if (!book.every(Boolean)) return;
    const common = book[0].headers.filter(h => book[1].headers.includes(h));
    const reuse = carry && common.length === carry.common.length && common.every(h => carry.common.includes(h));
    if (carry) {
      $('carry').textContent = reuse ? '共有列未变，已沿用上次的匹配列、日期和数值设置。请核实后再开始。' :
        '两表共有列已变化，已清除上次的核对设置。请重新选择。';
    }
    if (!common.length) {
      carry = null;
      return error('表头没有同名列，请核对两边的编码、分隔符和列名。');
    }
    for (const h of common) {
      tick('keys',h,reuse ? carry.keys.includes(h) : sample && ['日期','代码'].includes(h));
      tick('numeric',h,reuse ? carry.numeric.includes(h) : sample && ['数量','金额'].includes(h));
      $('date').append(new Option(h,h));
    }
    if (sample) $('date').value = '日期';
    if (reuse) $('date').value = carry.date;
    carry = null;
    sync();
    $('config').hidden = false;
  }
  function run() {
    invalidate();
    const keys = checked('keys');
    try {
      result = DiffKit.compare(...book, {keys,numeric:checked('numeric'),date:$('date').value});
    } catch(e) {return error(e.message);}
    const r = result;
    $('label').textContent = '匹配列 · ' + keys.join(' + ');
    $('cards').replaceChildren();
    for (const [name,n,cls] of [['字段有变化',r.changed,'key'],['新增记录',r.inserted,''],['删除记录',r.deleted,''],['相同记录',r.same,''],['待查行数',r.issues,'warn']]) {
      const card = el('div',null,'card '+cls);
      card.append(el('b',n.toLocaleString()),el('span',name));
      $('cards').append(card);
    }
    const info = [];
    for (const [t,list] of [['新版缺少的日期',r.missingDates],['新版新增的日期',r.newDates],['新版缺少的列',r.removed],['新版新增的列',r.added]]) {
      if (list.length) info.push(t+'（'+list.length+'）　'+list.join('、'));
    }
    if (r.issues) info.push('有 '+r.issues+' 行未计入增删和变更，请先查看“待查”明细。');
    if (r.removed.length || r.added.length) info.push('仅按两边共有字段统计相同和变更的记录。');
    $('warnings').textContent = info.join('\n');
    $('warnings').hidden = !info.length;
    $('filters').replaceChildren();
    for (const [id,label] of Object.entries(names)) {
      const b = el('button',label);
      b.dataset.id = id;
      b.onclick = () => {filter = id; apply();};
      $('filters').append(b);
    }
    $('results').hidden = false;
    $('nextRound').hidden = demo;
    filter = 'all';
    apply();
  }
  function apply() {
    if (!result) return;
    const q = $('search').value.toLowerCase().trim();
    for (const b of $('filters').children) b.setAttribute('aria-pressed',String(b.dataset.id === filter));
    matches = result.events.filter(e => (filter === 'all'||e.kind === filter) &&
      (!q || [e.key,e.field,e.before,e.after,e.left,e.right].some(v=>String(v??'').toLowerCase().includes(q))));
    page = 0;
    render();
  }
  function render() {
    $('rows').replaceChildren();
    const start = page*pageSize;
    for (const e of matches.slice(start,start+pageSize)) {
      const tr = el('tr');
      const type = el('td');
      type.append(el('span',names[e.kind],'pill '+e.kind));
      tr.append(type);
      for (const v of [e.key,e.field,e.before,e.after,e.left,e.right]) {
        tr.append(el('td',v === '' && e.kind === 'change' ? '〈空值〉' : (v ?? '—')));
      }
      $('rows').append(tr);
    }
    $('empty').hidden = matches.length > 0;
    $('empty').textContent = result.events.length ? '当前筛选没有匹配明细' : '没有记录差异，请同时查看上方列和日期提示。';
    $('save').disabled = matches.length === 0;
    $('prev').disabled = page === 0;
    $('next').disabled = start+pageSize >= matches.length;
    $('count').textContent = (matches.length ? (start+1)+'–'+Math.min(start+pageSize,matches.length)+' / ' : '')+matches.length+' 条明细';
  }
  function nextRound() {
    if (!result || demo) return;
    const [a, b] = slots;
    carry = {
      common: book[0].headers.filter(h => book[1].headers.includes(h)),
      keys: checked('keys'), numeric: checked('numeric'), date: $('date').value
    };
    for (const s of slots) { s.ticket++; s.pick.value = ''; }
    a.source = b.source;
    a.enc.value = b.enc.value;
    a.sep.value = b.sep.value;
    b.source = null;
    b.enc.value = b.sep.value = 'auto';
    renderSlot(1);
    renderSlot(0);
    b.pick.parentElement.querySelector('.paste').focus();
  }
  function reset(sample) {
    demo = sample;
    $('shareNote').hidden = true;
    carry = null;
    $('demoNote').hidden = !demo;
    $('sample').textContent = demo ? '重置示例' : '试用示例';
    if (dialog.open) closePaste();
    $('config').querySelector('details').open = false;
    for (const s of slots) {
      s.ticket++;
      s.enc.value = s.sep.value = 'auto';
      s.pick.value = '';
      s.source = sample ? {name:['示例 · 原版.csv','示例 · 新版.csv'][s.i],bytes:new TextEncoder().encode(SAMPLES[s.i])} : null;
      renderSlot(s.i);
    }
    if (sample) {config(true);run();}
  }
  $('search').oninput = apply;
  $('date').onchange = invalidate;
  on('run',run);
  on('sample',()=>reset(true));
  on('clear',()=>reset(false));
  on('own',()=>{reset(false);slots[0].pick.parentElement.querySelector('.paste').focus();});
  on('nextRound',nextRound);
  on('share',async () => {
    // A constant URL prevents sharing local rows, filters or private URL parameters.
    const url = 'https://guoqingpi.github.io/CSV-DiffKit/#demo';
    const note = $('shareNote');
    try {
      await navigator.clipboard.writeText(url);
      note.textContent = '已复制公开示例链接，仅含虚构库存示例。';
    } catch {
      note.textContent = '请手动复制公开示例链接 ' + url;
    }
    note.hidden = false;
  });
  on('prev',()=>{page--;render();});
  on('next',()=>{page++;render();});
  on('save',()=>{
    const blob = new Blob([DiffKit.exportCsv(matches)], {type:'text/csv;charset=utf-8'});
    const a = el('a');
    a.href = URL.createObjectURL(blob);
    a.download = '核对明细-'+filter+'.csv';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  });
  makeSlot(0); makeSlot(1); reset(location.hash === '#demo');
})();
