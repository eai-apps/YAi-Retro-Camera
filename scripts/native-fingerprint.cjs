// Over-the-air updates may only reach APKs with the same native code. This check fails
// when native code changed but "runtimeVersion" in app.json was not raised.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = path.resolve(__dirname, '..'), store = path.join(root, 'native-fingerprint.json');
const app = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8')).expo, pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const files = [];
const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : 1).forEach(e => {
  const f = path.join(dir, e.name);
  if (e.isDirectory()) { if (!['build', 'androidTest', '__tests__'].includes(e.name)) walk(f); } else if (/\.(kt|java|swift|podspec|gradle|xml)$/.test(e.name)) files.push(f);
});
walk(path.join(root, 'modules'));
files.push(...['scripts/patch-vision-camera.cjs', 'scripts/ManualControls.kt', 'scripts/patch-native-libraries.cjs', 'plugins/withStageZeroAndroid.js'].map(f => path.join(root, f)));
const { version, runtimeVersion, ...native } = app;
const hash = crypto.createHash('sha256').update(JSON.stringify([native, pkg.dependencies]));
// The shader copies are fallbacks: the app always sends its own text.
for (const f of files) if (!f.includes('FilmShaderSource')) hash.update(path.relative(root, f).replace(/\\/g, '/')).update(fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n'));
const now = { runtimeVersion, native: hash.digest('hex') };
if (process.argv.includes('--check')) {
  const old = JSON.parse(fs.readFileSync(store, 'utf8'));
  if (old.native !== now.native && old.runtimeVersion === runtimeVersion) throw Error(`Нативная часть изменилась: увеличь runtimeVersion (${runtimeVersion}) в app.json и запусти node scripts/native-fingerprint.cjs`);
  if (old.native !== now.native || old.runtimeVersion !== runtimeVersion) throw Error('Запусти node scripts/native-fingerprint.cjs и сохрани native-fingerprint.json');
  console.log('Native generation', runtimeVersion, 'is unchanged.');
} else fs.writeFileSync(store, JSON.stringify(now, null, 2) + '\n');
