// Every camera with its film settings as JSON, for the Swift tests. usage: node tools/ios/cameras.cjs > cameras.json
const fs = require('fs'), path = require('path'), ts = require('typescript'), root = path.resolve(__dirname, '../..');
const m = {}; new Function('exports', 'require', ts.transpile(fs.readFileSync(path.join(root, 'src/cameras/catalog.ts'), 'utf8'), { module: 1, target: 7 }))(m, () => ({}));
const { parameters } = require(path.join(root, 'scripts/generate-shaders.cjs'));
const photo = { 'Кино': 'cat', 'Плёнка': 'cup', 'Кассета и цифра': 'raccoon', 'Старые телефоны': 'raccoon', 'Необычные': 'raccoon' };
console.log(JSON.stringify(m.cameras.map(c => ({ id: c.id, photo: photo[c.group] ?? 'cat', uniforms: Object.fromEntries(parameters.map(p => ['u' + p[0][0].toUpperCase() + p[0].slice(1), c.filterConfig[p[0]] ?? p[1]])) }))));
