'use strict';
const fs = require('node:fs');
const path = require('node:path');
const read = name => fs.readFileSync(path.join(__dirname,name),'utf8');
const samples = ['examples/before.csv','examples/after.csv'].map(read);
const insert = {CORE:read('core.js'), APP:read('app.js'), EXAMPLES:'const SAMPLES = ' + JSON.stringify(samples).replaceAll('<','\\u003c')+';'};
const html = read('template.html').replace(/\/\*(CORE|APP|EXAMPLES)\*\//g, (_,name) => insert[name]);
const notice = '<!--\n' + read('LICENSE').trim() + '\n-->';
fs.writeFileSync(path.join(__dirname,'index.html'),html.replace('</html>', notice+'\n</html>'));
