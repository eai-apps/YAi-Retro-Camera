import { SessionManager, StorageAdapter, CameraDriver, NativeExporterAdapter } from '../SessionManager';
import { cameraById } from '../../cameras';
import { RecordedChunk, SessionCatalog, SHOOT_GAP_MS, shoots, shownMs, splitChunk } from '../types';

let now = 1_800_000_000_000;
beforeEach(() => { now = 1_800_000_000_000; jest.spyOn(Date, 'now').mockImplementation(() => now); });
afterEach(() => jest.restoreAllMocks());
function setup(catalog: SessionCatalog | null = null) {
    const storage: jest.Mocked<StorageAdapter> = { saveSession: jest.fn().mockResolvedValue(undefined), loadSession: jest.fn(), loadCurrentSession: jest.fn().mockResolvedValue(catalog), verifyFile: jest.fn().mockResolvedValue({ exists: true, sizeBytes: 9 }), deleteFile: jest.fn().mockResolvedValue(undefined) };
    const camera: jest.Mocked<CameraDriver> = { startRecording: jest.fn().mockResolvedValue(undefined), stopRecording: jest.fn() };
    const exporter: jest.Mocked<NativeExporterAdapter> = { exportChunks: jest.fn().mockResolvedValue({ success: true, outputUri: 'content://film', durationMs: 9 }) };
    const manager = new SessionManager(cameraById('clean'), { storage, cameraDriver: camera, nativeExporter: exporter });
    const shoot = async (name: string, minutes = 1) => { now += minutes * 60000; camera.stopRecording.mockResolvedValue({ uri: `file:///${name}.mp4`, durationMs: 2000, sizeBytes: 9 }); await manager.startRecording(); expect(await manager.pauseRecording()).toBe(true); };
    const names = (list: RecordedChunk[]) => list.map(c => c.uri.slice(8, -4));
    return { manager, storage, exporter, shoot, names };
}
test('clips shot this evening are not glued to those shot by day', async () => {
    const { manager, exporter, shoot, names } = setup();
    await shoot('day1'); await shoot('day2'); await shoot('evening1', 180); await shoot('evening2');
    expect(names(manager.getFilm())).toEqual(['evening1', 'evening2']);
    expect(names(manager.getChunks()).sort()).toEqual(['day1', 'day2', 'evening1', 'evening2']);
    await manager.exportAndStitch();
    expect(names(exporter.exportChunks.mock.calls[0][0].chunks)).toEqual(['evening1', 'evening2']);
});
test('after a finished film the next recording starts a new one, even a minute later', async () => {
    const { manager, shoot, names } = setup();
    await shoot('a'); await manager.setPlan({ title: 'Лето' }); await manager.exportAndStitch(); await shoot('b');
    expect(names(manager.getFilm())).toEqual(['b']); expect(manager.getPlan()).toEqual({}); expect(manager.getChunks()).toHaveLength(2);
});
test('any clips can be picked in any order and nothing is deleted', async () => {
    const { manager, storage, exporter, shoot, names } = setup();
    await shoot('a'); await shoot('b'); await shoot('c');
    const id = (n: string) => manager.getChunks().find(c => c.uri.includes(`/${n}.`))!.id;
    expect(await manager.arrange([id('c'), id('a')])).toBe(true);
    await manager.exportAndStitch();
    expect(names(exporter.exportChunks.mock.calls[0][0].chunks)).toEqual(['c', 'a']);
    expect(manager.getTotalDurationMs()).toBe(4000); expect(storage.deleteFile).not.toHaveBeenCalled();
    await manager.arrange([]); expect((await manager.exportAndStitch()).error).toMatch(/Отметь/);
});
test('the draft of an older version opens with the last occasion only', async () => {
    const chunk = (id: string, createdAt: number): RecordedChunk => ({ id, uri: `file:///${id}.mp4`, durationMs: 1000, fileSizeBytes: 9, createdAt });
    const { manager, names } = setup({ sessionId: 's', createdAt: 1, cameraProfileId: 'film-8', totalDurationMs: 0, chunks: [chunk('old', 1000), chunk('new1', 1e9), chunk('new2', 1e9 + 60000)] });
    await manager.initialize();
    expect(names(manager.getFilm())).toEqual(['new1', 'new2']); expect(manager.getChunks()).toHaveLength(3);
});
test('a clip is cut or frozen and the shared source lives while one half needs it', async () => {
    const { manager, storage, shoot } = setup();
    await shoot('a'); await shoot('b');
    const c = manager.getChunks()[0];
    expect(await manager.replaceChunk(c.id, splitChunk(c, 800, { uri: 'file:///s.jpg', sizeBytes: 3, holdMs: 1500 }))).toBe(true);
    const film = manager.getFilm();
    expect(film.map(shownMs)).toEqual([800, 1500, 1200, 2000]); expect(new Set(film.map(x => x.id)).size).toBe(4);
    await manager.removeChunks([film[0].id]); expect(storage.deleteFile).not.toHaveBeenCalled();
    await manager.removeChunks([film[2].id]); expect((storage.deleteFile as jest.Mock).mock.calls).toEqual([['file:///a.mp4']]);
    expect(() => splitChunk(c, 50)).toThrow(/близко/);
});
test('occasions are separated by a long pause', () => {
    const c = (id: string, createdAt: number) => ({ id, uri: '', durationMs: 1000, fileSizeBytes: 1, createdAt });
    expect(shoots([c('b', SHOOT_GAP_MS), c('a', 0), c('z', SHOOT_GAP_MS * 3)]).map(g => g.map(x => x.id))).toEqual([['z'], ['a', 'b']]);
});
