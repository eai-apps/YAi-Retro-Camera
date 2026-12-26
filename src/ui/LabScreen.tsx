import React, { useEffect, useRef, useState } from 'react';
import { FlatList, Image, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Alert, Pressable, TextInput } from './speak';
import { locale } from '../i18n';
import * as ImagePicker from 'expo-image-picker';
import { ResizeMode, Video } from 'expo-av';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RetroExport } from '../../modules/retro-export';
import { cameraById, nameOf, Paper } from '../cameras';
import { Shot } from '../features/lab';
import { Lab } from '../features/useLab';
import { FilmSettings, stopFilm } from '../features/filmExport';
import { backdrops } from '../engine/backdrop';
import { isHidden, NEVER, ROLL } from '../features/extras';
import { buildBoomerang, buildReveal, buildSwing, buildTimeMachine, developMotion } from '../features/miniFilm';
import { RecordedChunk } from '../recorder/types';
import { Awake, FilmPlayer } from './CutScreen';
import { MiniFilmPage } from './MiniFilmPage';
import { ShareRow } from './ShareRow';
import { EditorPage } from './EditorPage';
import { AiPage } from './AiPage';
import { Viewer } from './Viewer';
import { AdjustPanel, CameraStrip, LensPicker, LightPicker, Sliding } from './Tuning';
import { FramePicker, Strength } from './FilmDrawer';
import { Busy, Button, Chip, Chips, Field, Page, plural, T, table, useWideRoom } from './kit';
import { useStage } from './stage';

