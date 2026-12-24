import React, { useRef, useState } from 'react';
import { Image, LayoutChangeEvent, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { CameraProfile } from '../cameras';
import { StampLines, isQuartzDate } from '../engine/stampText';
import { T } from './kit';

/** What sits on the ground glass: date, grid, ghost picture, countdown, exposure. */
export function FinderGlass({ prompt, camera, stamp, grid, ghost, ghostOpacity, countdown, zoom, exposure, recording, maxZoom, minZoom, onZoom, onExposure, onFocus }: {
    prompt?: string; camera: CameraProfile; stamp: StampLines | null; grid: boolean; ghost: string; ghostOpacity: number; countdown: number; zoom: number; exposure: number; recording: boolean;
    minZoom: number; maxZoom: number; onZoom: (z: number) => void; onExposure: (ev: number) => void; onFocus: (x: number, y: number) => void;
}) {
    const [size, setSize] = useState({ w: 1, h: 1 });
    const [mark, setMark] = useState<{ x: number; y: number } | null>(null);
    const [dragging, setDragging] = useState(false);
    const start = useRef({ zoom: 1, exposure: 0 });
    const hide = useRef<ReturnType<typeof setTimeout>>();
    const u = Math.min(size.w, size.h) / 1080;
    const pinch = Gesture.Pinch().runOnJS(true).onStart(() => { start.current.zoom = zoom; })
        .onUpdate(e => onZoom(Math.max(minZoom, Math.min(maxZoom, start.current.zoom * e.scale))));
    const drag = Gesture.Pan().runOnJS(true).maxPointers(1).activeOffsetY([-14, 14]).failOffsetX([-24, 24])
        .onStart(() => { start.current.exposure = exposure; setDragging(true); })
        .onUpdate(e => { const ev = Math.max(-.6, Math.min(.6, start.current.exposure - e.translationY / 420)); onExposure(Math.abs(ev) < .03 ? 0 : ev); })
        .onFinalize(() => setDragging(false));
    const touch = Gesture.Tap().runOnJS(true).onEnd(e => {
        setMark({ x: e.x, y: e.y });
        clearTimeout(hide.current);
        hide.current = setTimeout(() => setMark(null), 1200);
        onFocus(e.x, e.y);
    });
    return <GestureDetector gesture={Gesture.Race(pinch, drag, touch)}>
        <View style={StyleSheet.absoluteFill} collapsable={false} onLayout={(e: LayoutChangeEvent) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
            {!!ghost && <Image source={{ uri: ghost }} style={[StyleSheet.absoluteFill, { opacity: ghostOpacity }]} resizeMode="cover"/>}
            {grid && <><View style={[s.line, { left: '33.3%', top: 0, bottom: 0, width: 1 }]}/><View style={[s.line, { left: '66.6%', top: 0, bottom: 0, width: 1 }]}/>
                <View style={[s.line, { top: '33.3%', left: 0, right: 0, height: 1 }]}/><View style={[s.line, { top: '66.6%', left: 0, right: 0, height: 1 }]}/></>}
            {stamp?.style === 'quartz' && <T face={isQuartzDate(stamp.main) ? 'segment' : 'label'} size={44 * u} color="#FF9A3D" style={[s.right, { right: 62 * u, bottom: 56 * u }]}>{stamp.main}</T>}
            {stamp?.style === 'digicam' && <T face="label" size={46 * u} color="#FFB54A" style={[s.right, { right: 56 * u, bottom: 42 * u }]}>{stamp.main}</T>}
            {stamp?.style === 'dv' && <View style={{ position: 'absolute', right: 62 * u, bottom: 42 * u, alignItems: 'flex-end' }}><T face="label" size={42 * u} color="#fff">{stamp.main}</T><T face="label" size={42 * u} color="#fff">{stamp.second}</T></View>}
            {stamp?.style === 'tape' && <View style={{ position: 'absolute', left: 74 * u, bottom: 50 * u }}><T face="pixel" size={58 * u} color="#F4F6F2">{stamp.main}</T><T face="pixel" size={58 * u} color="#F4F6F2">{stamp.second}</T></View>}
            {recording && <View style={s.rec}><View style={s.recDot}/><T face="label" size={15} color="#fff">REC</T></View>}
            {mark && <View pointerEvents="none" style={[s.mark, { left: mark.x - 34, top: mark.y - 34, borderColor: camera.skin.accent }]}/>}
            {(dragging || exposure !== 0) && <View style={s.meter} pointerEvents="none"><T face="label" size={15} color={dragging ? camera.skin.accent : '#fff'}>{exposure > 0 ? '+' : exposure < 0 ? '−' : ''}{Math.abs(exposure).toFixed(1)}</T></View>}
            {!!prompt && <View style={s.prompt} pointerEvents="none"><T face="title" size={34} color="#fff" style={[s.shadow, { textAlign: 'center', lineHeight: 38 }]}>{prompt}</T></View>}
            {countdown > 0 && <View style={s.count} pointerEvents="none"><T face="title" size={150} color="#fff" style={s.shadow}>{countdown}</T></View>}
        </View>
    </GestureDetector>;
}
const s = StyleSheet.create({
    line: { position: 'absolute', backgroundColor: '#FFFFFF55' },
    right: { position: 'absolute', textAlign: 'right' },
    rec: { position: 'absolute', top: 12, right: 14, flexDirection: 'row', alignItems: 'center', gap: 6 },
    recDot: { width: 11, height: 11, borderRadius: 6, backgroundColor: '#FF3B30' },
    mark: { position: 'absolute', width: 68, height: 68, borderWidth: 1.5, borderRadius: 34 },
    meter: { position: 'absolute', right: 10, top: '46%', backgroundColor: '#0007', borderRadius: 4, paddingHorizontal: 8, paddingVertical: 4 },
    prompt: { position: 'absolute', left: 16, right: 16, bottom: '14%', alignItems: 'center' },
    count: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
    shadow: { textShadowColor: '#000A', textShadowRadius: 18 },
});
