import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ResizeMode, Video } from 'expo-av';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RetroExport, SavedMedia } from '../../modules/retro-export';
import { cameraById, cameras } from '../cameras';
import { AppSettings } from '../features/settings';
import { feel } from '../features/feel';
import { useRecorderSession } from '../recorder/useRecorderSession';
import { ExportResult } from '../recorder/types';
import { art } from './art';
import { Busy, Button, clock, Page, plural, T, table } from './kit';

const problem = (e: unknown) => Alert.alert('Не получилось', e instanceof Error ? e.message : String(e));
/** Cutting table: order the clips, give each its own camera, join them into a film. */
export function CutScreen({ visible, session, settings, onClose }: { visible: boolean; session: ReturnType<typeof useRecorderSession>; settings: AppSettings; onClose: () => void }) {
    const insets = useSafeAreaInsets();
    const [selected, setSelected] = useState('');
    const [progress, setProgress] = useState(-1);
    const [film, setFilm] = useState<Pick<ExportResult, 'outputUri' | 'durationMs' | 'width' | 'height'> | null>(null);
    const [films, setFilms] = useState<SavedMedia[]>([]);
    const [busy, setBusy] = useState('');
    const exporting = session.state === 'exporting';
    const refresh = useCallback(() => RetroExport.listMedia().then(list => setFilms(list.filter(x => x.type === 'video'))).catch(e => console.warn('films', e)), []);
    useEffect(() => { if (visible) { setFilm(null); void refresh(); } }, [visible, refresh]);
    useEffect(() => {
        if (!exporting) { setProgress(-1); return; }
        const t = setInterval(() => { RetroExport.exportProgress().then(setProgress).catch(() => undefined); }, 400);
        return () => clearInterval(t);
    }, [exporting]);
    const run = async (label: string, work: () => Promise<unknown>) => { setBusy(label); try { await work(); } catch (e) { problem(e); } finally { setBusy(''); } };
    const build = async () => {
        const result = await session.exportAndStitch();
        if (!result.success) { problem(new Error(result.error)); return; }
        feel('load', 'medium');
        setFilm(result);
        void refresh();
    };
    const bring = () => run('Добавляем видео', async () => {
        const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], allowsMultipleSelection: true, selectionLimit: 10, quality: 1 });
        if (result.canceled) return;
        for (const asset of result.assets) if (!await session.importClip(await RetroExport.importMedia(asset.uri, 'video'))) throw new Error('Не удалось добавить видео');
    });
    const clear = () => Alert.alert('Начать новый фильм?', 'Куски этого черновика будут удалены. Собранные фильмы останутся в галерее.', [{ text: 'Оставить', style: 'cancel' }, { text: 'Удалить куски', style: 'destructive', onPress: () => { void run('Очищаем', async () => { await session.clear(); setFilm(null); }); } }]);
    const chunk = session.chunks.find(c => c.id === selected);
    return <Page visible={visible} title={film ? 'Фильм готов' : 'Монтаж'} onClose={film ? () => setFilm(null) : onClose}>
        {film ? <View style={{ flex: 1, paddingBottom: insets.bottom + 14 }}>
            <Video source={{ uri: film.outputUri }} style={s.player} resizeMode={ResizeMode.CONTAIN} useNativeControls shouldPlay isLooping onError={e => console.warn('player', e)}/>
            <T size={16} color={table.soft} style={{ textAlign: 'center', padding: 12 }}>Сохранён в галерею{film.width ? `, ${film.width} × ${film.height}` : ''}</T>
            <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 14 }}><Button style={{ flex: 1 }} icon="share-outline" label="Поделиться" onPress={() => { void RetroExport.share([film.outputUri]).catch(problem); }}/><Button style={{ flex: 1 }} tone="line" icon="add" label="Новый фильм" onPress={clear}/></View>
        </View> : <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 100 }}>
            <View style={s.line}><T face="label" size={17}>{session.chunks.length ? `${plural(session.chunks.length, 'кусок', 'куска', 'кусков')}, ${clock(session.totalDurationMs)}` : 'Куски фильма'}</T>
                {!!session.chunks.length && <Pressable accessibilityRole="button" hitSlop={10} onPress={clear}><T face="label" size={16} color={table.red}>Начать заново</T></Pressable>}</View>
            {session.chunks.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.strip} contentContainerStyle={{ paddingHorizontal: 14, gap: 6 }}>{session.chunks.map((c, i) => { const camera = cameraById(c.cameraId ?? settings.cameraId), on = c.id === selected; return <Pressable key={c.id} accessibilityRole="button" accessibilityLabel={`Кусок ${i + 1}, ${camera.name}`} accessibilityState={{ selected: on }}
                onPress={() => setSelected(on ? '' : c.id)} style={{ width: Math.max(96, Math.min(180, 70 + c.durationMs / 90)) }}>
                <View style={[s.frame, on && { borderColor: '#F0A33A' }]}>{c.thumbnailUri ? <Image source={{ uri: c.thumbnailUri }} style={StyleSheet.absoluteFill} resizeMode="cover"/> : null}
                    <View style={s.badge}><T face="label" size={13} color="#fff">{(c.durationMs / 1000).toFixed(1)} с</T></View></View>
                <T face="label" size={13} color="#E9DEC9" numberOfLines={1} style={{ marginTop: 3 }}>{i + 1}. {camera.name}</T></Pressable>; })}</ScrollView>
                : <View style={s.none}><T size={17} color={table.soft} style={{ textAlign: 'center', lineHeight: 23 }}>Снимай видео кусками: пауза заканчивает кусок, следующая запись начинает новый. Здесь ты расставишь их по порядку и дашь каждому свою камеру.</T></View>}
            {chunk && <View style={s.edit}>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Button tone="line" icon="arrow-back" label="" disabled={session.chunks[0].id === chunk.id} onPress={() => { void session.moveChunk(chunk.id, -1); }}/>
                    <Button tone="line" icon="arrow-forward" label="" disabled={session.chunks[session.chunks.length - 1].id === chunk.id} onPress={() => { void session.moveChunk(chunk.id, 1); }}/>
                    <Button style={{ flex: 1 }} tone="line" icon="play" label="Исходник" onPress={() => { void RetroExport.openVideo(chunk.uri).catch(problem); }}/>
                    <Button tone="danger" icon="trash-outline" label="" onPress={() => Alert.alert('Удалить кусок?', 'Вернуть его будет нельзя.', [{ text: 'Оставить', style: 'cancel' }, { text: 'Удалить', style: 'destructive', onPress: () => { void session.deleteChunk(chunk.id); setSelected(''); } }])}/>
                </View>
                <T face="label" size={17} style={{ marginTop: 14 }}>Камера этого куска</T>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -14 }} contentContainerStyle={{ paddingHorizontal: 10 }}>{cameras.map(c => { const on = c.id === (chunk.cameraId ?? settings.cameraId); return <Pressable key={c.id} accessibilityRole="button" accessibilityLabel={`Кусок на ${c.name}`} accessibilityState={{ selected: on }}
                    onPress={() => { feel('dial'); void session.restyle(chunk.id, { cameraId: c.id }); }} style={[s.option, on && { backgroundColor: table.card, borderColor: table.ink }]}><Image source={art[c.id]} style={{ width: 78, height: 62 }} resizeMode="contain"/><T face="label" size={14} numberOfLines={1}>{c.name}</T></Pressable>; })}</ScrollView>
            </View>}
            <View style={{ paddingHorizontal: 14, marginTop: 16 }}><Button tone="line" icon="add" label="Добавить видео из галереи" onPress={() => { void bring(); }}/></View>
            {!!films.length && <><T face="label" size={17} style={{ paddingHorizontal: 14, marginTop: 26, marginBottom: 4 }}>Готовые фильмы</T>{films.map(f => <View key={f.uri} style={s.film}>
                <Pressable accessibilityRole="button" accessibilityLabel="Посмотреть фильм" onPress={() => setFilm({ outputUri: f.uri, durationMs: 0 })} style={{ flex: 1, flexDirection: 'row', gap: 12, alignItems: 'center', minHeight: 52 }}><Ionicons name="play-circle" size={34} color={table.ink}/>
                    <View><T face="label" size={16}>{new Date(f.createdAt).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</T><T size={14} color={table.soft}>{(f.sizeBytes / 1e6).toFixed(1)} МБ</T></View></Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Удалить фильм" hitSlop={10} onPress={() => Alert.alert('Удалить фильм?', 'Он исчезнет и из галереи телефона.', [{ text: 'Оставить', style: 'cancel' }, { text: 'Удалить', style: 'destructive', onPress: () => { void run('Удаляем', async () => { await RetroExport.deleteMedia(f.uri); await refresh(); }); } }])}><Ionicons name="trash-outline" size={22} color={table.red}/></Pressable>
            </View>)}</>}
        </ScrollView>}
        {!film && !!session.chunks.length && <View style={[s.dock, { paddingBottom: insets.bottom + 12 }]}><Button icon="film-outline" label="Собрать фильм" disabled={exporting || !!busy} onPress={() => { void build(); }}/></View>}
        {exporting && <Busy label="Печатаем фильм" value={progress} onCancel={() => { void RetroExport.cancelExport(); }}/>}
        {!!busy && <Busy label={busy}/>}
    </Page>;
}
const s = StyleSheet.create({
    line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 10 },
    strip: { backgroundColor: '#1A1614', paddingVertical: 14, flexGrow: 0 },
    frame: { height: 108, borderRadius: 4, borderWidth: 3, borderColor: '#F3EEE2', backgroundColor: '#39312C', overflow: 'hidden' },
    badge: { position: 'absolute', right: 4, bottom: 4, backgroundColor: '#000A', borderRadius: 3, paddingHorizontal: 6 },
    none: { marginHorizontal: 14, padding: 24, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#B9AF9C', borderRadius: 8 },
    edit: { padding: 14 },
    option: { width: 98, alignItems: 'center', paddingVertical: 7, borderRadius: 7, borderWidth: 1.5, borderColor: 'transparent' },
    film: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 14, borderBottomWidth: 1, borderBottomColor: table.line, paddingVertical: 4 },
    dock: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 14, paddingTop: 12, backgroundColor: '#E8E3D7F5', borderTopWidth: 1, borderTopColor: table.line },
    player: { flex: 1, backgroundColor: '#14110F' },
});
