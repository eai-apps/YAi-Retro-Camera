import React, { useEffect, useMemo, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { Camera, CameraDevice, useCameraFormat, useSkiaFrameProcessor } from 'react-native-vision-camera';
import { FilterMode, MipmapMode, Skia, SkImage, TileMode } from '@shopify/react-native-skia';
import { CameraFilterConfig } from '../cameras/types';
import { Quality } from '../features/settings';
import { effectValues, isNeutral } from './effect';
import { Held, heldQuarters } from './turn';
import { filmProgram } from './films';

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
    steady: boolean;
    fast: boolean;
    /** The phone closed its camera; the caller opens the viewfinder anew. */
    onLost: () => void;
    onReady: (ready: boolean) => void;
    onError: (error: Error) => void;
    onFormat: (width: number, height: number) => void;
    /** iPad: the window was turned. */
    onHeld?: (held: Held) => void;
}
/** Live picture through the selected film. The same shader prints photos and films. */
export function RetroCameraPreview({ look, ratio, device, cameraRef, isActive, mode, audio, quality, zoom, torch, steady, fast, onLost, onReady, onError, onFormat, onHeld }: Props) {
    const width = quality === '4k' ? 3840 : quality === '720' ? 1280 : 1920;
    // A photo must be framed by the full 4:3 sensor, not by the narrower 16:9 video crop.
    const format = useCameraFormat(device.formats.length ? device : undefined, mode === 'photo'
        ? [{ photoAspectRatio: 4 / 3 }, { videoAspectRatio: 4 / 3 }, { videoResolution: { width: 1440, height: 1080 } }, { photoResolution: 'max' }]
        : [{ videoResolution: { width, height: width * 9 / 16 } }, { fps: fast ? 60 : 30 }, ...steady ? [{ videoStabilizationMode: 'cinematic' as const }] : [], { photoResolution: 'max' }]);
    const calm = steady && mode === 'video' ? (['cinematic', 'standard'] as const).find(m => format?.videoStabilizationModes.includes(m)) : undefined;
    const [plain, setPlain] = useState(false);
    useEffect(() => { setPlain(false); }, [mode, quality, device.id, steady, fast]);
    const key = [device.id, mode, format?.videoWidth, format?.videoHeight, format?.photoWidth, format?.photoHeight, calm, fast, plain ? 'plain' : 'film'].join(':');
    const [readyKey, setReadyKey] = useState('');
    const paint = useMemo(() => Skia.Paint(), []);
    const { effect, live: values } = useMemo(() => filmProgram(effectValues(look), true), [look]);
    const front = device.position === 'front';
    const [held, setHeld] = useState<Held>('portrait');
    // Only an iPad turns its window; everywhere else this stays 0 and nothing changes.
    const aside = Platform.OS === 'ios' ? heldQuarters(held, front) : 0;
    const clamp = TileMode.Clamp, linear = FilterMode.Linear, noMips = MipmapMode.None;
    // One pass on purpose: a saveLayer with a runtime filter silently shows the bare picture (seen on Android 10, run 6).
    const processor = useSkiaFrameProcessor(frame => {
        'worklet';
        const lying = frame.orientation === 'landscape-right' ? 1 : frame.orientation === 'portrait-upside-down' ? 2 : frame.orientation === 'landscape-left' ? 3 : 0;
        const turn = (lying + aside) % 4;
        const upright = turn === 1 || turn === 3;
        const w = upright ? frame.height : frame.width, h = upright ? frame.width : frame.height;
        const own = w / h;
        const cw = own > ratio ? ratio / own : 1, ch = own > ratio ? 1 : own / ratio;
        const uniforms = [w, h, frame.width, frame.height, (1 - cw) / 2, (1 - ch) / 2, cw, ch, turn, front && !frame.isMirrored ? 1 : 0, (frame.timestamp / 1e9) % 600];
        for (let i = 0; i < values.length; i++) uniforms.push(values[i]);
        const image = (frame as unknown as { __skImage: SkImage }).__skImage;
        const picture = image.makeShaderOptions(clamp, clamp, linear, noMips);
        const shader = effect.makeShaderWithChildren(uniforms, [picture]);
        paint.setShader(shader);
        if (aside % 2 === 1) {
            // The canvas keeps the proportions of an upright phone: put the visible part of the picture into the middle, where the viewfinder looks.
            const W = h, H = w, room = Math.min(W, H * ratio), k = room / (w * cw);
            frame.save();
            frame.translate((W - room) / 2 - w * (1 - cw) / 2 * k, (H - room / ratio) / 2 - h * (1 - ch) / 2 * k);
            frame.scale(k, k);
            frame.drawRect(Skia.XYWHRect(0, 0, w, h), paint);
            frame.restore();
        } else frame.drawRect(Skia.XYWHRect(0, 0, w, h), paint);
        // The shader holds the camera's hardware buffer; let it go right after drawing.
        paint.setShader(null);
        shader.dispose();
        picture.dispose();
    }, [effect, paint, values, ratio, front, aside]);
    useEffect(() => {
        if (!format) onFormat(0, 0);
        else onFormat(mode === 'photo' ? format.photoWidth : format.videoWidth, mode === 'photo' ? format.photoHeight : format.videoHeight);
    }, [format, mode, onFormat]);
    useEffect(() => { onReady(isActive && readyKey === key && (mode === 'photo' || !!format)); }, [isActive, readyKey, key, mode, format, onReady]);
    if (mode === 'video' && !format) return <View style={s.centre}><Text style={s.text}>Эта камера телефона не отдаёт видео. Переключи камеру или снимай фото.</Text></View>;
    return <>
        <Camera ref={cameraRef} style={StyleSheet.absoluteFill} device={device} format={format}
            fps={format ? Math.max(format.minFps, Math.min(fast ? 60 : 30, format.maxFps)) : undefined} videoHdr={false} videoStabilizationMode={calm} photoHdr={false}
            isActive={isActive} video={mode === 'video'} photo={mode === 'photo'} audio={mode === 'video' && audio}
            zoom={Math.max(device.minZoom, Math.min(device.maxZoom, zoom))} torch={torch && device.hasTorch ? 'on' : 'off'}
            frameProcessor={plain ? undefined : processor} pixelFormat="yuv" outputOrientation="preview" resizeMode="cover"
            videoBitRate={quality === '4k' ? 45 : quality === '1080' ? 20 : 9}
            onPreviewOrientationChanged={Platform.OS === 'ios' ? next => { setHeld(next as Held); onHeld?.(next as Held); } : undefined}
            onInitialized={() => setReadyKey(key)} onStarted={() => setReadyKey(key)} onError={error => {
                setReadyKey('');
                if (mode === 'video' && !plain && /No supported surface combination|too many use cases/i.test(error.message)) { setPlain(true); return; }
                // VisionCamera reopens the session, but photos may stay lost in it: start the viewfinder anew, without a red banner.
                if (/can recover/i.test(error.message)) { console.warn('camera', error.message); onLost(); return; }
                onError(error);
            }}/>
        {plain && !isNeutral(look) && <View pointerEvents="none" style={s.plain}><Text style={s.plainText}>Плёнка появится при сборке фильма: эта камера телефона не умеет показывать её во время записи</Text></View>}
    </>;
}
const s = StyleSheet.create({
    centre: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
    text: { color: '#EDE8DD', textAlign: 'center', fontFamily: 'body', fontSize: 16 },
    plain: { position: 'absolute', bottom: 12, left: 10, right: 10, backgroundColor: '#000A', borderRadius: 8, padding: 8 },
    plainText: { color: '#F3E2C2', fontSize: 13, textAlign: 'center', fontFamily: 'ui' },
});
