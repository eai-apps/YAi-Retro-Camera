import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, BackHandler, FlatList, NativeScrollEvent, NativeSyntheticEvent, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cameraById, nameOf } from '../cameras';
import { Shot } from '../features/lab';
import { IconName, Round, T } from './kit';
import { Pressable } from './speak';
import { useStage } from './stage';

const MOST = 6;
/** One picture: two fingers enlarge it, a double tap jumps to a detail and back, one finger moves an enlarged picture. */
function Sheet({ uri, width, height, active, onZoomed, onTap }: { uri: string; width: number; height: number; active: boolean; onZoomed: (on: boolean) => void; onTap: () => void }) {
    const scale = useRef(new Animated.Value(1)).current, x = useRef(new Animated.Value(0)).current, y = useRef(new Animated.Value(0)).current;
    const now = useRef({ s: 1, x: 0, y: 0 }), from = useRef({ s: 1, x: 0, y: 0, fx: 0, fy: 0 }), [near, setNear] = useState(false);
    const put = useCallback((s: number, px: number, py: number, smooth = false) => {
        const k = Math.max(1, Math.min(MOST, s)), mx = width * (k - 1) / 2, my = height * (k - 1) / 2, next = { s: k, x: Math.max(-mx, Math.min(mx, px)), y: Math.max(-my, Math.min(my, py)) };
        now.current = next;
        for (const [value, to] of [[scale, next.s], [x, next.x], [y, next.y]] as const) if (smooth) Animated.timing(value, { toValue: to, duration: 190, useNativeDriver: false }).start(); else { value.stopAnimation(); value.setValue(to); }
        const on = k > 1.02;
        setNear(on);
        onZoomed(on);
    }, [width, height, scale, x, y, onZoomed]);
    useEffect(() => { if (!active && now.current.s !== 1) put(1, 0, 0); }, [active, put]);
    const gesture = useMemo(() => {
        const pinch = Gesture.Pinch().runOnJS(true)
            .onStart(e => { from.current = { ...now.current, fx: e.focalX - width / 2, fy: e.focalY - height / 2 }; })
            .onUpdate(e => { const f = from.current, k = Math.max(1, Math.min(MOST, f.s * e.scale)), fx = e.focalX - width / 2, fy = e.focalY - height / 2; put(k, fx - (f.fx - f.x) * k / f.s, fy - (f.fy - f.y) * k / f.s); })
            .onEnd(() => { if (now.current.s < 1.08) put(1, 0, 0, true); });
        const pan = Gesture.Pan().runOnJS(true).enabled(near).maxPointers(1)
            .onStart(() => { from.current = { ...now.current, fx: 0, fy: 0 }; }).onUpdate(e => { put(from.current.s, from.current.x + e.translationX, from.current.y + e.translationY); });
        const twice = Gesture.Tap().runOnJS(true).numberOfTaps(2).maxDuration(260).maxDelay(350) /* iPhone waits only 200 ms by itself, too short for many fingers */.onEnd((e, ok) => { if (!ok) return; if (now.current.s > 1.05) put(1, 0, 0, true); else put(2.6, -(e.x - width / 2) * 1.6, -(e.y - height / 2) * 1.6, true); });
        const once = Gesture.Tap().runOnJS(true).onEnd((_, ok) => { if (ok) onTap(); });
        return Gesture.Race(Gesture.Simultaneous(pinch, pan), Gesture.Exclusive(twice, once));
    }, [near, put, width, height, onTap]);
    return <GestureDetector gesture={gesture}><View collapsable={false} style={{ width, height, overflow: 'hidden' }}>
        <Animated.Image accessibilityLabel={active ? near ? 'Снимок увеличен' : 'Снимок на весь экран' : undefined} source={{ uri }} resizeMode="contain" style={{ width, height, transform: [{ translateX: x }, { translateY: y }, { scale }] }}/></View></GestureDetector>;
}
function Act({ icon, label, word = label, onPress, disabled, tone = '#fff' }: { icon: IconName; label: string; /** shorter name under the picture */ word?: string; onPress: () => void; disabled?: boolean; tone?: string }) {
    return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} style={({ pressed }) => ({ flex: 1, alignItems: 'center', gap: 3, paddingVertical: 8, opacity: disabled ? .45 : pressed ? .6 : 1 })}>
        <Ionicons name={icon} size={25} color={tone}/><T face="label" size={13.5} color={tone} numberOfLines={1}>{word}</T></Pressable>;
}
/** The whole laboratory, one print after another on the full screen. */
export function Viewer({ shots, id, onChange, onClose, onEdit, onRetouch, onShare, onSave, onDelete, onMark }: { shots: Shot[]; id: string; onChange: (id: string) => void; onClose: () => void; onEdit: () => void; onRetouch: () => void; onShare: () => void; onSave: () => void; onDelete: () => void; onMark: () => void }) {
    const { width, height } = useStage(), insets = useSafeAreaInsets(), list = useRef<FlatList<Shot>>(null);
    const [zoomed, setZoomed] = useState(false), [bare, setBare] = useState(false);
    const at = Math.max(0, shots.findIndex(s => s.id === id)), shot = shots[at], shown = useRef(at);
    useEffect(() => { const sub = BackHandler.addEventListener('hardwareBackPress', () => { onClose(); return true; }); return () => sub.remove(); }, [onClose]);
    // A deleted or newly chosen print: the strip follows without a jump through all others.
    useEffect(() => { if (shown.current !== at) { shown.current = at; list.current?.scrollToOffset({ offset: at * width, animated: false }); } }, [at, width]);
    const tap = useCallback(() => setBare(v => !v), []);
    // Android may drop the last scroll event of a slow page turn, so the end of the movement names the print once more: the buttons below must act on the print one sees.
    const settle = (e: NativeSyntheticEvent<NativeScrollEvent>, slack: number) => {
        const place = e.nativeEvent.contentOffset.x / width, i = Math.max(0, Math.min(shots.length - 1, Math.round(place)));
        if (Math.abs(place - i) <= slack && i !== shown.current) { shown.current = i; onChange(shots[i].id); }
    };
    if (!shot) return null;
    return <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000' }]}>
        {/* A turned iPad has pages of another width: the strip is laid anew at the same print. */}
        <FlatList key={width} ref={list} horizontal pagingEnabled data={shots} keyExtractor={s => s.id} scrollEnabled={!zoomed} showsHorizontalScrollIndicator={false} initialScrollIndex={at} getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            initialNumToRender={1} maxToRenderPerBatch={2} windowSize={3} removeClippedSubviews={false} extraData={[id, width]}
            scrollEventThrottle={16} onScroll={e => settle(e, .05)} onMomentumScrollEnd={e => settle(e, .5)}
            renderItem={({ item }) => <Sheet uri={item.printUri} width={width} height={height} active={item.id === shot.id} onZoomed={setZoomed} onTap={tap}/>}/>
        {!bare && <>
            <View style={[s.top, { paddingTop: insets.top + 6 }]} pointerEvents="box-none">
                <Round icon="chevron-back" label="Закрыть снимок" size={42} dark onPress={onClose}/>
                <View style={{ flex: 1, alignItems: 'center' }}><T face="label" size={17} color="#fff" numberOfLines={1}>{shot.sheet ? 'Лист' : nameOf(cameraById(shot.cameraId))}</T><T size={14} color="#FFFFFFB0">{at + 1} из {shots.length}</T></View>
                <Round icon={shot.favorite ? 'heart' : 'heart-outline'} label="В любимые" size={42} dark color={shot.favorite ? '#FF6B5E' : '#fff'} onPress={onMark}/>
            </View>
            <View style={[s.bottom, { paddingBottom: insets.bottom + 6 }]}>
                {!shot.sheet && <><Act icon="options-outline" label="Редактор" onPress={onRetouch}/><Act icon="camera-outline" label="Изменить" word="Плёнка" onPress={onEdit}/></>}
                <Act icon="share-social-outline" label="Поделиться" onPress={onShare}/>
                <Act icon={shot.saved ? 'checkmark' : 'download-outline'} label={shot.saved ? 'В галерее' : 'Сохранить'} disabled={shot.saved} onPress={onSave}/>
                <Act icon="trash-outline" label="Удалить снимок" word="Удалить" tone="#FF8A80" onPress={onDelete}/>
            </View></>}
    </View>;
}
const s = StyleSheet.create({
    top: { position: 'absolute', left: 0, right: 0, top: 0, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingBottom: 10, backgroundColor: '#0000008C' },
    bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', paddingHorizontal: 6, paddingTop: 4, backgroundColor: '#000000A6' },
});
