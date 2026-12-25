export type Held = 'portrait' | 'landscape-left' | 'portrait-upside-down' | 'landscape-right';
const degrees: Record<Held, number> = { portrait: 0, 'landscape-left': 90, 'portrait-upside-down': 180, 'landscape-right': 270 };
/** How far the window itself is turned, in quarters. A mirrored picture turns the other way round. */
export const heldQuarters = (held: Held, mirrored: boolean) => { const q = degrees[held] / 90; return mirrored ? (4 - q) % 4 : q; };
/**
 * Point under the finger -> point on the sensor of an iPhone (0..1, sensor lying with the home button on the right).
 * x, y: place inside the visible frame, 0..1. crop: visible part of the upright picture. held: quarters from heldQuarters of a picture that is not mirrored.
 */
export function sensorPoint(x: number, y: number, crop: { x: number; y: number; w: number; h: number }, held: number, mirrored: boolean): { x: number; y: number } {
    const shown = crop.x + x * crop.w, v = crop.y + y * crop.h, u = mirrored ? 1 - shown : shown, turn = (1 + held) % 4;
    return turn === 0 ? { x: u, y: v } : turn === 1 ? { x: v, y: 1 - u } : turn === 2 ? { x: 1 - u, y: 1 - v } : { x: 1 - v, y: u };
}
