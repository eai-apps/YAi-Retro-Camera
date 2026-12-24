import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Camera, CameraDevice, useCameraFormat, useSkiaFrameProcessor } from 'react-native-vision-camera';
import { Skia } from '@shopify/react-native-skia';
import { CameraFilterConfig } from '../cameras/types';
import { Quality } from '../features/settings';
import { effectValues, uniformNames } from './effect';
import { FILM_SKSL } from './shaders.generated';

interface Props {
    look: CameraFilterConfig;
    ratio: number;
    device: CameraDevice;
    cameraRef: React.RefObject<Camera>;
    isActive: boolean;
    mode: 'photo' | 'video';
    audio: boolean;
    quality: Quality;
    zoom: number;
    torch: boolean;
    onReady: (ready: boolean) => void;
    onError: (error: Error) => void;
    onFormat: (width: number, height: number) => void;
}
/** Live picture through the selected film. The same shader prints photos and films. */
export function RetroCameraPreview({ look, ratio, device, cameraRef, isActive, mode, audio, quality, zoom, torch, onReady, onError, onFormat }: Props) {
    const width = quality === '4k' ? 3840 : quality === '720' ? 1280 : 1920;
    // A photo must be framed by the full 4:3 sensor, not by the narrower 16:9 video crop.
    const format = useCameraFormat(device.formats.length ? device : undefined, mode === 'photo'
        ? [{ photoAspectRatio: 4 / 3 }, { videoAspectRatio: 4 / 3 }, { videoResolution: { width: 1440, height: 1080 } }, { photoResolution: 'max' }]
        : [{ videoResolution: { width, height: width * 9 / 16 } }, { fps: 30 }, { photoResolution: 'max' }]);
    const [plain, setPlain] = useState(false);
    useEffect(() => { setPlain(false); }, [mode, quality, device.id]);
    const key = [device.id, mode, format?.videoWidth, format?.videoHeight, format?.photoWidth, format?.photoHeight, plain ? 'plain' : 'film'].join(':');
    const [readyKey, setReadyKey] = useState('');
    const film = useMemo(() => {
        const effect = Skia.RuntimeEffect.Make(FILM_SKSL);
        if (!effect) throw new Error('Не удалось создать эффект камеры');
        const builder = Skia.RuntimeShaderBuilder(effect);
        effectValues(look).forEach((value, i) => builder.setUniform(uniformNames[i], [value]));
        builder.setUniform('uTurn', [0]);
        builder.setUniform('uMirror', [0]);
        return { builder, paint: Skia.Paint() };
    }, [look]);
    const front = device.position === 'front';
    const { builder, paint } = film;
    const processor = useSkiaFrameProcessor(frame => {
        'worklet';
        const side = frame.orientation === 'landscape-right' ? 90 : frame.orientation === 'portrait-upside-down' ? 180 : frame.orientation === 'landscape-left' ? 270 : 0;
        const turned = side === 90 || side === 270;
        const w = turned ? frame.height : frame.width, h = turned ? frame.width : frame.height;
        const own = w / h;
        const cw = own > ratio ? ratio / own : 1, ch = own > ratio ? 1 : own / ratio;
        builder.setUniform('uCanvas', [w, h]);
        builder.setUniform('uSensor', [w, h]);
        builder.setUniform('uCrop', [(1 - cw) / 2, (1 - ch) / 2, cw, ch]);
        builder.setUniform('uTime', [(frame.timestamp / 1e9) % 600]);
        // First pass puts the sensor picture upright into an ordinary texture, second pass is the film.
        // The shader reads the picture two dozen times: from the camera's own YUV buffer that is slow, on some phones black.
        paint.setImageFilter(Skia.ImageFilter.MakeRuntimeShader(builder, 'image', null));
        frame.saveLayer(paint, Skia.XYWHRect(0, 0, w, h));
        if (front && !frame.isMirrored) { frame.translate(w, 0); frame.scale(-1, 1); }
        if (side === 90) { frame.translate(w, 0); frame.rotate(90, 0, 0); }
        else if (side === 180) { frame.translate(w, h); frame.rotate(180, 0, 0); }
        else if (side === 270) { frame.translate(0, h); frame.rotate(270, 0, 0); }
        frame.render();
        frame.restore();
    }, [builder, paint, ratio, front]);
    useEffect(() => {
        if (!format) onFormat(0, 0);
        else onFormat(mode === 'photo' ? format.photoWidth : format.videoWidth, mode === 'photo' ? format.photoHeight : format.videoHeight);
    }, [format, mode, onFormat]);
    useEffect(() => { onReady(isActive && readyKey === key && (mode === 'photo' || !!format)); }, [isActive, readyKey, key, mode, format, onReady]);
    if (mode === 'video' && !format) return <View style={s.centre}><Text style={s.text}>Эта камера телефона не отдаёт видео. Переключи камеру или снимай фото.</Text></View>;
    return <>
        <Camera ref={cameraRef} style={StyleSheet.absoluteFill} device={device} format={format}
            fps={format ? Math.max(format.minFps, Math.min(30, format.maxFps)) : undefined} videoHdr={false} photoHdr={false}
            isActive={isActive} video={mode === 'video'} photo={mode === 'photo'} audio={mode === 'video' && audio}
            zoom={Math.max(device.minZoom, Math.min(device.maxZoom, zoom))} torch={torch && device.hasTorch ? 'on' : 'off'}
            frameProcessor={plain ? undefined : processor} pixelFormat="yuv" outputOrientation="preview" resizeMode="cover"
            videoBitRate={quality === '4k' ? 45 : quality === '1080' ? 20 : 9}
            onInitialized={() => setReadyKey(key)} onStarted={() => setReadyKey(key)} onError={error => {
                setReadyKey('');
                if (mode === 'video' && !plain && /No supported surface combination|too many use cases/i.test(error.message)) { setPlain(true); return; }
                onError(error);
            }}/>
        {plain && <View pointerEvents="none" style={s.plain}><Text style={s.plainText}>Плёнка появится при сборке фильма: эта камера телефона не умеет показывать её во время записи</Text></View>}
    </>;
}
const s = StyleSheet.create({
    centre: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
    text: { color: '#EDE8DD', textAlign: 'center', fontFamily: 'body', fontSize: 16 },
    plain: { position: 'absolute', top: 10, left: 10, right: 10, backgroundColor: '#000A', borderRadius: 8, padding: 8 },
    plainText: { color: '#F3E2C2', fontSize: 13, textAlign: 'center', fontFamily: 'body' },
});
