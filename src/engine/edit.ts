/** Hand editing of one photo. Plain numbers only: the negative is never changed, the print is made from it again. */
export const toneKeys = ['light', 'contrast', 'high', 'shadow', 'black', 'detail', 'haze', 'warm', 'tint', 'color', 'vivid'] as const;
export type ToneKey = typeof toneKeys[number];
export type Tone = Partial<Record<ToneKey, number>>;
export interface Spot { /** place on the whole negative, 0..1 */ x: number; y: number; /** part of its short side */ r: number; /** where the clean patch is taken from, 0..1 of the negative */ dx: number; dy: number; /** colour difference between the place and the patch */ shift: [number, number, number] }
/** A pupil that answers the flash with red. */
export interface Eye { x: number; y: number; /** part of the short side of the negative */ r: number }
export interface Point { x: number; y: number; r: number; light: number; contrast: number; color: number; warm: number }
export interface Blur { x: number; y: number; r: number; amount: number }
export type WordsFace = 'title' | 'hand' | 'pixel' | 'segment';
export interface Words { text: string; /** place on the finished picture */ x: number; y: number; /** height of the letters, part of the width */ size: number; face: WordsFace; color: string }
export interface EditPlan {
    /** quarter turns clockwise */ turn: number; flip: boolean; /** -1..1 = 20 degrees each way */ tilt: number;
    /** part of the turned negative that is left: x, y, width, height */ crop: [number, number, number, number];
    tone: Tone; /** heights of the tone curve at 0, 1/4, 1/2, 3/4 and 1 */ curve: number[]; /** red, orange-yellow, green, cyan, blue, purple: hue, colour, light */ hues: number[][];
    spots: Spot[]; points: Point[]; blur: Blur | null; words: Words[]; eyes: Eye[];
}
export const FLAT = [0, .25, .5, .75, 1];
export const HUES = ['Красный', 'Жёлтый', 'Зелёный', 'Голубой', 'Синий', 'Пурпурный'];
export const MOST_SPOTS = 24, MOST_POINTS = 6, MOST_WORDS = 3, MOST_EYES = 16, TILT = 20;
export const noEdit = (crop: EditPlan['crop'] = [0, 0, 1, 1]): EditPlan => ({ turn: 0, flip: false, tilt: 0, crop, tone: {}, curve: [...FLAT], hues: HUES.map(() => [0, 0, 0]), spots: [], points: [], blur: null, words: [], eyes: [] });

