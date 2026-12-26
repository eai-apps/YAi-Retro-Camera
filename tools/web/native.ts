// Private phone files are played by the pictures in public/.
const real = window.fetch.bind(window);
window.fetch = ((url: any, o: any) => real(typeof url === 'string' ? url.replace(/^file:\/\/\//, '/') : url, o)) as typeof fetch;
const docs: Record<string, string> = {};
const q = new URLSearchParams(location.search);
export const sample = () => `/${q.get('photo') ?? 'coffee'}.png`;
docs.settings = JSON.stringify({ welcomed: !q.has('welcome'), cameraId: q.get('camera') ?? 'film-8', mode: q.get('mode') ?? 'photo', ...JSON.parse(q.get('set') ?? '{}'), drive: q.get('drive') ?? 'single', lens: q.get('lens') ?? 'none', darkroom: q.get('dark') ?? 'off' });
if (q.has('clips')) { const now = Date.now(); docs.catalog = JSON.stringify({ sessionId: 's1', createdAt: 1, cameraProfileId: 'film-8', totalDurationMs: 9000, picks: true, chunks: ['film-8', 'cam-94', 'noir-400', 'clean', 'block-35', 'vhs-80'].map((cameraId, i) => ({ id: `c${i}`, uri: `file:///c${i}.mp4`, cameraId, strength: 1, durationMs: 2100 + i * 1800, fileSizeBytes: 9, off: i > 2, createdAt: i < 3 ? now - (3 - i) * 60000 : now - 864e5 - (6 - i) * 60000, place: i === 1 ? 'Берлин' : undefined })) }); }
if (q.has('shots')) docs.lab = JSON.stringify({ version: 1, items: ['golden-77', 'cyan-1890', 'infra-69', 'polaroid', 'techni-55', 'noir-400', 'tv-79', 'fish-85'].map((cameraId, i) => ({ id: `p${i}`, negativeUri: q.get('neg') ?? 'file:///n.jpg', printUri: `/${['coffee', 'rocket', 'chelsea'][i % 3]}.png`, cameraId, strength: 1, exposure: 0, aspect: '3:4', paper: 'none', caption: '', stamp: null, seed: 5, createdAt: Date.now() - i * 36e5, ...q.has('hidden') && i < 3 ? { readyAt: 8.64e15 } : {}, saved: true, favorite: i === 1, ...i === 2 ? { motionUri: 'file:///m.mp4' } : {} })) });
const keep = (b: string, png = false) => URL.createObjectURL(new Blob([Uint8Array.from(atob(b), c => c.charCodeAt(0))], { type: png ? 'image/png' : 'image/jpeg' }));
export const duoCamera = () => q.has('duo') ? require('./duo').Duo : null;
export const RetroExport = {
    can: { depth: () => true, pair: () => true, scene: () => true, shareTo: () => true }, shareApps: async () => ['instagram', 'telegram', 'whatsapp', 'youtube'], shareTo: async () => undefined,
    sceneOf: async () => ({ classes: [968, 969], scores: [.9, .05], light: .5, warm: .1, green: 0, blue: 0 }), joinPair: async () => ({ uri: `file:///pair${Date.now()}.mp4`, durationMs: 1800, sizeBytes: 9, thumbnailUri: sample() }),
    duoStart: async () => undefined, duoStop: async () => 'x', duoPhoto: async () => sample(),
    loadSettings: async () => docs.settings ?? null, saveSettings: async (j: string) => { docs.settings = j; },
    loadCatalog: async () => docs.catalog ?? null, saveCatalog: async (j: string) => { docs.catalog = j; },
    loadDocument: async (n: string) => docs[n] ?? null, saveDocument: async (n: string, j: string) => { docs[n] = j; },
    importMedia: async (uri: string) => ({ uri, width: 100, height: 100, sizeBytes: 1, durationMs: 1000 }),
    commitRecording: async () => ({ uri: `file:///c${Date.now()}.mp4`, durationMs: 1800, sizeBytes: 9, thumbnailUri: sample() }),
    inspectVideo: async (uri: string) => ({ uri, sizeBytes: 9, durationMs: 2500, hasAudio: true, thumbnailUri: `/${['coffee', 'rocket', 'chelsea'][Number(uri.slice(-5, -4)) || 0]}.png` }),
    writeImage: async (b: string, kind: string) => { const uri = keep(b, kind === 'overlay'); (window as any).images = [...((window as any).images ?? []), { kind, uri }]; return { uri, sizeBytes: b.length }; },
    clearOverlays: async () => undefined, deleteSource: async () => undefined, deleteMedia: async () => undefined, analyzeAudio: async () => ({}), openVideo: async () => undefined, share: async () => undefined,
    listMedia: async () => [{ uri: 'content://1', name: 'YAi_Retro_1.mp4', type: 'video', createdAt: 1798000000000, sizeBytes: 23400000 }],
    exportProgress: async () => 42, cancelExport: async () => undefined,
    renderPart: async (r: any) => { (window as any).parts = [...((window as any).parts ?? []), r]; await new Promise(ok => setTimeout(ok, 250)); return { uri: `file:///part-${r.key}.mp4`, durationMs: r.durationMs, sizeBytes: 9 }; },
    joinParts: async (r: unknown) => { (window as any).joined = r; await new Promise(ok => setTimeout(ok, 400)); return { success: true, outputUri: 'content://2', durationMs: 5000, width: 1080, height: 1920 }; },
    personMask: async () => ({ uri: 'file:///mask.png', coverage: .5 }), cameraLimits: async () => ({ sensor: true, minIso: 50, maxIso: 6400, minNs: 1e5, maxNs: 5e8, near: 10, balance: [1, 2, 3, 5, 6, 8] }), cameraManual: async (v: unknown) => { (window as any).manual = v; },
    musicActive: () => false, updateTrouble: async () => '', downloadUpdate: async () => 'a.apk', updateProgress: async () => 40, stopUpdate: async () => undefined, installUpdate: async () => 'started', cleanUpdate: async () => undefined,
    findPlace: async () => ({ lat: 52.52, lon: 13.405, city: 'Берлин' }), listenShutter: async () => undefined, onShutter: (f: any) => { (window as any).press = f; return { remove() {} }; }, freeSpace: async () => 24e9,
    trimParts: async () => undefined, extractMotion: async () => null, writeMotionPhoto: async () => ({ uri: 'content://3', sizeBytes: 9 }), duplicateSource: async (uri: string) => ({ uri, durationMs: 2400, sizeBytes: 9, thumbnailUri: uri }),
    frames: async (_: string, times: number[]) => times.map(() => ({ uri: sample(), width: 100, height: 100, sizeBytes: 9 })),
};
