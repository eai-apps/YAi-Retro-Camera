import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Audio, ResizeMode, Video } from 'expo-av';
import * as ImagePicker from 'expo-image-picker';
import { useKeepAwake } from 'expo-keep-awake';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RetroExport, SavedMedia } from '../../modules/retro-export';
import { cameraById } from '../cameras';
import { AppSettings } from '../features/settings';
import { feel } from '../features/feel';
import { preparePart, stopAhead, stopFilm } from '../features/filmExport';
import { useRecorderSession } from '../recorder/useRecorderSession';
import { Cut, ExportResult, Move, RecordedChunk, shownMs } from '../recorder/types';
import { Busy, Button, Chip, clock, Page, plural, T, table } from './kit';
import { CameraStrip, LensPicker, MusicPicker, Row, Sliding } from './Tuning';

const problem = (e: unknown) => Alert.alert('Не получилось', e instanceof Error ? e.message : String(e));
export const cutNames: { id: Cut; label: string }[] = [{ id: 'none', label: 'Встык' }, { id: 'black', label: 'Через чёрный' }, { id: 'flash', label: 'Вспышка' }, { id: 'burn', label: 'Прожог' }, { id: 'slide', label: 'Диапроектор' }, { id: 'glitch', label: 'Помехи' }];
export const moveNames: { id: Move; label: string }[] = [{ id: 'none', label: 'Стоит' }, { id: 'in', label: 'Ближе' }, { id: 'out', label: 'Дальше' }, { id: 'right', label: 'Вправо' }, { id: 'left', label: 'Влево' }, { id: 'rise', label: 'Вверх' }];
/** Keeps the phone awake only while a film is being developed. */
export function Awake() { useKeepAwake(); return null; }
export function FilmPlayer({ uri, info, onMore, moreLabel, moreIcon }: { uri: string; info?: string; onMore?: () => void; moreLabel?: string; moreIcon?: React.ComponentProps<typeof Ionicons>['name'] }) {
    const insets = useSafeAreaInsets();
    return <View style={{ flex: 1, paddingBottom: insets.bottom + 14 }}>
        <Video source={{ uri }} style={s.player} resizeMode={ResizeMode.CONTAIN} useNativeControls shouldPlay isLooping onError={e => console.warn('player', e)}/>
        <T size={16} color={table.soft} style={{ textAlign: 'center', padding: 12 }}>Сохранён в галерею{info ?? ''}</T>
        <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 14 }}><Button style={{ flex: 1 }} icon="share-outline" label="Поделиться" onPress={() => { void RetroExport.share([uri]).catch(problem); }}/>{onMore && <Button style={{ flex: 1 }} tone="line" icon={moreIcon} label={moreLabel!} onPress={onMore}/>}</View>
    </View>;
}
/** Cutting table: order the clips, give each its own camera, join them into a film. */
export function CutScreen({ visible, session, settings, progress, onClose }: { visible: boolean; progress: number; session: ReturnType<typeof useRecorderSession>; settings: AppSettings; onClose: () => void }) {
    const insets = useSafeAreaInsets();
    const [selected, setSelected] = useState('');
    const [waiting, setWaiting] = useState(0);
    const [film, setFilm] = useState<Pick<ExportResult, 'outputUri' | 'durationMs' | 'width' | 'height'> | null>(null);
    const [films, setFilms] = useState<SavedMedia[]>([]);
    const [busy, setBusy] = useState('');
    const exporting = session.state === 'exporting';
    const refresh = useCallback(() => RetroExport.listMedia().then(list => setFilms(list.filter(x => x.type === 'video'))).catch(e => console.warn('films', e)), []);
    useEffect(() => { if (visible) { setFilm(null); void refresh(); } }, [visible, refresh]);
    // While the person arranges the clips, the darkroom already works: the final button then only glues.
    const chunks = session.chunks, recipe = JSON.stringify([visible, chunks, settings]);
    useEffect(() => {
        if (!visible || exporting || busy) return;
        let alive = true;
        const timer = setTimeout(() => { void (async () => {
            for (let i = 0; i < chunks.length && alive; i++) { setWaiting(chunks.length - i); try { await preparePart(chunks[i], settings, true); } catch (e) { if (alive) console.warn('prepare', e); } }
            if (alive) setWaiting(0);
        })(); }, 900);
        return () => { alive = false; clearTimeout(timer); setWaiting(0); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [recipe, exporting, busy]);
    // The camera needs the phone's video chip back as soon as the table is left.
    const wasOpen = useRef(false);
    useEffect(() => { if (wasOpen.current && !visible) stopAhead(); wasOpen.current = visible; }, [visible]);
    const run = async (label: string, work: () => Promise<unknown>) => { setBusy(label); try { await work(); } catch (e) { problem(e); } finally { setBusy(''); } };
    const build = async () => {
        const result = await session.exportAndStitch();
        if (!result.success) { console.warn('film', result.error); problem(new Error(result.error)); return; }
        feel('load', 'medium');
        setFilm(result);
        void refresh();
    };
    const bring = () => run('Добавляем видео', async () => {
        const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], allowsMultipleSelection: true, selectionLimit: 10, quality: 1 });
        if (result.canceled) return;
        for (const asset of result.assets) if (!await session.importClip(await RetroExport.importMedia(asset.uri, 'video'))) throw new Error('Не удалось добавить видео');
    });
    const bringPhotos = () => run('Добавляем фото', async () => {
        const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: 30, quality: 1 });
        if (result.canceled) return;
        const items: Omit<RecordedChunk, 'id'>[] = [];
        for (const asset of result.assets) { const file = await RetroExport.importMedia(asset.uri, 'photo'); items.push({ kind: 'image', uri: file.uri, thumbnailUri: file.uri, durationMs: 2000, fileSizeBytes: file.sizeBytes, createdAt: Date.now(), cameraId: settings.cameraId, strength: 1, move: items.length % 2 ? 'out' : 'in', seed: items.length }); }
        if (!await session.addItems(items)) throw new Error('Не удалось добавить фото');
    });
    const clear = () => Alert.alert('Начать новый фильм?', 'Куски этого черновика будут удалены. Собранные фильмы останутся в галерее.', [{ text: 'Оставить', style: 'cancel' }, { text: 'Удалить куски', style: 'destructive', onPress: () => { void run('Очищаем', async () => { await session.clear(); setFilm(null); }); } }]);
    const chunk = session.chunks.find(c => c.id === selected);
    const edit = (patch: Parameters<typeof session.restyle>[1]) => { if (chunk) void session.restyle(chunk.id, patch); };
    return <Page visible={visible} title={film ? 'Фильм готов' : 'Монтаж'} onClose={film ? () => setFilm(null) : onClose}>
        {film ? <FilmPlayer uri={film.outputUri} info={film.width ? `, ${film.width} × ${film.height}` : ''} moreIcon="add" moreLabel="Новый фильм" onMore={clear}/> : <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + 100 }}>
            <View style={s.line}><T face="label" size={17}>{session.chunks.length ? `${plural(session.chunks.length, 'кусок', 'куска', 'кусков')}, ${clock(session.totalDurationMs)}` : 'Куски фильма'}</T>
                {!!session.chunks.length && <Pressable accessibilityRole="button" hitSlop={10} onPress={clear}><T face="label" size={16} color={table.red}>Начать заново</T></Pressable>}</View>
            {session.chunks.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.strip} contentContainerStyle={{ paddingHorizontal: 14, gap: 6 }}>{session.chunks.map((c, i) => { const camera = cameraById(c.cameraId ?? settings.cameraId), on = c.id === selected; return <Pressable key={c.id} accessibilityRole="button" accessibilityLabel={`Кусок ${i + 1}, ${camera.name}`} accessibilityState={{ selected: on }}
                onPress={() => setSelected(on ? '' : c.id)} style={{ width: Math.max(96, Math.min(180, 70 + shownMs(c) / 90)) }}>
                <View style={[s.frame, on && { borderColor: '#F0A33A' }]}>{c.thumbnailUri ? <Image source={{ uri: c.thumbnailUri }} style={StyleSheet.absoluteFill} resizeMode="cover"/> : null}
                    {c.kind === 'image' && <Ionicons name="image" size={15} color="#fff" style={s.kind}/>}<View style={s.badge}><T face="label" size={13} color="#fff">{(shownMs(c) / 1000).toFixed(1)} с</T></View></View>
                <T face="label" size={13} color="#E9DEC9" numberOfLines={1} style={{ marginTop: 3 }}>{i + 1}. {camera.name}</T></Pressable>; })}</ScrollView>
                : <View style={s.none}><T size={17} color={table.soft} style={{ textAlign: 'center', lineHeight: 23 }}>Снимай видео кусками: пауза заканчивает кусок, следующая запись начинает новый. Здесь ты расставишь их по порядку и дашь каждому свою камеру.</T></View>}
            {chunk && <View style={s.edit}>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Button tone="line" icon="arrow-back" label="" disabled={session.chunks[0].id === chunk.id} onPress={() => { void session.moveChunk(chunk.id, -1); }}/>
                    <Button tone="line" icon="arrow-forward" label="" disabled={session.chunks[session.chunks.length - 1].id === chunk.id} onPress={() => { void session.moveChunk(chunk.id, 1); }}/>
                    <Button style={{ flex: 1 }} tone="line" icon={chunk.kind ? 'image-outline' : 'play'} label="Исходник" onPress={() => { void RetroExport.openVideo(chunk.uri).catch(problem); }}/>
                    <Button tone="danger" icon="trash-outline" label="" onPress={() => Alert.alert('Удалить кусок?', 'Вернуть его будет нельзя.', [{ text: 'Оставить', style: 'cancel' }, { text: 'Удалить', style: 'destructive', onPress: () => { void session.deleteChunk(chunk.id); setSelected(''); } }])}/>
                </View>
                <T face="label" size={17} style={s.head}>Камера этого куска</T>
                <View style={{ marginHorizontal: -14 }}><CameraStrip value={chunk.plain ? '' : chunk.cameraId ?? settings.cameraId} prefix="Кусок на" onPick={cameraId => edit({ cameraId, plain: false })}/></View>
                {chunk.kind === 'image' ? <>
                    <T face="label" size={17} style={s.head}>Сколько показывать</T>
                    <Row label="Секунды" value={chunk.durationMs / 1000} min={.1} max={8} show={v => v.toFixed(1)} onChange={v => edit({ durationMs: Math.round(v * 10) * 100 })}/>
                    <T face="label" size={17} style={s.head}>Движение камеры</T>
                    <Sliding>{moveNames.map(m => <Chip key={m.id} label={m.label} on={(chunk.move ?? 'none') === m.id} onPress={() => edit({ move: m.id })}/>)}</Sliding>
                </> : <>
                    <T face="label" size={17} style={s.head}>Обрезать</T>
                    <Row label="Начало" value={(chunk.trimStartMs ?? 0) / 1000} min={0} max={Math.max(.1, chunk.durationMs / 1000 - .3)} show={v => v.toFixed(1)} onChange={v => edit({ trimStartMs: Math.round(Math.min(v * 1000, (chunk.trimEndMs || chunk.durationMs) - 300)) })}/>
                    <Row label="Конец" value={(chunk.trimEndMs || chunk.durationMs) / 1000} min={.3} max={chunk.durationMs / 1000} show={v => v.toFixed(1)} onChange={v => { const end = Math.max(v * 1000, (chunk.trimStartMs ?? 0) + 300); edit({ trimEndMs: end > chunk.durationMs - 60 ? 0 : Math.round(end) }); }}/>
                    <T face="label" size={17} style={s.head}>Скорость</T>
                    <Sliding>{[[.5, 'Замедлить ×0,5'], [1, 'Обычная'], [1.5, '×1,5'], [2, '×2'], [4, '×4']].map(([v, label]) => <Chip key={v} label={String(label)} on={(chunk.speed ?? 1) === v} onPress={() => edit({ speed: Number(v) })}/>)}</Sliding>
                </>}
                <T face="label" size={17} style={s.head}>Переход к этому куску</T>
                <Sliding>{cutNames.map(c => <Chip key={c.id} label={c.label} on={(chunk.enter ?? 'none') === c.id} onPress={() => { const i = chunks.findIndex(x => x.id === chunk.id); void (async () => { await session.restyle(chunk.id, { enter: c.id }); if (i > 0) await session.restyle(chunks[i - 1].id, { leave: c.id }); })(); }}/>)}</Sliding>
                <T face="label" size={17} style={s.head}>Надпись на куске</T>
                <Words label="Например: Берлин, 1988" value={chunk.label ?? ''} onDone={label => edit({ label })}/>
                <T face="label" size={17} style={s.head}>Объектив</T>
                <LensPicker value={chunk.lens ?? 'none'} onChange={lens => edit({ lens })}/>
            </View>}
            <View style={{ paddingHorizontal: 14, marginTop: 16, flexDirection: 'row', gap: 8 }}><Button style={{ flex: 1 }} tone="line" icon="videocam-outline" label="Видео" onPress={() => { void bring(); }}/><Button style={{ flex: 1 }} tone="line" icon="image-outline" label="Фото" onPress={() => { void bringPhotos(); }}/></View>
            {!!session.chunks.length && <View style={{ paddingHorizontal: 18 }}>
                <T face="label" size={17} style={s.head}>Музыка</T>
                <MusicPicker plan={session.plan} onChange={patch => { void session.setPlan(patch); }}/>
                {!!session.plan.music && settings.audioMode !== 'mute' && <Row label="Звук кусков" value={session.plan.ownVolume ?? 1} min={0} max={1} show={v => `${Math.round(v * 100)}%`} onChange={ownVolume => { void session.setPlan({ ownVolume }); }}/>}
                <T face="label" size={17} style={s.head}>Голос за кадром</T>
                <Voice value={session.plan.voice ?? ''} limitMs={session.totalDurationMs} onChange={voice => { void session.setPlan({ voice }); }}/>
                <T face="label" size={17} style={s.head}>Титры, как в немом кино</T>
                <Words label="Название в начале" value={session.plan.title ?? ''} onDone={title => { void session.setPlan({ title }); }}/>
                <Words label="Надпись в конце" value={session.plan.finale ?? ''} onDone={finale => { void session.setPlan({ finale }); }}/>
            </View>}
            {!!films.length && <><T face="label" size={17} style={{ paddingHorizontal: 14, marginTop: 26, marginBottom: 4 }}>Готовые фильмы</T>{films.map(f => <View key={f.uri} style={s.film}>
                <Pressable accessibilityRole="button" accessibilityLabel="Посмотреть фильм" onPress={() => setFilm({ outputUri: f.uri, durationMs: 0 })} style={{ flex: 1, flexDirection: 'row', gap: 12, alignItems: 'center', minHeight: 52 }}><Ionicons name="play-circle" size={34} color={table.ink}/>
                    <View><T face="label" size={16}>{new Date(f.createdAt).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</T><T size={14} color={table.soft}>{(f.sizeBytes / 1e6).toFixed(1)} МБ</T></View></Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Удалить фильм" hitSlop={10} onPress={() => Alert.alert('Удалить фильм?', 'Он исчезнет и из галереи телефона.', [{ text: 'Оставить', style: 'cancel' }, { text: 'Удалить', style: 'destructive', onPress: () => { void run('Удаляем', async () => { await RetroExport.deleteMedia(f.uri); await refresh(); }); } }])}><Ionicons name="trash-outline" size={22} color={table.red}/></Pressable>
            </View>)}</>}
        </ScrollView>}
        {!film && !!session.chunks.length && <View style={[s.dock, { paddingBottom: insets.bottom + 12 }]}>{waiting > 0 && !exporting && <T size={14} color={table.soft} style={{ textAlign: 'center', marginBottom: 6 }}>Плёнка уже проявляется, осталось {plural(waiting, 'кусок', 'куска', 'кусков')}. Можно не ждать.</T>}<Button icon="film-outline" label="Собрать фильм" disabled={exporting || !!busy} onPress={() => { void build(); }}/></View>}
        {exporting && <Busy label="Печатаем фильм" value={progress} onCancel={() => { void stopFilm(); }}/>}
        {exporting && <Awake/>}
        {!!busy && <Busy label={busy}/>}
    </Page>;
}
/** Speak over the finished cut; the music steps back by itself. */
function Voice({ value, limitMs, onChange }: { value: string; limitMs: number; onChange: (uri: string) => void }) {
    const tape = useRef<Audio.Recording>(), heard = useRef<Audio.Sound>();
    const [seconds, setSeconds] = useState(-1);
    useEffect(() => () => { tape.current?.stopAndUnloadAsync().catch(() => undefined); heard.current?.unloadAsync().catch(() => undefined); }, []);
    const stop = async () => {
        const done = tape.current;
        tape.current = undefined;
        setSeconds(-1);
        if (!done) return;
        await done.stopAndUnloadAsync();
        await Audio.setAudioModeAsync({ allowsRecordingIOS: false });
        const uri = done.getURI();
        if (uri) onChange((await RetroExport.importMedia(uri, 'audio')).uri);
    };
    const start = async () => {
        if (!(await Audio.requestPermissionsAsync()).granted) throw new Error('Разреши микрофон в настройках телефона.');
        await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
        const { recording } = await Audio.Recording.createAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY, status => {
            setSeconds(old => old < 0 && !status.isRecording ? old : Math.floor(status.durationMillis / 1000));
            if (status.durationMillis >= limitMs) stop().catch(problem);
        }, 200);
        tape.current = recording;
        setSeconds(0);
    };
    const play = async () => { await heard.current?.unloadAsync(); heard.current = (await Audio.Sound.createAsync({ uri: value }, { shouldPlay: true })).sound; };
    return <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button style={{ flex: 1 }} tone={seconds >= 0 ? 'danger' : 'line'} icon={seconds >= 0 ? 'stop' : 'mic-outline'} label={seconds >= 0 ? `Стоп ${clock(seconds * 1000)} из ${clock(limitMs)}` : value ? 'Записать заново' : 'Записать'} onPress={() => { (seconds >= 0 ? stop() : start()).catch(problem); }}/>
        {!!value && seconds < 0 && <><Button tone="line" icon="play" label="" onPress={() => { play().catch(problem); }}/><Button tone="danger" icon="trash-outline" label="" onPress={() => onChange('')}/></>}
    </View>;
}
export function Words({ label, value, onDone }: { label: string; value: string; onDone: (v: string) => void }) {
    const [text, setText] = useState(value);
    useEffect(() => { setText(value); }, [value]);
    return <TextInput accessibilityLabel={label} value={text} onChangeText={setText} onEndEditing={() => { if (text !== value) onDone(text); }} onBlur={() => { if (text !== value) onDone(text); }} maxLength={80} placeholder={label} placeholderTextColor={table.soft} style={s.input}/>;
}
const s = StyleSheet.create({
    head: { marginTop: 16, marginBottom: 8 },
    kind: { position: 'absolute', left: 6, top: 5 },
    input: { minHeight: 46, marginBottom: 8, borderWidth: 1.5, borderColor: table.line, borderRadius: 6, paddingHorizontal: 14, fontFamily: 'body', fontSize: 17, color: table.ink, backgroundColor: table.card },
    line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 10 },
    strip: { backgroundColor: '#1A1614', paddingVertical: 14, flexGrow: 0 },
    frame: { height: 108, borderRadius: 4, borderWidth: 3, borderColor: '#F3EEE2', backgroundColor: '#39312C', overflow: 'hidden' },
    badge: { position: 'absolute', right: 4, bottom: 4, backgroundColor: '#000A', borderRadius: 3, paddingHorizontal: 6 },
    none: { marginHorizontal: 14, padding: 24, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#B9AF9C', borderRadius: 8 },
    edit: { padding: 14 },
    film: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 14, borderBottomWidth: 1, borderBottomColor: table.line, paddingVertical: 4 },
    dock: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 14, paddingTop: 12, backgroundColor: '#E8E3D7F5', borderTopWidth: 1, borderTopColor: table.line },
    player: { flex: 1, backgroundColor: '#14110F' },
});
