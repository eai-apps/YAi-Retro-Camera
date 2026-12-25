import { cameras } from '../../cameras';
import { describePart, FilmSettings, isRaw } from '../../features/filmExport';
import { defaultSettings, parseSettings } from '../../features/settings';
import { SessionManager } from '../SessionManager';
import { RecordedChunk } from '../types';
jest.mock('../../../modules/retro-export', () => ({ RetroExport: {} }));
jest.mock('../../engine/develop', () => ({}));
jest.mock('../../features/music', () => ({}));
const clip: RecordedChunk = { id: 'a', uri: 'file:///a.mp4', durationMs: 2000, fileSizeBytes: 5, createdAt: 1, cameraId: 'clean', hasAudio: true, width: 1080, height: 1920 };
const settings: FilmSettings = { ...defaultSettings, stampMode: 'off', audioMode: 'live' };
test('the cinema effect reaches the engine, makes 24 frames and is never skipped by gluing', () => {
    expect(isRaw(clip, settings)).toBe(true);
    const plain = describePart(clip, settings).request, cine = describePart({ ...clip, cine: .7 }, settings).request, bars = describePart({ ...clip, bars: true }, settings).request;
    expect(plain.depth).toBeUndefined();
    expect(cine).toMatchObject({ depth: .7, fps: 24 });
    expect(new Set([plain.key, cine.key, bars.key]).size).toBe(3);
    expect(bars.uniforms.uBars).toBeCloseTo(.1);
    expect(isRaw({ ...clip, cine: .7 }, settings)).toBe(false);
    expect(isRaw({ ...clip, bars: true }, settings)).toBe(false);
});
test('another camera chosen in a pause belongs to the next piece only', async () => {
    let n = 0;
    const manager = new SessionManager(cameras[0], { cameraDriver: { startRecording: async () => undefined, stopRecording: async () => ({ uri: `file:///${++n}.mp4`, durationMs: 1000, sizeBytes: 9 }) } });
    await manager.startRecording(); await manager.pauseRecording();
    manager.configure(cameras[1], { cine: .4 });
    await manager.startRecording(); await manager.pauseRecording();
    expect(manager.getFilm().map(c => [c.cameraId, c.cine])).toEqual([[cameras[0].id, undefined], [cameras[1].id, .4]]);
});
test('new choices survive a restart and nonsense on the disk does not', () => {
    expect(parseSettings({ frame: 'gold', marks: true, cine: { on: true, blur: 1, bars: true } })).toMatchObject({ frame: 'gold', marks: true, cine: { on: true, blur: 1, bars: true } });
    expect(parseSettings({ frame: 'plastic', cine: 5 })).toMatchObject({ frame: 'auto', cine: { on: false, blur: .7, bars: false } });
});
