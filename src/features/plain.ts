import type { Adjust } from '../engine/effect';
import type { AppSettings } from './settings';

/**
 * «Обычная»: the phone's camera and nothing on top of it. Music, frames, writing, lenses and cinema effects chosen
 * for the retro cameras stay saved, but they do not touch what the ordinary camera takes.
 * Light, zoom and hand tuning of the picture stay.
 */
const KEPT: (keyof Adjust)[] = ['warmth', 'contrast', 'color', 'beauty', 'hdr', 'sharp'];
const keep = (a: Adjust): Adjust => Object.fromEntries(KEPT.filter(k => a[k]).map(k => [k, a[k]]));
export function plain(s: AppSettings): AppSettings {
    if (s.cameraId !== 'clean') return s;
    return {
        // Only the plain tuning of a picture stays: no sun, grain, dust of light or dark corners.
        ...s, adjust: keep(s.adjust), lens: 'none', frame: 'none', eventText: '', stampMode: 'off', stampText: '', place: { ...s.place, mode: 'off' },
        cine: { ...s.cine, on: false, bars: false }, tune: { music: '', musicName: '', voice: false },
        audioMode: s.audioMode === 'mute' ? 'mute' : 'live', drive: s.drive === 'live' ? 'live' : 'single', surprise: false, darkroom: 'off',
    };
}
