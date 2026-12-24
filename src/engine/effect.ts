import parameters from '../../effects/parameters.json';
import { CameraFilterConfig } from '../cameras/types';

const FIXED = ['grainScale', 'grainSpeed'];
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
/** Extra exposure chosen by the user, in the same units as the look. */
export const withExposure = (config: CameraFilterConfig, ev: number): CameraFilterConfig =>
    ({ ...config, exposure: Math.max(-1, Math.min(1, (config.exposure ?? 0) + ev)) });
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
