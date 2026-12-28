const native = {
    writeImage: jest.fn(async (_: string, kind: string) => ({ uri: `file:///${kind}-${Math.random()}`, sizeBytes: 1 })), deleteSource: jest.fn(async () => undefined), exportProgress: jest.fn(async () => 50), cancelExport: jest.fn(async () => undefined),
    renderPart: jest.fn(async (r: { key: string }) => ({ uri: `file:///parts/${r.key}.mp4`, durationMs: 1, sizeBytes: 1 })), joinParts: jest.fn(async (_: { parts: string[]; volume: number; musicUri: string }) => ({ success: true, outputUri: 'content://1', durationMs: 5 })),
    trimParts: jest.fn(async () => undefined), importMedia: jest.fn(async () => ({ uri: 'file:///music/a.m4a' })), duplicateSource: jest.fn(async (uri: string) => ({ uri: `${uri}-copy`, sizeBytes: 5, durationMs: 2400, thumbnailUri: 't' })),
};
jest.mock('../../../modules/retro-export', () => ({ get RetroExport() { return native; } }));
jest.mock('../../engine/develop', () => ({ stampOverlay: jest.fn(async () => ({ picture: 'png', atlas: '', ticks: null })), titleCard: jest.fn(async () => 'jpg') }));
jest.mock('expo-asset', () => ({ Asset: { fromModule: () => ({ localUri: 'file:///cache/a.m4a' }) } }));
import { RecordedChunk, shownMs } from '../../recorder/types';
import { buildFilm, describePart, isRaw, FilmSettings, partKey } from '../filmExport';
import { Shot } from '../lab';
import { beatMs, copyForCutting, defaultMiniFilm, filmFromShots, onBeat, timeMachine } from '../miniFilm';

const settings: FilmSettings = { cameraId: 'film-8', strength: 1, quality: '1080', audioMode: 'live', videoAspect: '9:16', stampMode: 'auto', stampYear: 'camera', stampText: '', tapeScreen: 'auto', eventText: '' };
const clip = (id: string, patch: Partial<RecordedChunk> = {}): RecordedChunk => ({ id, uri: `file:///${id}.mp4`, durationMs: 4000, fileSizeBytes: 1, createdAt: 1, cameraId: 'warm-film', ...patch });
beforeEach(() => jest.clearAllMocks());

