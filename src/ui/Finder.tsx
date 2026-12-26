import React, { useRef, useState } from 'react';
import { Image, LayoutChangeEvent, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { CameraProfile } from '../cameras';
import { counterText, StampLines, isQuartzDate } from '../engine/stampText';
import type { Box } from '../engine/duo';
import { T } from './kit';
import { useElapsed } from './ticking';

/** Tape counter of the camcorder screen. */
function Counter({ tapeMs, since, size }: { tapeMs: number; since: number; size: number }) { return <T face="pixel" size={size} color="#F4F6F2">{counterText(tapeMs + useElapsed(since))}</T>; }
/** What sits on the ground glass: date, grid, ghost picture, countdown, exposure. */
export function FinderGlass({ prompt, camera, stamp, tapeMs, since, grid, ghost, ghostOpacity, countdown, zoom, exposure, recording, maxZoom, minZoom, onZoom, onExposure, onFocus, onTwice, small, onSmall, frame }: {
    /** two quick taps, used to swap two cameras */ onTwice?: () => void; /** the little picture of two cameras; a tap makes it the big one */ small?: Box | null; onSmall?: () => void; /** where the second picture will stand when filming by turns */ frame?: Box | null;
    prompt?: string; camera: CameraProfile; stamp: StampLines | null; tapeMs: number; since: number; grid: boolean; ghost: string; ghostOpacity: number; countdown: number; zoom: number; exposure: number; recording: boolean;
    minZoom: number; maxZoom: number; onZoom: (z: number) => void; onExposure: (ev: number) => void; onFocus: (x: number, y: number) => void;
}) {
    const [size, setSize] = useState({ w: 1, h: 1 });
    const [mark, setMark] = useState<{ x: number; y: number } | null>(null);
    const [dragging, setDragging] = useState(false);
    const start = useRef({ zoom: 1, exposure: 0 });
    const hide = useRef<ReturnType<typeof setTimeout>>();
    const u = Math.min(size.w, size.h) / 1080, long = (stamp?.place?.length ?? 0) > 11;
    const pinch = Gesture.Pinch().runOnJS(true).onStart(() => { start.current.zoom = zoom; })
        .onUpdate(e => onZoom(Math.max(minZoom, Math.min(maxZoom, start.current.zoom * e.scale))));
    const drag = Gesture.Pan().runOnJS(true).maxPointers(1).activeOffsetY([-14, 14]).failOffsetX([-24, 24])
        .onStart(() => { start.current.exposure = exposure; setDragging(true); })
        .onUpdate(e => { const ev = Math.max(-.6, Math.min(.6, start.current.exposure - e.translationY / 420)); onExposure(Math.abs(ev) < .03 ? 0 : ev); })
        .onFinalize(() => setDragging(false));
    const touch = Gesture.Tap().runOnJS(true).onEnd(e => {
        if (small && onSmall && e.x > small.x * size.w && e.x < (small.x + small.w) * size.w && e.y > small.y * size.h && e.y < (small.y + small.h) * size.h) { onSmall(); return; }
        setMark({ x: e.x, y: e.y });
        clearTimeout(hide.current);
        hide.current = setTimeout(() => setMark(null), 1200);
        onFocus(e.x, e.y);
    });
    const twice = Gesture.Tap().runOnJS(true).numberOfTaps(2).enabled(!!onTwice).onEnd((_, ok) => { if (ok) onTwice?.(); });
    return <GestureDetector gesture={Gesture.Race(pinch, drag, onTwice ? Gesture.Exclusive(twice, touch) : touch)}>
        <View style={StyleSheet.absoluteFill} collapsable={false} onLayout={(e: LayoutChangeEvent) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
            {!!ghost && <Image source={{ uri: ghost }} style={[StyleSheet.absoluteFill, { opacity: ghostOpacity }]} resizeMode="cover"/>}
            {grid && <><View style={[s.line, { left: '33.3%', top: 0, bottom: 0, width: 1 }]}/><View style={[s.line, { left: '66.6%', top: 0, bottom: 0, width: 1 }]}/>
                <View style={[s.line, { top: '33.3%', left: 0, right: 0, height: 1 }]}/><View style={[s.line, { top: '66.6%', left: 0, right: 0, height: 1 }]}/></>}
            {stamp?.style === 'quartz' && <T face={isQuartzDate(stamp.main) ? 'segment' : 'stamp'} size={44 * u} color="#FF9A3D" style={[s.right, { right: 62 * u, bottom: 56 * u }]}>{stamp.main}</T>}
            {stamp?.style === 'digicam' && <T face="stamp" size={46 * u} color="#FFB54A" style={[s.right, { right: 56 * u, bottom: 42 * u }]}>{stamp.main}</T>}
            {(stamp?.style === 'quartz' || stamp?.style === 'digicam') && !!stamp.place && <T face="stamp" size={46 * u} color={stamp.style === 'quartz' ? '#FF9A3D' : '#FFB54A'} style={{ position: 'absolute', left: 60 * u, bottom: 46 * u }}>{[stamp.place, stamp.coords].filter(Boolean).join('  ')}</T>}
            {stamp?.style === 'dv' && <View style={{ position: 'absolute', right: 62 * u, bottom: 42 * u, alignItems: 'flex-end' }}><T face="stamp" size={42 * u} color="#fff">{stamp.main}</T><T face="stamp" size={42 * u} color="#fff">{stamp.second}</T></View>}
            {stamp?.style === 'dv' && !!stamp.place && <T face="stamp" size={42 * u} color="#fff" style={{ position: 'absolute', left: 62 * u, bottom: 42 * u }}>{[stamp.place, stamp.coords].filter(Boolean).join('   ')}</T>}
            {stamp?.style === 'place' && <View style={{ position: 'absolute', left: 60 * u, bottom: 40 * u }}>{!!stamp.main && <T face="stamp" size={58 * u} color="#fff" style={s.shadow}>{stamp.main}</T>}<T face="stamp" size={34 * u} color="#fff" style={s.shadow}>{[stamp.second, stamp.coords].filter(Boolean).join('   ')}</T></View>}
            {stamp?.style === 'tape' && <>
                <View style={{ position: 'absolute', left: 74 * u, bottom: 50 * u }}>{long && <T face="pixel" size={58 * u} color="#F4F6F2">{stamp.place!.toUpperCase()}</T>}<T face="pixel" size={58 * u} color="#F4F6F2">{stamp.main}</T><T face="pixel" size={58 * u} color="#F4F6F2">{stamp.second}</T></View>
                {!!stamp.place && <View style={{ position: 'absolute', right: 74 * u, bottom: 50 * u, alignItems: 'flex-end' }}>{!long && <T face="pixel" size={58 * u} color="#F4F6F2">{stamp.place.toUpperCase()}</T>}{!!stamp.coords && <T face="pixel" size={38 * u} color="#F4F6F2">{stamp.coords}</T>}</View>}
                {stamp.screen && <View style={{ position: 'absolute', right: 74 * u, top: 60 * u, alignItems: 'flex-end' }}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 20 * u }}><View style={{ width: 76 * u, height: 36 * u, borderWidth: 5 * u, borderColor: '#F4F6F2', flexDirection: 'row', gap: 5 * u, padding: 4 * u }}><View style={s.cell}/><View style={s.cell}/><View style={{ flex: 1 }}/></View><T face="pixel" size={58 * u} color="#F4F6F2">SP</T></View><Counter tapeMs={tapeMs} since={since} size={58 * u}/></View>}
            </>}
            {recording && <View style={[s.rec, stamp?.style === 'tape' ? { left: 74 * u, top: 60 * u } : { right: 14, top: 12 }]}>{stamp?.style === 'tape' ? <><T face="pixel" size={58 * u} color="#F4F6F2">REC</T><View style={[s.recDot, { width: 30 * u, height: 30 * u }]}/></> : <><View style={s.recDot}/><T face="label" size={15} color="#fff">REC</T></>}</View>}
            {!!stamp?.event && <T raw face={stamp.style === 'tape' ? 'pixel' : stamp.style === 'place' ? 'title' : 'stamp'} size={(stamp.style === 'tape' ? 58 : stamp.style === 'place' ? 74 : 48) * u} numberOfLines={1} adjustsFontSizeToFit color={stamp.style === 'quartz' ? '#FF9A3D' : stamp.style === 'digicam' ? '#FFB54A' : '#F4F6F2'} style={[s.shadow, { position: 'absolute', left: 74 * u, right: 74 * u, top: (stamp.style === 'tape' ? stamp.screen ? 208 : 138 : 66) * u }]}>{stamp.style === 'tape' ? stamp.event.toUpperCase() : stamp.event}</T>}
            {frame && <View pointerEvents="none" style={{ position: 'absolute', left: frame.x * size.w, top: frame.y * size.h, width: frame.w * size.w, height: frame.h * size.h, borderRadius: frame.r * size.w, borderWidth: 2, borderStyle: 'dashed', borderColor: '#FFFFFFB0', backgroundColor: '#0B0D1266', alignItems: 'center', justifyContent: 'center' }}><T face="label" size={14} color="#fff" style={{ textAlign: "center" }}>Здесь будешь ты</T></View>}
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
    cell: { flex: 1, backgroundColor: '#F4F6F2' },
    rec: { position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: 6 },
    recDot: { width: 11, height: 11, borderRadius: 6, backgroundColor: '#FF3B30' },
    mark: { position: 'absolute', width: 68, height: 68, borderWidth: 1.5, borderRadius: 34 },
    meter: { position: 'absolute', left: 10, top: '46%', backgroundColor: '#0007', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 },
    prompt: { position: 'absolute', left: 16, right: 16, bottom: '14%', alignItems: 'center' },
    count: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
    shadow: { textShadowColor: '#000A', textShadowRadius: 18 },
});
