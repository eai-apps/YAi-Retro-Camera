import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Alert, Pressable, TextInput } from './speak';
import { locale } from '../i18n';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Audio, ResizeMode, Video } from 'expo-av';
import * as ImagePicker from 'expo-image-picker';
import { useKeepAwake } from 'expo-keep-awake';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RetroExport, SavedMedia } from '../../modules/retro-export';
import { AppSettings } from '../features/settings';
import { feel } from '../features/feel';
import { isRaw, preparePart, stopAhead, stopFilm } from '../features/filmExport';
import { useRecorderSession } from '../recorder/useRecorderSession';
import { Cut, ExportResult, Move, RecordedChunk, shownMs, splitChunk } from '../recorder/types';
import { ClipBox, Reel } from './ClipBox';
import { ShareRow } from './ShareRow';
import { Busy, Button, Chip, clock, Glass, Page, plural, T, table, useRoom } from './kit';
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
        <ShareRow uris={() => [uri]}/>{onMore && <Button style={{ marginHorizontal: 14, marginTop: 12 }} tone="line" icon={moreIcon} label={moreLabel!} onPress={onMore}/>}
    </View>;
}
/** Cutting table: order the clips, give each its own camera, join them into a film. */
export function CutScreen({ visible, bringing, session, settings, progress, ready, onClose, onStill }: { visible: boolean; /** grows when the gallery must open together with the page */ bringing: number; /** A film finished in the viewfinder: shown at once. */ ready: ExportResult | null; progress: number; /** Prints one moment of a clip as a photo. */ onStill: (uri: string, from: RecordedChunk) => Promise<void>; session: ReturnType<typeof useRecorderSession>; settings: AppSettings; onClose: () => void }) {
    const insets = useSafeAreaInsets(), room = useRoom();
    const [selected, setSelected] = useState('');
    const [waiting, setWaiting] = useState(0);
    const [film, setFilm] = useState<Pick<ExportResult, 'outputUri' | 'durationMs' | 'width' | 'height'> | null>(null);
    const [films, setFilms] = useState<SavedMedia[]>([]);
    const [busy, setBusy] = useState('');
    const exporting = session.state === 'exporting';
    const refresh = useCallback(() => RetroExport.listMedia().then(list => setFilms(list.filter(x => x.type === 'video'))).catch(e => console.warn('films', e)), []);
    useEffect(() => { if (visible) { setFilm(ready); void refresh(); } }, [visible, ready, refresh]);
    // While the person arranges the clips, the darkroom already works: the final button then only glues.
    const chunks = session.film, recipe = JSON.stringify([visible, chunks, settings]);
    useEffect(() => {
        if (!visible || exporting || busy || chunks.every(c => isRaw(c, settings))) { setWaiting(0); return; }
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
    /** [legacy] opens the list of apps, so Google Photos and other clouds can be chosen. */
    const bring = (legacy = false) => run('Добавляем видео', async () => {
        const result = await ImagePicker.launchImageLibraryAsync({ legacy, mediaTypes: ['videos'], allowsMultipleSelection: true, selectionLimit: 10, quality: 1 });
        if (result.canceled) return;
        for (const asset of result.assets) if (!await session.importClip(await RetroExport.importMedia(asset.uri, 'video'))) throw new Error('Не удалось добавить видео');
    });
    const bringPhotos = (legacy = false) => run('Добавляем фото', async () => {
        const result = await ImagePicker.launchImageLibraryAsync({ legacy, mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: 30, quality: 1 });
        if (result.canceled) return;
        const items: Omit<RecordedChunk, 'id'>[] = [];
        for (const asset of result.assets) { const file = await RetroExport.importMedia(asset.uri, 'photo'); items.push({ kind: 'image', uri: file.uri, thumbnailUri: file.uri, durationMs: 2000, fileSizeBytes: file.sizeBytes, createdAt: Date.now(), cameraId: settings.cameraId, strength: 1, move: items.length % 2 ? 'out' : 'in', seed: items.length }); }
        if (!await session.addItems(items)) throw new Error('Не удалось добавить фото');
    });
    const brought = useRef(0);
    useEffect(() => { if (visible && bringing > brought.current) { brought.current = bringing; void bring(); } });
    /** The box keeps everything; a new film starts from an empty strip. */
    const fresh = () => { setFilm(null); setSelected(''); void run('Готовим стол', async () => { await session.arrange([]); await session.setPlan({ music: '', musicName: '', voice: '', title: '', finale: '' }); }); };
    const remove = (ids: string[]) => Alert.alert(ids.length === 1 ? 'Удалить клип?' : `Удалить ${plural(ids.length, 'клип', 'клипа', 'клипов')}?`, 'Исходники исчезнут с телефона, вернуть их нельзя. Собранные фильмы останутся в галерее.', [{ text: 'Оставить', style: 'cancel' }, { text: 'Удалить', style: 'destructive', onPress: () => { setSelected(''); void run('Удаляем', () => session.remove(ids)); } }]);
    /** Cuts at a moment of the source; with [hold] the picture freezes there. */
    const cutAt = (c: RecordedChunk, at: number, hold: number) => run(hold ? 'Останавливаем кадр' : 'Режем', async () => {
        const [still] = hold ? await RetroExport.frames(c.uri, [Math.min(at, c.durationMs - 40)]) : [];
        const items = splitChunk(c, at, still && { uri: still.uri, sizeBytes: still.sizeBytes, holdMs: hold });
        if (!await session.replace(c.id, items)) throw new Error('Не удалось изменить клип');
        setSelected('');
    });
    const chunk = session.film.find(c => c.id === selected);
    const edit = (patch: Parameters<typeof session.restyle>[1]) => { if (chunk) void session.restyle(chunk.id, patch); };
    return <Page visible={visible} title={film ? 'Фильм готов' : 'Монтаж'} onClose={film && film !== ready ? () => setFilm(null) : onClose}>
        {film ? <FilmPlayer uri={film.outputUri} info={film.width ? `, ${film.width} × ${film.height}` : ''} moreIcon={film === ready ? 'videocam' : 'add'} moreLabel={film === ready ? 'Снять ещё' : 'Новый фильм'} onMore={film === ready ? onClose : fresh}/> : <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + 100 }}>
            {chunks.length ? <Glass radius={24} style={{ marginHorizontal: 8 }}>
                <View style={s.line}><View style={{ flex: 1 }}><T face="label" size={18}>Фильм: {plural(chunks.length, 'клип', 'клипа', 'клипов')}, {clock(session.totalDurationMs)}</T><T size={14} color={table.soft}>Удержи клип и передвинь, чтобы поменять порядок</T></View>
                    <Pressable accessibilityRole="button" accessibilityLabel="Убрать все из фильма" hitSlop={10} onPress={fresh}><T face="label" size={15.5} color="#FFB478">Очистить</T></Pressable></View>
                <Reel film={chunks} selected={selected} fallback={settings.cameraId} onSelect={setSelected} onOrder={ids => { void session.arrange(ids); }}/></Glass>
                : <Glass radius={24} style={s.none}><Ionicons name="film-outline" size={32} color={table.soft}/><T face="label" size={19} style={{ textAlign: 'center' }}>{session.chunks.length ? 'Отметь клипы для фильма' : 'Здесь соберётся фильм'}</T><T size={16} color={table.soft} style={{ textAlign: 'center', lineHeight: 20 }}>{session.chunks.length ? 'Нажимай на них ниже в том порядке, в каком они пойдут.' : 'Снимай видео кусками. Каждая пауза заканчивает клип, следующая запись начинает новый.'}</T></Glass>}
            {chunk && <View style={s.edit}>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Button tone="line" icon="arrow-back" label="" disabled={chunks[0].id === chunk.id} name="Раньше" onPress={() => { void session.moveChunk(chunk.id, -1); }}/>
                    <Button tone="line" icon="arrow-forward" label="" disabled={chunks[chunks.length - 1].id === chunk.id} name="Позже" onPress={() => { void session.moveChunk(chunk.id, 1); }}/>
                    <Button style={{ flex: 1 }} tone="line" icon="remove-circle-outline" label="Убрать из фильма" onPress={() => { setSelected(''); void session.arrange(chunks.map(c => c.id).filter(x => x !== chunk.id)); }}/>
                </View>
                {chunk.kind !== 'image' && <Moment key={chunk.id} chunk={chunk} onCut={at => { void cutAt(chunk, at, 0); }} onFreeze={at => { void cutAt(chunk, at, 1500); }} onPhoto={at => { void run('Печатаем кадр', async () => { const [still] = await RetroExport.frames(chunk.uri, [Math.min(at, chunk.durationMs - 40)]); await onStill(still.uri, chunk); }); }}/>}
                <T face="label" size={17} style={s.head}>Фильтр этого клипа</T>
                <Sliding><Chip label="Как снято, без фильтра" on={!!chunk.plain} onPress={() => edit({ plain: !chunk.plain })}/></Sliding>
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
                <T face="label" size={17} style={s.head}>Город на этом клипе</T>
                <Words label="Например: Берлин" value={chunk.place ?? ''} onDone={place => edit({ place, coords: place ? chunk.coords : undefined })}/>
                <T face="label" size={17} style={s.head}>Название вверху кадра</T>
                <Words label="Например: День рождения Миши" value={chunk.event ?? ''} onDone={event => edit({ event })}/>
                <T face="label" size={17} style={s.head}>Надпись на куске</T>
                <Words label="Например: Берлин, 1988" value={chunk.label ?? ''} onDone={label => edit({ label })}/>
                {RetroExport.can.depth() && !chunk.plain && <><T face="label" size={17} style={s.head}>Киноэффект</T>
                    <Sliding>{[[0, 'Выключен'], [.4, 'Лёгкое размытие фона'], [.7, 'Среднее'], [1, 'Сильное']].map(([v, label]) => <Chip key={v} label={String(label)} on={Math.abs((chunk.cine ?? 0) - Number(v)) < .1} onPress={() => edit({ cine: Number(v) || undefined })}/>)}<Chip label="Чёрные полосы" on={!!chunk.bars} onPress={() => edit({ bars: !chunk.bars })}/></Sliding></>}
                <T face="label" size={17} style={s.head}>Объектив</T>
                <LensPicker value={chunk.lens ?? 'none'} onChange={lens => edit({ lens })}/>
            </View>}
            <View style={{ paddingHorizontal: 14 }}>
                {!!session.chunks.length && <T face="title" size={22} style={{ marginTop: 24 }}>Мои клипы</T>}
                <ClipBox chunks={session.chunks} film={chunks} room={room} onFilm={ids => { void session.arrange(ids); }} onRemove={remove}/></View>
            <View style={{ paddingHorizontal: 14, marginTop: 16, flexDirection: 'row', gap: 8 }}><Button style={{ flex: 1 }} tone="line" icon="videocam-outline" label="Видео" onPress={() => { void bring(); }}/><Button style={{ flex: 1 }} tone="line" icon="image-outline" label="Фото" onPress={() => { void bringPhotos(); }}/></View>
            {Platform.OS === 'android' && <View style={{ paddingHorizontal: 14, marginTop: 8, flexDirection: 'row', gap: 8 }}><Button style={{ flex: 1 }} tone="line" icon="cloud-outline" label="Видео из Google Фото" onPress={() => { void bring(true); }}/><Button style={{ flex: 1 }} tone="line" icon="cloud-outline" label="Фото из Google Фото" onPress={() => { void bringPhotos(true); }}/></View>}
            {!!chunks.length && <View style={{ paddingHorizontal: 18 }}>
                <T face="title" size={22} style={{ marginTop: 26 }}>Музыка и титры</T>
                <T face="label" size={17} style={s.head}>Музыка</T>
                <MusicPicker plan={session.plan} onChange={patch => { void session.setPlan(patch); }}/>
                {!!session.plan.music && settings.audioMode !== 'mute' && <Row label="Звук кусков" value={session.plan.ownVolume ?? 1} min={0} max={1} show={v => `${Math.round(v * 100)}%`} onChange={ownVolume => { void session.setPlan({ ownVolume }); }}/>}
                <T face="label" size={17} style={s.head}>Голос за кадром</T>
                <Voice value={session.plan.voice ?? ''} limitMs={session.totalDurationMs} onChange={voice => { void session.setPlan({ voice }); }}/>
                <T face="label" size={17} style={s.head}>Титры, как в немом кино</T>
                <Words label="Название в начале" value={session.plan.title ?? ''} onDone={title => { void session.setPlan({ title }); }}/>
                <Words label="Надпись в конце" value={session.plan.finale ?? ''} onDone={finale => { void session.setPlan({ finale }); }}/>
            </View>}
            {!!films.length && <><T face="title" size={22} style={{ paddingHorizontal: 14, marginTop: 28, marginBottom: 4 }}>Готовые фильмы</T>{films.map(f => <View key={f.uri} style={s.film}>
                <Pressable accessibilityRole="button" accessibilityLabel="Посмотреть фильм" onPress={() => setFilm({ outputUri: f.uri, durationMs: 0 })} style={{ flex: 1, flexDirection: 'row', gap: 12, alignItems: 'center', minHeight: 52 }}><Ionicons name="play-circle" size={34} color={table.ink}/>
                    <View><T face="label" size={16}>{new Date(f.createdAt).toLocaleString(locale(), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</T><T size={14} color={table.soft}>{(f.sizeBytes / 1e6).toFixed(1)} МБ</T></View></Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Удалить фильм" hitSlop={10} onPress={() => Alert.alert('Удалить фильм?', 'Он исчезнет и из галереи телефона.', [{ text: 'Оставить', style: 'cancel' }, { text: 'Удалить', style: 'destructive', onPress: () => { void run('Удаляем', async () => { await RetroExport.deleteMedia(f.uri); await refresh(); }); } }])}><Ionicons name="trash-outline" size={22} color={table.red}/></Pressable>
            </View>)}</>}
        </ScrollView>}
        {!film && !!chunks.length && <View style={[s.dock, { paddingBottom: insets.bottom + 12 }]}>{waiting > 0 && !exporting && <T size={14} color={table.soft} style={{ textAlign: 'center', marginBottom: 6 }}>Плёнка уже проявляется, осталось {plural(waiting, 'кусок', 'куска', 'кусков')}. Можно не ждать.</T>}<Button icon="film-outline" label={`Собрать фильм · ${clock(session.totalDurationMs)}`} name="Собрать фильм" disabled={exporting || !!busy} onPress={() => { void build(); }}/></View>}
        {exporting && <Busy label="Печатаем фильм" value={progress} onCancel={() => { void stopFilm(); }}/>}
        {exporting && <Awake/>}
        {!!busy && <Busy label={busy}/>}
    </Page>;
}
/** One clip under the finger: find a moment, then cut there, freeze it or print it. */
function Moment({ chunk, onCut, onFreeze, onPhoto }: { chunk: RecordedChunk; onCut: (at: number) => void; onFreeze: (at: number) => void; onPhoto: (at: number) => void }) {
    const start = chunk.trimStartMs ?? 0, end = chunk.trimEndMs || chunk.durationMs;
    const player = useRef<Video>(null), [at, setAt] = useState(start), [playing, setPlaying] = useState(false), asked = useRef(0);
    const seek = (seconds: number) => { const ms = seconds * 1000; setAt(ms); setPlaying(false); const now = Date.now(); if (now - asked.current < 90) return; asked.current = now; player.current?.setStatusAsync({ positionMillis: ms, shouldPlay: false, seekMillisToleranceBefore: 0, seekMillisToleranceAfter: 0 }).catch(() => undefined); };
    return <View style={{ marginTop: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={playing ? 'Остановить просмотр' : 'Посмотреть клип'} onPress={() => { const next = !playing; setPlaying(next); player.current?.setStatusAsync({ shouldPlay: next, ...next && at > end - 150 ? { positionMillis: start } : {} }).catch(() => undefined); }} style={s.screen}>
            <Video ref={player} source={{ uri: chunk.uri }} style={StyleSheet.absoluteFill} resizeMode={ResizeMode.CONTAIN} progressUpdateIntervalMillis={120}
                onPlaybackStatusUpdate={v => { if (v.isLoaded && v.isPlaying) { setAt(v.positionMillis); if (v.positionMillis >= end - 40) { setPlaying(false); player.current?.pauseAsync().catch(() => undefined); } } }}/>
            {!playing && <Glass dark radius={27} style={s.playMark}><Ionicons name="play" size={25} color="#fff"/></Glass>}</Pressable>
        <Row label="Момент" value={at / 1000} min={start / 1000} max={Math.max(start + 100, end) / 1000} show={v => v.toFixed(1)} onSlide={seek} onChange={v => { asked.current = 0; seek(v); }}/>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}><Button style={{ flex: 1 }} tone="line" label="Стоп-кадр" onPress={() => onFreeze(at)}/><Button style={{ flex: 1 }} tone="line" label="Разрезать" onPress={() => onCut(at)}/><Button style={{ flex: 1 }} tone="line" label="В фото" onPress={() => onPhoto(at)}/></View>
    </View>;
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
    input: { minHeight: 46, marginBottom: 8, borderWidth: 1, borderColor: '#FFFFFF33', borderRadius: 16, paddingHorizontal: 14, fontFamily: 'ui', fontSize: 16, color: table.ink, backgroundColor: table.card },
    line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingTop: 13 },
    none: { marginHorizontal: 8, padding: 26, alignItems: 'center', gap: 8 },
    screen: { height: 250, borderRadius: 20, overflow: 'hidden', backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' },
    playMark: { width: 54, height: 54, alignItems: 'center', justifyContent: 'center' },
    edit: { padding: 14 },
    film: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 14, borderBottomWidth: 1, borderBottomColor: table.line, paddingVertical: 4 },
    dock: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 14, paddingTop: 12, backgroundColor: '#0E1016F2', borderTopWidth: 1, borderTopColor: table.line },
    player: { flex: 1, backgroundColor: '#000' },
});
