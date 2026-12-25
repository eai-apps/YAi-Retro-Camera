import { StampStyle } from '../cameras/types';

export type StampYear = 'camera' | 'now';
export interface StampChoice {
    mode: 'auto' | 'on' | 'off'; year: StampYear; text: string;
    /** City or any place the person wants on the recording. */
    place?: string; coords?: string;
    /** Name of the holiday, story or anything else, at the top of the picture. */
    event?: string;
    /** Camcorder screen: tape counter, speed, battery. */
    screen?: boolean;
}
export interface StampLines {
    /** 'label' is a line of text written over the picture, 'place' only the place with the date */
    style: Exclude<StampStyle, 'none'> | 'label' | 'place'; main: string; second: string; top: string;
    place?: string; coords?: string; event?: string; screen?: boolean;
    /** Moment of the first frame: the clock on a recording keeps running from here. */
    at?: number;
}
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const two = (n: number) => String(n).padStart(2, '0');
export const counterText = (ms: number) => { const t = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(t / 3600) % 10}:${two(Math.floor(t / 60) % 60)}:${two(t % 60)}`; };

/** What the camera would print on this frame, or null when nothing should be printed. */
export function stampLines(style: StampStyle, cameraYear: string, choice: StampChoice, at: number, recording = false): StampLines | null {
    if (choice.mode === 'off') return null;
    const d = new Date(at), place = choice.place?.trim().slice(0, 28), screen = !!choice.screen, event = choice.event?.trim().slice(0, 40);
    const where = { ...place ? { place, ...choice.coords ? { coords: choice.coords } : {} } : {}, ...event ? { event } : {}, ...recording ? { at } : {} };
    const year = choice.year === 'camera' ? Number(cameraYear) || d.getFullYear() : d.getFullYear();
    if (choice.mode === 'auto' && style === 'none' && !screen) return place || event ? { style: 'place', main: place ?? '', second: `${two(d.getDate())}.${two(d.getMonth() + 1)}.${year}`, top: '', ...where } : null;
    const real: Exclude<StampStyle, 'none'> = screen ? 'tape' : style === 'none' ? 'quartz' : style;
    const day = d.getDate(), month = d.getMonth(), hour = d.getHours(), minute = two(d.getMinutes());
    const custom = choice.text.trim().slice(0, 32);
    const top = recording && (real === 'tape' || real === 'dv') ? 'REC' : '';
    if (real === 'quartz') return { style: real, main: custom || `${two(year % 100)} ${String(month + 1).padStart(2, ' ')} ${two(day)}`, second: '', top, ...where };
    if (real === 'tape') return { style: real, main: `${hour < 12 ? 'AM' : 'PM'} ${hour % 12 || 12}:${minute}`, second: custom || `${MONTHS[month]}.${two(day)} ${year}`, top, ...where, ...screen ? { screen } : {} };
    if (real === 'dv') return { style: real, main: `${hour}:${minute}:${two(d.getSeconds())}`, second: custom || `${day}. ${month + 1}. ${year}`, top, ...where };
    return { style: real, main: custom || `${year}/${two(month + 1)}/${two(day)} ${two(hour)}:${minute}`, second: '', top, ...where };
}
/** The quartz clock leads with an apostrophe the seven-segment font does not have. */
export const isQuartzDate = (text: string) => /^\d\d [ \d]\d \d\d$/.test(text);

/** One digit that keeps changing on the film: floor((base + t) / div) % mod / sub % 10. */
export interface TickSlot { x: number; y: number; base: number; div: number; mod: number; sub: number }
export interface Ticks { atlasUri: string; cellW: number; cellH: number; slots: TickSlot[] }
export const slotDigit = (s: Pick<TickSlot, 'base' | 'div' | 'mod' | 'sub'>, seconds: number) => Math.floor(Math.floor((s.base + seconds) / s.div) % s.mod / s.sub) % 10;
const units: Record<string, [number, number, number]> = { S: [1, 60, 10], s: [1, 60, 1], M: [60, 60, 10], m: [60, 60, 1], H: [3600, 24, 10], h: [3600, 10, 1] };
export const unitSlot = (unit: string) => units[unit];
/** Seconds since local midnight. */
export const daySeconds = (at: number) => { const d = new Date(at); return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds() + d.getMilliseconds() / 1000; };
