import parameters from '../../../effects/parameters.json';
import { cameras } from '../../cameras';
import { aspectRatio, centreCrop, effectKeys, effectUniforms, effectValues, resolveEffect, uniformNames, withExposure } from '../effect';
import { stampLines } from '../stampText';

import { lookFor, parseAdjust } from '../effect';
import { liveValues, programKey, pruneShader, unused, unusedLive } from '../program';
import { FILM_GLSL, FILM_MSL, FILM_SKSL } from '../shaders.generated';
const known = new Set(effectKeys);
test('every camera is complete, distinct and uses only parameters the shader has', () => {
    expect(cameras).toHaveLength(94);
    expect(new Set(cameras.map(c => c.id)).size).toBe(94);
    expect(new Set(cameras.map(c => JSON.stringify(effectValues(resolveEffect(c.filterConfig))))).size).toBe(94);
    for (const c of cameras) {
        for (const [key, value] of Object.entries(c.filterConfig)) {
            expect(known.has(key)).toBe(true);
            const [, , min, max] = parameters.find(p => p[0] === key)! as [string, number, number, number];
            expect(value).toBeGreaterThanOrEqual(min);
            expect(value).toBeLessThanOrEqual(max);
        }
        expect(c.fps).toBeGreaterThanOrEqual(10);
        expect(c.fps).toBeLessThanOrEqual(30);
    }
});
test('cameras of version 0.2 keep their identifiers', () => {
    for (const id of ['film-8', 'vhs-80', 'warm-film', 'disposable', 'ccd-2000', 'polaroid']) expect(cameras.some(c => c.id === id)).toBe(true);
});
test('zero strength is a neutral picture', () => {
    for (const c of cameras) {
        const off = resolveEffect(c.filterConfig, 0);
        for (const [key, neutral] of parameters) if (key !== 'grainScale' && key !== 'grainSpeed') expect(off[String(key)]).toBeCloseTo(Number(neutral));
    }
});
test('native uniforms and preview values are the same numbers', () => {
    const look = withExposure(resolveEffect(cameras[0].filterConfig, .7), .2), named = effectUniforms(look);
    expect(uniformNames.map(n => named[n])).toEqual(effectValues(look));
    expect(effectValues(look).every(Number.isFinite)).toBe(true);
});
test('crop keeps the centre and the wanted proportions', () => {
    const [x, y, w, h] = centreCrop(4000, 3000, aspectRatio('9:16'));
    expect((4000 * w) / (3000 * h)).toBeCloseTo(9 / 16);
    expect(x * 2 + w).toBeCloseTo(1);
    expect(y * 2 + h).toBeCloseTo(1);
});
test('dates follow the camera and can be rewound to its year', () => {
    const at = new Date(2026, 11, 24, 16, 32, 5).getTime(), choice = { mode: 'auto' as const, year: 'camera' as const, text: '' };
    expect(stampLines('quartz', '1996', choice, at)?.main).toBe('96 12 24');
    expect(stampLines('tape', '1988', choice, at, true)).toMatchObject({ main: 'PM 4:32', second: 'DEC.24 1988', top: 'REC' });
    expect(stampLines('digicam', '2004', { ...choice, year: 'now' }, at)?.main).toBe('2026/12/24 16:32');
    expect(stampLines('none', '1974', choice, at)).toBeNull();
    expect(stampLines('none', '1974', { ...choice, mode: 'on' }, at)?.main).toBe('74 12 24');
    expect(stampLines('tape', '1988', { ...choice, mode: 'off' }, at)).toBeNull();
});
test('hand tuning and lenses stay inside the limits and never change the camera itself', () => {
    const before = JSON.stringify(cameras), all = { warmth: 1, contrast: 1, color: 1, fade: 1, grain: 1, glow: 1, vignette: 1, leak: 1 };
    for (const c of cameras) for (const lens of ['none', 'fish', 'prism', 'star', 'mirror', 'mist', 'pink', 'blue', 'green', 'glitch'] as const) {
        const look = lookFor(c.filterConfig, { exposure: .6, adjust: all, lens });
        for (const [key, , min, max] of parameters) { expect(look[String(key)]).toBeGreaterThanOrEqual(Number(min)); expect(look[String(key)]).toBeLessThanOrEqual(Number(max)); }
    }
    expect(JSON.stringify(cameras)).toBe(before);
    expect(effectValues(lookFor(cameras[0].filterConfig, {}))).toEqual(effectValues(resolveEffect(cameras[0].filterConfig)));
    expect(parseAdjust({ warmth: 9, grain: NaN, junk: 1, fade: .001 })).toEqual({ warmth: 1 });
});
test('switched-off effects leave the program and the numbers stay in order', () => {
    const values = effectValues(resolveEffect(cameras.find(c => c.id === 'noir-400')!.filterConfig));
    const off = unused(values), glsl = pruneShader(FILM_GLSL, uniformNames, off), sksl = pruneShader(FILM_SKSL, uniformNames, off), msl = pruneShader(FILM_MSL, uniformNames, off);
    const left = [...sksl.matchAll(/^uniform float (u\w+);$/gm)].map(m => m[1]).filter(n => uniformNames.includes(n));
    expect(left.map(n => values[uniformNames.indexOf(n)])).toEqual(liveValues(values, off));
    expect(glsl).toContain('const float uChroma = 0.0;');
    expect(msl).toContain('#define uChroma 0.0');
    expect(programKey(off)).toHaveLength(uniformNames.length);
});
test('the viewfinder needs only a few programs for all cameras', () => {
    const keys = cameras.map(c => { const v = effectValues(resolveEffect(c.filterConfig)), off = unusedLive(uniformNames, v); expect(v.every((x, i) => !off[i] || x === 0)).toBe(true); return programKey(off); });
    expect(new Set(keys).size).toBeLessThanOrEqual(12);
    expect(keys[cameras.findIndex(c => c.id === 'polaroid')]).toBe(keys[cameras.findIndex(c => c.id === 'noir-400')]);
});
