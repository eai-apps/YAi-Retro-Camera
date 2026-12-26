// The strip of film in the first screen: a real ribbon in space with twelve frames, sprocket holes and edge print.
import { AmbientLight, BufferGeometry, CanvasTexture, CatmullRomCurve3, DirectionalLight, DoubleSide, Float32BufferAttribute, Group, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, PerspectiveCamera, RepeatWrapping, Scene, SRGBColorSpace, Vector3, WebGLRenderer } from 'three';
const STEPS = 420, FRAMES = 12, W = 4096, H = 330;
function filmTexture(image) {
  const c = document.createElement('canvas'), x = c.getContext('2d'), step = W / FRAMES;
  c.width = W; c.height = H;
  x.fillStyle = '#1d120d'; x.fillRect(0, 0, W, H);
  for (let i = 0; i < FRAMES; i++) x.drawImage(image, i * image.width / FRAMES, 0, image.width / FRAMES, image.height, i * step + 6, 41, step - 12, 248);
  x.font = '600 19px Onest, sans-serif'; x.fillStyle = '#ffb347';
  for (let i = 0; i < FRAMES; i++) { x.fillText(`${i + 1}`, i * step + 12, 323); if (i % 3 === 1) x.fillText('YAi RETRO 62', i * step + 60, 323); }
  x.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < FRAMES * 6; i++) for (const y of [9, 294]) { if (y > 200 && (i % 6 < 1 || i % 18 >= 6 && i % 18 < 10)) continue; x.beginPath(); x.roundRect(i * step / 6 + 16, y, 25, 22, 6); x.fill(); }
  const t = new CanvasTexture(c); t.wrapS = RepeatWrapping; t.colorSpace = SRGBColorSpace; t.minFilter = LinearMipmapLinearFilter; t.anisotropy = 8;
  return t;
}
/** A band between two offsets across the path. */
function band(path, from, to, unit) {
  const spots = path.getSpacedPoints(STEPS), length = path.getLength(), pos = [], uv = [], index = [], up = new Vector3(0, 1, 0), side = new Vector3(), dir = new Vector3(), face = new Vector3();
  for (let i = 0; i <= STEPS; i++) {
    const k = i / STEPS, p = spots[i];
    dir.copy(spots[Math.min(STEPS, i + 1)]).sub(spots[Math.max(0, i - 1)]).normalize();
    face.crossVectors(dir, up).normalize(); side.crossVectors(face, dir).normalize();
    side.applyAxisAngle(dir, Math.sin(k * Math.PI * 2.1 + .4) * .75);
    for (const o of [from, to]) pos.push(p.x + side.x * o, p.y + side.y * o, p.z + side.z * o);
    uv.push(k * length / unit, 0, k * length / unit, 1);
    if (i) { const a = i * 2; index.push(a - 2, a, a - 1, a - 1, a, a + 1); }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2)); g.setIndex(index); g.computeVertexNormals();
  return g;
}
export function reel(canvas, image, still) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true }), scene = new Scene(), eye = new PerspectiveCamera(38, 1, .1, 60), all = new Group();
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const path = new CatmullRomCurve3([[-22, -7.5, -13], [-13, -5.4, -8], [-6.5, -4.2, -3.5], [-.6, -3, .6], [4.3, -1.7, 1.6], [6.2, 1.2, -.6], [3.6, 3.2, -3], [.9, 1.6, -3.4], [2.2, -1, -2.2], [6.4, -1.2, -3.6], [10, 2.2, -5], [15, 5.5, -8]].map(p => new Vector3(...p)), false, 'catmullrom', .5);
  const width = 2.1, texture = filmTexture(image);
  const skin = new MeshStandardMaterial({ map: texture, alphaTest: .5, side: DoubleSide, roughness: .32, metalness: .05, emissive: 0xffffff, emissiveMap: texture, emissiveIntensity: .42 }), age = { sat: { value: 1 }, tint: { value: new Vector3(1, 1, 1) }, lamp: { value: -2 }, blink: { value: 1 } }, want = { sat: 1, tint: new Vector3(1, 1, 1) };
  // The pictures on the ribbon grow older or younger with the year, and the light of a projector runs along them.
  skin.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uSat: age.sat, uTint: age.tint, uLamp: age.lamp, uBlink: age.blink });
    s.vertexShader = 'varying float vAlong;\n' + s.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvAlong = uv.x;');
    s.fragmentShader = 'uniform float uSat, uLamp, uBlink; uniform vec3 uTint; varying float vAlong;\nvec3 older(vec3 c) { return mix(vec3(dot(c, vec3(.3, .59, .11))), c, uSat) * uTint; }\n' + s.fragmentShader
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = older(diffuseColor.rgb);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nfloat lamp = vAlong - uLamp; totalEmissiveRadiance = older(totalEmissiveRadiance) * uBlink * (1. + 1.1 * exp(-lamp * lamp * 90.));');
  };
  const film = new Mesh(band(path, -width / 2, width / 2, width * W / H), skin);
  all.add(film);
  [['#FFC22E', 1.18, 1.42], ['#F2452D', 1.42, 1.66], ['#67BDE8', 1.66, 1.9]].forEach(([color, a, b]) => all.add(new Mesh(band(path, a, b, 1), new MeshStandardMaterial({ color, side: DoubleSide, roughness: .55, emissive: color, emissiveIntensity: .35 }))));
  scene.add(all, new AmbientLight(0xffffff, 1.1));
  const sun = new DirectionalLight(0xfff0d8, 2.6); sun.position.set(-3, 6, 9); scene.add(sun);
  let seen = true, slide = 0, last = 0, px = 0, py = 0, gx = 0, gy = 0, wind = 0, push = 0, scrolled = scrollY;
  const fit = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight, tall = w / h < .9;
    renderer.setSize(w, h, false); eye.aspect = w / h; eye.position.set(0, 0, tall ? 17 : 12.5); eye.updateProjectionMatrix();
    all.position.set(tall ? -2.6 : .9, tall ? -2.6 : 0, 0); all.scale.setScalar(tall ? .92 : 1);
  };
  const paint = now => {
    const dt = Math.min(.05, (now - last) / 1000 || 0); last = now;
    wind += (Math.min(9, Math.abs(scrollY - scrolled) / 16) - wind) * .12; scrolled = scrollY;
    push *= .94; slide += dt * (.03 + wind * .06) + push * dt; texture.offset.x = -slide;
    age.sat.value += (want.sat - age.sat.value) * .06; age.tint.value.lerp(want.tint, .06); age.lamp.value = now / 1000 % 5.2 / 5.2 * 3.2 - .3; age.blink.value = 1 - (want.sat < .5 ? .14 : .05) * Math.random();
    gx += (px - gx) * .05; gy += (py - gy) * .05;
    const deep = Math.min(1, scrollY / innerHeight);
    all.rotation.set(gy * .1 + deep * .35, gx * .16 - deep * .55, 0);
    renderer.render(scene, eye);
  };
  fit(); paint(0);
  addEventListener('resize', () => { fit(); paint(last); });
  // Colours of the film stock by its year: grey silver, thick colour, warm fading, plain digital.
  const era = y => { const [sat, r, g, b] = y < 1935 ? [0, 1.06, .97, .82] : y < 1965 ? [1.35, 1.08, .98, .86] : y < 1982 ? [.95, 1.16, .96, .68] : y < 1994 ? [1.1, 1, 1, 1] : y < 2002 ? [1.25, .94, 1.04, 1.02] : [1.05, .95, 1, 1.12]; want.sat = sat; want.tint.set(r, g, b); };
  if (still) return { era };
  let from; canvas.addEventListener('pointerdown', e => { from = e.clientX; canvas.setPointerCapture(e.pointerId); }); canvas.addEventListener('pointermove', e => { if (from === undefined) return; push = Math.max(-1.4, Math.min(1.4, push + (from - e.clientX) * .004)); from = e.clientX; }); for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => { from = undefined; });
  addEventListener('pointermove', e => { px = e.clientX / innerWidth * 2 - 1; py = e.clientY / innerHeight * 2 - 1; }, { passive: true });
  new IntersectionObserver(e => { seen = e[0].isIntersecting; if (seen) requestAnimationFrame(loop); }).observe(canvas);
  let running = false;
  const loop = now => { running = seen && !document.hidden; if (!running) return; paint(now); requestAnimationFrame(loop); };
  document.addEventListener('visibilitychange', () => { if (!document.hidden && seen && !running) requestAnimationFrame(loop); });
  return { era };
}
