const docs: Record<string, string> = {};
const q = new URLSearchParams(location.search);
export const sample = () => `/${q.get('photo') ?? 'coffee'}.png`;
docs.settings = JSON.stringify({ welcomed: !q.has('welcome'), cameraId: q.get('camera') ?? 'film-8', mode: q.get('mode') ?? 'photo' });
if (q.has('clips')) docs.catalog = JSON.stringify({ sessionId: 's1', createdAt: 1, cameraProfileId: 'film-8', totalDurationMs: 9000, chunks: ['film-8', 'vhs-80', 'noir-400'].map((cameraId, i) => ({ id: `c${i}`, uri: `file:///c${i}.mp4`, cameraId, strength: 1, durationMs: 2100 + i * 1800, fileSizeBytes: 9, createdAt: 1 })) });
const keep = (b: string, png = false) => URL.createObjectURL(new Blob([Uint8Array.from(atob(b), c => c.charCodeAt(0))], { type: png ? 'image/png' : 'image/jpeg' }));
export const RetroExport = {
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
    exportSession: async (r: unknown) => { (window as any).exported = r; await new Promise(ok => setTimeout(ok, 1500)); return { success: true, outputUri: 'content://2', durationMs: 5000, width: 1080, height: 1920 }; },
};
