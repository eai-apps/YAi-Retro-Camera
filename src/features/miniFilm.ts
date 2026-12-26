import { RetroExport } from '../../modules/retro-export';
import { cameraById, cameras } from '../cameras';
import { Aspect } from '../engine/effect';
import { Cut, ExportResult, FilmPlan, Move, RecordedChunk } from '../recorder/types';
import { buildFilm, FilmSettings, preparePart } from './filmExport';
import { Shot } from './lab';

export type Tempo = 'calm' | 'normal' | 'fast' | 'stop' | 'beat';
export const tempos: { id: Tempo; label: string; ms: number }[] = [{ id: 'calm', label: 'Неспешно', ms: 3200 }, { id: 'normal', label: 'Обычно', ms: 2000 }, { id: 'beat', label: 'В ритм музыки', ms: 1000 }, { id: 'fast', label: 'Быстро', ms: 700 }, { id: 'stop', label: 'Мультфильм', ms: 180 }];
export interface MiniFilm { tempo: Tempo; look: 'own' | 'mixed' | 'one'; cameraId: string; moving: boolean; cut: Cut; aspect: Aspect; plan: FilmPlan }
export const defaultMiniFilm = (cameraId: string): MiniFilm => ({ tempo: 'normal', look: 'own', cameraId, moving: true, cut: 'none', aspect: '9:16', plan: { music: 'road', musicVolume: .8, title: '', finale: '' } });
/** Length of one shot that lands on the beat of our own tunes (bpm from scripts/make-music.py). */
const bars: Record<string, number> = { cinema: 3 * 60 / 168, road: 2 * 60 / 112, lofi: 2 * 60 / 76, neon: 2 * 60 / 104, disco: 2 * 60 / 118, dream: 2 * 60 / 66 };
export const beatMs = (music?: string) => (bars[music ?? ''] ?? 1) * 1000;
/** Whole film frames whose sum never drifts away from the music. */
export const onBeat = (i: number, beat: number) => Math.round((Math.round((i + 1) * beat * .03) - Math.round(i * beat * .03)) / .03);
const drift: Move[] = ['in', 'right', 'out', 'left', 'rise'];
/** Photos and living photos in the chosen order become pieces of a film. */
export function filmFromShots(shots: Shot[], film: MiniFilm): RecordedChunk[] {
    const beat = film.tempo === 'beat' ? beatMs(film.plan.music) : 0;
    const ms = tempos.find(t => t.id === film.tempo)!.ms, cartoon = film.tempo === 'stop', cut = cartoon || ms < 700 ? 'none' : film.cut;
    // Neighbouring frames never share a camera; the plain studio looks are skipped.
    const reel = cameras.filter(c => c.group !== 'Фотосессия');
    return shots.map((shot, i) => {
        const clip = !!shot.motionUri && !cartoon && film.tempo !== 'fast' && !beat, plain = !clip && (!!shot.sheet || !!shot.secondUri);
        const cameraId = film.look === 'one' ? film.cameraId : film.look === 'mixed' ? reel[(i * 7 + shot.seed) % reel.length].id : shot.cameraId;
        return {
            id: `mini${i}`, kind: clip ? undefined : 'image', uri: clip ? shot.motionUri! : plain ? shot.printUri : shot.editedUri ?? shot.negativeUri, thumbnailUri: shot.printUri,
            durationMs: clip ? 2400 : beat ? onBeat(i, beat) : ms, fileSizeBytes: 1, createdAt: shot.createdAt, cameraId, plain, noStamp: !shot.stamp || film.look !== 'own',
            strength: shot.strength, exposure: shot.exposure, adjust: shot.adjust, lens: shot.lens,
            move: clip || !film.moving || cartoon ? 'none' : drift[i % drift.length], enter: i ? cut : 'none', leave: i < shots.length - 1 ? cut : 'none',
        };
    });
}
/** Tricks are watched on a phone: Full HD is enough even when the camera records 4K. */
const light = (base: FilmSettings) => base.quality === '4k' ? '1080' as const : base.quality;
const forFilm = (base: FilmSettings, aspect: Aspect): FilmSettings => ({ ...base, videoAspect: aspect, audioMode: base.audioMode === 'mute' ? 'mute' : 'live' });
export const buildMiniFilm = (shots: Shot[], film: MiniFilm, base: FilmSettings, onProgress: (p: number) => void): Promise<ExportResult> =>
    buildFilm(filmFromShots(shots, film), film.plan, forFilm(base, film.aspect), onProgress, false, film.tempo === 'beat' ? Math.round(Math.round(beatMs(film.plan.music) * 2 * .03) / .03) : undefined);
