// Living light drawn by the program of the viewfinder and of photos (Skia), for the comparison with finished films (Metal). usage: node tools/ios/light.cjs <folder>
const fs = require('fs'), path = require('path'), ts = require('typescript'), root = path.resolve(__dirname, '../..'), out = process.argv[2];
const load = (file, need = () => ({})) => { const m = {}; new Function('exports', 'require', ts.transpile(fs.readFileSync(path.join(root, file), 'utf8'), { module: 1, target: 7 }))(m, need); return m; };
const { parameters } = require(path.join(root, 'scripts/generate-shaders.cjs')), { FILM_SKSL } = load('src/engine/shaders.generated.ts'), program = load('src/engine/program.ts'), { cameras } = load('src/cameras/catalog.ts');
const names = parameters.map(p => 'u' + p[0][0].toUpperCase() + p[0].slice(1)), W = 300, H = 375, list = [];
const add = (id, photo, time, config) => list.push({ id: `${id}-${String(time).replace('.', '_')}`, photo, time, uniforms: Object.fromEntries(parameters.map((p, i) => [names[i], config[p[0]] ?? p[1]])) });
for (const t of [0.5, 3, 5.5, 40]) add('sun', 'canal', t, { sun: 1 });
// The sun stands where the light is: a second photo, so that both finders are asked about another place.
for (const t of [1, 6]) add('sunset', 'dawn', t, { sun: 1 });
for (const t of [1, 6]) { add('hare', 'dawn', t, { hare: 1 }); add('leaves', 'canal', t, { leaves: 1 }); add('leak', 'canal', t, { leak: 1 }); }
for (const id of ['film-8', 'golden-77']) for (const t of [1, 5]) add(id, 'dawn', t, cameras.find(c => c.id === id).filterConfig);
// Old reels have a lighter viewfinder (lightLive): the values of the heavy effects must reach the live program as zero.
for (const c of cameras.filter(c => c.filterConfig.gate > 0)) {
  const light = program.lightLive(names, names.map((n, i) => c.filterConfig[parameters[i][0]] ?? parameters[i][1]));
  for (const n of ['uHalation', 'uBloom', 'uField', 'uStain']) if (light[names.indexOf(n)] !== 0) throw Error(`${c.id}: ${n} is still in the viewfinder`);
}
require('canvaskit-wasm/bin/canvaskit.js')({ locateFile: f => path.join(root, 'node_modules/canvaskit-wasm/bin', f) }).then(K => {
  fs.mkdirSync(out, { recursive: true });
  for (const c of list) {
    const image = K.MakeImageFromEncoded(fs.readFileSync(path.join(root, `assets/samples/${c.photo}.jpg`))), base = K.MakeSurface(W, H), made = K.MakeSurface(W, H), paint = new K.Paint();
    const k = Math.max(W / image.width(), H / image.height()), w = W / k, h = H / k;
    base.getCanvas().drawImageRectOptions(image, K.XYWHRect((image.width() - w) / 2, (image.height() - h) / 2, w, h), K.XYWHRect(0, 0, W, H), K.FilterMode.Linear, K.MipmapMode.None, paint);
    // The same program that the live picture gets: only effects in use are left in it.
    const values = names.map(n => c.uniforms[n]), off = program.unusedLive(names, values), effect = K.RuntimeEffect.Make(program.pruneShader(FILM_SKSL, names, off), e => { throw Error(e); });
    const still = base.makeImageSnapshot();
    paint.setShader(effect.makeShaderWithChildren([W, H, W, H, 0, 0, 1, 1, 0, 0, c.time, ...program.liveValues(values, off)], [still.makeShaderOptions(K.TileMode.Clamp, K.TileMode.Clamp, K.FilterMode.Linear, K.MipmapMode.None)]));
    made.getCanvas().drawRect(K.XYWHRect(0, 0, W, H), paint);
    fs.writeFileSync(path.join(out, c.id + '.png'), made.makeImageSnapshot().encodeToBytes());
  }
  fs.writeFileSync(path.join(out, 'light.json'), JSON.stringify(list));
  console.log(list.length, 'pictures of living light');
});
