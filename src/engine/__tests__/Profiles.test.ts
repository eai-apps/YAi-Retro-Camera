import parameters from '../../../effects/parameters.json';
import { cameras } from '../../cameras';
import { aspectRatio, centreCrop, effectKeys, effectUniforms, effectValues, resolveEffect, uniformNames, withExposure } from '../effect';
import { stampLines } from '../stampText';

const known = new Set(effectKeys);
test('every camera is complete, distinct and uses only parameters the shader has', () => {
    expect(cameras).toHaveLength(14);
    expect(new Set(cameras.map(c => c.id)).size).toBe(14);
    expect(new Set(cameras.map(c => JSON.stringify(effectValues(resolveEffect(c.filterConfig))))).size).toBe(14);
    for (const c of cameras) {
        for (const [key, value] of Object.entries(c.filterConfig)) {
            expect(known.has(key)).toBe(true);
            const [, , min, max] = parameters.find(p => p[0] === key)! as [string, number, number, number];
            expect(value).toBeGreaterThanOrEqual(min);
            expect(value).toBeLessThanOrEqual(max);
        }
        expect(c.fps).toBeGreaterThanOrEqual(16);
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