const num = (v: unknown, lo: number, hi: number, or: number) => typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : or;
const obj = (v: unknown) => (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
const many = (v: unknown, most: number) => (Array.isArray(v) ? v : []).slice(0, most).map(obj);
/** The plan comes from a file that may be old or broken: only sane numbers reach the engine. */
export function parseEdit(raw: unknown): EditPlan | undefined {
    if (!raw || typeof raw !== 'object') return undefined;
    const v = obj(raw), c = Array.isArray(v.crop) ? v.crop : [], w = num(c[2], .05, 1, 1), h = num(c[3], .05, 1, 1), tone: Tone = {}, t = obj(v.tone), b = obj(v.blur);
    for (const k of toneKeys) { const n = num(t[k], -1, 1, 0); if (Math.abs(n) > .004) tone[k] = n; }
    return {
        turn: ((Math.round(num(v.turn, -1e6, 1e6, 0)) % 4) + 4) % 4, flip: v.flip === true, tilt: num(v.tilt, -1, 1, 0), crop: [num(c[0], 0, 1 - w, 0), num(c[1], 0, 1 - h, 0), w, h], tone,
        curve: FLAT.map((d, i) => num(Array.isArray(v.curve) ? v.curve[i] : undefined, 0, 1, d)),
        hues: HUES.map((_, i) => { const x = Array.isArray(v.hues) && Array.isArray(v.hues[i]) ? v.hues[i] : []; return [0, 1, 2].map(j => num(x[j], -1, 1, 0)); }),
        spots: many(v.spots, MOST_SPOTS).map(s => ({ x: num(s.x, 0, 1, .5), y: num(s.y, 0, 1, .5), r: num(s.r, .004, .3, .03), dx: num(s.dx, -1, 1, 0), dy: num(s.dy, -1, 1, 0), shift: [0, 1, 2].map(i => num(Array.isArray(s.shift) ? s.shift[i] : 0, -.6, .6, 0)) as Spot['shift'] })),
        points: many(v.points, MOST_POINTS).map(p => ({ x: num(p.x, 0, 1, .5), y: num(p.y, 0, 1, .5), r: num(p.r, .04, 1.2, .25), light: num(p.light, -1, 1, 0), contrast: num(p.contrast, -1, 1, 0), color: num(p.color, -1, 1, 0), warm: num(p.warm, -1, 1, 0) })),
        blur: v.blur && num(b.amount, 0, 1, 0) > .004 ? { x: num(b.x, 0, 1, .5), y: num(b.y, 0, 1, .5), r: num(b.r, .04, 1.2, .3), amount: num(b.amount, 0, 1, 0) } : null,
        eyes: many(v.eyes, MOST_EYES).map(e => ({ x: num(e.x, 0, 1, .5), y: num(e.y, 0, 1, .5), r: num(e.r, .001, .1, .01) })),
        words: many(v.words, MOST_WORDS).filter(w => typeof w.text === 'string' && w.text.trim()).map(w => ({ text: String(w.text).slice(0, 60), x: num(w.x, 0, 1, .5), y: num(w.y, 0, 1, .5), size: num(w.size, .02, .3, .08), face: (['title', 'hand', 'pixel', 'segment'] as const).find(f => f === w.face) ?? 'title', color: typeof w.color === 'string' && /^#[0-9a-f]{6}$/i.test(w.color) ? w.color : '#FFFFFF' })),
    };
}
export const curveMoved = (p: EditPlan) => p.curve.some((v, i) => Math.abs(v - FLAT[i]) > .004);
/** Something in the colour pass is switched on; otherwise the pass is skipped and not a single pixel changes. */
export const touchesColour = (p: EditPlan) => Object.values(p.tone).some(v => Math.abs(v ?? 0) > .004) || curveMoved(p) || p.hues.some(h => h.some(v => Math.abs(v) > .004)) || p.points.some(x => x.light || x.contrast || x.color || x.warm) || !!p.blur;
/** Smooth curve through five heights that never overshoots them (Fritsch-Carlson). */
export function curveAt(ys: number[], x: number): number {
    const n = ys.length - 1, slopes = Array.from({ length: n }, (_, i) => (ys[i + 1] - ys[i]) * n);
    const m = ys.map((_, i) => i === 0 ? slopes[0] : i === n ? slopes[n - 1] : slopes[i - 1] * slopes[i] <= 0 ? 0 : 2 * slopes[i - 1] * slopes[i] / (slopes[i - 1] + slopes[i]));
    const at = Math.max(0, Math.min(1, x)) * n, i = Math.min(n - 1, Math.floor(at)), t = at - i, h = 1 / n;
    const y = ys[i] * (1 + 2 * t) * (1 - t) ** 2 + ys[i + 1] * t * t * (3 - 2 * t) + m[i] * h * t * (1 - t) ** 2 - m[i + 1] * h * t * t * (1 - t);
    return Math.max(0, Math.min(1, y));
}
/** Size of the turned negative and the enlargement that hides the empty corners of a tilted one. */
export function frameOf(p: Pick<EditPlan, 'turn' | 'tilt'>, w: number, h: number) {
    const W = p.turn % 2 ? h : w, H = p.turn % 2 ? w : h, a = Math.abs(p.tilt) * TILT * Math.PI / 180;
    return { W, H, zoom: Math.cos(a) + Math.sin(a) * Math.max(W / H, H / W) };
}
/** Place on the negative (0..1) -> place on the finished picture (0..1, outside when cut off). */
export function toPrint(p: EditPlan, w: number, h: number, u: number, v: number): [number, number] {
    const { W, H, zoom } = frameOf(p, w, h), q = p.turn * Math.PI / 2, a = p.tilt * TILT * Math.PI / 180, x0 = (u - .5) * w, y0 = (v - .5) * h;
    let x = x0 * Math.cos(q) - y0 * Math.sin(q), y = x0 * Math.sin(q) + y0 * Math.cos(q);
    x *= zoom * (p.flip ? -1 : 1); y *= zoom;
    const X = x * Math.cos(a) - y * Math.sin(a), Y = x * Math.sin(a) + y * Math.cos(a);
    return [(X / W + .5 - p.crop[0]) / p.crop[2], (Y / H + .5 - p.crop[1]) / p.crop[3]];
}
/** The way back: a finger on the picture -> place on the negative. */
export function toNegative(p: EditPlan, w: number, h: number, u: number, v: number): [number, number] {
    const { W, H, zoom } = frameOf(p, w, h), q = p.turn * Math.PI / 2, a = p.tilt * TILT * Math.PI / 180;
    const X = (u * p.crop[2] + p.crop[0] - .5) * W, Y = (v * p.crop[3] + p.crop[1] - .5) * H;
    let x = X * Math.cos(a) + Y * Math.sin(a), y = -X * Math.sin(a) + Y * Math.cos(a);
    x /= zoom * (p.flip ? -1 : 1); y /= zoom;
    return [(x * Math.cos(q) + y * Math.sin(q)) / w + .5, (-x * Math.sin(q) + y * Math.cos(q)) / h + .5];
}
/** A quarter turn keeps the same piece of the picture inside the frame. */
export const turned = (p: EditPlan): EditPlan => { const [x, y, w, h] = p.crop; return { ...p, turn: (p.turn + 1) % 4, crop: [1 - y - h, x, h, w], words: p.words.map(t => ({ ...t, x: 1 - t.y, y: t.x })) }; };
export const mirrored = (p: EditPlan): EditPlan => ({ ...p, flip: !p.flip, tilt: -p.tilt, crop: [1 - p.crop[0] - p.crop[2], p.crop[1], p.crop[2], p.crop[3]] });
/** Largest frame of these proportions inside the old one's place; 0 = leave free. */
export function cropTo(old: EditPlan['crop'], W: number, H: number, ratio: number): EditPlan['crop'] {
    if (!ratio) return old;
    const k = ratio * H / W, w = Math.min(1, k), h = Math.min(1, 1 / k), cx = old[0] + old[2] / 2, cy = old[1] + old[3] / 2;
    return [Math.max(0, Math.min(1 - w, cx - w / 2)), Math.max(0, Math.min(1 - h, cy - h / 2)), w, h];
}
/** Drags a corner (0..3 from the upper left, clockwise) or the whole frame (-1). */
export function dragCrop(from: EditPlan['crop'], corner: number, dx: number, dy: number, W: number, H: number, ratio: number): EditPlan['crop'] {
    const [x, y, w, h] = from, least = .12;
    if (corner < 0) return [Math.max(0, Math.min(1 - w, x + dx)), Math.max(0, Math.min(1 - h, y + dy)), w, h];
    const left = corner === 0 || corner === 3, top = corner < 2, roomW = left ? x + w : 1 - x, roomH = top ? y + h : 1 - y;
    let nw = Math.max(least, Math.min(roomW, w + (left ? -dx : dx))), nh = Math.max(least, Math.min(roomH, h + (top ? -dy : dy)));
    if (ratio) { const k = ratio * H / W; nw = Math.min(Math.max(nw, nh * k), roomW, roomH * k); nh = nw / k; }
    return [left ? x + w - nw : x, top ? y + h - nh : y, nw, nh];
}
type Pixels = { data: Uint8Array | Float32Array; w: number; h: number };
const mean = (p: Pixels, cx: number, cy: number, r: number, step: number) => {
    const at: number[][] = [];
    for (let i = 0; i < 16; i++) for (const k of [1.15, 1.5]) {
        const x = Math.round(cx + Math.cos(i * Math.PI / 8) * r * k * step), y = Math.round(cy + Math.sin(i * Math.PI / 8) * r * k * step);
        if (x < 0 || y < 0 || x >= p.w || y >= p.h) return null;
        const o = (y * p.w + x) * 4; at.push([p.data[o], p.data[o + 1], p.data[o + 2]]);
    }
    return at;
};
/** Looks around for a patch whose surroundings are like those of the spot. */
export function healFrom(p: Pixels, x: number, y: number, r: number): Pick<Spot, 'dx' | 'dy' | 'shift'> {
    const cx = x * p.w, cy = y * p.h, R = Math.max(1.5, r * Math.min(p.w, p.h)), home = mean(p, cx, cy, R, 1);
    let best = { cost: Infinity, dx: 0, dy: 0, shift: [0, 0, 0] as Spot['shift'] };
    for (const far of [2.4, 3.2, 4.4]) for (let i = 0; i < 20; i++) {
        const ox = Math.cos(i * Math.PI / 10) * R * far, oy = Math.sin(i * Math.PI / 10) * R * far, there = mean(p, cx + ox, cy + oy, R, 1);
        if (!there) continue;
        // At the very edge there is no full ring around the spot: the nearest patch will do.
        const pairs = home ?? there, avg = [0, 1, 2].map(c => pairs.reduce((s, q, j) => s + q[c] - there[j][c], 0) / pairs.length);
        const cost = pairs.reduce((s, q, j) => s + [0, 1, 2].reduce((t, c) => t + (q[c] - there[j][c] - avg[c] * .5) ** 2, 0), 0) / pairs.length + far * 6 + avg.reduce((s, a) => s + a * a, 0) * .4;
        if (cost < best.cost) best = { cost, dx: ox / p.w, dy: oy / p.h, shift: avg.map(a => Math.max(-.25, Math.min(.25, a / 255))) as Spot['shift'] };
    }
    return { dx: best.dx, dy: best.dy, shift: best.shift };
}
/** Light and colour that suit this picture, found from its histogram. */
export function autoTone(p: Pixels): Tone {
    const lum: number[] = [], sum = [0, 0, 0];
    for (let i = 0; i < p.w * p.h; i++) { const [r, g, b] = [p.data[i * 4], p.data[i * 4 + 1], p.data[i * 4 + 2]]; lum.push(.299 * r + .587 * g + .114 * b); sum[0] += r; sum[1] += g; sum[2] += b; }
    lum.sort((a, b) => a - b);
    const q = (k: number) => lum[Math.min(lum.length - 1, Math.floor(k * lum.length))] / 255, low = q(.02), mid = q(.5), high = q(.98), n = lum.length * 255, grey = (sum[0] + sum[1] + sum[2]) / 3 / n;
    const round = (v: number, most: number) => { const c = Math.max(-most, Math.min(most, v)); return Math.abs(c) < .03 ? 0 : Math.round(c * 100) / 100; };
    const out: Tone = { light: round((.46 - mid) * .8, .45), contrast: round((.82 - (high - low)) * .7, .4), shadow: round(mid < .4 ? (.4 - mid) * .9 : 0, .4), high: round(high > .97 && mid > .4 ? -.25 : 0, .4), warm: round((sum[2] - sum[0]) / n * .9, .25), tint: round((sum[1] / n - grey) * 1.2, .2), vivid: .18, detail: .12 };
    for (const k of toneKeys) if (!out[k]) delete out[k];
    return out;
}

/** One pass over the negative. `soft` and `wide` are blurred copies, `lut` is the tone curve. */
export const EDIT_SKSL = `
uniform shader image; uniform shader soft; uniform shader wide; uniform shader lut;
uniform float2 size; uniform float2 softSize; uniform float2 wideSize;
uniform float light; uniform float contrast; uniform float high; uniform float shadow; uniform float black; uniform float detail; uniform float haze; uniform float warm; uniform float tint; uniform float color; uniform float vivid;
uniform float curved; uniform float3 hues[6]; uniform float4 spot[6]; uniform float4 gain[6]; uniform float4 blur;
float L(float3 c) { return dot(c, float3(.299, .587, .114)); }
float3 bright(float3 c, float k) { return k > 0. ? 1. - pow(1. - c, float3(1. + k * 1.3)) : pow(c, float3(1. - k * 1.3)); }
float3 grey(float3 c, float k) { return mix(float3(L(c)), c, 1. + k); }
float hueOf(float3 c) { float a = max(c.r, max(c.g, c.b)), b = min(c.r, min(c.g, c.b)), d = a - b; if (d < .0001) return 0.; float h = a == c.r ? (c.g - c.b) / d : a == c.g ? 2. + (c.b - c.r) / d : 4. + (c.r - c.g) / d; return h < 0. ? h + 6. : h; }
float3 spin(float3 c, float a) { float3 k = float3(.57735); return c * cos(a) + cross(k, c) * sin(a) + k * dot(k, c) * (1. - cos(a)); }
half4 main(float2 xy) {
    float2 uv = xy / size, near = float2(size.x / min(size.x, size.y), size.y / min(size.x, size.y));
    float3 c = image.eval(xy).rgb, s = soft.eval(uv * softSize).rgb, w = wide.eval(uv * wideSize).rgb;
    if (blur.w > 0.) { float a = blur.w * smoothstep(blur.z * .75, blur.z * 1.7, length((uv - blur.xy) * near)); c = mix(c, s, min(1., a * 2.5)); c = mix(c, w, max(0., a * 1.6 - .6)); }
    else c += (c - s) * detail * 1.2;
    if (haze != 0.) { float air = min(w.r, min(w.g, w.b)) * .8; c = haze > 0. ? (c - air * haze * .75) / (1. - air * haze * .75) : mix(c, float3(L(w) * .4 + .5), -haze * .45); }
    c = clamp(c, 0., 1.);
    float lw = L(w), dark = 1. - smoothstep(.05, .62, lw), lit = smoothstep(.38, .95, lw);
    c = bright(c, light + shadow * .85 * dark + high * .7 * lit);
    c = clamp((c - .5) * (1. + contrast * .75) + .5, 0., 1.);
    c = black > 0. ? c * (1. - black * .22) + black * .22 : max(float3(0.), (c + black * .16) / (1. + black * .16));
    if (curved > 0.) c = float3(lut.eval(float2(c.r * 255. + .5, .5)).r, lut.eval(float2(c.g * 255. + .5, .5)).r, lut.eval(float2(c.b * 255. + .5, .5)).r);
    c *= float3(1. + warm * .2, 1. + warm * .02 - tint * .13, 1. - warm * .22); c.rb *= 1. + tint * .06;
    c = clamp(c, 0., 1.);
    float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
    c = grey(c, color + vivid * (1. - smoothstep(.1, .75, sat)));
    c = clamp(c, 0., 1.);
    float h = hueOf(c), much = smoothstep(.03, .22, max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b)));
    for (int i = 0; i < 6; i++) { float d = abs(h - float(i)); d = min(d, 6. - d); float k = clamp(1. - d, 0., 1.) * much; if (k > 0.) { c = spin(c, hues[i].x * .75 * k); c = grey(c, hues[i].y * k); c = bright(clamp(c, 0., 1.), hues[i].z * .7 * k); } }
    for (int i = 0; i < 6; i++) if (spot[i].w > 0.) {
        float d = length((uv - spot[i].xy) * near) / spot[i].z; float3 there = soft.eval(spot[i].xy * softSize).rgb;
        float k = (1. - smoothstep(.25, 1., d)) * mix(1., 1. - smoothstep(.12, .6, distance(s, there)), .75);
        c = bright(clamp(c, 0., 1.), gain[i].x * k); c = (c - .5) * (1. + gain[i].y * .8 * k) + .5; c = grey(c, gain[i].z * k); c *= float3(1. + gain[i].w * .22 * k, 1., 1. - gain[i].w * .24 * k);
    }
    return half4(half3(clamp(c, 0., 1.)), 1.);
}`;
/** Numbers for the shader, in the order of its uniforms. */
export function editValues(p: EditPlan, w: number, h: number, softW: number, softH: number, wideW: number, wideH: number): number[] {
    const six = <T,>(items: T[], make: (t: T) => number[]) => Array.from({ length: 6 }, (_, i) => items[i] ? make(items[i]) : [0, 0, 1, 0]).flat();
    return [w, h, softW, softH, wideW, wideH, ...toneKeys.map(k => p.tone[k] ?? 0), curveMoved(p) ? 1 : 0, ...p.hues.flat(), ...six(p.points, q => [q.x, q.y, q.r, 1]), ...six(p.points, q => [q.light, q.contrast, q.color, q.warm]), ...(p.blur ? [p.blur.x, p.blur.y, p.blur.r, p.blur.amount] : [0, 0, 1, 0])];
}
