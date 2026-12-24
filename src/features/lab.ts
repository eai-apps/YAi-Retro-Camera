import type { Backdrop } from '../engine/backdrop';
import { Paper } from '../cameras/types';
import { Adjust, Aspect, LensId } from '../engine/effect';
import { StampLines } from '../engine/stampText';

/** One exposed frame: the clean negative plus everything needed to print it again on another film. */
export interface Shot {
    id: string;
    negativeUri: string;
    secondUri?: string;
    printUri: string;
    cameraId: string;
    strength: number;
    exposure: number;
    aspect: Aspect;
    adjust?: Adjust;
    lens?: LensId;
    /** Clean clip of a living photo. */
    motionUri?: string;
    favorite?: boolean;
    jolt?: number;
    /** Hidden until this moment, like film that is not developed yet. */
    readyAt?: number;
    /** Cut-out of the people on the negative. */
    maskUri?: string;
    backdrop?: Backdrop;
    paper: Paper;
    caption: string;
    stamp: StampLines | null;
    seed: number;
    createdAt: number;
    saved: boolean;
    /** Sheets made of several shots keep no negative of their own. */
    sheet?: boolean;
}
const isText = (v: unknown): v is string => typeof v === 'string';
export function parseLab(raw: unknown): Shot[] {
    const items = raw && typeof raw === 'object' ? (raw as { items?: unknown }).items : null;
    if (!Array.isArray(items)) return [];
    return items.filter((v): v is Shot => !!v && isText(v.id) && isText(v.printUri) && isText(v.cameraId) && Number.isFinite(v.createdAt)
        && (v.sheet === true || (isText(v.negativeUri) && v.negativeUri.startsWith('file://'))));
}
/** Files that no remaining shot refers to. */
export function orphanFiles(removed: Shot, rest: Shot[]): string[] {
    const used = new Set(rest.flatMap(s => [s.negativeUri, s.secondUri, s.printUri, s.motionUri, s.maskUri]));
    return [...new Set([removed.negativeUri, removed.secondUri, removed.printUri, removed.motionUri, removed.maskUri])].filter((u): u is string => !!u && !used.has(u));
}
export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
