import { autoTone, cropTo, curveAt, dragCrop, editValues, EDIT_SKSL, FLAT, healFrom, mirrored, noEdit, parseEdit, toNegative, toPrint, touchesColour, turned } from '../edit';

test('a finger on the picture finds the same place on the negative whatever was turned, tilted, mirrored and cut', () => {
    for (const turn of [0, 1, 2, 3]) for (const flip of [false, true]) for (const tilt of [-.7, 0, .4]) {
        const p = { ...noEdit([.1, .2, .6, .5]), turn, flip, tilt };
        const [u, v] = toPrint(p, 3000, 4000, .37, .61), [x, y] = toNegative(p, 3000, 4000, u, v);
        expect(x).toBeCloseTo(.37); expect(y).toBeCloseTo(.61);
    }
    expect(toPrint(noEdit(), 30, 40, .25, .75).map(v => Math.round(v * 1000) / 1000)).toEqual([.25, .75]);
    expect(toPrint({ ...noEdit(), turn: 1 }, 30, 40, 0, 0).map(v => Math.abs(Math.round(v)))).toEqual([1, 0]);
});
test('a quarter turn and a mirror keep the chosen piece of the picture', () => {
    const p = noEdit([.1, .2, .3, .4]), middle = toNegative(p, 30, 40, .5, .5);
    for (const next of [turned(p), turned(turned(p)), mirrored(p)]) toNegative(next, 30, 40, .5, .5).forEach((v, i) => expect(v).toBeCloseTo(middle[i]));
    let four = p;
    for (let i = 0; i < 4; i++) four = turned(four);
    four.crop.forEach((v, i) => expect(v).toBeCloseTo(p.crop[i]));
});
test('the frame keeps its proportions and never leaves the negative', () => {
    expect(cropTo([0, 0, 1, 1], 400, 300, 3 / 4)[2]).toBeCloseTo(.5625);
    for (const corner of [-1, 0, 1, 2, 3]) for (const [dx, dy] of [[.9, .9], [-.9, .2], [.1, -.9]]) {
        const [x, y, w, h] = dragCrop([.2, .2, .4, .4], corner, dx, dy, 300, 300, corner < 0 ? 0 : 1);
        expect(x).toBeGreaterThanOrEqual(-1e-9); expect(y).toBeGreaterThanOrEqual(-1e-9); expect(x + w).toBeLessThanOrEqual(1 + 1e-9); expect(y + h).toBeLessThanOrEqual(1 + 1e-9);
        if (corner >= 0) expect(w).toBeCloseTo(h);
    }
});
test('a flat curve changes nothing and a bent one stays inside', () => {
    for (let i = 0; i <= 20; i++) { expect(curveAt(FLAT, i / 20)).toBeCloseTo(i / 20); const v = curveAt([0, .9, .1, 1, 0], i / 20); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
    expect(curveAt([0, .1, .5, .9, 1], .25)).toBeCloseTo(.1);
});
test('the plan survives the disk, and rubbish does not break it', () => {
    const p = { ...noEdit([.1, .1, .5, .5]), turn: 1, tone: { light: .5 }, blur: { x: .5, y: .5, r: .3, amount: .6 }, words: [{ text: 'Лето', x: .5, y: .8, size: .1, face: 'hand' as const, color: '#FFFFFF' }] };
    expect(parseEdit(JSON.parse(JSON.stringify(p)))).toEqual(p);
    expect(parseEdit(null)).toBeUndefined();
    const odd = parseEdit({ turn: 'x', crop: [9, -4, 'a', 0], tone: { light: 99, evil: 1 }, spots: [{ r: NaN }], points: 'no', words: [{ text: '  ' }] })!;
    expect(odd.crop.every(Number.isFinite)).toBe(true); expect(odd.tone).toEqual({ light: 1 }); expect(odd.words).toEqual([]);
});
test('an untouched plan skips the colour pass, and the shader gets exactly its numbers', () => {
    expect(touchesColour(noEdit())).toBe(false);
    expect(touchesColour({ ...noEdit(), tone: { warm: .2 } })).toBe(true);
    const size: Record<string, number> = { float: 1, float2: 2, float3: 3, float4: 4 };
    const wanted = [...EDIT_SKSL.matchAll(/uniform (float\d?) \w+(?:\[(\d+)\])?;/g)].reduce((s, m) => s + size[m[1]] * Number(m[2] ?? 1), 0);
    expect(editValues(noEdit(), 1, 1, 1, 1, 1, 1)).toHaveLength(wanted);
});
test('a speck is covered from a similar place, and a dark picture is made lighter', () => {
    const w = 60, h = 60, data = new Uint8Array(w * h * 4);
    // Left half is dark, right half is light; the speck lies on the light side.
    for (let i = 0; i < w * h; i++) data.set(i % w < 30 ? [30, 30, 30, 255] : [200, 200, 200, 255], i * 4);
    expect(45 + healFrom({ data, w, h }, .75, .5, .05).dx * w).toBeGreaterThan(33);
    expect(autoTone({ data: new Uint8Array(400).fill(40), w: 10, h: 10 }).light).toBeGreaterThan(.1);
});

test('the little window of two cameras goes where the finger leaves it', () => {
    const { duoPlaces, duoSpot, duoAt } = require('../duo');
    expect(duoSpot(1)).toEqual([1, 0]);
    expect(duoSpot(duoAt(.5, .25))).toEqual([.5, .25]);
    expect(duoPlaces('pip', duoAt(1, 0), 1080, 1920)[1]).toEqual(duoPlaces('pip', 1, 1080, 1920)[1]);
    expect(duoPlaces('pip', duoAt(0, 1), 1080, 1920)[1]).toEqual(duoPlaces('pip', 2, 1080, 1920)[1]);
});

test('the ordinary camera takes nothing from the retro ones, and the enlargement is a number of times', () => {
    const { plain } = require('../../features/plain'), { magnifyOf, zoomFor } = require('../effect');
    const dirty = { cameraId: 'clean', lens: 'fish', audioMode: 'vintage', adjust: { sun: .8, grain: .5, warmth: .3 }, tune: { music: 'projector', musicName: '', voice: false }, eventText: 'Отпуск' };
    const clean = plain(dirty);
    expect(clean).toMatchObject({ lens: 'none', audioMode: 'live', adjust: { warmth: .3 }, tune: { music: '' }, eventText: '', frame: 'none' });
    expect(plain({ ...dirty, cameraId: 'film-8' }).lens).toBe('fish');
    expect(magnifyOf(zoomFor(5))).toBeCloseTo(5, 5);
    expect(magnifyOf(zoomFor(1))).toBe(1);
});