/** The cutting table owns its files, so photos stay in the laboratory whatever happens there. */
export async function copyForCutting(chunks: RecordedChunk[]): Promise<Omit<RecordedChunk, 'id'>[]> {
    const out: Omit<RecordedChunk, 'id'>[] = [];
    for (const { id: _id, ...c } of chunks) {
        const file = await RetroExport.duplicateSource(c.uri, c.kind === 'image' ? 'photo' : 'video');
        out.push({ ...c, uri: file.uri, fileSizeBytes: file.sizeBytes, thumbnailUri: c.kind === 'image' ? file.uri : file.thumbnailUri, durationMs: c.kind === 'image' ? c.durationMs : file.durationMs });
    }
    return out;
}
const motionChunk = (shot: Shot): RecordedChunk => ({ id: shot.id, uri: shot.motionUri!, durationMs: 2500, fileSizeBytes: 1, createdAt: shot.createdAt, cameraId: shot.cameraId, strength: shot.strength, exposure: shot.exposure, adjust: shot.adjust, lens: shot.lens, noStamp: !shot.stamp });
/** The moving half of a living photo, developed on the same film as the print. */
export const developMotion = (shot: Shot, base: FilmSettings) => preparePart(motionChunk(shot), { ...forFilm(base, shot.aspect), quality: light(base) });
/** Four moments of one move, rocked back and forth: the picture gets depth without glasses. */
export async function buildSwing(shot: Shot, base: FilmSettings, onProgress: (p: number) => void): Promise<ExportResult> {
    const stills = await RetroExport.frames(shot.motionUri!, [150, 550, 950, 1350]);
    try {
        const order = [0, 1, 2, 3, 2, 1];
        const chunks = Array.from({ length: 24 }, (_, i): RecordedChunk => ({ ...motionChunk(shot), id: `s${i}`, kind: 'image', uri: stills[order[i % 6]].uri, durationMs: 130, noStamp: true }));
        return await buildFilm(chunks, {}, { ...forFilm(base, shot.aspect), quality: light(base) }, onProgress);
    } finally { for (const f of stills) await RetroExport.deleteSource(f.uri).catch(() => undefined); }
}

const still = (shot: Shot, id: string, patch: Partial<RecordedChunk>): RecordedChunk => ({ id, kind: 'image', uri: shot.editedUri || shot.negativeUri || shot.printUri, durationMs: 1000, fileSizeBytes: 1, createdAt: shot.createdAt, noStamp: true, ...patch });
/** One photo travels from the nineteenth century to today. */
export const ages = ['cyan-1890', 'silent-20', 'techni-55', 'noir-400', 'film-8', 'golden-77', 'vhs-80', 'disposable', 'dv-01', 'phone-06'];
export function timeMachine(shot: Shot): RecordedChunk[] {
    const beat = beatMs('neon'), last = ages.length;
    return [...ages.map((cameraId, i) => still(shot, `t${i}`, { cameraId, label: cameraById(cameraId).year, durationMs: onBeat(i, beat), leave: i === last - 1 ? 'flash' as const : 'none' as const })),
        still(shot, 'now', { cameraId: 'studio', label: 'Сегодня', durationMs: onBeat(last, beat) + onBeat(last + 1, beat), enter: 'flash', move: 'in' })];
}
export const buildTimeMachine = (shot: Shot, base: FilmSettings, onProgress: (p: number) => void) =>
    buildFilm(timeMachine(shot), { music: 'neon', musicVolume: .8 }, { ...forFilm(base, '9:16'), quality: light(base) }, onProgress);
/** Bare picture, a flash, and the same picture on film. */
export const buildReveal = (shot: Shot, base: FilmSettings, onProgress: (p: number) => void) => buildFilm([
    still(shot, 'was', { plain: true, label: 'Было', durationMs: 1500, leave: 'flash' }),
    still(shot, 'now', { cameraId: shot.cameraId, strength: shot.strength, exposure: shot.exposure, adjust: shot.adjust, lens: shot.lens, label: 'Стало', durationMs: 3000, enter: 'flash', move: 'in' }),
], { music: 'lofi', musicVolume: .8 }, { ...forFilm(base, '9:16'), quality: light(base) }, onProgress);
/** Forward and back again, twice. */
export async function buildBoomerang(shot: Shot, base: FilmSettings, onProgress: (p: number) => void): Promise<ExportResult> {
    const count = 14, frames = await RetroExport.frames(shot.motionUri!, Array.from({ length: count }, (_, i) => 200 + i * 100));
    try {
        const once = [...Array(count).keys(), ...[...Array(count - 2).keys()].map(i => count - 2 - i)];
        const chunks = [...once, ...once].map((n, i): RecordedChunk => ({ ...motionChunk(shot), id: `b${i}`, kind: 'image', uri: frames[n].uri, durationMs: 67, noStamp: true }));
        return await buildFilm(chunks, { music: 'disco', musicVolume: .7 }, { ...forFilm(base, shot.aspect), quality: light(base) }, onProgress);
    } finally { for (const f of frames) await RetroExport.deleteSource(f.uri).catch(() => undefined); }
}
