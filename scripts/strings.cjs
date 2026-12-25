// Lists every Russian text of the interface: the dictionary src/i18n/words.json must know all of them.
const fs = require('node:fs'), path = require('node:path'), ts = require('typescript');
const root = path.resolve(__dirname, '..'), cyr = /[А-Яа-яЁё]/;
function files(dir) { return fs.readdirSync(dir, { withFileTypes: true }).flatMap(f => f.name.startsWith('__') || f.name === 'i18n' ? [] : f.isDirectory() ? files(path.join(dir, f.name)) : /\.tsx?$/.test(f.name) && !f.name.includes('generated') ? [path.join(dir, f.name)] : []); }
function collect() {
  const texts = new Map(), plurals = new Map();
  const add = (t, where) => { const k = t.replace(/\s+/g, ' ').trim(); if (cyr.test(k) && !texts.has(k)) texts.set(k, where); };
  for (const file of [...files(path.join(root, 'src')), path.join(root, 'modules/retro-export/index.ts')]) {
    const src = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS), name = path.relative(root, file);
    const skipped = n => ts.isLiteralTypeNode(n.parent) || ts.isImportDeclaration(n.parent) || ts.isPropertyAssignment(n.parent) && n.parent.name === n
      || ts.isBinaryExpression(n.parent) && ['===', '!=='].includes(n.parent.operatorToken.getText()) || ts.isCallExpression(n.parent) && ['replace', 'test', 'startsWith'].includes(n.parent.expression.name?.text);
    (function walk(n) {
      if (ts.isCallExpression(n) && n.expression.getText() === 'plural') { const a = n.arguments.slice(1).map(x => x.text); plurals.set(a[0], a); n.arguments.slice(0, 1).forEach(walk); return; }
      if (ts.isJsxElement(n)) {
        // Neighbouring words and values are one phrase; elements inside break it.
        const kids = n.children.filter(c => !(ts.isJsxText(c) && !c.text.trim() && c.text.includes('\n')));
        const flat = kids.length > 1 && kids.every(c => ts.isJsxText(c) || ts.isJsxExpression(c)) && kids.some(c => ts.isJsxText(c) && cyr.test(c.text));
        if (flat) { add(kids.map(c => ts.isJsxText(c) ? c.text : '{}').join(''), name); kids.forEach(c => { if (!ts.isJsxText(c)) walk(c); }); walk(n.openingElement); return; }
      }
      if (ts.isJsxText(n)) add(n.text, name);
      else if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && !skipped(n)) add(n.text, name);
      else if (ts.isTemplateExpression(n)) { add(n.head.text + n.templateSpans.map(x => '{}' + x.literal.text).join(''), name); }
      ts.forEachChild(n, walk);
    })(src);
  }
  const kotlin = path.join(root, 'modules/retro-export/android/src/main/java/expo/modules/retroexport');
  for (const f of ['AppInstaller.kt', 'PlaceFinder.kt', 'MediaFiles.kt', 'DuoCamera.kt', 'VideoExporter.kt']) for (const m of fs.readFileSync(path.join(kotlin, f), 'utf8').replace(/.*Кодек изменил разрешение.*/g, '').matchAll(/"((?:[^"\\\n]|\\.)*[А-Яа-яЁё](?:[^"\\\n]|\\.)*)"/g)) add(m[1].replace(/\$\{[^}]*\}|\$\w+/g, '{}'), f);
  // Errors of the iPhone part are shown by the same Alert.
  const swift = path.join(root, 'modules/retro-export/ios');
  for (const f of fs.readdirSync(swift).filter(f => f.endsWith('.swift') && f !== 'FilmShaderSource.swift')) for (const m of fs.readFileSync(path.join(swift, f), 'utf8').matchAll(/"((?:[^"\\\n]|\\.)*[А-Яа-яЁё](?:[^"\\\n]|\\.)*)"/g)) add(m[1].replace(/\\\([^)]*\)/g, '{}'), f);
  return { texts, plurals };
}
module.exports = { collect };
if (require.main === module) {
  const { texts, plurals } = collect(), words = JSON.parse(fs.readFileSync(path.join(root, 'src/i18n/words.json'), 'utf8'));
  const missing = [...texts].filter(([k]) => words.texts[k]?.length !== 3), lost = [...plurals.keys()].filter(k => !words.plurals[k]);
  if (process.argv.includes('--list')) for (const [k, f] of missing) console.log(`${path.basename(f)}\t${k}`);
  console.log(`${texts.size} texts, ${missing.length} without translation; ${plurals.size} plurals, missing: ${lost.join(', ')}`);
  process.exitCode = missing.length + lost.length ? 1 : 0;
}
