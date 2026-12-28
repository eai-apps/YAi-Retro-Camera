import { useCallback, useEffect, useRef, useState } from 'react';
import { DuoLayout, RetroExport } from '../../modules/retro-export';
import { Lang, langs, setLanguage, systemLang } from '../i18n';
import { cameras, defaultCameraId, Paper, setMarks } from '../cameras';
import { duoCornerMax } from '../engine/duo';
import { Adjust, Aspect, LensId, parseAdjust } from '../engine/effect';
import { Daily, Darkroom } from './extras';
import { StampYear } from '../engine/stampText';

export type Quality = '720' | '1080' | '4k';
export type Mode = 'photo' | 'video';
export const lensIds: LensId[] = ['none', 'fish', 'prism', 'star', 'mirror', 'mist', 'pink', 'blue', 'green', 'glitch'];
/** What one press of the shutter does. */
export type Drive = 'single' | 'live' | 'burst' | 'booth' | 'double' | 'session' | 'cartoon' | 'lapse';
export interface Manual { on: boolean; iso: number; ns: number; /** Android AWB mode, 1 = automatic */ balance: number; /** dioptres, -1 = automatic */ focus: number }
export interface PlaceChoice { mode: 'off' | 'gps' | 'text'; text: string; found: string; coords: string; showCoords: boolean; at: number }
/** Two cameras in one picture. */
export interface DuoPlan { on: boolean; layout: DuoLayout; corner: number; /** the person is the big picture */ swapped: boolean; /** this phone opens only one camera at a time */ alone: boolean }
/** Cinema effect: the background melts behind people. */
/** A tune that plays while filming and lies under the finished video. */
export interface TunePlan { music: string; musicName: string; /** the microphone is heard as well */ voice: boolean }
export interface CinePlan { on: boolean; blur: number; bars: boolean }
export const paperIds: Paper[] = ['none', 'instant', 'film35', 'slide', 'white', 'wide', 'cinema', 'half', 'poster', 'magazine', 'newspaper', 'postcard', 'stamp', 'calendar', 'deckle', 'dated', 'rounded', 'cabinet', 'oval', 'case', 'glass', 'peel', 'album', 'worn', 'neg120', 'gold'];
export interface BoothPlan { sheet: 'booth' | 'booth3' | 'grid' | 'duo'; /** Which side of the phone takes the frames */ faces: 'same' | 'turn' }
export interface AppSettings {
    welcomed: boolean;
    cameraId: string;
    mode: Mode;
    strength: number;
    exposure: number;
    adjust: Adjust;
    lens: LensId;
    drive: Drive;
    /** A different camera for every frame. */
    surprise: boolean;
    favorites: string[];
    /** Cameras taken lately, newest first. */
    recent: string[];
    /** The row under the finder shows only the chosen and the recent cameras. */
    shortRow: boolean;
    steady: boolean;
    fps60: boolean;
    /** Knocks on tape cameras tear the picture. */
    shake: boolean;
    /** Pupils of people glow red, as after the flash of an old compact camera. */
    redEyes: boolean;
    darkroom: Darkroom;
    manual: Manual;
    daily: Daily;
    quality: Quality;
    /** 'auto': as the chosen camera would sound */
    audioMode: 'auto' | 'live' | 'vintage' | 'mute';
    language: Lang | 'auto';
    /** 'one': pauses belong to one video, 'clips': every pause ends a separate clip. */
    take: 'one' | 'clips';
    duo: DuoPlan;
    tune: TunePlan;
    cine: CinePlan;
    /** 'auto': every camera brings its own frame. */
    frame: Paper | 'auto';
    /** Camera names as engraved on the body. */
    marks: boolean;
    /** Name of the holiday or story printed at the top of the picture. */
    eventText: string;
    /** City on the recording. */
    place: PlaceChoice;
    /** Camcorder screen on the recording: counter, battery. */
    tapeScreen: 'auto' | 'on' | 'off';
    /** A clip ends by itself after so many seconds, 0 = never. */
    clipLimit: number;
    booth: BoothPlan;
    /** Volume keys and the buttons of a watch or remote press the shutter. */
    remote: boolean;
    photoAspect: Aspect;
    videoAspect: Aspect;
    stampMode: 'auto' | 'on' | 'off';
    stampYear: StampYear;
    stampText: string;
    autoSave: boolean;
    sounds: boolean;
    grid: boolean;
    timer: 0 | 3 | 10;
    position: 'front' | 'back';
    /** Negatives of version 0.2; moved to the laboratory on first launch. */
    photoDraft: string[];
}
export const defaultSettings: AppSettings = {
    cine: { on: false, blur: .7, bars: false }, frame: 'auto', marks: false,
    welcomed: false, cameraId: defaultCameraId, mode: 'photo', strength: 1, exposure: 0, adjust: {}, lens: 'none', drive: 'single', surprise: false, favorites: [], recent: [], shortRow: false, steady: false, fps60: false, shake: true, redEyes: false, darkroom: 'off', manual: { on: false, iso: 200, ns: 1e9 / 60, balance: 1, focus: -1 }, daily: { day: 0, streak: 0 }, quality: '1080', audioMode: 'auto', place: { mode: 'off', text: '', found: '', coords: '', showCoords: false, at: 0 }, tapeScreen: 'auto', clipLimit: 0, booth: { sheet: 'booth', faces: 'same' }, language: 'auto', take: 'one', duo: { on: false, layout: 'pip', corner: 1, swapped: false, alone: false }, tune: { music: '', musicName: '', voice: false }, eventText: '', remote: true, photoAspect: '3:4', videoAspect: '9:16',
    stampMode: 'auto', stampYear: 'now', stampText: '', autoSave: true, sounds: true, grid: false, timer: 0, position: 'back', photoDraft: [],
};
const oneOf = <T,>(value: unknown, list: readonly T[], fallback: T): T => list.includes(value as T) ? value as T : fallback;
const number = (value: unknown, min: number, max: number, fallback: number) => typeof value === 'number' && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
const flag = (value: unknown, fallback: boolean) => typeof value === 'boolean' ? value : fallback;
const part = (value: unknown) => (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
function parseManual(raw: unknown): Manual {
    const v = part(raw), d = defaultSettings.manual;
    return { on: flag(v.on, false), iso: number(v.iso, 25, 25600, d.iso), ns: number(v.ns, 1e4, 2e9, d.ns), balance: number(v.balance, 1, 8, 1), focus: number(v.focus, -1, 40, -1) };
}
const words = (value: unknown, max: number) => typeof value === 'string' ? value.slice(0, max) : '';
function parsePlace(raw: unknown): PlaceChoice {
    const v = part(raw);
    return { mode: oneOf(v.mode, ['off', 'gps', 'text'] as const, 'off'), text: words(v.text, 28), found: words(v.found, 28), coords: words(v.coords, 24), showCoords: flag(v.showCoords, false), at: number(v.at, 0, 9e15, 0) };
}
function parseDuo(raw: unknown): DuoPlan {
    const v = part(raw);
    return { on: flag(v.on, false), layout: oneOf(v.layout, ['pip', 'round', 'rows', 'sides'] as const, 'pip'), corner: Math.round(number(v.corner, 0, duoCornerMax, 1)), swapped: flag(v.swapped, false), alone: flag(v.alone, false) };
}
const parseDaily = (raw: unknown): Daily => ({ day: number(part(raw).day, 0, 1e6, 0), streak: number(part(raw).streak, 0, 1e5, 0) });
/** Accepts anything found on disk, including files of older versions. */
export function parseSettings(raw: unknown): AppSettings {
    const v = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const d = defaultSettings;
    return {
        welcomed: flag(v.welcomed, false),
        cine: { on: flag(part(v.cine).on, false), blur: number(part(v.cine).blur, .2, 1, .7), bars: flag(part(v.cine).bars, false) }, frame: oneOf(v.frame, ['auto', ...paperIds] as const, 'auto'), marks: flag(v.marks, false),
        cameraId: oneOf(v.cameraId, cameras.map(c => c.id), d.cameraId),
        mode: oneOf(v.mode, ['photo', 'video'] as const, d.mode),
        strength: number(v.strength, 0, 1, 1), exposure: number(v.exposure, -.6, .6, 0),
        adjust: parseAdjust(v.adjust), lens: oneOf(v.lens, lensIds, 'none'), drive: oneOf(v.drive, ['single', 'live', 'burst', 'booth', 'double', 'session', 'cartoon', 'lapse'] as const, 'single'),
        surprise: flag(v.surprise, false), steady: flag(v.steady, false), fps60: flag(v.fps60, false), shake: flag(v.shake, true), redEyes: flag(v.redEyes, false), darkroom: oneOf(v.darkroom, ['off', 'hour', 'morning', 'roll'] as const, 'off'),
        manual: parseManual(v.manual), daily: parseDaily(v.daily),
        favorites: Array.isArray(v.favorites) ? v.favorites.filter((x): x is string => cameras.some(c => c.id === x)) : [],
        recent: Array.isArray(v.recent) ? v.recent.filter((x): x is string => cameras.some(c => c.id === x)).slice(0, 8) : [], shortRow: flag(v.shortRow, false),
        quality: oneOf(v.quality, ['720', '1080', '4k'] as const, d.quality),
        audioMode: !('place' in v) && v.audioMode === 'live' ? 'auto' : oneOf(v.audioMode, ['auto', 'live', 'vintage', 'mute'] as const, d.audioMode),
        place: parsePlace(v.place), tapeScreen: oneOf(v.tapeScreen, ['auto', 'on', 'off'] as const, 'auto'), clipLimit: Math.round(number(v.clipLimit, 0, 600, 0)),
        booth: { sheet: oneOf(part(v.booth).sheet, ['booth', 'booth3', 'grid', 'duo'] as const, 'booth'), faces: oneOf(part(v.booth).faces, ['same', 'turn'] as const, 'same') }, remote: flag(v.remote, true),
        language: oneOf(v.language, ['auto', ...langs.map(l => l.id)] as const, 'auto'), take: oneOf(v.take, ['one', 'clips'] as const, 'one'), duo: parseDuo(v.duo), tune: { music: words(part(v.tune).music, 400), musicName: words(part(v.tune).musicName, 80), voice: flag(part(v.tune).voice, false) }, eventText: words(v.eventText, 40),
        photoAspect: oneOf(v.photoAspect, ['3:4', '9:16', '1:1'] as const, d.photoAspect),
        videoAspect: oneOf(v.videoAspect ?? v.aspect, ['9:16', '3:4', '1:1', '16:9'] as const, d.videoAspect),
        stampMode: oneOf(v.stampMode, ['auto', 'on', 'off'] as const, d.stampMode),
        // Before 1.4 the year of the camera was printed by default and people took it for a mistake.
        stampYear: 'take' in v ? oneOf(v.stampYear, ['camera', 'now'] as const, d.stampYear) : 'now',
        stampText: typeof (v.stampText ?? v.dateText) === 'string' ? String(v.stampText ?? v.dateText).slice(0, 32) : '',
        autoSave: flag(v.autoSave, true), sounds: flag(v.sounds, true), grid: flag(v.grid, false),
        timer: oneOf(v.timer, [0, 3, 10] as const, 0),
        position: v.position === 'front' ? 'front' : 'back',
        photoDraft: Array.isArray(v.photoDraft) ? v.photoDraft.filter((x): x is string => typeof x === 'string' && x.startsWith('file://')) : [],
    };
}
export function useAppSettings() {
    const [settings, set] = useState(defaultSettings);
    const [loaded, setLoaded] = useState(false);
    const latest = useRef(settings);
    latest.current = settings;
    // Before the first picture is drawn, so nothing flashes in another language.
    setMarks(settings.marks);
    setLanguage(settings.language === 'auto' ? systemLang() : settings.language);
    useEffect(() => {
        let alive = true;
        RetroExport.loadSettings().then(raw => { if (alive && raw) set(parseSettings(JSON.parse(raw))); })
            .catch(e => console.warn('settings', e)).finally(() => { if (alive) setLoaded(true); });
        return () => { alive = false; };
    }, []);
    useEffect(() => {
        if (!loaded) return;
        const timer = setTimeout(() => { RetroExport.saveSettings(JSON.stringify(latest.current)).catch(e => console.warn('settings', e)); }, 300);
        return () => clearTimeout(timer);
    }, [settings, loaded]);
    const update = useCallback((patch: Partial<AppSettings>) => set(value => parseSettings({ ...value, ...patch })), []);
    return { settings, loaded, update };
}
