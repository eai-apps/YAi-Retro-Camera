import { CameraProfile } from '../cameras/types';
import { StampChoice } from '../engine/stampText';
import type { AppSettings } from './settings';

type Part = Pick<AppSettings, 'stampMode' | 'stampYear' | 'stampText' | 'tapeScreen' | 'eventText'>;
/** What the person and the camera together want written on the picture. */
export const stampChoice = (s: Part, camera: CameraProfile, place?: string, coords?: string): StampChoice =>
    ({ mode: s.stampMode, year: s.stampYear, text: s.stampText, event: s.eventText, place, coords, screen: s.tapeScreen === 'on' || s.tapeScreen === 'auto' && !!camera.screen });
/** «Как у камеры»: old tape sounds like tape, everything else keeps the clear sound of the phone. */
export const soundMode = (mode: AppSettings['audioMode'], camera: CameraProfile): 'live' | 'vintage' | 'mute' => mode === 'auto' ? camera.kind === 'tape' ? 'vintage' : 'live' : mode;
/** Place chosen for new recordings: found by the phone or typed by hand. */
export function placeOf(p: AppSettings['place']): { place?: string; coords?: string } {
    if (p.mode === 'text') return p.text.trim() ? { place: p.text.trim() } : {};
    if (p.mode !== 'gps') return {};
    // Without a map service only the numbers are known; they are better than nothing.
    return p.found ? { place: p.found, ...p.showCoords && p.coords ? { coords: p.coords } : {} } : p.coords ? { place: p.coords } : {};
}
export const coordsText = (lat: number, lon: number) => `${Math.abs(lat).toFixed(2)}${lat >= 0 ? 'N' : 'S'} ${Math.abs(lon).toFixed(2)}${lon >= 0 ? 'E' : 'W'}`;
