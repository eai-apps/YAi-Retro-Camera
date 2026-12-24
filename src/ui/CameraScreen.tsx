import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Image, Linking, Pressable, StatusBar, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Camera } from 'react-native-vision-camera';
import { CameraLimits, RetroExport } from '../../modules/retro-export';
import { cameraById, cameras, Paper } from '../cameras';
import { aspectRatio, lookFor } from '../engine/effect';
import { placeOf, stampChoice } from '../features/stamp';
import { RetroCameraPreview } from '../engine/RetroCameraPreview';
import { stampLines } from '../engine/stampText';
import { drives, Scene, scenes } from '../features/drive';
import { dayNumber, finishTask, isHidden, NEVER, readyTime, ROLL, Story, taskOf } from '../features/extras';
import { feel, setSounds } from '../features/feel';
import { buildFilm } from '../features/filmExport';
import { AppSettings, Drive, Quality, useAppSettings } from '../features/settings';
import { useAppUpdate } from '../features/useAppUpdate';
import { useCameraHardware } from '../features/useCameraHardware';
import { useShake } from '../features/useShake';
import { useLab } from '../features/useLab';
import { VideoRecordingDriver } from '../recorder/VideoRecordingDriver';
import { useRecorderSession } from '../recorder/useRecorderSession';
import { AboutPage } from './AboutPage';
import { art } from './art';
import { Awake, CutScreen } from './CutScreen';
import { Developing } from './Developing';
import { FilmDrawer } from './FilmDrawer';
import { FinderGlass } from './Finder';
import { Chip, Chips, clock, Drawer, Field, Leather, Page, Plate, T, table, Tool } from './kit';
import { LabScreen } from './LabScreen';
import { SettingsPage } from './SettingsPage';
import { Shelf } from './Shelf';
import { StoryDrawer } from './StoryDrawer';
import { Welcome } from './Welcome';

const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const problem = (e: unknown) => Alert.alert('Не получилось', e instanceof Error ? e.message : String(e));
type View_ = 'camera' | 'shelf' | 'lab' | 'cut' | 'settings' | 'about';

