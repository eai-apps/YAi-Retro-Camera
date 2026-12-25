import type { DuoLayout } from '../../modules/retro-export';

export interface Box { x: number; y: number; w: number; h: number; /** corner radius in the same units, 0 for a plain edge */ r: number }
/** Places of the two pictures inside a frame, from the upper left corner. The same numbers live in DuoPlaces (Kotlin). */
export function duoPlaces(layout: DuoLayout, corner: number, w: number, h: number): [Box, Box] {
    if (layout === 'rows') return [{ x: 0, y: 0, w, h: h / 2, r: 0 }, { x: 0, y: h / 2, w, h: h / 2, r: 0 }];
    if (layout === 'sides') return [{ x: 0, y: 0, w: w / 2, h, r: 0 }, { x: w / 2, y: 0, w: w / 2, h, r: 0 }];
    const round = layout === 'round', short = Math.min(w, h), bw = short * (round ? .36 : .32), bh = short * (round ? .36 : .32 * 4 / 3), gap = short * .045;
    return [{ x: 0, y: 0, w, h, r: 0 }, { x: corner % 2 === 0 ? gap : w - gap - bw, y: corner < 2 ? gap : h - gap - h * .1 - bh, w: bw, h: bh, r: round ? bw / 2 : short * .03 }];
}
