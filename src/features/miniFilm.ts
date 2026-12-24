import { RetroExport } from '../../modules/retro-export';
import { cameras } from '../cameras';
import { Aspect } from '../engine/effect';
import { Cut, ExportResult, FilmPlan, Move, RecordedChunk } from '../recorder/types';
import { buildFilm, FilmSettings, preparePart } from './filmExport';
import { Shot } from './lab';

export type Tempo = 'calm' | 'normal' | 'fast' | 'stop';
export const tempos: { id: Tempo; label: string; ms: number }[] = [{ id: 'calm', label: 'Неспешно', ms: 3200 }, { id: 'normal', label: 'Обычно', ms: 2000 }, { id: 'fast', label: 'Быстро', ms: 700 }, { id: 'stop', label: 'Мультфильм', ms: 180 }];
export interface MiniFilm { tempo: Tempo; look: 'own' | 'mixed' | 'one'; cameraId: string; moving: boolean; cut: Cut; aspect: Aspect; plan: FilmPlan }
export const defaultMiniFilm = (cameraId: string): MiniFilm => ({ tempo: 'normal', look: 'own', cameraId, moving: true, cut: 'none', aspect: '9:16', plan: { music: 'road', musicVolume: .8, title: '', finale: '' } });
const drift: Move[] = ['in', 'right', 'out', 'left', 'rise'];
/** Photos and living photos in the chosen order become pieces of a film. */
export function filmFromShots(shots: Shot[], film: MiniFilm): RecordedChunk[] {
    const ms = tempos.find(t => t.id === film.tempo)!.ms, cartoon = film.tempo === 'stop', cut = cartoon || ms < 700 ? 'none' : film.cut;
    // Neighbouring frames never share a camera; the plain studio looks are skipped.
    const reel = cameras.filter(c => c.group !== 'Фотосессия');
    return shots.map((shot, i) => {
        const clip = !!shot.motionUri && !cartoon && film.tempo !== 'fast', plain = !clip && (!!shot.sheet || !!shot.secondUri);
        const cameraId = film.look === 'one' ? film.cameraId : film.look === 'mixed' ? reel[(i * 7 + shot.seed) % reel.length].id : shot.cameraId;
        return {
            id: `mini${i}`, kind: clip ? undefined : 'image', uri: clip ? shot.motionUri! : plain ? shot.printUri : shot.negativeUri, thumbnailUri: shot.printUri,
            durationMs: clip ? 2400 : ms, fileSizeBytes: 1, createdAt: shot.createdAt, cameraId, plain, noStamp: !shot.stamp || film.look !== 'own',
            strength: shot.strength, exposure: shot.exposure, adjust: shot.adjust, lens: shot.lens,
            move: clip || !film.moving || cartoon ? 'none' : drift[i % drift.length], enter: i ? cut : 'none', leave: i < shots.length - 1 ? cut : 'none',
        };
    });
}
const forFilm = (base: FilmSettings, aspect: Aspect): FilmSettings => ({ ...base, videoAspect: aspect, audioMode: base.audioMode === 'mute' ? 'mute' : 'live' });
export const buildMiniFilm = (shots: Shot[], film: MiniFilm, base: FilmSettings, onProgress: (p: number) => void): Promise<ExportResult> =>
    buildFilm(filmFromShots(shots, film), film.plan, forFilm(base, film.aspect), onProgress);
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
export const developMotion = (shot: Shot, base: FilmSettings) => preparePart(motionChunk(shot), { ...forFilm(base, shot.aspect), quality: '1080' });
/** Four moments of one move, rocked back and forth: the picture gets depth without glasses. */
export async function buildSwing(shot: Shot, base: FilmSettings, onProgress: (p: number) => void): Promise<ExportResult> {
    const stills = await RetroExport.frames(shot.motionUri!, [150, 550, 950, 1350]);
    try {
        const order = [0, 1, 2, 3, 2, 1];
        const chunks = Array.from({ length: 24 }, (_, i): RecordedChunk => ({ ...motionChunk(shot), id: `s${i}`, kind: 'image', uri: stills[order[i % 6]].uri, durationMs: 130, noStamp: true }));
        return await buildFilm(chunks, {}, { ...forFilm(base, shot.aspect), quality: '1080' }, onProgress);
    } finally { for (const f of stills) await RetroExport.deleteSource(f.uri).catch(() => undefined); }
}
