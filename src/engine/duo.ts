import type { DuoLayout } from '../../modules/retro-export';

export interface Box { x: number; y: number; w: number; h: number; /** corner radius in the same units, 0 for a plain edge */ r: number }
/**
 * «corner» is 0..3 for the four corners, or 100 + row * 101 + column for a window put anywhere by the finger (both 0..100).
 * One number, so the native camera and the film of two clips need nothing new.
 */
export const duoSpot = (corner: number): [number, number] => corner < 100 ? [corner % 2, corner < 2 ? 0 : 1] : [(corner - 100) % 101 / 100, Math.floor((corner - 100) / 101) / 100];
export const duoAt = (u: number, v: number) => 100 + Math.round(Math.max(0, Math.min(1, v)) * 100) * 101 + Math.round(Math.max(0, Math.min(1, u)) * 100);
export const duoCornerMax = 100 + 100 * 101 + 100;
/** Places of the two pictures inside a frame, from the upper left corner. The same numbers live in DuoPlaces (Kotlin). */
export function duoPlaces(layout: DuoLayout, corner: number, w: number, h: number): [Box, Box] {
    if (layout === 'rows') return [{ x: 0, y: 0, w, h: h / 2, r: 0 }, { x: 0, y: h / 2, w, h: h / 2, r: 0 }];
    if (layout === 'sides') return [{ x: 0, y: 0, w: w / 2, h, r: 0 }, { x: w / 2, y: 0, w: w / 2, h, r: 0 }];
    const round = layout === 'round', short = Math.min(w, h), bw = short * (round ? .36 : .32), bh = short * (round ? .36 : .32 * 4 / 3), gap = short * .045;
    const [u, v] = duoSpot(corner), lowest = h - gap - h * .1 - bh;
    return [{ x: 0, y: 0, w, h, r: 0 }, { x: gap + (w - 2 * gap - bw) * u, y: gap + (lowest - gap) * v, w: bw, h: bh, r: round ? bw / 2 : short * .03 }];
}