test('building the same film again develops nothing, changing one clip develops one', async () => {
    const film = [clip('a'), clip('b'), clip('c')];
    await buildFilm(film, {}, settings);
    expect(native.renderPart).toHaveBeenCalledTimes(3);
    await buildFilm(film, { music: 'road' }, settings);
    expect(native.renderPart).toHaveBeenCalledTimes(3);
    expect(native.joinParts.mock.calls[1][0].musicUri).toBe('file:///music/a.m4a');
    await buildFilm([film[2], clip('a', { speed: 2 }), film[1]], {}, settings);
    expect(native.renderPart).toHaveBeenCalledTimes(4);
    expect(native.joinParts.mock.calls[2][0].parts).toHaveLength(3);
    expect(native.joinParts.mock.calls[2][0].parts[0]).toBe(native.joinParts.mock.calls[0][0].parts[2]);
});
test('everything visible or audible changes the key of a piece', () => {
    const base = describePart(clip('a'), settings).request.key;
    for (const patch of [{ cameraId: 'vhs-80' }, { trimStartMs: 500 }, { trimEndMs: 2000 }, { speed: 2 }, { enter: 'burn' as const }, { leave: 'black' as const }, { lens: 'fish' as const }, { adjust: { grain: .5 } }, { strength: .5 }])
        expect(describePart(clip('a', patch), settings).request.key).not.toBe(base);
    for (const patch of [{ quality: '720' as const }, { videoAspect: '1:1' as const }, { audioMode: 'mute' as const }]) expect(describePart(clip('a'), { ...settings, ...patch }).request.key).not.toBe(base);
    expect(base).toMatch(/^[a-z0-9]{6,64}$/);
    expect(partKey('a')).not.toBe(partKey('b'));
});
test('length on screen follows trimming and speed', () => {
    expect(shownMs(clip('a', { trimStartMs: 1000, trimEndMs: 3000, speed: 2 }))).toBe(1000);
    expect(shownMs(clip('a', { kind: 'image', durationMs: 700, speed: 4 }))).toBe(700);
    const { request } = describePart(clip('a', { trimStartMs: 1000, trimEndMs: 3000, speed: 2, enter: 'black' }), settings);
    expect(request.uniforms).toMatchObject({ uEnter: 1, uLeave: 0, uLength: 1 });
});
test('titles become the first and the last piece, silent films stay silent', async () => {
    await buildFilm([clip('x')], { title: 'Лето', finale: 'Конец' }, { ...settings, audioMode: 'mute' });
    expect(native.renderPart.mock.calls.map(c => (c[0] as unknown as { kind: string }).kind)).toEqual(['image', 'video', 'image']);
    expect(native.joinParts.mock.calls[0][0].volume).toBe(0);
    expect((native.deleteSource.mock.calls as unknown as string[][]).filter(c => c[0].includes('print-'))).toHaveLength(2);
});
test('a piece lost by the system is developed again', async () => {
    await buildFilm([clip('lost')], {}, settings);
    native.joinParts.mockRejectedValueOnce(new Error('Исходник не найден'));
    await expect(buildFilm([clip('lost')], {}, settings)).resolves.toMatchObject({ success: true });
    expect(native.renderPart).toHaveBeenCalledTimes(2);
});
const shot = (id: string, patch: Partial<Shot> = {}): Shot => ({ id, negativeUri: `file:///${id}.jpg`, printUri: `file:///${id}-print.jpg`, cameraId: 'cyan-1890', strength: 1, exposure: 0, aspect: '3:4', paper: 'none', caption: '', stamp: null, seed: 3, createdAt: 1, saved: true, ...patch });
test('photos keep their films, living photos move, sheets go in as printed', () => {
    const film = defaultMiniFilm('film-8'), shots = [shot('a'), shot('b', { motionUri: 'file:///b.mp4', cameraId: 'noir-400' }), shot('c', { sheet: true, negativeUri: '' })];
    const items = filmFromShots(shots, { ...film, cut: 'burn' });
    expect(items.map(c => [c.kind, c.cameraId, c.uri, !!c.plain])).toEqual([['image', 'cyan-1890', 'file:///a.jpg', false], [undefined, 'noir-400', 'file:///b.mp4', false], ['image', 'cyan-1890', 'file:///c-print.jpg', true]]);
    expect(items.map(c => [c.enter, c.leave])).toEqual([['none', 'burn'], ['burn', 'burn'], ['burn', 'none']]);
    const cartoon = filmFromShots(shots, { ...film, tempo: 'stop', cut: 'burn' });
    expect(cartoon.every(c => c.kind === 'image' && c.move === 'none' && c.enter === 'none' && c.durationMs === 180)).toBe(true);
    const mixed = filmFromShots(Array.from({ length: 8 }, (_, i) => shot(`m${i}`)), { ...film, look: 'mixed' });
    expect(new Set(mixed.map(c => c.cameraId)).size).toBe(8);
});
test('the cutting table gets its own copies', async () => {
    const items = await copyForCutting(filmFromShots([shot('a')], defaultMiniFilm('film-8')));
    expect(items[0]).toMatchObject({ uri: 'file:///a.jpg-copy', kind: 'image' });
    expect(items[0]).not.toHaveProperty('id');
});
test('shots cut to the beat never drift away from the music', () => {
    const beat = beatMs('disco');
    let sum = 0;
    for (let i = 0; i < 60; i++) { sum += onBeat(i, beat); expect(Math.abs(sum - (i + 1) * beat)).toBeLessThan(40); }
});
test('the time machine goes forward in years and ends today', () => {
    const list = timeMachine(shot('a')), years = list.slice(0, -1).map(c => Number(c.label));
    expect(years).toEqual([...years].sort((a, b) => a - b));
    expect(list[list.length - 1]).toMatchObject({ label: 'Сегодня', cameraId: 'studio' });
});
test('knocks follow trimming and speed, words become an overlay', () => {
    const { request, lines } = describePart(clip('k', { cameraId: 'vhs-80', jolts: [500, 2000], trimStartMs: 1000, speed: 2, label: ' Берлин ' }), settings);
    expect(request.uniforms).toMatchObject({ uJoltA: .5, uJoltB: 0 });
    expect(lines.map(l => l.style)).toEqual(['tape', 'label']);
    expect(lines[1].main).toBe('Берлин');
});

test('a clip of the ordinary camera goes into the film untouched, anything else is developed', () => {
    const clip: RecordedChunk = { id: 'r', uri: 'file:///r.mp4', durationMs: 3000, fileSizeBytes: 9, createdAt: 1, cameraId: 'clean', width: 1080, height: 1920, hasAudio: true };
    const base = { cameraId: 'clean', strength: 1, quality: '1080' as const, audioMode: 'auto' as const, videoAspect: '9:16' as const, stampMode: 'auto' as const, stampYear: 'camera' as const, stampText: '', tapeScreen: 'auto' as const, eventText: '' };
    expect(isRaw(clip, base)).toBe(true);
    for (const patch of [{ cameraId: 'film-8' }, { trimEndMs: 900 }, { speed: 2 }, { enter: 'black' as const }, { place: 'Рим' }, { label: 'Привет' }, { adjust: { hdr: .5 } }, { exposure: .2 }, { width: 1280 }, { hasAudio: false }]) expect(isRaw({ ...clip, ...patch }, base)).toBe(false);
    expect(isRaw({ ...clip, cameraId: 'film-8', plain: true }, base)).toBe(true);
    // The ordinary camera never gets old-camera sound, whatever was chosen for the retro ones.
    expect(isRaw(clip, { ...base, audioMode: 'vintage' })).toBe(true);
    expect(isRaw({ ...clip, cameraId: 'film-8' }, { ...base, audioMode: 'vintage' })).toBe(false);
});
