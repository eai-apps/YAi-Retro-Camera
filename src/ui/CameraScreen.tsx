import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Image, Linking, Pressable, StatusBar, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Camera } from 'react-native-vision-camera';
import { RetroExport } from '../../modules/retro-export';
import { cameraById, Paper } from '../cameras';
import { aspectRatio, resolveEffect, withExposure } from '../engine/effect';
import { RetroCameraPreview } from '../engine/RetroCameraPreview';
import { stampLines } from '../engine/stampText';
import { feel, setSounds } from '../features/feel';
import { buildFilm } from '../features/filmExport';
import { AppSettings, Quality, useAppSettings } from '../features/settings';
import { useAppUpdate } from '../features/useAppUpdate';
import { useCameraHardware } from '../features/useCameraHardware';
import { useLab } from '../features/useLab';
import { useRecorderSession } from '../recorder/useRecorderSession';
import { art } from './art';
import { CutScreen } from './CutScreen';
import { Developing } from './Developing';
import { FilmDrawer } from './FilmDrawer';
import { FinderGlass } from './Finder';
import { clock, Drawer, Leather, Page, Plate, T, Tool } from './kit';
import { LabScreen } from './LabScreen';
import { SettingsPage } from './SettingsPage';
import { Shelf } from './Shelf';
import { Welcome } from './Welcome';

const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const problem = (e: unknown) => Alert.alert('Не получилось', e instanceof Error ? e.message : String(e));
type View_ = 'camera' | 'shelf' | 'lab' | 'cut' | 'settings';