const problem = (e: unknown) => Alert.alert('Не получилось', e instanceof Error ? e.message : String(e));
/** Light table with every print; a negative can be printed again on any camera. */
export function LabScreen({ visible, bringing, lab, openId, current, film, onClose, onCut }: { visible: boolean; /** grows when the gallery must open together with the page */ bringing: number; lab: Lab; openId: string; current: string; film: FilmSettings; onClose: () => void; onCut: (items: Omit<RecordedChunk, 'id'>[]) => Promise<void> }) {
    const insets = useSafeAreaInsets(), width = useWideRoom(), columns = width > 900 ? 6 : width > 700 ? 5 : width > 560 ? 4 : 3;
    const [picked, setPicked] = useState<string[] | null>(null);
    const [open, setOpen] = useState('');
    /** The open print is being changed; otherwise it is only looked at. */
    const [editing, setEditing] = useState(false);
    const [retouch, setRetouch] = useState(false), [ai, setAi] = useState(false);
    const [busy, setBusy] = useState('');
    const [mini, setMini] = useState<Shot[] | null>(null);
    const [only, setOnly] = useState<'all' | 'best' | 'live'>('all');
    const [now, setNow] = useState(Date.now());
    useEffect(() => { if (!visible) return; setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 15000); return () => clearInterval(t); }, [visible, lab.shots]);
    const onRoll = lab.shots.filter(s => s.readyAt === NEVER).length, week = lab.shots.filter(s => !isHidden(s, now) && !s.sheet && now - s.createdAt < 7 * 864e5).slice(0, 40).reverse();
    const shown = only === 'best' ? lab.shots.filter(s => s.favorite) : only === 'live' ? lab.shots.filter(s => s.motionUri) : lab.shots;
    useEffect(() => { if (visible) { setOpen(openId); setEditing(false); setRetouch(false); setAi(false); setPicked(null); setMini(null); } }, [visible, openId]);
    const run = async (label: string, work: () => Promise<unknown>) => { setBusy(label); try { await work(); } catch (e) { problem(e); } finally { setBusy(''); } };
    const shot = lab.shots.find(s => s.id === open);
    const pages = shown.filter(s => !isHidden(s, now));
    const cell = (width - 12 * (columns + 1)) / columns;
    const bring = (legacy = false) => run('Печатаем снимки', async () => {
        const result = await ImagePicker.launchImageLibraryAsync({ legacy, mediaTypes: ['images', 'livePhotos'], allowsMultipleSelection: true, selectionLimit: 30, quality: 1 });
        if (result.canceled) return;
        for (const asset of result.assets) {
            // Look for the hidden clip of a living photo first: importing consumes the picked file.
            const pair = asset.pairedVideoAsset?.uri;
            const motion = pair ? await RetroExport.importMedia(pair, 'video') : await RetroExport.extractMotion(asset.uri).catch(() => null);
            const item = await RetroExport.importMedia(asset.uri, 'photo');
            const camera = cameraById(current);
            await lab.add({ negativeUri: item.uri, motionUri: motion?.uri, cameraId: camera.id, strength: 1, exposure: 0, aspect: '3:4', paper: 'none', caption: '', stamp: null, seed: Date.now() % 100000 }, Date.now(), false);
        }
    });
    const brought = useRef(0);
    useEffect(() => { if (visible && bringing > brought.current) { brought.current = bringing; void bring(); } });
    const sheet = (paper: Paper) => run('Печатаем лист', async () => { const made = await lab.sheet(picked!, paper, ''); setPicked(null); setEditing(false); setOnly('all'); setOpen(made.id); });
    const removeMany = (ids: string[], after: () => void) => Alert.alert(ids.length === 1 ? 'Удалить снимок?' : `Удалить ${plural(ids.length, 'снимок', 'снимка', 'снимков')}?`, 'Негатив исчезнет из лаборатории. То, что уже сохранено в галерею телефона, останется.',
        [{ text: 'Оставить', style: 'cancel' }, { text: 'Удалить', style: 'destructive', onPress: () => { after(); void run('Удаляем', () => lab.remove(ids)); } }]);
    return <><Page wide={!(shot && editing) && !mini} visible={visible} title={shot ? shot.sheet ? 'Лист' : nameOf(cameraById(shot.cameraId)) : 'Лаборатория'} onClose={shot && editing ? () => setEditing(false) : onClose}
        right={shot ? <Pressable accessibilityRole="button" accessibilityLabel="В любимые" accessibilityState={{ selected: !!shot.favorite }} hitSlop={10} onPress={() => { void lab.mark(shot.id, !shot.favorite); }} style={{ padding: 10 }}><Ionicons name={shot.favorite ? 'heart' : 'heart-outline'} size={26} color={shot.favorite ? table.red : table.ink}/></Pressable> : lab.shots.length > 1 ? <Pressable accessibilityRole="button" hitSlop={10} onPress={() => setPicked(p => p ? null : [])} style={{ padding: 10 }}><T face="label" size={17}>{picked ? 'Готово' : 'Выбрать'}</T></Pressable> : undefined}>
        {shot && editing ? <Print key={shot.id} shot={shot} lab={lab} run={run} film={film} onAi={() => setAi(true)} onRetouch={() => setRetouch(true)} onLook={() => setEditing(false)} onOpen={id => { setOpen(id); setEditing(false); }} onDelete={() => removeMany([shot.id], () => { setOpen(''); setEditing(false); })} bottom={insets.bottom}/> : <>
            {(lab.shots.some(s => s.favorite) || lab.shots.some(s => s.motionUri)) && <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingBottom: 4 }}><Chip label="Все" on={only === 'all'} onPress={() => setOnly('all')}/><Chip label="Любимые" on={only === 'best'} onPress={() => setOnly('best')}/><Chip label="Живые" on={only === 'live'} onPress={() => setOnly('live')}/></View>}
            {onRoll > 0 && !picked && <View style={s.card}><View style={{ flex: 1 }}><T face="label" size={17}>Плёнка в камере: {onRoll} из {ROLL}</T><T size={15} color={table.soft}>Снимки откроются, когда она закончится</T></View><Button tone="line" label="Проявить" onPress={() => { void run('Проявляем', lab.developRoll); }}/></View>}
            {!picked && only === 'all' && week.length > 4 && <Pressable accessibilityRole="button" accessibilityLabel="Фильм недели" onPress={() => setMini(week)} style={s.card}><Ionicons name="film" size={26} color={table.red}/><View style={{ flex: 1 }}><T face="label" size={17}>Фильм недели</T><T size={15} color={table.soft}>{plural(week.length, 'снимок', 'снимка', 'снимков')} за семь дней, с музыкой</T></View><Ionicons name="chevron-forward" size={20} color={table.soft}/></Pressable>}
            <FlatList key={columns} data={shown} numColumns={columns} keyExtractor={x => x.id} extraData={picked} contentContainerStyle={{ padding: 12, paddingBottom: insets.bottom + 110 }} columnWrapperStyle={{ gap: 12, marginBottom: 12 }}
                ListEmptyComponent={<View style={s.none}><T face="title" size={24}>Здесь будут твои снимки</T><T size={17} color={table.soft} style={{ textAlign: 'center', lineHeight: 23 }}>Каждый кадр хранится вместе с негативом. Его можно в любой момент перепечатать на другой камере.</T></View>}
                renderItem={({ item }) => { if (isHidden(item, now)) return <View accessibilityLabel="Ещё не проявлен" style={[s.secret, { width: cell, height: cell * 1.33 }]}><Ionicons name="hourglass-outline" size={24} color="#C9B48E"/><T face="label" size={14} color="#C9B48E" style={{ textAlign: 'center' }}>{item.readyAt === NEVER ? 'На плёнке' : new Date(item.readyAt!).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })}</T></View>; const at = picked?.indexOf(item.id) ?? -1; return <Pressable accessibilityRole="button" accessibilityLabel={`Снимок, ${cameraById(item.cameraId).name}`} onLongPress={() => setPicked([item.id])}
                    onPress={() => picked ? setPicked(at >= 0 ? picked.filter(x => x !== item.id) : [...picked, item.id]) : (setEditing(false), setOpen(item.id))} style={{ width: cell, height: cell * 1.33, borderRadius: 14, overflow: 'hidden', backgroundColor: item.paper === 'none' ? '#262A34' : 'transparent' }}>
                    <Image source={{ uri: item.printUri }} resizeMethod="resize" style={{ flex: 1 }} resizeMode={item.paper === 'none' ? 'cover' : 'contain'}/>
                    {!!item.motionUri && <View style={s.live}><Ionicons name="play" size={14} color="#fff"/></View>}
                    {item.favorite && <Ionicons name="heart" size={16} color="#fff" style={s.heart}/>}
                    {at >= 0 && <View style={s.chosen}><View style={s.number}><T face="label" size={16} color="#fff">{at + 1}</T></View></View>}
                </Pressable>; }}/>
            <View style={[s.dock, { paddingBottom: insets.bottom + 12 }]}>{picked ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
<Button icon="film-outline" label="Мини-фильм" disabled={picked.length < 2 || picked.length > 60} onPress={() => setMini(picked.map(id => lab.shots.find(x => x.id === id)!).filter(Boolean))}/>
                <Button icon="albums-outline" tone="line" label="Коллаж" disabled={picked.length < 2 || picked.length > 6} onPress={() => { void sheet('collage'); }}/>
                <Button icon="tablet-landscape-outline" tone="line" label="Полукадр из 2" disabled={picked.length !== 2} onPress={() => { void sheet('half'); }}/>
                <Button icon="grid-outline" tone="line" label="Контактный лист" disabled={picked.length < 2 || picked.length > 12} onPress={() => { void sheet('contact'); }}/>
                <Button icon="albums-outline" tone="line" label="Лента из 4" disabled={picked.length !== 4} onPress={() => { void sheet('booth'); }}/>
                <Button icon="share-outline" tone="line" label="Поделиться" disabled={!picked.length} onPress={() => { void run('Готовим', () => RetroExport.share(picked.map(id => lab.shots.find(x => x.id === id)!.printUri))); }}/>
                <Button icon="trash-outline" tone="danger" label="Удалить" disabled={!picked.length} onPress={() => removeMany(picked, () => setPicked(null))}/>
            </ScrollView> : <View style={{ flexDirection: 'row', gap: 8 }}><Button style={{ flex: 1 }} tone={lab.shots.length > 1 ? 'line' : 'ink'} icon="add" label="Из галереи" onPress={() => { void bring(); }}/>{Platform.OS === 'android' && <Button tone="line" icon="cloud-outline" label="" name="Из Google Фото" onPress={() => { void bring(true); }}/>}
                {lab.shots.length > 1 && <Button style={{ flex: 1 }} icon="film-outline" label="Мини-фильм" onPress={() => setPicked([])}/>}</View>}
                {picked && !picked.length && <T size={15} color={table.soft} style={{ textAlign: 'center', marginTop: 8 }}>Нажимай на снимки в том порядке, в каком они пойдут в фильме</T>}</View>
        </>}
        <MiniFilmPage shots={mini} film={film} current={current} onClose={() => setMini(null)} onCut={async items => { await onCut(items); setMini(null); setPicked(null); }}/>
        {!!busy && <Busy label={busy}/>}
        {shot && ai && <AiPage key={shot.id} shot={shot} visible onClose={() => setAi(false)}/>}
    </Page>
        {visible && shot && !editing && <Viewer shots={pages.some(s => s.id === shot.id) ? pages : [shot]} id={shot.id} onChange={setOpen} onClose={() => { if (openId && openId === open) onClose(); else setOpen(''); }} onEdit={() => setEditing(true)} onRetouch={() => setRetouch(true)} onMark={() => { void lab.mark(shot.id, !shot.favorite); }}
            onShare={() => { void run('Готовим', () => RetroExport.share([shot.printUri])); }} onSave={() => { void run('Сохраняем в полном размере', () => lab.saveToGallery(shot.id)); }}
            onDelete={() => removeMany([shot.id], () => { const i = pages.findIndex(s => s.id === shot.id), next = pages[i + 1] ?? pages[i - 1]; setOpen(next?.id ?? ''); })}/>}
        {visible && shot && !editing && !retouch && !!busy && <Busy label={busy}/>}
        {visible && shot && !shot.sheet && retouch && <EditorPage shot={shot} busy={!!busy} onClose={() => setRetouch(false)} onDone={edit => { void run('Печатаем заново', () => lab.reprint(shot.id, { edit })).then(() => setRetouch(false)); }}/>}
    </>;
}
function Print({ shot, lab, run, film, onOpen, onLook, onAi, onRetouch, onDelete, bottom }: { onAi: () => void; onLook: () => void; onRetouch: () => void; shot: Shot; lab: Lab; onOpen: (id: string) => void; film: FilmSettings; run: (label: string, work: () => Promise<unknown>) => Promise<void>; onDelete: () => void; bottom: number }) {
    const { height } = useStage();
    const [caption, setCaption] = useState(shot.caption);
    const [clip, setClip] = useState('');
    const [swing, setSwing] = useState(-1);
    const [made, setMade] = useState('');
    const [tune, setTune] = useState(false);
    useEffect(() => { setClip(''); }, [shot]);
    const trick = async (build: typeof buildSwing) => { setSwing(0); try { setMade((await build(shot, film, setSwing)).outputUri); } catch (e) { problem(e); } finally { setSwing(-1); } };
    const again = (patch: Parameters<Lab['reprint']>[1]) => { void run('Печатаем заново', () => lab.reprint(shot.id, patch)); };
    if (made) return <FilmPlayer uri={made} moreIcon="arrow-back" moreLabel="К снимку" onMore={() => setMade('')}/>;
    return <View style={{ flex: 1 }}>
        {/* The picture stays in sight while its film, paper and background are chosen. */}
        <View style={{ height: height * .42, marginHorizontal: 14 }}>{clip ? <Video source={{ uri: clip }} style={s.big} resizeMode={ResizeMode.CONTAIN} shouldPlay isLooping/> : <Pressable accessibilityRole="button" accessibilityLabel="Готовый снимок" onPress={onLook} style={s.big}><Image source={{ uri: shot.printUri }} style={s.big} resizeMode="contain"/><View style={s.look}><Ionicons name="expand" size={18} color="#fff"/></View></Pressable>}</View>
        <ScrollView contentContainerStyle={{ paddingBottom: bottom + 24 }} keyboardShouldPersistTaps="handled">
        {!shot.sheet && <><T face="label" size={17} style={{ paddingHorizontal: 14, marginTop: 10, marginBottom: 6 }}>Перепечатать на другой камере</T>
            <CameraStrip value={shot.cameraId} prefix="Печать на" onPick={cameraId => { if (cameraId !== shot.cameraId) again({ cameraId, stamp: null }); }}/></>}
        {!!shot.motionUri && <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingTop: 12 }}>
            <Button style={{ flex: 1 }} tone="line" icon={clip ? 'image-outline' : 'play'} label={clip ? 'Снимок' : 'Оживить'} onPress={() => { if (clip) setClip(''); else void run('Проявляем движение', async () => { setClip(await developMotion(shot, film)); }); }}/>
            <Button style={{ flex: 1 }} tone="line" icon="repeat" label="Бумеранг" onPress={() => { void trick(buildBoomerang); }}/></View>}
        {!shot.sheet && <View style={{ paddingHorizontal: 18, paddingTop: 12 }}><Sliding>
            <Button icon="options-outline" label="Редактор" onPress={onRetouch}/>
            {!!shot.edit && <Button tone="line" icon="refresh" label="Вернуть снимок без правок" onPress={() => again({ edit: undefined })}/>}
            <Button tone="line" icon="time-outline" label="Машина времени" onPress={() => { void trick(buildTimeMachine); }}/>
            <Button tone="line" icon="contrast-outline" label="Было и стало" onPress={() => { void trick(buildReveal); }}/>
            <Button tone="line" icon="grid-outline" label="Девять эпох" onPress={() => { void run('Печатаем девять эпох', async () => { const made = await lab.eras(shot.id); if (made) onOpen(made.id); }); }}/>
            {!!shot.motionUri && <><Button tone="line" icon="swap-horizontal" label="Качели 3D" onPress={() => { void trick(buildSwing); }}/><Button tone="line" icon="glasses-outline" label="Для 3D-очков" onPress={() => { void run('Совмещаем кадры', async () => { const made = await lab.glasses(shot.id); if (made) onOpen(made.id); }); }}/></>}
        </Sliding></View>}
        <View style={{ paddingHorizontal: 14, paddingTop: 10 }}><Button tone="line" icon="sparkles-outline" label="Другая эпоха в ChatGPT или Gemini" onPress={onAi}/></View>
        <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingTop: 14 }}>
            <Button style={{ flex: 1 }} icon={shot.saved ? 'checkmark' : 'download-outline'} label={shot.saved ? 'В галерее' : 'Сохранить'} disabled={shot.saved} onPress={() => { void run('Сохраняем в полном размере', () => lab.saveToGallery(shot.id)); }}/>
            <Button icon="trash-outline" tone="danger" label="" name="Удалить снимок" onPress={onDelete}/>
        </View>
        <View style={{ marginTop: 14 }}><ShareRow uris={() => [shot.printUri]}/></View>
        {!shot.sheet && <>
            <View style={{ paddingHorizontal: 14 }}>
                <Field label="Сила плёнки"><Strength value={shot.strength} onChange={strength => again({ strength })}/></Field>
                <Field label="Живой свет"><LightPicker value={shot.adjust ?? {}} onChange={adjust => again({ adjust })}/></Field>
                {!shot.secondUri && <Field label="Фон за человеком"><Sliding>{backdrops.map(b => <Chip key={b.id} label={b.label} on={(shot.backdrop ?? 'none') === b.id} onPress={() => again({ backdrop: b.id })}/>)}</Sliding></Field>}
                <Field label="Объектив"><LensPicker value={shot.lens ?? 'none'} onChange={lens => again({ lens })}/></Field>
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 18 }}><Button style={{ flex: 1 }} tone="line" icon="options-outline" label="Настроить" onPress={() => setTune(v => !v)}/><Button style={{ flex: 1 }} tone="line" icon="shuffle-outline" label="Другие пылинки" onPress={() => again({ seed: Math.floor(Math.random() * 100000) })}/></View>
                {tune && <AdjustPanel value={shot.adjust ?? {}} onChange={adjust => again({ adjust })}/>}
                <Field label="Рамка"><FramePicker value={shot.paper} hide={['half']} onPick={paper => { if (paper !== 'auto') again({ paper }); }}/>
                    {shot.paper !== 'none' && <TextInput accessibilityLabel="Подпись на снимке" value={caption} onChangeText={setCaption} onEndEditing={() => { if (caption !== shot.caption) again({ caption }); }} maxLength={40} placeholder="Подпись от руки" placeholderTextColor={table.soft} style={s.input}/>}</Field>
            </View>
        </>}
    </ScrollView>{swing >= 0 && <><Awake/><Busy label="Собираем ролик" value={swing} onCancel={() => { void stopFilm(); }}/></>}</View>;
}
const s = StyleSheet.create({
    none: { alignItems: 'center', gap: 10, paddingTop: 110, paddingHorizontal: 34 },
    chosen: { ...StyleSheet.absoluteFillObject, borderWidth: 4, borderColor: table.red, alignItems: 'flex-end', padding: 6 },
    number: { minWidth: 26, height: 26, backgroundColor: table.red, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
    dock: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 14, paddingTop: 12, backgroundColor: '#0E1016F2', borderTopWidth: 1, borderTopColor: table.line },
    card: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 12, marginTop: 8, padding: 12, borderRadius: 20, borderWidth: 1, borderColor: '#FFFFFF24', backgroundColor: '#FFFFFF14' },
    secret: { backgroundColor: '#1A1E28', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 14 },
    live: { position: 'absolute', left: 5, bottom: 5, width: 24, height: 24, borderRadius: 12, backgroundColor: '#0009', alignItems: 'center', justifyContent: 'center' },
    heart: { position: 'absolute', right: 6, bottom: 6, textShadowColor: '#000', textShadowRadius: 5 },
    big: { flex: 1, width: '100%' },
    look: { position: 'absolute', right: 8, bottom: 8, width: 34, height: 34, borderRadius: 17, backgroundColor: '#0009', alignItems: 'center', justifyContent: 'center' },
    input: { marginTop: 10, minHeight: 48, borderWidth: 1, borderColor: '#FFFFFF33', borderRadius: 16, paddingHorizontal: 14, fontFamily: 'hand', fontSize: 22, color: table.ink, backgroundColor: table.card },
});
