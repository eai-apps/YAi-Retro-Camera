import { requireNativeModule } from 'expo-modules-core';
import { ExportResult } from '../../src/recorder/types';

export interface VideoInfo { uri: string; durationMs: number; sizeBytes: number; width?: number; height?: number; thumbnailUri?: string; hasAudio?: boolean }
export interface PhotoInfo { uri: string; width: number; height: number; sizeBytes: number }
export interface SavedMedia { uri: string; name: string; type: 'photo' | 'video'; createdAt: number; sizeBytes: number }
export interface AudioInfo { hasAudio: boolean; rmsDb: number; peakDb: number; sampleRate?: number; channels?: number; secondsAnalyzed?: number }
export interface ExportClip { uri: string; uniforms: Record<string, number>; overlayUri?: string; fps: number; sound: Record<string, number> }
export interface ExportRequest {
    clips: ExportClip[];
    quality: string;
    aspect: string;
    audioMode: string;
    fragmentShader: string;
    metalShader: string;
}
interface NativeModule {
    exportSession(options: ExportRequest): Promise<ExportResult>;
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
export const RetroExport = {
    commitRecording: (path: string) => native().commitRecording(path),
    inspectVideo: (uri: string) => native().inspectVideo(uri),
    importMedia: (uri: string, type: 'photo' | 'video') => native().importMedia(uri, type),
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
    async exportSession(request: ExportRequest): Promise<ExportResult> {
        const result = await native().exportSession(request);
        if (!result.success || !isFinishedFilm(result.outputUri) || result.durationMs <= 0)
            throw new Error('Обработка не вернула сохранённый ролик. Исходные куски оставлены.');
        return result;
    },
};