export function CameraScreen() {
    const insets = useSafeAreaInsets();
    const { settings, loaded, update } = useAppSettings();
    const lab = useLab();
    const cameraRef = useRef<Camera>(null);
    const camera = cameraById(settings.cameraId);
    const { skin } = camera;
    const look = useMemo(() => withExposure(resolveEffect(camera.filterConfig, settings.strength), settings.exposure), [camera, settings.strength, settings.exposure]);
    const settingsRef = useRef(settings);
    settingsRef.current = settings;
    const session = useRecorderSession(camera, cameraRef, settings, chunks => buildFilm(chunks, settingsRef.current));
    const [view, setView] = useState<View_>('camera');
    const [drawer, setDrawer] = useState(false);
    const [openShot, setOpenShot] = useState('');
    const [paper, setPaper] = useState<Paper>(camera.paper);
    const [caption, setCaption] = useState('');
    const [flash, setFlash] = useState<'off' | 'on' | 'auto'>('off');
    const [booth, setBooth] = useState(false);
    const [double, setDouble] = useState(false);
    const [firstExposure, setFirstExposure] = useState('');
    const [pose, setPose] = useState('');
    const [zoom, setZoom] = useState(1);
    const [countdown, setCountdown] = useState(0);
    const [shooting, setShooting] = useState(false);
    const [fresh, setFresh] = useState<{ key: number; id: string; uri: string } | null>(null);
    const [area, setArea] = useState({ w: 0, h: 0 });
    const [format, setFormat] = useState({ width: 0, height: 0 });
    const [now, setNow] = useState(Date.now());
    const [permission, setPermission] = useState(() => ({ camera: Camera.getCameraPermissionStatus() === 'granted', microphone: Camera.getMicrophonePermissionStatus() === 'granted' }));
    const [restart, setRestart] = useState(0);
    const cancel = useRef(false);
    const device = useCameraHardware(settings.position);
    const mode = settings.mode, recording = session.state === 'recording';
    const working = ['starting', 'finalizing', 'exporting'].includes(session.state);
    const locked = recording || working || shooting;
    const appUpdate = useAppUpdate(locked);
    const audio = settings.audioMode !== 'mute' && permission.microphone;
    const aspect = mode === 'photo' ? settings.photoAspect : settings.videoAspect;
    const ratio = aspectRatio(aspect);
    const change = useCallback((patch: Partial<AppSettings>) => { if (!locked) update(patch); }, [locked, update]);

    useEffect(() => { setSounds(settings.sounds); }, [settings.sounds]);
    useEffect(() => { setPaper(camera.paper); }, [camera]);
    useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
    useEffect(() => { if (!session.foreground) cancel.current = true; else setPermission({ camera: Camera.getCameraPermissionStatus() === 'granted', microphone: Camera.getMicrophonePermissionStatus() === 'granted' }); }, [session.foreground]);
    useEffect(() => { setZoom(device?.neutralZoom ?? 1); }, [device]);
    // Negatives shot with version 0.2 move into the laboratory once.
    const moved = useRef(false);
    useEffect(() => {
        if (!loaded || !lab.loaded || moved.current || !settings.photoDraft.length) return;
        moved.current = true;
        void (async () => {
            for (const uri of settings.photoDraft) await lab.add({ negativeUri: uri, cameraId: settings.cameraId, strength: 1, exposure: 0, aspect: '3:4', paper: 'none', caption: '', stamp: null, seed: 7 }, Date.now(), false).catch(e => console.warn('old photo', e));
            update({ photoDraft: [] });
        })();
    }, [loaded, lab, settings.photoDraft, settings.cameraId, update]);

    const qualities = useMemo(() => (['720', '1080', '4k'] as Quality[]).filter(q => {
        const long = q === '4k' ? 3840 : q === '1080' ? 1920 : 1280;
        return device?.formats.some(f => Math.max(f.videoWidth, f.videoHeight) >= long && Math.min(f.videoWidth, f.videoHeight) >= long * 9 / 16);
    }), [device]);
    useEffect(() => {
        if (loaded && qualities.length && !qualities.includes(settings.quality)) update({ quality: qualities.includes('1080') ? '1080' : qualities[qualities.length - 1] });
    }, [loaded, qualities, settings.quality, update]);

    const start = async () => {
        const camera = await Camera.requestCameraPermission();
        setPermission(p => ({ ...p, camera: camera === 'granted' }));
        update({ welcomed: true });
        if (camera !== 'granted') Alert.alert('Камера закрыта', 'Разреши доступ к камере в настройках телефона, иначе снимать не получится.', [{ text: 'Позже', style: 'cancel' }, { text: 'Открыть настройки', onPress: () => void Linking.openSettings() }]);
    };
    const setMode = async (next: 'photo' | 'video') => {
        if (locked || next === mode) return;
        feel('dial');
        if (next === 'video' && settings.audioMode !== 'mute' && !permission.microphone) {
            const microphone = await Camera.requestMicrophonePermission();
            setPermission(p => ({ ...p, microphone: microphone === 'granted' }));
        }
        update({ mode: next });
    };
    const count = async (from: number) => {
        for (let n = from; n > 0 && !cancel.current; n--) { setCountdown(n); feel('dial', 'light'); await wait(1000); }
        setCountdown(0);
    };
    const expose = async () => {
        if (!cameraRef.current) throw new Error('Камера ещё не готова');
        // Some phones lose a photo request; the camera is restarted instead of waiting forever.
        const photo = await new Promise<{ path: string }>((done, fail) => {
            const guard = setTimeout(() => { setRestart(v => v + 1); fail(new Error('Камера не отдала снимок. Она перезапущена, попробуй ещё раз.')); }, 12000);
            cameraRef.current!.takePhoto({ enableShutterSound: false, flash: device?.hasFlash ? flash : 'off' }).then(done, fail).finally(() => clearTimeout(guard));
        });
        feel('shutter', 'medium');
        return (await RetroExport.importMedia(photo.path, 'photo')).uri;
    };
    const recipe = (negativeUri: string, at: number) => ({
        negativeUri, cameraId: camera.id, strength: settings.strength, exposure: settings.exposure, aspect: settings.photoAspect, caption, seed: at % 100000,
        paper: booth ? 'none' as const : paper, stamp: stampLines(camera.stamp, camera.year, { mode: settings.stampMode, year: settings.stampYear, text: settings.stampText }, at),
    });
    const shoot = async () => {
        if (shooting || !session.ready) return;
        cancel.current = false;
        setShooting(true);
        const key = Date.now();
        try {
            if (settings.timer && !booth) await count(settings.timer);
            if (cancel.current) return;
            if (booth) {
                const ids: string[] = [];
                for (let i = 0; i < 4 && !cancel.current; i++) {
                    await count(i ? 2 : 3);
                    if (cancel.current) break;
                    ids.push((await lab.add(recipe(await expose(), Date.now()), Date.now(), false)).id);
                }
                if (ids.length === 4) {
                    setFresh({ key, id: '', uri: '' });
                    const strip = await lab.sheet(ids, 'booth', caption);
                    setFresh({ key, id: strip.id, uri: strip.printUri });
                }
                return;
            }
            const negative = await expose();
            if (double && !firstExposure) { setFirstExposure(negative); return; }
            const second = double ? firstExposure : undefined;
            setFirstExposure('');
            setFresh({ key, id: '', uri: '' });
            if (paper === 'instant') feel('eject', 'none');
            // Developing goes on behind the scenes: the next frame can be shot right away.
            void lab.add({ ...recipe(negative, key), secondUri: second }, key, settings.autoSave)
                .then(shot => setFresh(f => f?.key === key ? { key, id: shot.id, uri: shot.printUri } : f), e => { setFresh(null); problem(e); });
        } catch (e) { setFresh(null); problem(e); }
        finally { setCountdown(0); setShooting(false); }
    };
    const roll = async () => {
        try {
            if (recording) { feel('dial', 'medium'); if (!await session.pause()) throw new Error(session.errorMessage ?? 'Не удалось закончить кусок'); return; }
            cancel.current = false;
            if (settings.timer && !session.chunks.length) { setShooting(true); try { await count(settings.timer); } finally { setShooting(false); } if (cancel.current) return; }
            if (!await session.start()) throw new Error('Не удалось начать запись. Попробуй ещё раз.');
        } catch (e) { problem(e); }
    };
    const pickPose = async () => {
        if (pose) { setPose(''); return; }
        const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
        if (!picked.canceled) setPose(picked.assets[0].uri);
    };
    const pickCamera = (id: string) => { if (id !== camera.id) feel('load', 'medium'); change({ cameraId: id }); setView('camera'); };
    const box = useMemo(() => {
        if (!area.w || !area.h) return { width: 0, height: 0 };
        const width = Math.min(area.w, area.h * ratio);
        return { width, height: width / ratio };
    }, [area, ratio]);
    const stamp = stampLines(camera.stamp, camera.year, { mode: settings.stampMode, year: settings.stampYear, text: settings.stampText }, now);
    const active = session.foreground && view === 'camera' && settings.welcomed && !working || recording || ['starting', 'finalizing'].includes(session.state);
    const last = lab.shots[0], lastClip = session.chunks[session.chunks.length - 1];
    const zooms = useMemo(() => { const n = device?.neutralZoom ?? 1; return [device && device.minZoom < n ? device.minZoom : 0, n, n * 2, n * 5].filter(z => z && z <= (device?.maxZoom ?? 1)); }, [device]);

    if (!loaded) return <View style={{ flex: 1, backgroundColor: '#241B17' }}/>;
    if (!settings.welcomed) return <Welcome onStart={() => { void start().catch(problem); }}/>;
    // Dark clock on silver plates and light tables, light clock on black cameras and the shelf.
    const darkInk = view === 'camera' ? parseInt(skin.plateInk.slice(1, 3), 16) < 128 : view !== 'shelf';
    return <View style={{ flex: 1, backgroundColor: '#0B0A09' }}>
        <StatusBar translucent backgroundColor="transparent" barStyle={darkInk ? 'dark-content' : 'light-content'}/>
        <Plate skin={skin} style={{ paddingTop: insets.top, paddingHorizontal: 12 }}>
            <View style={s.top}>
                <View style={s.window} accessibilityLabel={mode === 'photo' ? `Снято кадров ${lab.shots.length}` : `Снято ${clock(session.totalDurationMs)}`}>
                    <T face="label" size={19} color="#F3EEE2" style={{ fontVariant: ['tabular-nums'] }}>{mode === 'photo' ? String(lab.shots.length).padStart(3, '0') : clock(session.totalDurationMs + (recording ? session.currentRecordingTimeMs : 0))}</T>
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel="Выбрать камеру" disabled={locked} onPress={() => setView('shelf')} style={s.name}>
                    <T face="title" size={26} color={skin.plateInk} numberOfLines={1}>{camera.name}</T>
                    <T face="label" size={14} color={skin.plateInk} style={{ opacity: .75 }}>{camera.year}</T>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Настройки" disabled={locked} hitSlop={8} onPress={() => setView('settings')} style={s.gear}><Ionicons name="settings-outline" size={24} color={skin.plateInk}/></Pressable>
            </View>
        </Plate>
        <View style={s.finder} onLayout={e => setArea({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
            <View style={[box, { overflow: 'hidden', borderRadius: 6, backgroundColor: '#000' }]}>
                {permission.camera && device && box.width > 0 && <RetroCameraPreview key={restart} look={look} ratio={ratio} device={device} cameraRef={cameraRef} isActive={active} mode={mode} audio={audio} quality={settings.quality}
                    zoom={zoom} torch={mode === 'video' && flash === 'on'} onReady={session.onCameraReady} onError={session.onCameraError} onFormat={(width, height) => setFormat(f => f.width === width && f.height === height ? f : { width, height })}/>}
                <FinderGlass camera={camera} stamp={stamp} grid={settings.grid} ghost={firstExposure || pose} ghostOpacity={.42} countdown={countdown} zoom={zoom} minZoom={device?.minZoom ?? 1} maxZoom={Math.min(device?.maxZoom ?? 1, 10)}
                    exposure={settings.exposure} recording={recording} onZoom={setZoom} onExposure={exposure => { if (!recording) update({ exposure }); }}
                    onFocus={(x, y) => { cameraRef.current?.focus({ x, y }).catch(() => undefined); }}/>
            </View>
            {!permission.camera && <View style={s.notice}><T size={17} color="#F3EEE2" style={{ textAlign: 'center' }}>Нет доступа к камере телефона</T><Pressable accessibilityRole="button" onPress={() => void Linking.openSettings()} style={s.noticeButton}><T face="label" size={17} color="#1E1815">Открыть настройки</T></Pressable></View>}
            {session.errorMessage && <Pressable accessibilityRole="button" onPress={() => { setRestart(v => v + 1); void session.initialize(); }} style={s.error}><T size={15} color="#fff" style={{ textAlign: 'center' }}>{session.errorMessage}. Нажми, чтобы перезапустить камеру.</T></Pressable>}
            {double && <View style={s.hint} pointerEvents="none"><T face="label" size={15} color="#fff">{firstExposure ? 'Теперь второй кадр' : 'Первый кадр двойной экспозиции'}</T></View>}
            {zooms.length > 1 && !recording && <View style={s.zooms}>{zooms.map(z => { const n = device?.neutralZoom ?? 1, on = Math.abs(z - zoom) < .06 * z; return <Pressable key={z} accessibilityRole="button" accessibilityLabel={`Увеличение ${(z / n).toFixed(1)}`} hitSlop={6} onPress={() => { feel('dial'); setZoom(z); }} style={[s.zoom, on && { backgroundColor: '#F3EEE2' }]}><T face="label" size={14} color={on ? '#1E1815' : '#fff'}>{z / n < 1 ? (z / n).toFixed(1) : Math.round(z / n)}×</T></Pressable>; })}</View>}
            {fresh && <Developing key={fresh.key} uri={fresh.uri} slow={paper === 'instant'} onOpen={() => { setOpenShot(fresh.id); setView('lab'); setFresh(null); }} onDone={() => setFresh(null)}/>}
            {appUpdate.ready && <Pressable accessibilityRole="button" accessibilityLabel="Обновить приложение" onPress={() => { void appUpdate.apply(); }} style={s.update}><Ionicons name="sparkles" size={17} color="#1E1815"/><T face="label" size={16} color="#1E1815">Обновление готово. Перезапустить</T></Pressable>}
        </View>
        <Leather skin={skin} style={{ paddingBottom: insets.bottom + 8, borderTopWidth: 2, borderTopColor: '#000A' }}>
            <View style={s.tools}>
                <Tool icon={flash === 'off' ? 'flash-off-outline' : 'flash'} label={mode === 'video' ? 'Свет' : flash === 'auto' ? 'Авто' : 'Вспышка'} on={flash !== 'off'} color={skin.ink} accent={skin.accent} disabled={locked && !recording} onPress={() => setFlash(f => mode === 'video' ? f === 'on' ? 'off' : 'on' : f === 'off' ? 'on' : f === 'on' ? 'auto' : 'off')}/>
                <Tool icon="timer-outline" label={settings.timer ? `${settings.timer} с` : 'Таймер'} on={settings.timer > 0} color={skin.ink} accent={skin.accent} disabled={locked} onPress={() => change({ timer: settings.timer === 0 ? 3 : settings.timer === 3 ? 10 : 0 })}/>
                <Tool icon="body-outline" label="Поза" on={!!pose} color={skin.ink} accent={skin.accent} disabled={locked} onPress={() => { void pickPose().catch(problem); }}/>
                {mode === 'photo' ? <>
                    <Tool icon="copy-outline" label="Двойная" on={double} color={skin.ink} accent={skin.accent} disabled={locked} onPress={() => { setDouble(v => !v); setBooth(false); setFirstExposure(''); }}/>
                    <Tool icon="albums-outline" label="Будка" on={booth} color={skin.ink} accent={skin.accent} disabled={locked} onPress={() => { setBooth(v => !v); setDouble(false); setFirstExposure(''); }}/>
                </> : <Tool icon={settings.audioMode === 'mute' ? 'mic-off-outline' : settings.audioMode === 'vintage' ? 'radio-outline' : 'mic-outline'} label={{ live: 'Живой звук', vintage: 'Звук камеры', mute: 'Без звука' }[settings.audioMode]} on={settings.audioMode === 'vintage'} color={skin.ink} accent={skin.accent} disabled={locked}
                    onPress={() => change({ audioMode: settings.audioMode === 'live' ? 'vintage' : settings.audioMode === 'vintage' ? 'mute' : 'live' })}/>}
                <Tool icon="options-outline" label="Плёнка" on={drawer} color={skin.ink} accent={skin.accent} disabled={locked} onPress={() => setDrawer(true)}/>
            </View>
            <View style={s.main}>
                <Pressable accessibilityRole="button" accessibilityLabel={mode === 'photo' ? 'Лаборатория' : 'Монтаж'} disabled={locked} onPress={() => { setOpenShot(''); setView(mode === 'photo' ? 'lab' : 'cut'); }} style={[s.side, locked && { opacity: .4 }]}>
                    {(mode === 'photo' ? last?.printUri : lastClip?.thumbnailUri) ? <Image source={{ uri: mode === 'photo' ? last.printUri : lastClip.thumbnailUri }} style={[s.thumb, { borderColor: skin.ink }]}/>
                        : <View style={[s.thumb, s.empty, { borderColor: skin.ink }]}><Ionicons name={mode === 'photo' ? 'images-outline' : 'film-outline'} size={26} color={skin.ink}/></View>}
                    <T face="label" size={14} color={skin.ink}>{mode === 'photo' ? 'Лаборатория' : session.chunks.length ? `Монтаж · ${session.chunks.length}` : 'Монтаж'}</T>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={mode === 'photo' ? 'Сделать фото' : recording ? 'Пауза' : 'Начать запись'} accessibilityState={{ disabled: working || shooting || !session.ready }}
                    disabled={working || !session.ready && !recording || shooting} onPress={() => { void (mode === 'photo' ? shoot() : roll()); }}
                    style={({ pressed }) => [s.ring, { opacity: session.ready || recording ? 1 : .5, transform: [{ scale: pressed ? .95 : 1 }] }]}>
                    <View style={s.ringInner}><View style={[mode === 'photo' ? s.photoButton : recording ? s.pauseButton : s.recordButton, mode === 'photo' && { backgroundColor: skin.accent === '#EFEDE8' ? '#D8D4CA' : skin.accent }]}>
                        {recording && <><View style={s.pauseBar}/><View style={s.pauseBar}/></>}</View></View>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Полка камер" disabled={locked} onPress={() => setView('shelf')} style={[s.side, locked && { opacity: .4 }]}>
                    <Image source={art[camera.id]} style={s.cameraArt} resizeMode="contain"/>
                    <T face="label" size={14} color={skin.ink}>Камеры</T>
                </Pressable>
            </View>
            <View style={s.modes}>
                <View style={{ width: 48 }}/>
                <View style={s.lever}>{(['photo', 'video'] as const).map(m => <Pressable key={m} accessibilityRole="button" accessibilityLabel={m === 'photo' ? 'Фото' : 'Видео'} accessibilityState={{ selected: mode === m }} disabled={locked}
                    onPress={() => { void setMode(m).catch(problem); }} style={[s.leverSide, mode === m && { backgroundColor: skin.ink }]}><T face="title" size={19} color={mode === m ? skin.leather[1] : skin.ink}>{m === 'photo' ? 'Фото' : 'Видео'}</T></Pressable>)}</View>
                <Pressable accessibilityRole="button" accessibilityLabel="Повернуть камеру" disabled={locked} onPress={() => { feel('dial'); change({ position: settings.position === 'back' ? 'front' : 'back' }); }} style={s.flip}><Ionicons name="camera-reverse-outline" size={27} color={skin.ink}/></Pressable>
            </View>
        </Leather>
        <Drawer visible={drawer} onClose={() => setDrawer(false)}><FilmDrawer camera={camera} settings={settings} update={update} paper={paper} setPaper={setPaper} caption={caption} setCaption={setCaption} qualities={qualities} format={format}/></Drawer>
        <Shelf visible={view === 'shelf'} selected={camera.id} onClose={() => setView('camera')} onPick={pickCamera}/>
        <LabScreen visible={view === 'lab'} lab={lab} openId={openShot} onClose={() => setView('camera')} current={camera.id}/>
        <CutScreen visible={view === 'cut'} session={session} settings={settings} onClose={() => setView('camera')}/>
        <Page visible={view === 'settings'} title="Настройки" onClose={() => setView('camera')}><SettingsPage settings={settings} update={update} appUpdate={appUpdate}/></Page>
    </View>;
}
const s = StyleSheet.create({
    top: { flexDirection: 'row', alignItems: 'center', height: 58, gap: 10 },
    window: { minWidth: 60, height: 32, borderRadius: 4, backgroundColor: '#12100F', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#0006', paddingHorizontal: 8 },
    name: { flex: 1, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 8, minHeight: 44, paddingTop: 8 },
    gear: { width: 60, height: 44, alignItems: 'flex-end', justifyContent: 'center' },
    finder: { flex: 1, alignItems: 'center', justifyContent: 'center', margin: 6 },
    notice: { position: 'absolute', padding: 26, gap: 16, alignItems: 'center' },
    noticeButton: { backgroundColor: '#F3EEE2', borderRadius: 7, paddingHorizontal: 18, minHeight: 48, justifyContent: 'center' },
    error: { position: 'absolute', left: 14, right: 14, top: 14, backgroundColor: '#8E2A20EE', borderRadius: 7, padding: 12 },
    hint: { position: 'absolute', top: 14, backgroundColor: '#0009', borderRadius: 5, paddingHorizontal: 12, paddingVertical: 6 },
    zooms: { position: 'absolute', left: 2, top: '32%', gap: 7 },
    zoom: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#0008', alignItems: 'center', justifyContent: 'center', },
    update: { position: 'absolute', top: 12, flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: '#F2C45A', borderRadius: 7, paddingHorizontal: 14, minHeight: 44 },
    tools: { flexDirection: 'row', paddingHorizontal: 6, paddingTop: 8 },
    main: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 22, paddingTop: 6 },
    side: { width: 88, alignItems: 'center', gap: 4 },
    thumb: { width: 52, height: 58, borderRadius: 4, borderWidth: 2, backgroundColor: '#0004' },
    empty: { alignItems: 'center', justifyContent: 'center', borderStyle: 'dashed' },
    cameraArt: { width: 74, height: 58 },
    ring: { width: 88, height: 88, borderRadius: 44, backgroundColor: '#D9D4C8', borderWidth: 1, borderColor: '#000A', alignItems: 'center', justifyContent: 'center', elevation: 8, shadowColor: '#000', shadowOpacity: .5, shadowRadius: 6, shadowOffset: { width: 0, height: 4 } },
    ringInner: { width: 74, height: 74, borderRadius: 37, backgroundColor: '#151312', alignItems: 'center', justifyContent: 'center' },
    photoButton: { width: 64, height: 64, borderRadius: 32, borderTopWidth: 3, borderTopColor: '#FFFFFF66', borderBottomWidth: 4, borderBottomColor: '#0005' },
    recordButton: { width: 60, height: 60, borderRadius: 30, backgroundColor: '#D8342A', borderTopWidth: 3, borderTopColor: '#FFFFFF55', borderBottomWidth: 4, borderBottomColor: '#0005' },
    pauseButton: { flexDirection: 'row', gap: 9 },
    pauseBar: { width: 10, height: 30, borderRadius: 2, backgroundColor: '#D8342A' },
    modes: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, marginTop: 6 },
    lever: { flexDirection: 'row', backgroundColor: '#0006', borderRadius: 8, padding: 3 },
    leverSide: { minWidth: 92, height: 40, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
    flip: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
});
