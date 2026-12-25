import React, { useRef, useState } from 'react';
import { Image, ScrollView, StyleSheet, View } from 'react-native';
import { Pressable } from './speak';
import { locale, tr } from '../i18n';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Ionicons from '@expo/vector-icons/Ionicons';
import { cameraById } from '../cameras';
import { feel } from '../features/feel';
import { RecordedChunk, shoots, shownMs } from '../recorder/types';
import { clock, plural, T, table } from './kit';

const CELL = 92;
/** Place of a dragged clip after the finger moved so far. */
export const dropAt = (from: number, moved: number, count: number) => Math.max(0, Math.min(count - 1, from + Math.round(moved / CELL)));
/** The film as a strip: tap opens a clip, hold and drag changes the order. */
export function Reel({ film, selected, fallback, onSelect, onOrder }: { film: RecordedChunk[]; selected: string; fallback: string; onSelect: (id: string) => void; onOrder: (ids: string[]) => void }) {
    const [drag, setDrag] = useState<{ from: number; dx: number } | null>(null);
    const last = useRef(0);
    const to = drag ? dropAt(drag.from, drag.dx, film.length) : -1;
    return <ScrollView horizontal scrollEnabled={!drag} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 14, paddingVertical: 12 }}>{film.map((c, i) => {
        const camera = cameraById(c.cameraId ?? fallback), on = c.id === selected, held = drag?.from === i;
        const shift = !drag || held ? 0 : drag.from < i && i <= to ? -CELL : to <= i && i < drag.from ? CELL : 0;
        const pan = Gesture.Pan().runOnJS(true).activateAfterLongPress(230).onStart(() => { last.current = i; feel('dial', 'medium'); setDrag({ from: i, dx: 0 }); })
            .onUpdate(e => { const next = dropAt(i, e.translationX, film.length); if (next !== last.current) { last.current = next; feel('dial', 'light'); } setDrag({ from: i, dx: e.translationX }); })
            .onEnd(e => { const next = dropAt(i, e.translationX, film.length); if (next !== i) { const ids = film.map(x => x.id); ids.splice(next, 0, ...ids.splice(i, 1)); onOrder(ids); } })
            .onFinalize(() => setDrag(null));
        return <GestureDetector key={c.id} gesture={pan}><View collapsable={false} style={{ width: CELL, zIndex: held ? 5 : 0, transform: [{ translateX: held ? drag!.dx : shift }, { scale: held ? 1.08 : 1 }], opacity: held ? .92 : 1 }}>
            <Pressable accessibilityRole="button" accessibilityLabel={`Кусок ${i + 1}, ${camera.name}`} accessibilityState={{ selected: on }} onPress={() => onSelect(on ? '' : c.id)} style={{ marginRight: 8 }}>
                <View style={[s.frame, on && { borderColor: '#FF9D4D' }]}>{!!c.thumbnailUri && <Image source={{ uri: c.thumbnailUri }} style={StyleSheet.absoluteFill} resizeMode="cover"/>}
                    <View style={s.number}><T face="label" size={14} color={table.onInk}>{i + 1}</T></View>{c.kind === 'image' && <Ionicons name="image" size={14} color="#fff" style={s.kind}/>}
                    <View style={s.badge}><T face="label" size={13} color="#fff">{(shownMs(c) / 1000).toFixed(1).replace('.', ',')} с</T></View></View>
                <T face="label" size={13} color={table.soft} numberOfLines={1} style={{ marginTop: 4, textAlign: 'center' }}>{c.plain ? 'Как снято' : camera.name}</T></Pressable></View></GestureDetector>;
    })}</ScrollView>;
}
const when = (at: number) => { const d = new Date(at), today = new Date(); const day = d.toDateString() === today.toDateString() ? tr('Сегодня') : d.toDateString() === new Date(today.getTime() - 864e5).toDateString() ? tr('Вчера') : d.toLocaleDateString(locale(), { day: 'numeric', month: 'long' }); return `${day}, ${d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })}`; };
/** Every clip ever shot, by occasion. A tap puts it into the film or takes it out; the number is its place. */
export function ClipBox({ chunks, film, room, onFilm, onRemove }: { chunks: RecordedChunk[]; film: RecordedChunk[]; room: number; onFilm: (ids: string[]) => void; onRemove: (ids: string[]) => void }) {
    const ids = film.map(c => c.id), columns = room > 560 ? 5 : 3, size = (room - 28 - 8 * (columns - 1)) / columns;
    return <View>{shoots(chunks).map(group => { const all = group.every(c => ids.includes(c.id)), mine = group.map(c => c.id); return <View key={group[0].id} style={{ marginTop: 14 }}>
        <View style={s.head}><View style={{ flex: 1 }}><T face="label" size={17}>{when(group[0].createdAt)}</T><T size={14} color={table.soft}>{plural(group.length, 'клип', 'клипа', 'клипов')}, {clock(group.reduce((a, c) => a + shownMs(c), 0))}</T></View>
            <Pressable accessibilityRole="button" accessibilityLabel={all ? 'Снять отметки' : 'Отметить съёмку'} hitSlop={8} onPress={() => onFilm(all ? ids.filter(x => !mine.includes(x)) : [...ids, ...mine.filter(x => !ids.includes(x))])} style={{ padding: 6 }}><T face="label" size={15.5} color="#FFB478">{all ? 'Снять все' : 'Отметить все'}</T></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Удалить съёмку" hitSlop={8} onPress={() => onRemove(mine)} style={{ padding: 6 }}><Ionicons name="trash-outline" size={19} color={table.soft}/></Pressable></View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{group.map((c, n) => { const at = ids.indexOf(c.id); return <Pressable key={c.id} accessibilityRole="button" accessibilityLabel={`Клип ${n + 1}, ${when(c.createdAt)}`} accessibilityState={{ selected: at >= 0 }}
            onPress={() => { feel('dial'); onFilm(at >= 0 ? ids.filter(x => x !== c.id) : [...ids, c.id]); }} style={[s.cell, { width: size, height: size * 1.24 }, at >= 0 && { borderColor: '#FF9D4D' }]}>
            {!!c.thumbnailUri && <Image source={{ uri: c.thumbnailUri }} style={[StyleSheet.absoluteFill, { opacity: at >= 0 ? 1 : .62 }]} resizeMode="cover"/>}
            <View style={[s.pick, at >= 0 && { backgroundColor: '#FF9D4D', borderColor: '#FF9D4D' }]}>{at >= 0 && <T face="label" size={15} color={table.onInk}>{at + 1}</T>}</View>
            <View style={s.badge}><T face="label" size={13} color="#fff">{(shownMs(c) / 1000).toFixed(1).replace('.', ',')} с</T></View></Pressable>; })}</View></View>; })}</View>;
}
const s = StyleSheet.create({
    frame: { height: 112, borderRadius: 14, borderWidth: 2, borderColor: '#FFFFFF40', backgroundColor: '#262A34', overflow: 'hidden' },
    number: { position: 'absolute', left: 5, top: 5, minWidth: 21, height: 21, borderRadius: 11, paddingHorizontal: 5, backgroundColor: '#F5F6F8', alignItems: 'center', justifyContent: 'center' },
    kind: { position: 'absolute', right: 6, top: 7 },
    badge: { position: 'absolute', right: 5, bottom: 5, backgroundColor: '#05070BB0', borderRadius: 9, paddingHorizontal: 7, paddingVertical: 2 },
    head: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
    cell: { borderRadius: 16, borderWidth: 2, borderColor: '#FFFFFF1F', backgroundColor: '#262A34', overflow: 'hidden' },
    pick: { position: 'absolute', right: 7, top: 7, minWidth: 27, height: 27, borderRadius: 14, borderWidth: 2, borderColor: '#fff', backgroundColor: '#0006', alignItems: 'center', justifyContent: 'center' },
});
