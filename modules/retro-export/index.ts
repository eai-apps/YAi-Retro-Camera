import { requireNativeModule, requireNativeViewManager } from 'expo-modules-core';
import type React from 'react';
import type { ViewProps } from 'react-native';
import type { Ticks } from '../../src/engine/stampText';
import { ExportResult } from '../../src/recorder/types';

export interface VideoInfo { uri: string; durationMs: number; sizeBytes: number; width?: number; height?: number; thumbnailUri?: string; hasAudio?: boolean }
export interface PhotoInfo { uri: string; width: number; height: number; sizeBytes: number }
export interface SavedMedia { uri: string; name: string; type: 'photo' | 'video'; createdAt: number; sizeBytes: number }
export interface AudioInfo { hasAudio: boolean; rmsDb: number; peakDb: number; sampleRate?: number; channels?: number; secondsAnalyzed?: number }
/** One clip or photo developed into a finished piece of film. The same key returns the same file without work. */
export interface PartRequest {
    key: string; uri: string; kind: 'video' | 'image'; aspect: string; quality: string; fps: number; speed: number; durationMs: number; trimStartMs: number; trimEndMs: number;
    audioMode: string; sound: Record<string, number>; uniforms: Record<string, number>; fragmentShader: string; metalShader: string; overlayUri: string;
    /** Cinema effect: how much the background behind people melts, 0..1. */
    depth?: number;
    /** Digits of the clock and the tape counter that run with the film. */
    ticks?: Ticks;
}
export interface FoundPlace { lat: number; lon: number; /** '' when the phone has no map service */ city: string }
export interface JoinRequest { parts: string[]; /** Refuse instead of encoding again. */ onlyGlue?: boolean; volume: number; musicUri: string; musicVolume: number; /** Words recorded over the film; '' = none. */ voiceUri: string; voiceVolume: number; /** Stay inside the app instead of the gallery. */ private: boolean }
export interface CameraLimits { sensor?: boolean; minIso?: number; maxIso?: number; minNs?: number; maxNs?: number; near?: number; balance?: number[] }
export interface ManualValues { iso?: number; ns?: number; balance?: number; focus?: number }
/** What the watch shows; the watch app has no memory of its own. */
export interface WatchState { ready: boolean; mode: 'photo' | 'video'; recording: boolean; /** seconds already filmed by this clip */ seconds: number; busy: boolean; timer: number; countdown: number; camera: string; accent: string; front: boolean; pieces: number; /** two cameras are on and may change places */ duo: boolean }
/** Two pictures in one frame. */
export type DuoLayout = 'pip' | 'round' | 'rows' | 'sides';
export interface PairRequest { first: string; second: string; layout: DuoLayout; /** 0 top left, 1 top right, 2 bottom left, 3 bottom right */ corner: number; aspect: string; quality: string; sound: 'both' | 'first' | 'second' }
/** What the phone itself sees on a picture: ImageNet classes and simple light. */
export interface SceneInfo { classes: number[]; scores: number[]; light: number; warm: number; green: number; blue: number }
/** Pupils on the picture, places are 0..1, the radius is a part of the short side. */
export interface Eyes { width: number; height: number; eyes: { x: number; y: number; r: number }[] }
/** 'sent': the app got the photo and the words; 'opened': only opened, the photo is in the gallery and the words are copied; 'missing': no such app; 'closed': iPhone, the sheet was left without sending. */
export type AiSent = 'sent' | 'opened' | 'missing' | 'closed';
interface NativeModule {
    /** iPhone only */
    limitsOf?(device: string): Promise<CameraLimits>;
    manualOf?(device: string, values: ManualValues): Promise<void>;
    focusAt?(device: string, x: number, y: number, keepLight: boolean): Promise<void>;
    playSound?(uri: string): Promise<void>;
    tunePlay?(uri: string, atMs: number): Promise<void>;
    tunePause?(): Promise<void>;
    tuneClose?(): Promise<void>;
    tellWatch?(state: WatchState): Promise<void>;
    /** Present where renderPart understands "depth". */
    knowsDepth?(): boolean;
    /** Which way the last clip was developed: 'short' or 'long', and why long. */
    exportRoad?(): { road: string; why: string };
    shareApps?(): Promise<string[]>;
    shareTo?(uris: string[], app: string): Promise<void>;
    sceneOf?(uri: string): Promise<SceneInfo>;
    joinPair?(options: PairRequest): Promise<VideoInfo>;
    duoStart?(sound: boolean): Promise<void>;
    duoStop?(): Promise<string>;
    duoPhoto?(): Promise<string>;
    personMask(uri: string): Promise<{ uri: string; coverage: number }>;
    eyesOf?(uri: string): Promise<Eyes>;
    sendToAi?(uri: string, text: string, app: string): Promise<AiSent>;
    cameraLimits(): Promise<CameraLimits>;
    cameraManual(values: ManualValues): Promise<void>;
    downloadUpdate(url: string, sha256: string, size: number): Promise<string>;
    updateProgress(): Promise<number>;
    stopUpdate(): Promise<void>;
    installUpdate(name: string, other: boolean): Promise<'started' | 'permission'>;
    /** Words of Android about the last failed installation, Android only. */
    updateTrouble?(): Promise<string>;
    /** Another app plays music now. */
    musicActive?(): boolean;
    cleanUpdate(): Promise<void>;
    findPlace(language: string): Promise<FoundPlace>;
    listenShutter(on: boolean): Promise<void>;
    freeSpace(): Promise<number>;
    addListener?(event: string, listener: (e: { key: string }) => void): { remove(): void };
    renderPart(options: PartRequest): Promise<VideoInfo>;
    joinParts(options: JoinRequest): Promise<ExportResult>;
    trimParts(limitBytes: number): Promise<void>;
    duplicateSource(uri: string, kind: string): Promise<VideoInfo & PhotoInfo>;
    extractMotion(uri: string): Promise<VideoInfo | null>;
    writeMotionPhoto(jpegUri: string, videoUri: string): Promise<{ uri: string; sizeBytes: number }>;
    frames(uri: string, timesMs: number[]): Promise<PhotoInfo[]>;
    exportProgress(): Promise<number>;
    cancelExport(): Promise<void>;
    commitRecording(path: string): Promise<VideoInfo>;
    inspectVideo(uri: string): Promise<VideoInfo>;
    importMedia(uri: string, type: string): Promise<VideoInfo & PhotoInfo>;
    writeImage(base64: string, kind: string): Promise<{ uri: string; sizeBytes: number }>;
    clearOverlays(): Promise<void>;
    deleteSource(uri: string): Promise<void>;
    listMedia(): Promise<SavedMedia[]>;
    deleteMedia(uri: string): Promise<void>;
    analyzeAudio(uri: string): Promise<AudioInfo>;
    openVideo(uri: string): Promise<void>;
    share(uris: string[]): Promise<void>;
    saveCatalog(json: string): Promise<void>;
    loadCatalog(): Promise<string | null>;
    saveSettings(json: string): Promise<void>;
    loadSettings(): Promise<string | null>;
    saveDocument(name: string, json: string): Promise<void>;
    loadDocument(name: string): Promise<string | null>;
}
/** Gallery item on Android, our films folder on iPhone. A draft clip is never a finished film. */
export const isFinishedFilm = (uri: string) => uri.startsWith('content://') || /^file:.*\/retro_sessions\/films\//.test(uri);
function native(): NativeModule {
    try { return requireNativeModule<NativeModule>('RetroExport'); }
    catch { throw new Error('Модуль обработки видео не подключён. Установите APK из проверенной сборки.'); }
}
const has = (name: keyof NativeModule) => { try { return typeof native()[name] === 'function'; } catch { return false; } };
export interface DuoViewProps extends ViewProps { layout: DuoLayout; corner: number; swapped: boolean; ratio: number; active: boolean; onReady?: () => void; onProblem?: (e: { nativeEvent: { kind: 'one' | 'error'; message: string } }) => void }
let duoView: React.ComponentType<DuoViewProps> | null | undefined;
/** Live picture of both cameras; null where the system part is not written yet. */
export function duoCamera(): React.ComponentType<DuoViewProps> | null {
    if (duoView === undefined) duoView = has('duoStart') ? requireNativeViewManager<DuoViewProps>('RetroExport') : null;
    return duoView;
}
const need = <T,>(work: Promise<T> | undefined): Promise<T> => work ?? Promise.reject(new Error('Этого пока нет в твоей версии приложения'));
export const RetroExport = {
    /** What this build can do: the two systems get new parts at different times. */
    can: { depth: () => has('knowsDepth'), pair: () => has('joinPair'), scene: () => has('sceneOf'), shareTo: () => has('shareTo') },
    exportRoad: (): { road: string; why: string } => native().exportRoad?.() ?? { road: '', why: '' },
    shareApps: (): Promise<string[]> => native().shareApps?.() ?? Promise.resolve([]),
    shareTo: (uris: string[], app: string): Promise<void> => native().shareTo?.(uris, app) ?? native().share(uris),
    sceneOf: (uri: string) => need(native().sceneOf?.(uri)),
    joinPair: (request: PairRequest) => need(native().joinPair?.(request)),
    duoStart: (sound: boolean) => need(native().duoStart?.(sound)),
    duoStop: () => need(native().duoStop?.()),
    duoPhoto: () => need(native().duoPhoto?.()),
    commitRecording: (path: string) => native().commitRecording(path),
    inspectVideo: (uri: string) => native().inspectVideo(uri),
    importMedia: (uri: string, type: 'photo' | 'video' | 'audio') => native().importMedia(uri, type),
    writeImage: (base64: string, kind: 'print' | 'overlay' | 'gallery') => native().writeImage(base64, kind),
    clearOverlays: () => native().clearOverlays(),
    deleteSource: (uri: string) => native().deleteSource(uri),
    listMedia: () => native().listMedia(),
    deleteMedia: (uri: string) => native().deleteMedia(uri),
    analyzeAudio: (uri: string) => native().analyzeAudio(uri),
    openVideo: (uri: string) => native().openVideo(uri),
    share: (uris: string[]) => native().share(uris),
    saveCatalog: (json: string) => native().saveCatalog(json),
    loadCatalog: () => native().loadCatalog(),
    saveSettings: (json: string) => native().saveSettings(json),
    loadSettings: () => native().loadSettings(),
    saveDocument: (name: string, json: string) => native().saveDocument(name, json),
    loadDocument: (name: string) => native().loadDocument(name),
    exportProgress: () => native().exportProgress(),
    cancelExport: () => native().cancelExport(),
    personMask: (uri: string) => native().personMask(uri),
    cameraLimits: (device = ''): Promise<CameraLimits> => { const n = native(); return n.limitsOf ? n.limitsOf(device) : n.cameraLimits(); },
    cameraManual: (values: ManualValues, device = ''): Promise<void> => { const n = native(); return n.manualOf ? n.manualOf(device, values) : n.cameraManual(values); },
    /** iPhone: the film viewfinder is drawn by us, so the camera library does not know where the finger is. */
    get canFocusAt() { return !!native().focusAt; },
    focusAt: async (device: string, x: number, y: number, keepLight: boolean) => { await native().focusAt?.(device, x, y, keepLight); },
    playSound: async (uri: string) => { await native().playSound?.(uri); },
    /** iPhone: a tune that does not take the microphone away from the recording. */
    get hasTune() { return !!native().tunePlay; },
    tunePlay: async (uri: string, atMs: number) => { await native().tunePlay?.(uri, atMs); },
    tunePause: async () => { await native().tunePause?.(); },
    tuneClose: async () => { await native().tuneClose?.(); },
    /** Apple Watch app; nothing happens where there is none. */
    get hasWatchApp() { return !!native().tellWatch; },
    tellWatch: async (state: WatchState) => { await native().tellWatch?.(state); },
    eyesOf: (uri: string) => need(native().eyesOf?.(uri)),
    sendToAi: (uri: string, text: string, app: string) => need(native().sendToAi?.(uri, text, app)),
    downloadUpdate: (url: string, sha256: string, size: number) => native().downloadUpdate(url, sha256, size),
    updateProgress: () => native().updateProgress(),
    stopUpdate: () => native().stopUpdate(),
    installUpdate: (name: string, other = false) => native().installUpdate(name, other),
    musicActive: (): boolean => { try { return native().musicActive?.() ?? false; } catch { return false; } },
    updateTrouble: async (): Promise<string> => await native().updateTrouble?.() ?? '',
    cleanUpdate: () => native().cleanUpdate(),
    findPlace: (language: string) => native().findPlace(language),
    /** Volume keys, Bluetooth buttons, headsets and the media buttons of a watch. */
    listenShutter: (on: boolean) => native().listenShutter(on),
    onShutter: (listener: (e: { key: string }) => void) => native().addListener?.('onShutter', listener) ?? { remove() {} },
    freeSpace: () => native().freeSpace(),
    renderPart: (request: PartRequest) => native().renderPart(request),
    trimParts: (limitBytes: number) => native().trimParts(limitBytes),
    duplicateSource: (uri: string, kind: 'photo' | 'video') => native().duplicateSource(uri, kind),
    extractMotion: (uri: string) => native().extractMotion(uri),
    writeMotionPhoto: (jpegUri: string, videoUri: string) => native().writeMotionPhoto(jpegUri, videoUri),
    frames: (uri: string, timesMs: number[]) => native().frames(uri, timesMs),
    async joinParts(request: JoinRequest): Promise<ExportResult> {
        const result = await native().joinParts(request);
        if (!result.success || !request.private && !isFinishedFilm(result.outputUri) || result.durationMs <= 0)
            throw new Error('Обработка не вернула сохранённый ролик. Исходные куски оставлены.');
        return result;
    },
};
