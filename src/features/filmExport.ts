import { ExportRequest, RetroExport } from '../../modules/retro-export';
import { cameraById } from '../cameras';
import { stampOverlay } from '../engine/develop';
import { aspectRatio, effectUniforms, resolveEffect, withExposure } from '../engine/effect';
import { FILM_GLSL, FILM_MSL } from '../engine/shaders.generated';
import { stampLines } from '../engine/stampText';
import { ExportResult, RecordedChunk } from '../recorder/types';
import { AppSettings } from './settings';

/** Every clip is printed with its own camera, date, frame rate and sound. */
export async function buildFilm(chunks: RecordedChunk[], settings: AppSettings): Promise<ExportResult> {
    const clips: ExportRequest['clips'] = [];
    try {
        for (const chunk of chunks) {
            const camera = cameraById(chunk.cameraId ?? settings.cameraId);
            const look = withExposure(resolveEffect(camera.filterConfig, chunk.strength ?? settings.strength), chunk.exposure ?? 0);
            const lines = stampLines(camera.stamp, camera.year, { mode: settings.stampMode, year: settings.stampYear, text: settings.stampText }, chunk.createdAt, true);
            const overlay = lines ? await RetroExport.writeImage(await stampOverlay(lines, aspectRatio(settings.videoAspect)), 'overlay') : null;
            clips.push({ uri: chunk.uri, uniforms: effectUniforms(look), overlayUri: overlay?.uri ?? '', fps: camera.fps, sound: camera.sound });
        }
        return await RetroExport.exportSession({ clips, quality: settings.quality, aspect: settings.videoAspect, audioMode: settings.audioMode, fragmentShader: FILM_GLSL, metalShader: FILM_MSL });
    } finally { await RetroExport.clearOverlays().catch(() => undefined); }
}
