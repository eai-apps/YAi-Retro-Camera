// Every camera with its film settings as JSON, for the Swift tests. usage: node tools/ios/cameras.cjs > cameras.json
const fs = require('fs'), path = require('path'), ts = require('typescript'), root = path.resolve(__dirname, '../..');
const m = {}; new Function('exports', 'require', ts.transpile(fs.readFileSync(path.join(root, 'src/cameras/catalog.ts'), 'utf8'), { module: 1, target: 7 }))(m, () => ({}));
const { parameters } = require(path.join(root, 'scripts/generate-shaders.cjs'));
// The same photos as in scripts/make-looks.py: its lists are read, not repeated.
const py = fs.readFileSync(path.join(root, 'scripts/make-looks.py'), 'utf8'), list = name => JSON.parse(py.match(new RegExp(`^${name} = (\\{.*\\})$`, 'm'))[1].replace(/'/g, '"')), photo = list('PHOTO'), own = list('OWN');
console.log(JSON.stringify(m.cameras.map(c => ({ id: c.id, photo: own[c.id] ?? photo[c.group], uniforms: Object.fromEntries(parameters.map(p => ['u' + p[0][0].toUpperCase() + p[0].slice(1), c.filterConfig[p[0]] ?? p[1]])) }))));
