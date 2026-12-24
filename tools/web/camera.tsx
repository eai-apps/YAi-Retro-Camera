import React, { useEffect, useImperativeHandle, useState } from 'react';
import { StyleSheet } from 'react-native';
import { Canvas, Fill, Shader, ImageShader, Skia, useImage } from '@shopify/react-native-skia';
import { FILM_SKSL } from '../../src/engine/shaders.generated';
import { sample } from './native';
// Skia has no shader builder in the browser: remember the values the preview sets.
(Skia as any).RuntimeShaderBuilder = () => { const look: number[] = []; return { look, setUniform: (name: string, v: number[]) => { if (!['uTurn', 'uMirror'].includes(name)) look.push(v[0]); } }; };
const format = { videoWidth: 1920, videoHeight: 1080, photoWidth: 4032, photoHeight: 3024, minFps: 15, maxFps: 60 };
const device = (position: string) => ({ id: position, position, formats: [format], hasFlash: true, hasTorch: true, minZoom: .6, neutralZoom: 1, maxZoom: 10 });
export const useCameraFormat = () => format;
export const getCameraDevice = (list: any[], p: string) => list.find(d => d.position === p);
export const useSkiaFrameProcessor = (_: unknown, deps: unknown[]) => deps;
export const Camera: any = React.forwardRef((p: any, ref) => {
    const [effect] = useState(() => Skia.RuntimeEffect.Make(FILM_SKSL)!), image = useImage(sample()), [size, setSize] = useState({ width: 0, height: 0 });
    useEffect(() => { const t = setTimeout(() => p.onStarted?.(), 50); return () => clearTimeout(t); });
    useImperativeHandle(ref, () => ({ takePhoto: async () => ({ path: sample() }), focus: async () => undefined, startRecording(o: any) { (this as any).o = o; }, async stopRecording() { (this as any).o.onRecordingFinished({ path: 'x' }); } }));
    const { width: w, height: h } = size, iw = image?.width() ?? 1, ih = image?.height() ?? 1, r = w / Math.max(h, 1), own = iw / ih, cw = own > r ? r / own : 1, ch = own > r ? 1 : own / r;
    const values = (p.frameProcessor?.[0]?.look ?? []) as number[];
    const names = Array.from({ length: effect.getUniformCount() }, (_, i) => effect.getUniformName(i)).slice(6);
    const W = w / cw, H = h / ch;
    const uniforms = Object.fromEntries([['uCanvas', [W, H]], ['uSensor', [iw, ih]], ['uCrop', [(1 - cw) / 2, (1 - ch) / 2, cw, ch]], ['uTurn', 0], ['uMirror', 0], ['uTime', 3.37], ...names.map((n, i) => [n, values[i]])]);
    return <Canvas style={StyleSheet.absoluteFill} onLayout={e => setSize(e.nativeEvent.layout)}>{image && w > 0 && values.length > 0 && <Fill transform={[{ translateX: -W * (1 - cw) / 2 }, { translateY: -H * (1 - ch) / 2 }]}>
        <Shader source={effect} uniforms={uniforms as any}><ImageShader image={image} x={0} y={0} width={iw} height={ih} fit="fill"/></Shader></Fill>}</Canvas>;
});
Object.assign(Camera, { getAvailableCameraDevices: () => [device('back'), device('front')], addCameraDevicesChangedListener: () => ({ remove() {} }), getCameraPermissionStatus: () => 'granted', getMicrophonePermissionStatus: () => 'granted', requestCameraPermission: async () => 'granted', requestMicrophonePermission: async () => 'granted' });
