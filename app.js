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
  let result, filter, matches = [], page = 0;
  function error(message = '') {
    $('error').textContent = message;
    $('error').hidden = !message;
  }
  function invalidate() {
    result = null;
    matches = [];
    $('rows').replaceChildren();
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
    s.title.textContent = input ? input.name : '选择文件或拖到这里';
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
    const ticket = ++s.ticket;
    s.source = null;
    renderSlot(s.i);
    if (file.size > 10*1024*1024 || /\.xlsx?$|\.xlsm$|\.ods$/i.test(file.name)) {
      s.err = '请选择 10 MB 以内的 CSV 或 TSV 文本文件。';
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
        s.title.textContent = '选择文件或拖到这里';
        s.err = '无法读取本地文件，请重新选择。';
        config();
      }
    }
  }
  function makeSlot(i) {
    const node = el('div', null, 'file');
    const label = i ? '新版' : '原版';
    node.innerHTML = '<div class="row"><strong><span class="letter"></span><span></span></strong><button>选择文件</button><input type="file" accept=".csv,.tsv,.txt" hidden></div>' +
      '<p class="filename"></p><div class="light"></div><div class="row">' +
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
    if (!book.every(Boolean)) return;
    const common = book[0].headers.filter(h => book[1].headers.includes(h));
    if (!common.length) return error('表头没有同名列，请核对两边的编码、分隔符和列名。');
    for (const h of common) {
      tick('keys',h,sample && ['日期','代码'].includes(h));
      tick('numeric',h,sample && ['数量','金额'].includes(h));
      $('date').append(new Option(h,h));
    }
    if (sample) $('date').value = '日期';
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
  function reset(sample) {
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
  makeSlot(0); makeSlot(1); reset(false);
})();
