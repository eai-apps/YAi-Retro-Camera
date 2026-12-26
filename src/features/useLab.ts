import { useCallback, useEffect, useRef, useState } from 'react';
import { RetroExport } from '../../modules/retro-export';
import { cameraById, Paper } from '../cameras';
import { anaglyph, developFrame, editedNegative, encodeJpeg, printOn } from '../engine/develop';
import { cropTo, MOST_EYES, noEdit } from '../engine/edit';
import { aspectRatio } from '../engine/effect';
import { FilmSettings } from './filmExport';
import { isHidden, NEVER, ROLL } from './extras';
import { ages, developMotion } from './miniFilm';
import { newId, orphanFiles, parseLab, Shot } from './lab';

/** A print must stay sharp when it is enlarged on the screen. */
const PRINT = 2400, FINAL = 4096;
type Recipe = Pick<Shot, 'negativeUri' | 'secondUri' | 'motionUri' | 'adjust' | 'lens' | 'jolt' | 'maskUri' | 'backdrop' | 'edit' | 'readyAt' | 'cameraId' | 'strength' | 'exposure' | 'aspect' | 'paper' | 'caption' | 'stamp' | 'seed'>;
async function print(recipe: Recipe, longSide: number) {
    const frame = await developFrame(recipe.negativeUri, { camera: cameraById(recipe.cameraId), strength: recipe.strength, exposure: recipe.exposure, adjust: recipe.adjust, lens: recipe.lens, jolt: recipe.jolt, maskUri: recipe.maskUri, backdrop: recipe.backdrop, edit: recipe.edit, aspect: recipe.aspect,
        stamp: recipe.stamp, secondUri: recipe.secondUri, longSide, seed: recipe.seed });
    return printOn(recipe.paper, [frame], recipe.caption, longSide, [], (recipe as Shot).createdAt);
}
async function toGallery(shot: Shot | (Recipe & { createdAt: number }), film: FilmSettings) {
    if (!shot.motionUri) { await RetroExport.writeImage(encodeJpeg(await print(shot, FINAL)), 'gallery'); return; }
    // A living photo: the picture and its movement in one gallery item.
    const clip = await developMotion({ ...shot, id: 'motion', printUri: '', saved: false } as Shot, film);
    const still = await RetroExport.writeImage(encodeJpeg(await print({ ...shot, paper: 'none' }, FINAL)), 'print');
    try { await RetroExport.writeMotionPhoto(still.uri, clip); } finally { await RetroExport.deleteSource(still.uri).catch(() => undefined); }
}
export function useLab(film: FilmSettings & { autoSave: boolean; redEyes: boolean }) {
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
        if (recipe.backdrop && recipe.backdrop !== 'none' && !recipe.maskUri) {
            // The cinema effect needs somebody in front; an empty street stays sharp.
            const found = await RetroExport.personMask(recipe.negativeUri).catch(e => { console.warn('person', e); return { uri: '', coverage: 0 }; });
            if (found.coverage < .015) { if (found.uri) await RetroExport.deleteSource(found.uri).catch(() => undefined); recipe = { ...recipe, backdrop: undefined }; } else recipe = { ...recipe, maskUri: found.uri };
        }
        let editedUri: string | undefined;
        if (filmRef.current.redEyes && recipe.cameraId !== 'clean' && !recipe.edit && !recipe.secondUri) {
            const found = await RetroExport.eyesOf(recipe.negativeUri).catch(e => { console.warn('eyes', e); return null; });
            if (found?.eyes.length) {
                let r = aspectRatio(recipe.aspect);
                if (found.width > found.height && r < 1) r = 1 / r;
                recipe = { ...recipe, edit: { ...noEdit(cropTo([0, 0, 1, 1], found.width, found.height, r)), eyes: found.eyes.slice(0, MOST_EYES) } };
                editedUri = (await RetroExport.writeImage(encodeJpeg(await editedNegative(recipe, PRINT), 92), 'print')).uri;
            }
        }
        const printed = await RetroExport.writeImage(encodeJpeg(await print(recipe, PRINT), 90), 'print');
        let saved = false;
        // The negative is safe in the catalogue before the slower full-size work starts.
        const shot: Shot = { ...recipe, editedUri, id: newId(), printUri: printed.uri, createdAt, saved };
        await store([shot, ...latest.current]);
        onPrint?.(shot);
        // Film that is still in the camera goes to the gallery on the day it is developed.
        if (save && !shot.readyAt) {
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
        if (recipe.backdrop && recipe.backdrop !== 'none' && !recipe.maskUri) {
            const found = await RetroExport.personMask(old.negativeUri);
            if (found.coverage < .015) { if (found.uri) await RetroExport.deleteSource(found.uri).catch(() => undefined); throw new Error('На снимке не нашлось человека. Фон можно менять только на портретах.'); }
            recipe.maskUri = found.uri;
        }
        const printed = await RetroExport.writeImage(encodeJpeg(await print(recipe, PRINT), 90), 'print');
        const fresh = 'edit' in patch, edited = !fresh ? old.editedUri : recipe.edit ? (await RetroExport.writeImage(encodeJpeg(await editedNegative(recipe, PRINT), 92), 'print')).uri : undefined;
        const next: Shot = { ...recipe, editedUri: edited, printUri: printed.uri, saved: false };
        await store(latest.current.map(s => s.id === id ? next : s));
        if (fresh && old.editedUri) await RetroExport.deleteSource(old.editedUri).catch(() => undefined);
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
        for (const s of chosen) frames.push(await developFrame(s.negativeUri, { camera: cameraById(s.cameraId), strength: s.strength, exposure: s.exposure, adjust: s.adjust, lens: s.lens, maskUri: s.maskUri, backdrop: s.backdrop, edit: s.edit, aspect: s.aspect, stamp: null, secondUri: s.secondUri, longSide: 1100, seed: s.seed }));
        const data = encodeJpeg(await printOn(paper, frames, caption, FINAL));
        await RetroExport.writeImage(data, 'gallery');
        const printed = await RetroExport.writeImage(data, 'print');
        const made: Shot = { ...chosen[0], id: newId(), negativeUri: '', edit: undefined, editedUri: undefined, secondUri: undefined, motionUri: undefined, maskUri: undefined, printUri: printed.uri, paper, caption, createdAt: Date.now(), saved: true, sheet: true };
        await store([made, ...latest.current]);
        return made;
    }), [inTurn, store]);
    /** A picture without a negative: collected sheets and tricks. */
    const keep = useCallback(async (from: Shot, data: string, paper: Paper) => {
        await RetroExport.writeImage(data, 'gallery');
        const printed = await RetroExport.writeImage(data, 'print');
        const made: Shot = { ...from, id: newId(), negativeUri: '', edit: undefined, editedUri: undefined, secondUri: undefined, motionUri: undefined, maskUri: undefined, backdrop: undefined, printUri: printed.uri, paper, caption: '', createdAt: Date.now(), saved: true, sheet: true, favorite: false };
        await store([made, ...latest.current]);
        return made;
    }, [store]);
    /** The same frame on nine films of nine decades. */
    const eras = useCallback((id: string) => inTurn(async () => {
        const shot = latest.current.find(s => s.id === id);
        if (!shot || shot.sheet) return undefined;
        const list = ages.filter(a => a !== 'golden-77').map(cameraById), frames = [];
        for (const camera of list) frames.push(await developFrame(shot.negativeUri, { camera, strength: 1, edit: shot.edit, aspect: '3:4', stamp: null, longSide: 900, seed: shot.seed }));
        return keep(shot, encodeJpeg(await printOn('eras', frames, '', FINAL, list.map(c => c.year))), 'eras');
    }), [inTurn, keep]);
    const glasses = useCallback((id: string) => inTurn(async () => {
        const shot = latest.current.find(s => s.id === id);
        if (!shot?.motionUri) return undefined;
        const pair = await RetroExport.frames(shot.motionUri, [500, 850]);
        try { return await keep(shot, encodeJpeg(await anaglyph(pair[0].uri, pair[1].uri)), 'none'); }
        finally { for (const f of pair) await RetroExport.deleteSource(f.uri).catch(() => undefined); }
    }), [inTurn, keep]);
    /** Develops the roll in the camera, whether it is full or not. */
    const developRoll = useCallback(() => inTurn(() => store(latest.current.map(s => s.readyAt === NEVER ? { ...s, readyAt: Date.now() } : s))), [inTurn, store]);
    const autoSave = film.autoSave;
    /** Shots whose time has come: a full roll is developed by itself, then everything due goes to the gallery. */
    useEffect(() => {
        if (!loaded) return;
        const look = () => {
            if (latest.current.filter(s => s.readyAt === NEVER).length >= ROLL) { void developRoll(); return; }
            const due = latest.current.filter(s => s.readyAt && !isHidden(s, Date.now()));
            if (!due.length) return;
            void inTurn(async () => {
                await store(latest.current.map(s => due.some(d => d.id === s.id) ? { ...s, readyAt: undefined } : s));
                if (autoSave) for (const d of due) { await toGallery(d, filmRef.current); await store(latest.current.map(s => s.id === d.id ? { ...s, saved: true } : s)); }
            }).catch(e => console.warn('due', e));
        };
        look();
        const timer = setInterval(look, 20000);
        return () => clearInterval(timer);
    }, [loaded, shots.length, developRoll, inTurn, store, autoSave]);
    const mark = useCallback((id: string, favorite: boolean) => inTurn(() => store(latest.current.map(s => s.id === id ? { ...s, favorite } : s))), [inTurn, store]);
    const remove = useCallback((ids: string[]) => inTurn(async () => {
        const gone = latest.current.filter(s => ids.includes(s.id)), rest = latest.current.filter(s => !ids.includes(s.id));
        await store(rest);
        for (const uri of new Set(gone.flatMap(s => orphanFiles(s, rest)))) await RetroExport.deleteSource(uri).catch(() => undefined);
    }), [inTurn, store]);
    return { shots, loaded, add, reprint, saveToGallery, sheet, eras, glasses, developRoll, mark, remove };
}
export type Lab = ReturnType<typeof useLab>;
