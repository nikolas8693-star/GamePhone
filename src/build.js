// Costruisce il sito in docs/ a partire dai sorgenti in src/
// Uso: npm install && npm run build
const fs = require('fs');
const path = require('path');
const ts = require('typescript');
const S = p => path.join(__dirname, p);
const D = p => path.join(__dirname, '..', 'docs', p);
const es5 = src => ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES5, module: ts.ModuleKind.None } }).outputText;
let html = fs.readFileSync(S('app.html'), 'utf8');
const core = es5(fs.readFileSync(S('core.js'), 'utf8'));
const rom = fs.readFileSync(S('demo.gb'));
let end = rom.length; while (end > 0x150 && rom[end - 1] === 0xFF) end--;
const b64 = rom.slice(0, end).toString('base64');
const i1 = html.indexOf('<script>\n(function () {');
const j1 = html.indexOf('</script>', i1);
const app = es5(html.slice(i1 + 9, j1).replace('__DEMO_B64__', b64));
html = html.slice(0, i1 + 9) + app + html.slice(j1);
html = html.replace('<script>\n/*CORE*/\n</script>', '<script>\n' + fs.readFileSync(S('polyfills.js'), 'utf8') + '\n</script>\n<script>\n' + core + '\n</script>');
fs.writeFileSync(D('index.html'), html);
fs.copyFileSync(S('vendor/gba-core.js'), D('gba-core.js'));
// versione per la cache offline: cambia quando cambia il sito
const crypto = require('crypto');
const h = crypto.createHash('sha1');
['index.html', 'gba-core.js', 'manifest.webmanifest', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png'].forEach(f => h.update(fs.readFileSync(D(f))));
const ver = h.digest('hex').slice(0, 10);
fs.writeFileSync(D('sw.js'), fs.readFileSync(S('sw.template.js'), 'utf8').replace(/__VERSION__/g, ver));
fs.writeFileSync(D('gamephone.appcache'), fs.readFileSync(S('appcache.template'), 'utf8').replace(/__VERSION__/g, ver));
console.log('Versione offline: ' + ver);
console.log('Fatto: docs/index.html (' + html.length + ' byte)');
