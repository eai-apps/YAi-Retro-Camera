// dist/ (expo export) -> static update files for the "ota" branch.
// usage: node scripts/make-ota.cjs <dist> <ota checkout>
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const [dist, out] = process.argv.slice(2).map(p => path.resolve(p));
const root = path.resolve(__dirname, '..'), app = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8')).expo, release = JSON.parse(fs.readFileSync(path.join(root, 'src/release.json'), 'utf8'));
const BASE = 'https://raw.githubusercontent.com/eai-apps/YAi-Retro-Camera/ota', types = { png: 'image/png', webp: 'image/webp', ttf: 'font/ttf', wav: 'audio/wav', jpg: 'image/jpeg' };
const meta = JSON.parse(fs.readFileSync(path.join(dist, 'metadata.json'), 'utf8'));
fs.mkdirSync(path.join(out, 'files'), { recursive: true });
const put = (file, extension, launch) => {
  const data = fs.readFileSync(path.join(dist, file)), sha = crypto.createHash('sha256').update(data).digest();
  const name = `${sha.toString('hex')}.${extension}`;
  fs.writeFileSync(path.join(out, 'files', name), data);
  return { hash: sha.toString('base64url'), key: launch ? sha.toString('hex').slice(0, 32) : path.basename(file), contentType: launch ? 'application/javascript' : types[extension] ?? 'application/octet-stream',
    ...(launch ? {} : { fileExtension: `.${extension}` }), url: `${BASE}/files/${name}` };
};
const createdAt = new Date().toISOString();
for (const platform of ['android', 'ios']) {
  const part = meta.fileMetadata[platform];
  if (!part) continue;
  const launchAsset = put(part.bundle, 'bundle', true), assets = part.assets.map(a => put(a.path, a.ext, false));
  const runtime = platform === 'ios' ? app.ios.runtimeVersion : app.runtimeVersion;
  const id = crypto.createHash('sha256').update(platform + createdAt + launchAsset.hash).digest('hex');
  const manifest = { id: [id.slice(0, 8), id.slice(8, 12), '4' + id.slice(13, 16), '8' + id.slice(17, 20), id.slice(20, 32)].join('-'), createdAt, runtimeVersion: runtime, launchAsset, assets, metadata: {}, extra: { version: release.version, notes: release.notes } };
  const folder = path.join(out, runtime);
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, `${platform}.json`), JSON.stringify(manifest));
  console.log(platform, release.version, manifest.id, assets.length, 'assets');
}
