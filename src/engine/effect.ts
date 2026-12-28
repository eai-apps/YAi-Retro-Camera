import parameters from '../../effects/parameters.json';
import { CameraFilterConfig } from '../cameras/types';

/** Technical numbers that must not fade with the strength slider. */
const FIXED = ['grainScale', 'grainSpeed', 'hue', 'move', 'length', 'enter', 'leave', 'jolt', 'joltA', 'joltB', 'joltC', 'seed'];
const cap = (n: string) => 'u' + n[0].toUpperCase() + n.slice(1);
export const effectKeys = parameters.map(p => String(p[0]));
export const uniformNames = effectKeys.map(cap);

/** Moves every parameter from neutral (0) to the camera's full look (1). */
export function resolveEffect(config: CameraFilterConfig, strength = 1): CameraFilterConfig {
    const s = Number.isFinite(strength) ? Math.max(0, Math.min(1, strength)) : 1;
    const result: CameraFilterConfig = {};
    for (const [raw, neutral, min, max] of parameters) {
        const key = String(raw), base = Number(neutral), wanted = Number(config[key] ?? neutral);
        const value = Number.isFinite(wanted) ? Math.max(Number(min), Math.min(Number(max), wanted)) : base;
        result[key] = FIXED.includes(key) ? value : base + (value - base) * s;
    }
    return result;
}
/** Hand tuning on top of a camera, every value -1..1 with 0 in the middle. */
export interface Adjust { grain?: number; warmth?: number; contrast?: number; color?: number; fade?: number; vignette?: number; leak?: number; /** the sun in the lens */ sun?: number; /** sunbeam from water or a mirror */ hare?: number; /** sun through leaves */ leaves?: number; glow?: number; beauty?: number; /** wide light, 0..1 */ hdr?: number; sharp?: number; /** digital zoom, 0..1 = 1..20 times */ zoom?: number }
export const adjustKeys: (keyof Adjust)[] = ['warmth', 'contrast', 'color', 'fade', 'grain', 'glow', 'vignette', 'leak', 'sun', 'hare', 'leaves', 'beauty', 'hdr', 'sharp', 'zoom'];
export type LensId = 'none' | 'fish' | 'prism' | 'star' | 'mirror' | 'mist' | 'pink' | 'blue' | 'green' | 'glitch';
const lensParts: Record<LensId, CameraFilterConfig> = {
    none: {}, fish: { fish: 1 }, prism: { prism: .75 }, star: { star: .8 }, mirror: { fold: 1 }, mist: { soft: .3, bloom: .75, halation: .2 },
    pink: { gel: .75, hue: .93 }, blue: { gel: .75, hue: .6 }, green: { gel: .7, hue: .36 }, glitch: { aberration: 1, jitter: .8, tracking: .7, chroma: .6 },
};
const limits = Object.fromEntries(parameters.map(p => [String(p[0]), { neutral: Number(p[1]), min: Number(p[2]), max: Number(p[3]) }]));
export const magnifyOf = (zoom: number) => Math.pow(20, Math.max(0, Math.min(1, zoom)));
export const zoomFor = (magnify: number) => magnify > 1.07 ? Math.min(1, Math.log(magnify) / Math.log(20)) : 0;
export function parseAdjust(raw: unknown): Adjust {
    const v = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>, out: Adjust = {};
    for (const k of adjustKeys) { const n = v[k]; if (typeof n === 'number' && Number.isFinite(n) && Math.abs(n) > .02) out[k] = Math.max(-1, Math.min(1, n)); }
    return out;
}
export interface Look { /** 0..1, the camera was hit at this moment */ jolt?: number; strength?: number; exposure?: number; adjust?: Adjust; lens?: LensId; /** black bars of the wide screen */ bars?: boolean }
/** Camera + strength + hand tuning + glass in front of the lens = final numbers for the engine. */
export function lookFor(config: CameraFilterConfig, { strength = 1, exposure = 0, adjust = {}, lens = 'none', jolt = 0, bars = false }: Look): CameraFilterConfig {
    const look = resolveEffect(config, strength);
    const add = (key: string, delta: number) => { const l = limits[key]; look[key] = Math.max(l.min, Math.min(l.max, look[key] + delta)); };
    const a = parseAdjust(adjust);
    add('exposure', exposure);
    if (a.warmth) add('warmth', a.warmth * .5);
    if (a.contrast) add('contrast', a.contrast * .4);
    if (a.color) add('saturation', a.color * .8);
    if (a.fade) { add('lut0', a.fade * .16); add('lut4', -a.fade * .1); }
    if (a.grain) add('grain', a.grain * .6);
    if (a.glow) { add('bloom', a.glow * .7); add('halation', a.glow * .4); }
    if (a.vignette) add('vignette', a.vignette * .7);
    if (a.beauty) add('beauty', Math.max(0, a.beauty));
    if (a.hdr) add('hdr', Math.max(0, a.hdr));
    if (a.sharp) add('sharpen', a.sharp * .7);
    if (a.leak) add('leak', a.leak * .8);
    for (const k of ['sun', 'hare', 'leaves'] as const) if (a[k]) add(k, a[k]!);
    if (a.zoom && a.zoom > 0) look.magnify = magnifyOf(a.zoom);
    if (bars) look.bars = Math.max(look.bars, .1);
    look.jolt = Math.max(0, Math.min(1, jolt));
    for (const [key, value] of Object.entries(lensParts[lens] ?? {})) look[key] = key === 'hue' ? value : Math.max(look[key], value);
    return look;
}
/** Extra exposure chosen by the user, in the same units as the look. */
export const withExposure = (config: CameraFilterConfig, ev: number): CameraFilterConfig =>
    ({ ...config, exposure: Math.max(-1, Math.min(1, (config.exposure ?? 0) + ev)) });
/** True when the look changes nothing in the picture. */
export const isNeutral = (look: CameraFilterConfig) => parameters.every(([k, neutral]) => FIXED.includes(String(k)) && !/^(jolt|move|enter|leave)/.test(String(k)) || Math.abs(look[String(k)] - Number(neutral)) < 1e-6);
/** Values in shader order. */
export const effectValues = (config: CameraFilterConfig): number[] => effectKeys.map(k => config[k]);
/** Named uniforms for the native exporters. */
export const effectUniforms = (config: CameraFilterConfig): Record<string, number> =>
    Object.fromEntries(effectKeys.map((k, i) => [uniformNames[i], config[k]]));

export type Aspect = '3:4' | '9:16' | '1:1' | '4:3' | '16:9';
export const aspectRatio = (aspect: Aspect): number => ({ '3:4': 3 / 4, '9:16': 9 / 16, '1:1': 1, '4:3': 4 / 3, '16:9': 16 / 9 })[aspect];
/** Largest centred part of a picture with the wanted proportions, in 0..1. */
export function centreCrop(width: number, height: number, ratio: number): [number, number, number, number] {
    const own = width / height;
    const w = own > ratio ? ratio / own : 1, h = own > ratio ? 1 : own / ratio;
    return [(1 - w) / 2, (1 - h) / 2, w, h];
}
