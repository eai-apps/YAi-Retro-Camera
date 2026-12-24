import { StampStyle } from '../cameras/types';

export type StampYear = 'camera' | 'now';
export interface StampChoice { mode: 'auto' | 'on' | 'off'; year: StampYear; text: string }
export interface StampLines { /** 'label' is a line of text written over the picture */ style: Exclude<StampStyle, 'none'> | 'label'; main: string; second: string; top: string }
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const two = (n: number) => String(n).padStart(2, '0');

/** What the camera would print on this frame, or null when nothing should be printed. */
export function stampLines(style: StampStyle, cameraYear: string, choice: StampChoice, at: number, recording = false): StampLines | null {
    if (choice.mode === 'off' || (choice.mode === 'auto' && style === 'none')) return null;
    const real: Exclude<StampStyle, 'none'> = style === 'none' ? 'quartz' : style;
    const d = new Date(at);
    const year = choice.year === 'camera' ? Number(cameraYear) || d.getFullYear() : d.getFullYear();
    const day = d.getDate(), month = d.getMonth(), hour = d.getHours(), minute = two(d.getMinutes());
    const custom = choice.text.trim().slice(0, 32);
    const top = recording ? (real === 'tape' ? 'REC' : real === 'dv' ? 'REC' : '') : '';
    if (real === 'quartz') return { style: real, main: custom || `${two(year % 100)} ${String(month + 1).padStart(2, ' ')} ${two(day)}`, second: '', top };
    if (real === 'tape') return { style: real, main: `${hour < 12 ? 'AM' : 'PM'} ${hour % 12 || 12}:${minute}`, second: custom || `${MONTHS[month]}.${two(day)} ${year}`, top };
    if (real === 'dv') return { style: real, main: `${hour}:${minute}:${two(d.getSeconds())}`, second: custom || `${day}. ${month + 1}. ${year}`, top };
    return { style: real, main: custom || `${year}/${two(month + 1)}/${two(day)} ${two(hour)}:${minute}`, second: '', top };
}
/** The quartz clock leads with an apostrophe the seven-segment font does not have. */
export const isQuartzDate = (text: string) => /^\d\d [ \d]\d \d\d$/.test(text);
