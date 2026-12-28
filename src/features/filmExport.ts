import { PartRequest, RetroExport } from '../../modules/retro-export';
import { cameraById } from '../cameras';
import { stampOverlay, titleCard } from '../engine/develop';
import { aspectRatio, effectUniforms, effectValues, isNeutral, lookFor, uniformNames } from '../engine/effect';
import { pruneShader, unused } from '../engine/program';
import { FILM_GLSL, FILM_MSL } from '../engine/shaders.generated';
import { StampLines, stampLines } from '../engine/stampText';
import { cuts, ExportResult, FilmPlan, moves, RecordedChunk, shownMs } from '../recorder/types';
import { musicFile } from './music';
import { AppSettings } from './settings';
import { soundMode, stampChoice } from './stamp';

export type FilmSettings = Pick<AppSettings, 'cameraId' | 'strength' | 'quality' | 'audioMode' | 'videoAspect' | 'stampMode' | 'stampYear' | 'stampText' | 'tapeScreen' | 'eventText'>;
const CACHE_LIMIT = 500e6;
/** Two different 32-bit hashes in a row are plenty for a cache name. */
export function partKey(text: string): string {
    let a = 0x811c9dc5, b = 5381;
    for (let i = 0; i < text.length; i++) {
        const c = text.charCodeAt(i);
        a = Math.imul(a ^ c, 0x01000193) >>> 0;
        b = (Math.imul(b, 33) + c) >>> 0;
    }
    return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0') + text.length.toString(36);
}
/** Full description of one piece. Equal descriptions give the same key, so nothing is developed twice. */
export function describePart(chunk: RecordedChunk, settings: FilmSettings) {
    const camera = cameraById(chunk.cameraId ?? settings.cameraId), image = chunk.kind === 'image';
    const look = chunk.plain ? lookFor({}, { bars: chunk.bars }) : lookFor(camera.filterConfig, { ...chunk, strength: chunk.strength ?? settings.strength });
    look.move = image ? moves[chunk.move ?? 'none'] : 0;
    look.enter = cuts[chunk.enter ?? 'none'];
    look.leave = cuts[chunk.leave ?? 'none'];
    if (look.move || look.enter || look.leave) look.length = shownMs(chunk) / 1000;
    const start = chunk.trimStartMs ?? 0, marks = (chunk.jolts ?? []).map(t => (t - start) / 1000 / (chunk.speed || 1)).filter(t => t > 0).slice(0, 3);
    if (!image && !chunk.plain) marks.forEach((t, i) => { look[['joltA', 'joltB', 'joltC'][i]] = t; });
    const off = unused(effectValues(look));
    // The ordinary camera takes no writing meant for the retro cameras; a place saved with the clip itself stays.
    const words = camera.id === 'clean' ? { ...settings, stampMode: 'auto' as const, stampText: '', eventText: '' } : settings;
    const stamp = chunk.plain || chunk.noStamp ? null
        : stampLines(camera.stamp, camera.year, { ...stampChoice(words, camera, chunk.place, chunk.coords), ...chunk.event !== undefined ? { event: chunk.event } : {} }, image ? chunk.createdAt : chunk.createdAt - chunk.durationMs + start, !image);
    const lines: StampLines[] = [...stamp ? [stamp] : [], ...chunk.label?.trim() ? [{ style: 'label' as const, main: chunk.label.trim().slice(0, 60), second: '', top: '' }] : []];
    const sound = image ? 'mute' as const : chunk.plain || camera.id === 'clean' ? (settings.audioMode === 'mute' ? 'mute' as const : 'live' as const) : soundMode(settings.audioMode, camera);
    const request: PartRequest = {
        key: '', uri: chunk.uri, kind: image ? 'image' : 'video', aspect: settings.videoAspect, quality: settings.quality,
        fps: Math.min(chunk.plain ? 30 : camera.fps, chunk.cine ? 24 : 60), ...chunk.cine ? { depth: chunk.cine } : {}, speed: chunk.speed ?? 1, durationMs: Math.round(shownMs(chunk)), trimStartMs: Math.round(chunk.trimStartMs ?? 0), trimEndMs: Math.round(chunk.trimEndMs ?? 0),
        audioMode: sound, sound: sound === 'vintage' ? camera.sound : {}, uniforms: effectUniforms(look),
        fragmentShader: pruneShader(FILM_GLSL, uniformNames, off), metalShader: pruneShader(FILM_MSL, uniformNames, off), overlayUri: '',
    };
    const run = image ? undefined : { seconds: shownMs(chunk) * (chunk.speed || 1) / 1000, tapeMs: (chunk.tapeMs ?? 0) + start };
    // A title card is a fresh file every time, but the same words give the same piece.
    request.key = partKey(JSON.stringify([{ ...request, uri: chunk.id.startsWith('card:') ? chunk.id : request.uri }, lines, run?.tapeMs]));
    return { request, lines, run };
}
const done = new Map<string, string>();
let queue: Promise<unknown> = Promise.resolve();
/** The phone develops one piece at a time. */
function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const job = queue.then(work, work);
    queue = job.catch(() => undefined);
    return job;
}
export const isReady = (chunk: RecordedChunk, settings: FilmSettings) => done.has(describePart(chunk, settings).request.key);
let ahead = false;
/** Stops only the work done in advance, never a film or a photo somebody is waiting for. */
export const stopAhead = () => { if (ahead) void RetroExport.cancelExport().catch(() => undefined); };
export function preparePart(chunk: RecordedChunk, settings: FilmSettings, inAdvance = false): Promise<string> {
    const { request, lines, run } = describePart(chunk, settings);
    return inTurn(async () => {
        const ready = done.get(request.key);
        if (ready) return ready;
        const drawn = lines.length ? await stampOverlay(lines, aspectRatio(settings.videoAspect), run) : null;
        const overlay = drawn ? (await RetroExport.writeImage(drawn.picture, 'overlay')).uri : '';
        const atlas = drawn?.ticks ? (await RetroExport.writeImage(drawn.atlas, 'overlay')).uri : '';
        ahead = inAdvance;
        try {
            const part = await RetroExport.renderPart({ ...request, overlayUri: overlay, ...drawn?.ticks ? { ticks: { ...drawn.ticks, atlasUri: atlas } } : {} });
            done.set(request.key, part.uri);
            return part.uri;
        } finally { ahead = false; for (const uri of [overlay, atlas]) if (uri) await RetroExport.deleteSource(uri).catch(() => undefined); }
    });
}
/** A clip of the ordinary camera that needs no work at all: the film can take the recording itself, every pixel of it. */
export function isRaw(chunk: RecordedChunk, settings: FilmSettings): boolean {
    if (chunk.cine || chunk.bars || chunk.kind || chunk.trimStartMs || chunk.trimEndMs || (chunk.speed ?? 1) !== 1 || (chunk.enter ?? 'none') !== 'none' || (chunk.leave ?? 'none') !== 'none' || !chunk.hasAudio) return false;
    const camera = cameraById(chunk.cameraId ?? settings.cameraId), edge = settings.quality === '4k' ? 3840 : settings.quality === '720' ? 1280 : 1920, ratio = aspectRatio(settings.videoAspect);
    const w = Math.round(ratio >= 1 ? edge : edge * ratio), h = Math.round(ratio >= 1 ? edge / ratio : edge);
    if (chunk.width !== w || chunk.height !== h) return false;
    const { lines } = describePart(chunk, settings);
    return !lines.length && (camera.id === 'clean' || soundMode(settings.audioMode, camera) !== 'vintage') && (chunk.plain || isNeutral(lookFor(camera.filterConfig, chunk)));
}
let job = 0;
/** How the last film was built, shown on the About page: a slow phone is told apart from a phone that needs the long way. */
export let lastBuild: { seconds: number; film: number; road: string; why: string } | null = null;
export function stopFilm() { job++; return RetroExport.cancelExport(); }
/** Develops what is not developed yet, then glues everything. Changing one piece costs one piece. */
export async function buildFilm(chunks: RecordedChunk[], plan: FilmPlan, settings: FilmSettings, onProgress?: (percent: number) => void, keepPrivate = false, cardMs = 2300): Promise<ExportResult> {
    const me = ++job, cards: string[] = [];
    const alive = () => { if (me !== job) throw new Error('Сборка остановлена. Все куски на месте.'); };
    const card = async (text: string): Promise<RecordedChunk> => {
        const { uri } = await RetroExport.writeImage(await titleCard(text, aspectRatio(settings.videoAspect)), 'print');
        cards.push(uri);
        return { id: `card:${text}`, kind: 'image', uri, durationMs: cardMs, fileSizeBytes: 1, createdAt: 0, noStamp: true, enter: 'black', leave: 'black', cameraId: chunks[0]?.cameraId };
    };
    try {
        const list = [...chunks];
        if (plan.title?.trim()) list.unshift(await card(plan.title));
        if (plan.finale?.trim()) list.push(await card(plan.finale));
        const total = list.reduce((sum, c) => sum + shownMs(c), 0);
        const make = async () => {
            const parts: string[] = [];
            let passed = 0;
            const music = await musicFile(plan.music);
            const audible = settings.audioMode !== 'mute';
            const join = (pieces: string[], onlyGlue: boolean) => inTurn(() => RetroExport.joinParts({ parts: pieces, onlyGlue, volume: audible ? plan.ownVolume ?? 1 : 0, musicUri: music, musicVolume: (plan.musicVolume ?? .7) * (plan.voice ? .45 : 1), voiceUri: plan.voice ?? '', voiceVolume: 1, private: keepPrivate }));
            if (list.every(c => isRaw(c, settings))) {
                // The phone may have recorded the clips differently; then they are developed like all others.
                try { return await join(list.map(c => c.uri), true); } catch (e) { alive(); console.warn('raw film', e); }
            }
            for (const chunk of list) {
                alive();
                const before = passed, size = shownMs(chunk);
                const watch = setInterval(() => { RetroExport.exportProgress().then(p => { if (p >= 0 && me === job) onProgress?.(Math.round((before + size * p / 100) / total * 92)); }).catch(() => undefined); }, 300);
                try {
                    parts.push(await preparePart(chunk, settings).catch(async e => {
                        // A codec can still be held by the camera or another app: one calm retry, never after "stop".
                        console.warn('part', e);
                        alive();
                        await new Promise(ok => setTimeout(ok, 1500));
                        alive();
                        return preparePart(chunk, settings);
                    }));
                } finally { clearInterval(watch); }
                passed += size;
                onProgress?.(Math.round(passed / total * 92));
            }
            alive();
            return join(parts, false);
        };
        let result: ExportResult;
        const began = Date.now();
        try { result = await make(); } catch (e) {
            // The system may have cleaned the cache; develop everything once more before giving up.
            if (me !== job || !/не найден/i.test(e instanceof Error ? e.message : '')) throw e;
            done.clear();
            result = await make();
        }
        lastBuild = { seconds: Math.round((Date.now() - began) / 1000), film: Math.round(total / 1000), ...RetroExport.exportRoad?.() ?? { road: '', why: '' } };
        onProgress?.(100);
        return result;
    } finally {
        for (const uri of cards) await RetroExport.deleteSource(uri).catch(() => undefined);
        if (me === job) await RetroExport.trimParts(CACHE_LIMIT).then(() => { if (done.size > 200) done.clear(); }).catch(() => undefined);
    }
}
