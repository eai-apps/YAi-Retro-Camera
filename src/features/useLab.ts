import { useCallback, useEffect, useRef, useState } from 'react';
import { RetroExport } from '../../modules/retro-export';
import { cameraById, Paper } from '../cameras';
import { developFrame, encodeJpeg, printOn } from '../engine/develop';
import { FilmSettings } from './filmExport';
import { developMotion } from './miniFilm';
import { newId, orphanFiles, parseLab, Shot } from './lab';

const PRINT = 1400, FINAL = 3600;
type Recipe = Pick<Shot, 'negativeUri' | 'secondUri' | 'motionUri' | 'adjust' | 'lens' | 'cameraId' | 'strength' | 'exposure' | 'aspect' | 'paper' | 'caption' | 'stamp' | 'seed'>;
async function print(recipe: Recipe, longSide: number) {
    const frame = await developFrame(recipe.negativeUri, { camera: cameraById(recipe.cameraId), strength: recipe.strength, exposure: recipe.exposure, adjust: recipe.adjust, lens: recipe.lens, aspect: recipe.aspect,
        stamp: recipe.stamp, secondUri: recipe.secondUri, longSide, seed: recipe.seed });
    return printOn(recipe.paper, [frame], recipe.caption, longSide);
}
async function toGallery(shot: Shot | (Recipe & { createdAt: number }), film: FilmSettings) {
    if (!shot.motionUri) { await RetroExport.writeImage(encodeJpeg(await print(shot, FINAL)), 'gallery'); return; }
    // A living photo: the picture and its movement in one gallery item.
    const clip = await developMotion({ ...shot, id: 'motion', printUri: '', saved: false } as Shot, film);
    const still = await RetroExport.writeImage(encodeJpeg(await print({ ...shot, paper: 'none' }, FINAL)), 'print');
    try { await RetroExport.writeMotionPhoto(still.uri, clip); } finally { await RetroExport.deleteSource(still.uri).catch(() => undefined); }
}
export function useLab(film: FilmSettings) {
    const filmRef = useRef(film);
    filmRef.current = film;
    const [shots, setShots] = useState<Shot[]>([]);
    const [loaded, setLoaded] = useState(false);
    const latest = useRef<Shot[]>([]);
    const queue = useRef<Promise<unknown>>(Promise.resolve());
    const store = useCallback(async (next: Shot[]) => {
        await RetroExport.saveDocument('lab', JSON.stringify({ version: 1, items: next }));
        latest.current = next;
        setShots(next);
    }, []);
    /** The darkroom works on one print at a time: large pictures must not share memory. */
    const inTurn = useCallback(<T,>(work: () => Promise<T>): Promise<T> => {
        const job = queue.current.then(work, work);
        queue.current = job.catch(() => undefined);
        return job;
    }, []);
    useEffect(() => {
        let alive = true;
        RetroExport.loadDocument('lab').then(raw => { if (alive && raw) { latest.current = parseLab(JSON.parse(raw)); setShots(latest.current); } })
            .catch(e => console.warn('lab', e)).finally(() => { if (alive) setLoaded(true); });
        return () => { alive = false; };
    }, []);
    const add = useCallback((recipe: Recipe, createdAt: number, save: boolean, onPrint?: (shot: Shot) => void) => inTurn(async () => {
        const printed = await RetroExport.writeImage(encodeJpeg(await print(recipe, PRINT), 90), 'print');
        let saved = false;
        // The negative is safe in the catalogue before the slower full-size work starts.
        const shot: Shot = { ...recipe, id: newId(), printUri: printed.uri, createdAt, saved };
        await store([shot, ...latest.current]);
        onPrint?.(shot);
        if (save) {
            await toGallery(shot, filmRef.current);
            saved = true;
            await store(latest.current.map(s => s.id === shot.id ? { ...s, saved } : s));
        }
        return { ...shot, saved };
    }), [inTurn, store]);
    /** Prints the same negative on another film, paper or caption. */
    const reprint = useCallback((id: string, patch: Partial<Recipe>) => inTurn(async () => {
        const old = latest.current.find(s => s.id === id);
        if (!old || old.sheet) return old;
        const recipe = { ...old, ...patch };
        const printed = await RetroExport.writeImage(encodeJpeg(await print(recipe, PRINT), 90), 'print');
        const next: Shot = { ...recipe, printUri: printed.uri, saved: false };
        await store(latest.current.map(s => s.id === id ? next : s));
        await RetroExport.deleteSource(old.printUri).catch(() => undefined);
        return next;
    }), [inTurn, store]);
    const saveToGallery = useCallback((id: string) => inTurn(async () => {
        const shot = latest.current.find(s => s.id === id);
        if (!shot || shot.sheet) return;
        await toGallery(shot, filmRef.current);
        await store(latest.current.map(s => s.id === id ? { ...s, saved: true } : s));
    }), [inTurn, store]);
    const sheet = useCallback((ids: string[], paper: Paper, caption: string) => inTurn(async () => {
        const chosen = ids.map(id => latest.current.find(s => s.id === id)).filter((s): s is Shot => !!s && !s.sheet);
        if (chosen.length < 2) throw new Error('Выбери хотя бы два кадра');
        const frames = [];
        for (const s of chosen) frames.push(await developFrame(s.negativeUri, { camera: cameraById(s.cameraId), strength: s.strength, exposure: s.exposure, adjust: s.adjust, lens: s.lens, aspect: s.aspect, stamp: null, secondUri: s.secondUri, longSide: 1100, seed: s.seed }));
        const data = encodeJpeg(await printOn(paper, frames, caption, FINAL));
        await RetroExport.writeImage(data, 'gallery');
        const printed = await RetroExport.writeImage(data, 'print');
        const made: Shot = { ...chosen[0], id: newId(), negativeUri: '', secondUri: undefined, motionUri: undefined, printUri: printed.uri, paper, caption, createdAt: Date.now(), saved: true, sheet: true };
        await store([made, ...latest.current]);
        return made;
    }), [inTurn, store]);
    const mark = useCallback((id: string, favorite: boolean) => inTurn(() => store(latest.current.map(s => s.id === id ? { ...s, favorite } : s))), [inTurn, store]);
    const remove = useCallback((ids: string[]) => inTurn(async () => {
        const gone = latest.current.filter(s => ids.includes(s.id)), rest = latest.current.filter(s => !ids.includes(s.id));
        await store(rest);
        for (const uri of new Set(gone.flatMap(s => orphanFiles(s, rest)))) await RetroExport.deleteSource(uri).catch(() => undefined);
    }), [inTurn, store]);
    return { shots, loaded, add, reprint, saveToGallery, sheet, mark, remove };
}
export type Lab = ReturnType<typeof useLab>;
