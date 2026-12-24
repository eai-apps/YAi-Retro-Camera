import { PartRequest, RetroExport } from '../../modules/retro-export';
import { cameraById } from '../cameras';
import { stampOverlay, titleCard } from '../engine/develop';
import { aspectRatio, effectUniforms, effectValues, lookFor, resolveEffect, uniformNames } from '../engine/effect';
import { pruneShader, unused } from '../engine/program';
import { FILM_GLSL, FILM_MSL } from '../engine/shaders.generated';
import { StampLines, stampLines } from '../engine/stampText';
import { cuts, ExportResult, FilmPlan, moves, RecordedChunk, shownMs } from '../recorder/types';
import { musicFile } from './music';
import { AppSettings } from './settings';

export type FilmSettings = Pick<AppSettings, 'cameraId' | 'strength' | 'quality' | 'audioMode' | 'videoAspect' | 'stampMode' | 'stampYear' | 'stampText'>;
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
    const look = chunk.plain ? resolveEffect({}) : lookFor(camera.filterConfig, { ...chunk, strength: chunk.strength ?? settings.strength });
    look.move = image ? moves[chunk.move ?? 'none'] : 0;
    look.enter = cuts[chunk.enter ?? 'none'];
    look.leave = cuts[chunk.leave ?? 'none'];
    if (look.move || look.enter || look.leave) look.length = shownMs(chunk) / 1000;
    const start = chunk.trimStartMs ?? 0, marks = (chunk.jolts ?? []).map(t => (t - start) / 1000 / (chunk.speed || 1)).filter(t => t > 0).slice(0, 3);
    if (!image && !chunk.plain) marks.forEach((t, i) => { look[['joltA', 'joltB', 'joltC'][i]] = t; });
    const off = unused(effectValues(look));
    const stamp = chunk.plain || chunk.noStamp ? null
        : stampLines(camera.stamp, camera.year, { mode: settings.stampMode, year: settings.stampYear, text: settings.stampText }, chunk.createdAt, !image);
    const lines: StampLines[] = [...stamp ? [stamp] : [], ...chunk.label?.trim() ? [{ style: 'label' as const, main: chunk.label.trim().slice(0, 60), second: '', top: '' }] : []];
    const request: PartRequest = {
        key: '', uri: chunk.uri, kind: image ? 'image' : 'video', aspect: settings.videoAspect, quality: settings.quality,
        fps: chunk.plain ? 30 : camera.fps, speed: chunk.speed ?? 1, durationMs: Math.round(shownMs(chunk)), trimStartMs: Math.round(chunk.trimStartMs ?? 0), trimEndMs: Math.round(chunk.trimEndMs ?? 0),
        audioMode: image ? 'mute' : settings.audioMode, sound: settings.audioMode === 'vintage' && !image ? camera.sound : {}, uniforms: effectUniforms(look),
        fragmentShader: pruneShader(FILM_GLSL, uniformNames, off), metalShader: pruneShader(FILM_MSL, uniformNames, off), overlayUri: '',
    };
    // A title card is a fresh file every time, but the same words give the same piece.
    request.key = partKey(JSON.stringify([{ ...request, uri: chunk.id.startsWith('card:') ? chunk.id : request.uri }, lines]));
    return { request, lines };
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
    const { request, lines } = describePart(chunk, settings);
    return inTurn(async () => {
        const ready = done.get(request.key);
        if (ready) return ready;
        const overlay = lines.length ? (await RetroExport.writeImage(await stampOverlay(lines, aspectRatio(settings.videoAspect)), 'overlay')).uri : '';
        ahead = inAdvance;
        try {
            const part = await RetroExport.renderPart({ ...request, overlayUri: overlay });
            done.set(request.key, part.uri);
            return part.uri;
        } finally { ahead = false; if (overlay) await RetroExport.deleteSource(overlay).catch(() => undefined); }
    });
}
let job = 0;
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
            const music = await musicFile(plan.music);
            const audible = settings.audioMode !== 'mute';
            return inTurn(() => RetroExport.joinParts({ parts, volume: audible ? plan.ownVolume ?? 1 : 0, musicUri: music, musicVolume: (plan.musicVolume ?? .7) * (plan.voice ? .45 : 1), voiceUri: plan.voice ?? '', voiceVolume: 1, private: keepPrivate }));
        };
        let result: ExportResult;
        try { result = await make(); } catch (e) {
            // The system may have cleaned the cache; develop everything once more before giving up.
            if (me !== job || !/не найден/i.test(e instanceof Error ? e.message : '')) throw e;
            done.clear();
            result = await make();
        }
        onProgress?.(100);
        return result;
    } finally {
        for (const uri of cards) await RetroExport.deleteSource(uri).catch(() => undefined);
        if (me === job) await RetroExport.trimParts(CACHE_LIMIT).then(() => { if (done.size > 200) done.clear(); }).catch(() => undefined);
    }
}