export function CameraScreen() {
    const insets = useSafeAreaInsets();
    const { settings, loaded, update } = useAppSettings();
    const lab = useLab(settings);
    const cameraRef = useRef<Camera>(null);
    const camera = cameraById(settings.cameraId);
    const { skin } = camera;
    const [jolt, setJolt] = useState(0);
    const look = useMemo(() => lookFor(camera.filterConfig, { ...settings, jolt }), [camera, settings.strength, settings.exposure, settings.adjust, settings.lens, jolt]);
    const settingsRef = useRef(settings);
    settingsRef.current = settings;
    const [filmProgress, setFilmProgress] = useState(-1);
    const where = useMemo(() => placeOf(settings.place), [settings.place]);
    const session = useRecorderSession(camera, cameraRef, { strength: settings.strength, exposure: settings.exposure, adjust: settings.adjust, lens: settings.lens, ...where }, (chunks, plan) => { setFilmProgress(-1); return buildFilm(chunks, plan, settingsRef.current, setFilmProgress); });
    const [view, setView] = useState<View_>('camera');
    const [drawer, setDrawer] = useState<'' | 'film' | 'drive' | 'story'>('');
    const [openShot, setOpenShot] = useState('');
    const [paper, setPaper] = useState<Paper>(camera.paper);
    const [caption, setCaption] = useState('');
    const [flash, setFlash] = useState<'off' | 'on' | 'auto'>('off');
    const [scene, setScene] = useState<Scene>('portrait');
    const [prompt, setPrompt] = useState('');
    const [halfId, setHalfId] = useState('');
    const [story, setStory] = useState<{ story: Story; step: number } | null>(null);
    const [task, setTask] = useState(false);
    const [notice, setNotice] = useState('');
    const [limits, setLimits] = useState<CameraLimits>({});
    const joltMarks = useRef<number[]>([]), recordedAt = useRef(0);
    const { drive } = settings, booth = drive === 'booth', double = drive === 'double';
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
    const cancel = useRef(false), reopened = useRef(0);
    const reopen = useCallback(() => { if (Date.now() - reopened.current < 20000) return; reopened.current = Date.now(); setRestart(v => v + 1); }, []);
    const device = useCameraHardware(settings.position);
    const live = settings.mode === 'photo' && drive === 'live';
    const readyRef = useRef(false);
    readyRef.current = session.ready;
    const liveDriver = useRef<VideoRecordingDriver>();
    liveDriver.current ??= new VideoRecordingDriver(() => cameraRef.current, () => readyRef.current, path => RetroExport.commitRecording(path), () => undefined, () => undefined);
    const mode = settings.mode, recording = session.state === 'recording';
    const working = ['starting', 'finalizing', 'exporting'].includes(session.state);
    const locked = recording || working || shooting;
    const appUpdate = useAppUpdate(locked);
    const audio = settings.audioMode !== 'mute' && permission.microphone;
    const aspect = mode === 'photo' ? settings.photoAspect : settings.videoAspect;
    const ratio = aspectRatio(aspect);
    const today = dayNumber(now), hiddenCount = lab.shots.filter(s => s.readyAt === NEVER).length;
    // A knock tears the tape for a moment and stays in the recording at the same second.
    useShake(settings.shake && camera.kind === 'tape' && view === 'camera' && session.foreground, () => {
        feel('dial', 'medium');
        setJolt(.85);
        if (recording) joltMarks.current.push(Date.now() - recordedAt.current);
        setTimeout(() => setJolt(0), 650);
    });
    const { manual } = settings, bound = session.ready;
    useEffect(() => { if (bound) RetroExport.cameraLimits().then(setLimits).catch(() => setLimits({})); }, [bound, settings.position]);
    useEffect(() => {
        if (!bound) return;
        RetroExport.cameraManual(manual.on ? { ...limits.sensor ? { iso: manual.iso, ns: settings.mode === 'video' || live ? Math.min(manual.ns, 1e9 / 30) : manual.ns } : {}, balance: manual.balance, ...manual.focus >= 0 ? { focus: manual.focus } : {} } : {}).catch(e => console.warn('manual', e));
    }, [bound, manual, limits.sensor, settings.mode, live]);
    const say = useCallback((words: string) => { setNotice(words); setTimeout(() => setNotice(n => n === words ? '' : n), 2600); }, []);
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
    /** A phone may close its camera at the very moment of the shot: reopen it and shoot once more before complaining. */
    const expose = async () => {
        try { return await takeOne(); } catch (e) {
            console.warn('photo', e);
            reopened.current = Date.now();
            readyRef.current = false;
            setRestart(v => v + 1);
            await wait(1200);
            for (let i = 0; i < 40 && !readyRef.current && !cancel.current; i++) await wait(250);
            if (cancel.current || !readyRef.current) throw new Error('Камера телефона не отвечает. Закрой другие приложения с камерой и попробуй ещё раз.');
            return takeOne();
        }
    };
    const takeOne = async () => {
        if (!cameraRef.current) throw new Error('Камера ещё не готова');
        // Some phones lose a photo request; the camera is restarted instead of waiting forever.
        const photo = await new Promise<{ path: string }>((done, fail) => {
            const guard = setTimeout(() => fail(new Error('Камера не отдала снимок. Попробуй ещё раз.')), 12000);
            cameraRef.current!.takePhoto({ enableShutterSound: false, flash: device?.hasFlash ? flash : 'off' }).then(done, fail).finally(() => clearTimeout(guard));
        });
        feel('shutter', 'medium');
        return (await RetroExport.importMedia(photo.path, 'photo')).uri;
    };
    /** A photo with two and a half seconds of life around it. */
    const exposeLive = async () => {
        const driver = liveDriver.current!;
        await driver.startRecording();
        feel('shutter', 'medium');
        await wait(2500);
        const motion = await driver.stopRecording();
        const [still] = await RetroExport.frames(motion.uri, [motion.durationMs / 2]);
        return { negativeUri: still.uri, motionUri: motion.uri };
    };
    const recipe = (negativeUri: string, at: number) => ({
        negativeUri, cameraId: camera.id, strength: settings.strength, exposure: settings.exposure, adjust: settings.adjust, lens: settings.lens, jolt: jolt || undefined, readyAt: readyTime(settings.darkroom, at), aspect: settings.photoAspect, caption, seed: at % 100000,
        paper: booth || paper === 'half' ? 'none' as const : paper, stamp: stampLines(camera.stamp, camera.year, stampChoice(settings, camera, where.place, where.coords), at),
    });
    const shoot = async () => {
        if (shooting || !session.ready) return;
        const secret = settings.darkroom !== 'off' && drive !== 'booth';
        if (task) { setTask(false); if (settings.daily.day !== today) { const daily = finishTask(settings.daily, today); update({ daily }); say(daily.streak > 1 ? `Задание сделано, ${daily.streak} дней подряд` : 'Задание дня сделано'); } }
        cancel.current = false;
        setShooting(true);
        const key = Date.now();
        try {
            if (settings.timer && !booth && drive !== 'session' && drive !== 'cartoon') await count(settings.timer);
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
            if (drive === 'burst' || drive === 'session') {
                const poses = scenes.find(x => x.id === scene)!.poses;
                for (let i = 0; i < (drive === 'burst' ? 6 : poses.length) && !cancel.current; i++) {
                    if (drive === 'session') { setPrompt(poses[i]); await count(4); if (cancel.current) break; setPrompt(''); }
                    const negative = await expose(), at = Date.now();
                    void lab.add(recipe(negative, at), at, settings.autoSave, shot => { if (!secret) setFresh({ key: at, id: shot.id, uri: shot.printUri }); }).catch(problem);
                    if (drive === 'session') await wait(700);
                }
                return;
            }
            if (drive === 'lapse') {
                for (let i = 0; i < 300 && !cancel.current; i++) {
                    const began = Date.now(), negative = await expose();
                    void lab.add({ ...recipe(negative, began), readyAt: undefined, paper: 'none' }, began, false).catch(problem);
                    setPrompt(`Снято ${i + 1}`);
                    while (!cancel.current && Date.now() - began < 3000) await wait(100);
                }
                say('Готово. Собери их в лаборатории: «Мини-фильм», темп «Мультфильм».');
                return;
            }
            const taken = live ? await exposeLive() : { negativeUri: await expose() };
            if (double && !firstExposure) { setFirstExposure(taken.negativeUri); return; }
            const second = double ? firstExposure : undefined;
            setFirstExposure('');
            if (!secret) setFresh({ key, id: '', uri: '' });
            if (paper === 'instant' || paper === 'wide') feel('eject', 'none');
            const show = (shot: { id: string; printUri: string }) => { if (!secret) setFresh(f => f?.key === key ? { key, id: shot.id, uri: shot.printUri } : f); };
            if (paper === 'half' && !live) {
                const shot = await lab.add(recipe(taken.negativeUri, key), key, false, show);
                if (!halfId) { setHalfId(shot.id); return; }
                setHalfId('');
                show(await lab.sheet([halfId, shot.id], 'half', caption));
                return;
            }
            if (secret) say(settings.darkroom === 'roll' ? `Кадр ${Math.min(ROLL, hiddenCount + 1)} из ${ROLL} на плёнке` : settings.darkroom === 'hour' ? 'Снимок откроется через час' : 'Снимок откроется утром');
            if (drive === 'cartoon') setPose(taken.negativeUri);
            // Developing goes on behind the scenes: the next frame can be shot right away.
            void lab.add({ ...recipe(taken.negativeUri, key), ...taken, secondUri: second }, key, settings.autoSave, show).catch(e => { setFresh(null); problem(e); });
            if (settings.surprise) { const others = cameras.filter(c => c.id !== camera.id && c.group !== 'Фотосессия'); update({ cameraId: others[Math.floor(Math.random() * others.length)].id }); }
        } catch (e) { setFresh(null); problem(e); }
        finally { setCountdown(0); setPrompt(''); setShooting(false); }
    };
    const pickDrive = async (next: Drive) => {
        setFirstExposure('');
        if (drive === 'cartoon') setPose('');
        change({ drive: next });
        if (next === 'live' && settings.audioMode !== 'mute' && !permission.microphone) { const microphone = await Camera.requestMicrophonePermission(); setPermission(p => ({ ...p, microphone: microphone === 'granted' })); }
    };
    const finishPiece = async () => {
        feel('dial', 'medium');
        if (!await session.pause()) throw new Error(session.errorMessage ?? 'Не удалось закончить кусок');
        const marks = joltMarks.current.slice(0, 3), piece = session.latest();
        if (marks.length && piece) await session.restyle(piece.id, { jolts: marks });
        if (!story) return;
        const next = story.step + 1;
        if (next < story.story.shots.length) { setStory({ ...story, step: next }); update({ cameraId: story.story.shots[next].camera }); return; }
        const { title, finale, music } = story.story;
        setStory(null);
        await session.setPlan({ title, finale, music });
        setView('cut');
    };
    // The script stops every shot by itself.
    const finishRef = useRef(finishPiece);
    finishRef.current = finishPiece;
    const seconds = story?.story.shots[story.step]?.sec;
    useEffect(() => {
        if (!recording || !seconds) return;
        const timer = setTimeout(() => { finishRef.current().catch(problem); }, seconds * 1000);
        return () => clearTimeout(timer);
    }, [recording, seconds]);
    const pickStory = (picked: Story) => { setStory({ story: picked, step: 0 }); setDrawer(''); update({ cameraId: picked.shots[0].camera }); };
    const roll = async () => {
        try {
            if (recording) { await finishPiece(); return; }
            cancel.current = false;
            if (settings.timer && !session.chunks.length) { setShooting(true); try { await count(settings.timer); } finally { setShooting(false); } if (cancel.current) return; }
            joltMarks.current = [];
            if (!await session.start()) throw new Error('Не удалось начать запись. Попробуй ещё раз.');
            recordedAt.current = Date.now();
        } catch (e) { problem(e); }
    };
    const pickPose = async () => {
        if (pose) { setPose(''); return; }
        const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
        if (!picked.canceled) setPose(picked.assets[0].uri);
    };
    const running = shooting && (drive === 'session' || drive === 'burst' || drive === 'lapse') && mode === 'photo';
    const steadyPossible = !!device?.formats.some(f => f.videoStabilizationModes.some(m => m === 'cinematic' || m === 'standard'));
    const fastPossible = !!device?.formats.some(f => f.maxFps >= 60 && Math.max(f.videoWidth, f.videoHeight) >= (settings.quality === '4k' ? 3840 : 1920));
    const pickCamera = (id: string) => { if (id !== camera.id) feel('load', 'medium'); change({ cameraId: id }); setView('camera'); };
    const box = useMemo(() => {
        if (!area.w || !area.h) return { width: 0, height: 0 };
        const width = Math.min(area.w, area.h * ratio);
        return { width, height: width / ratio };
    }, [area, ratio]);
    const stamp = stampLines(camera.stamp, camera.year, stampChoice(settings, camera, where.place, where.coords), now);
    const active = session.foreground && view === 'camera' && settings.welcomed && !working || recording || ['starting', 'finalizing'].includes(session.state);
    const last = lab.shots.find(x => !isHidden(x, now)), lastClip = session.chunks[session.chunks.length - 1];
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
                {permission.camera && device && box.width > 0 && <RetroCameraPreview key={restart} look={look} ratio={ratio} device={device} cameraRef={cameraRef} isActive={active} mode={live ? 'video' : mode} audio={audio} quality={live ? '1080' : settings.quality} steady={settings.steady} fast={settings.fps60 && mode === 'video'}
                    zoom={zoom} torch={(mode === 'video' || live) && flash === 'on'} onLost={reopen} onReady={session.onCameraReady} onError={session.onCameraError} onFormat={(width, height) => setFormat(f => f.width === width && f.height === height ? f : { width, height })}/>}
                <FinderGlass prompt={prompt || (task && mode === 'photo' ? taskOf(today) : '') || (story && mode === 'video' && !recording ? story.story.shots[story.step].text : '')} camera={camera} stamp={stamp} grid={settings.grid} ghost={firstExposure || pose} ghostOpacity={.42} countdown={countdown} zoom={zoom} minZoom={device?.minZoom ?? 1} maxZoom={Math.min(device?.maxZoom ?? 1, 10)}
                    exposure={settings.exposure} recording={recording} onZoom={setZoom} onExposure={exposure => { if (!recording) update({ exposure }); }}
                    onFocus={(x, y) => { cameraRef.current?.focus({ x, y }).catch(() => undefined); }}/>
            </View>
            {!permission.camera && <View style={s.notice}><T size={17} color="#F3EEE2" style={{ textAlign: 'center' }}>Нет доступа к камере телефона</T><Pressable accessibilityRole="button" onPress={() => void Linking.openSettings()} style={s.noticeButton}><T face="label" size={17} color="#1E1815">Открыть настройки</T></Pressable></View>}
            {session.errorMessage && <Pressable accessibilityRole="button" onPress={() => { setRestart(v => v + 1); void session.initialize(); }} style={s.error}><T size={15} color="#fff" style={{ textAlign: 'center' }}>{session.errorMessage}. Нажми, чтобы перезапустить камеру.</T></Pressable>}
            {!!notice && <View style={s.hint} pointerEvents="none"><T face="label" size={16} color="#fff" style={{ textAlign: 'center' }}>{notice}</T></View>}
            {story && mode === 'video' && <View style={s.hint} pointerEvents="none"><T face="label" size={15} color="#fff">{recording ? `Ещё ${Math.max(0, Math.ceil((seconds ?? 0) - session.currentRecordingTimeMs / 1000))} с` : `${story.story.label}: кадр ${story.step + 1} из ${story.story.shots.length}, ${seconds} с`}</T></View>}
            {double && <View style={s.hint} pointerEvents="none"><T face="label" size={15} color="#fff">{firstExposure ? 'Теперь второй кадр' : 'Первый кадр двойной экспозиции'}</T></View>}
            {paper === 'half' && !!halfId && mode === 'photo' && <View style={s.hint} pointerEvents="none"><T face="label" size={15} color="#fff">Теперь вторая половина</T></View>}
            {live && shooting && !countdown && <View style={s.hint} pointerEvents="none"><T face="label" size={15} color="#fff">Живой кадр, держи ровно</T></View>}
            {(recording || shooting) && <Awake/>}
            {zooms.length > 1 && !recording && <View style={s.zooms}>{zooms.map(z => { const n = device?.neutralZoom ?? 1, on = Math.abs(z - zoom) < .06 * z; return <Pressable key={z} accessibilityRole="button" accessibilityLabel={`Увеличение ${(z / n).toFixed(1)}`} hitSlop={6} onPress={() => { feel('dial'); setZoom(z); }} style={[s.zoom, on && { backgroundColor: '#F3EEE2' }]}><T face="label" size={14} color={on ? '#1E1815' : '#fff'}>{z / n < 1 ? (z / n).toFixed(1) : Math.round(z / n)}×</T></Pressable>; })}</View>}
            {fresh && <Developing key={fresh.key} uri={fresh.uri} slow={paper === 'instant'} onOpen={() => { setOpenShot(fresh.id); setView('lab'); setFresh(null); }} onDone={() => setFresh(null)}/>}
            {!appUpdate.ready && !!appUpdate.apk && !locked && <Pressable accessibilityRole="button" accessibilityLabel="Скачать новую версию" onPress={() => { setView('about'); void appUpdate.download().catch(problem); }} style={s.update}><Ionicons name="download" size={17} color="#1E1815"/><T face="label" size={16} color="#1E1815">{appUpdate.progress >= 0 ? `Скачиваем ${appUpdate.progress}%` : `Вышла версия ${appUpdate.apk.version}. Обновить`}</T></Pressable>}
            {appUpdate.ready && <Pressable accessibilityRole="button" accessibilityLabel="Обновить приложение" onPress={() => { void appUpdate.apply(); }} style={s.update}><Ionicons name="sparkles" size={17} color="#1E1815"/><T face="label" size={16} color="#1E1815">Обновление готово. Перезапустить</T></Pressable>}
        </View>
        <Leather skin={skin} style={{ paddingBottom: insets.bottom + 8, borderTopWidth: 2, borderTopColor: '#000A' }}>
            <View style={s.tools}>
                <Tool icon={flash === 'off' ? 'flash-off-outline' : 'flash'} label={mode === 'video' ? 'Свет' : flash === 'auto' ? 'Авто' : 'Вспышка'} on={flash !== 'off'} color={skin.ink} accent={skin.accent} disabled={locked && !recording} onPress={() => setFlash(f => mode === 'video' ? f === 'on' ? 'off' : 'on' : f === 'off' ? 'on' : f === 'on' ? 'auto' : 'off')}/>
                <Tool icon="timer-outline" label={settings.timer ? `${settings.timer} с` : 'Таймер'} on={settings.timer > 0} color={skin.ink} accent={skin.accent} disabled={locked} onPress={() => change({ timer: settings.timer === 0 ? 3 : settings.timer === 3 ? 10 : 0 })}/>
                <Tool icon="body-outline" label="Поза" on={!!pose} color={skin.ink} accent={skin.accent} disabled={locked} onPress={() => { void pickPose().catch(problem); }}/>
                {mode === 'photo' ? <>
                    <Tool icon="layers-outline" label={drives.find(d => d.id === drive)!.label.split(' ')[0].replace('Один', 'Режим')} on={drive !== 'single'} color={skin.ink} accent={skin.accent} disabled={locked} onPress={() => setDrawer('drive')}/>
                    <Tool icon="shuffle-outline" label="Сюрприз" on={settings.surprise} color={skin.ink} accent={skin.accent} disabled={locked} onPress={() => change({ surprise: !settings.surprise })}/>
                </> : <><Tool icon="clipboard-outline" label="Сюжет" on={!!story} color={skin.ink} accent={skin.accent} disabled={locked} onPress={() => setDrawer('story')}/>
                <Tool icon={settings.audioMode === 'mute' ? 'mic-off-outline' : settings.audioMode === 'vintage' ? 'radio-outline' : 'mic-outline'} label={{ auto: 'Авто', live: 'Звук', vintage: 'Ретро', mute: 'Тихо' }[settings.audioMode]} on={settings.audioMode === 'vintage'} color={skin.ink} accent={skin.accent} disabled={locked}
                    onPress={() => change({ audioMode: settings.audioMode === 'live' ? 'vintage' : settings.audioMode === 'vintage' ? 'mute' : 'live' })}/></>}
                <Tool icon="options-outline" label="Плёнка" on={drawer === 'film'} color={skin.ink} accent={skin.accent} disabled={locked} onPress={() => setDrawer('film')}/>
            </View>
            <View style={s.main}>
                <Pressable accessibilityRole="button" accessibilityLabel={mode === 'photo' ? 'Лаборатория' : 'Монтаж'} disabled={locked} onPress={() => { setOpenShot(''); setView(mode === 'photo' ? 'lab' : 'cut'); }} style={[s.side, locked && { opacity: .4 }]}>
                    {(mode === 'photo' ? last?.printUri : lastClip?.thumbnailUri) ? <Image source={{ uri: mode === 'photo' ? last!.printUri : lastClip.thumbnailUri }} style={[s.thumb, { borderColor: skin.ink }]}/>
                        : <View style={[s.thumb, s.empty, { borderColor: skin.ink }]}><Ionicons name={mode === 'photo' ? 'images-outline' : 'film-outline'} size={26} color={skin.ink}/></View>}
                    <T face="label" size={14} color={skin.ink}>{mode === 'photo' ? 'Лаборатория' : session.chunks.length ? `Монтаж · ${session.chunks.length}` : 'Монтаж'}</T>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={running ? 'Остановить съёмку' : mode === 'photo' ? 'Сделать фото' : recording ? 'Пауза' : 'Начать запись'} accessibilityState={{ disabled: working || shooting && !running || !session.ready }}
                    disabled={working || !session.ready && !recording || shooting && !running} onPress={() => { if (running) { cancel.current = true; return; } void (mode === 'photo' ? shoot() : roll()); }}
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
        <Drawer visible={drawer === 'film'} onClose={() => setDrawer('')}><FilmDrawer camera={camera} settings={settings} update={update} paper={paper} setPaper={p => { setPaper(p); setHalfId(''); }} caption={caption} setCaption={setCaption} qualities={qualities} format={format} steadyPossible={steadyPossible} fastPossible={fastPossible} limits={limits}/></Drawer>
        <Drawer visible={drawer === 'story'} onClose={() => setDrawer('')}><StoryDrawer current={story?.story ?? null} onPick={pickStory} onStop={() => { setStory(null); setDrawer(''); }}/></Drawer>
        <Drawer visible={drawer === 'drive'} onClose={() => setDrawer('')}>
            <Pressable accessibilityRole="button" accessibilityLabel="Задание дня" onPress={() => { setTask(true); setDrawer(''); }} style={[s.drive, { backgroundColor: '#F2C45A', marginBottom: 6 }]}>
                <T face="label" size={18}>Задание дня: {taskOf(today)}</T><T size={15} style={{ lineHeight: 19 }}>{settings.daily.day === today ? `Сегодня сделано. Подряд дней: ${settings.daily.streak}` : settings.daily.day === today - 1 ? `Не прерви серию: уже ${settings.daily.streak}` : 'Одно задание в день, чтобы было что снять'}</T></Pressable>
            {drives.map(d => <Pressable key={d.id} accessibilityRole="button" accessibilityLabel={`Режим ${d.label}`} accessibilityState={{ selected: d.id === drive }} onPress={() => { feel('dial'); void pickDrive(d.id).catch(problem); if (d.id !== 'session') setDrawer(''); }} style={[s.drive, d.id === drive && { borderColor: table.ink, backgroundColor: table.card }]}>
                <T face="label" size={18}>{d.label}</T><T size={15} color={table.soft} style={{ lineHeight: 19 }}>{d.hint}</T></Pressable>)}
            {drive === 'session' && <Field label="Кого снимаем"><Chips>{scenes.map(x => <Chip key={x.id} label={x.label} on={scene === x.id} onPress={() => setScene(x.id)}/>)}</Chips></Field>}
        </Drawer>
        <Shelf visible={view === 'shelf'} selected={camera.id} tried={new Set(lab.shots.map(x => x.cameraId)).size} favorites={settings.favorites} onFavorite={id => update({ favorites: settings.favorites.includes(id) ? settings.favorites.filter(x => x !== id) : [...settings.favorites, id] })} onClose={() => setView('camera')} onPick={pickCamera}/>
        <LabScreen visible={view === 'lab'} lab={lab} openId={openShot} film={settings} onClose={() => setView('camera')} current={camera.id}
            onCut={async items => { if (!await session.addItems(items)) throw new Error('Не удалось перенести кадры'); update({ mode: 'video' }); setView('cut'); }}/>
        <CutScreen visible={view === 'cut'} session={session} settings={settings} progress={filmProgress} onClose={() => setView('camera')}/>
        <Page visible={view === 'settings'} title="Настройки" onClose={() => setView('camera')}><SettingsPage settings={settings} update={update} appUpdate={appUpdate} onAbout={() => setView('about')}/></Page>
        <Page visible={view === 'about'} title="О приложении" onClose={() => setView('settings')}><AboutPage update={appUpdate}/></Page>
    </View>;
}
const s = StyleSheet.create({
    drive: { borderWidth: 1.5, borderColor: 'transparent', borderRadius: 7, paddingHorizontal: 12, paddingVertical: 9 },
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
