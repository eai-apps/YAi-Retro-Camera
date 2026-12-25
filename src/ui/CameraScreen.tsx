import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Animated, Image, Linking, PixelRatio, Platform, Pressable, ScrollView, StatusBar, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Camera } from 'react-native-vision-camera';
import { CameraLimits, RetroExport } from '../../modules/retro-export';
import { cameraById, cameras, Paper } from '../cameras';
import { Aspect, aspectRatio, lookFor } from '../engine/effect';
import { Held, heldQuarters, sensorPoint } from '../engine/turn';
import { placeOf, stampChoice } from '../features/stamp';
import { RetroCameraPreview } from '../engine/RetroCameraPreview';
import { stampLines } from '../engine/stampText';
import { drives, Scene, scenes } from '../features/drive';
import { dayNumber, finishTask, isHidden, NEVER, readyTime, ROLL, Story, taskOf } from '../features/extras';
import { feel, openEars, setSounds } from '../features/feel';
import { buildFilm } from '../features/filmExport';
import { AppSettings, Drive, Quality, useAppSettings } from '../features/settings';
import { useAppUpdate } from '../features/useAppUpdate';
import { useCameraHardware } from '../features/useCameraHardware';
import { usePlace } from '../features/usePlace';
import { useShake } from '../features/useShake';
import { useLab } from '../features/useLab';
import { VideoRecordingDriver } from '../recorder/VideoRecordingDriver';
import { useRecorderSession } from '../recorder/useRecorderSession';
import { AboutPage } from './AboutPage';
import { ClipDrawer, DriveDrawer, FilmTime, Hint, LookStrip, RecordTime, Shutter, StoryLeft, WordsDrawer, ZoomBar } from './CameraParts';
import { Awake, CutScreen } from './CutScreen';
import { Developing } from './Developing';
import { FilmDrawer } from './FilmDrawer';
import { FinderGlass } from './Finder';
import { Aurora, clock, Drawer, Glass, Page, Round, T, table, Tool, useRoom } from './kit';
import { LabScreen } from './LabScreen';
import { SettingsPage } from './SettingsPage';
import { Shelf } from './Shelf';
import { SIDE, useStage } from './stage';
import { StoryDrawer } from './StoryDrawer';
import { Welcome } from './Welcome';

const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const problem = (e: unknown) => Alert.alert('Не получилось', e instanceof Error ? e.message : String(e));
/** A lying iPad takes lying pictures. */
const lieDown: Partial<Record<Aspect, Aspect>> = { '3:4': '4:3', '9:16': '16:9' };
type View_ = 'camera' | 'shelf' | 'lab' | 'cut' | 'settings' | 'about';

export function CameraScreen() {
    const insets = useSafeAreaInsets(), { side } = useStage(), wideRoom = useRoom(), room = side ? SIDE : wideRoom;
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
    const [drawer, setDrawer] = useState<'' | 'film' | 'drive' | 'story' | 'clip' | 'words'>('');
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
    const device = useCameraHardware(settings.position, settings.manual.on), deviceId = device?.id ?? '';
    const held = useRef<Held>('portrait');
    const deviceRef = useRef(device);
    deviceRef.current = device;
    const snapMarks = useRef<number[]>([]);
    const [blink, setBlink] = useState(0);
    const [free, setFree] = useState(0);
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
    const photoAspect = side && !booth ? lieDown[settings.photoAspect] ?? settings.photoAspect : settings.photoAspect;
    const aspect = mode === 'photo' ? photoAspect : settings.videoAspect;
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
    useEffect(() => { if (bound) RetroExport.cameraLimits(deviceId).then(setLimits).catch(() => setLimits({})); }, [bound, settings.position, deviceId]);
    useEffect(() => {
        if (!bound) return;
        RetroExport.cameraManual(manual.on ? { ...limits.sensor ? { iso: manual.iso, ns: settings.mode === 'video' || live ? Math.min(manual.ns, 1e9 / 30) : manual.ns } : {}, balance: manual.balance, ...manual.focus >= 0 ? { focus: manual.focus } : {} } : {}, deviceId).catch(e => console.warn('manual', e));
    }, [bound, manual, limits.sensor, settings.mode, live, deviceId]);
    const say = useCallback((words: string) => { setNotice(words); setTimeout(() => setNotice(n => n === words ? '' : n), 2600); }, []);
    const change = useCallback((patch: Partial<AppSettings>) => { if (!locked) update(patch); }, [locked, update]);

    useEffect(() => { setSounds(settings.sounds); }, [settings.sounds]);
    useEffect(openEars, []);
    // An empty film follows the iPad: lying down it becomes wide. A film with clips keeps its shape.
    const empty = session.restored && !session.film.length, turned = useRef(false);
    useEffect(() => {
        if (!loaded || !empty || turned.current === side) return;
        turned.current = side;
        if (settings.videoAspect === (side ? '9:16' : '16:9')) update({ videoAspect: side ? '16:9' : '9:16' });
    }, [side, loaded, empty, settings.videoAspect, update]);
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
            cameraRef.current!.takePhoto({ enableShutterSound: false, flash: deviceRef.current?.hasFlash ? flash : 'off' }).then(done, fail).finally(() => clearTimeout(guard));
        });
        feel('shutter', 'medium');
        return (await RetroExport.importMedia(photo.path, 'photo')).uri;
    };
    /** Turns the phone's camera round and waits until the other one shows a picture. */
    const turnTo = async (position: 'front' | 'back') => {
        if (settingsRef.current.position === position) return;
        readyRef.current = false;
        update({ position });
        await wait(500);
        for (let i = 0; i < 60 && !readyRef.current && !cancel.current; i++) await wait(150);
        if (!cancel.current && !readyRef.current) throw new Error('Вторая камера телефона не открылась');
        await wait(500);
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
        negativeUri, cameraId: camera.id, strength: settings.strength, exposure: settings.exposure, adjust: settings.adjust, lens: settings.lens, jolt: jolt || undefined, readyAt: readyTime(settings.darkroom, at), aspect: photoAspect, caption, seed: at % 100000,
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
                const { sheet, faces } = settings.booth, frames = sheet === 'duo' ? 2 : sheet === 'booth3' ? 3 : 4, home = settings.position;
                const negatives: { uri: string; at: number }[] = [];
                try {
                    for (let i = 0; i < frames && !cancel.current; i++) {
                        // «Я и вид»: first the view, then the person who saw it.
                        if (sheet === 'duo') { setPrompt(i ? 'Теперь ты' : 'Сначала вид'); await turnTo(i ? 'front' : 'back'); }
                        else if (faces === 'turn') { setPrompt(i % 2 ? 'Теперь вид' : 'Теперь ты'); await turnTo(i % 2 ? 'back' : 'front'); }
                        await count(i ? 2 : 3);
                        setPrompt('');
                        if (cancel.current) break;
                        negatives.push({ uri: await expose(), at: Date.now() });
                    }
                } finally { if (sheet === 'duo' || faces === 'turn') update({ position: home }); }
                if (negatives.length === frames) {
                    setFresh({ key, id: '', uri: '' });
                    const ids: string[] = [];
                    for (const n of negatives) ids.push((await lab.add(recipe(n.uri, n.at), n.at, false)).id);
                    const strip = await lab.sheet(ids, sheet, caption);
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
    /** Photos taken while filming are cut out of the finished recording: full picture, no hitch in the video. */
    const takeSnaps = async (piece: { uri: string; durationMs: number }, marks: number[]) => {
        const s = settingsRef.current, stills = await RetroExport.frames(piece.uri, marks.map(m => Math.max(0, Math.min(piece.durationMs - 80, m))));
        for (const [i, still] of stills.entries()) {
            const at = Date.now() + i;
            await lab.add({ ...recipe(still.uri, at), aspect: s.videoAspect, readyAt: undefined, paper: 'none' }, at, s.autoSave);
        }
        say(stills.length > 1 ? `В лаборатории ${stills.length} фото из видео` : 'Фото из видео в лаборатории');
    };
    const snap = () => {
        if (!recording || snapMarks.current.length >= 30) return;
        snapMarks.current.push(Date.now() - recordedAt.current);
        setBlink(b => b + 1);
        feel('dial', 'medium');
    };
    const finishPiece = async () => {
        feel('dial', 'medium');
        if (!await session.pause()) throw new Error(session.errorMessage ?? 'Не удалось закончить кусок');
        const marks = joltMarks.current.slice(0, 3), piece = session.latest(), snaps = snapMarks.current;
        snapMarks.current = [];
        if (piece && snaps.length) void takeSnaps(piece, snaps).catch(problem);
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
    const seconds = story ? story.story.shots[story.step]?.sec : settings.clipLimit;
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
            if (settings.timer && !story) { setShooting(true); try { await count(settings.timer); } finally { setShooting(false); } if (cancel.current) return; }
            joltMarks.current = [];
            snapMarks.current = [];
            if (await RetroExport.freeSpace().catch(() => 1e12) < 150e6) throw new Error('На телефоне почти нет места. Удали что-нибудь и попробуй ещё раз.');
            if (!await session.start()) throw new Error('Не удалось начать запись. Попробуй ещё раз.');
            recordedAt.current = Date.now();
        } catch (e) { problem(e); }
    };
    const pickPose = async () => {
        if (pose) { setPose(''); return; }
        const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
        if (!picked.canceled) setPose(picked.assets[0].uri);
    };
    // Volume keys, a Bluetooth button or a watch do the same as the shutter on the screen.
    const pressRef = useRef<(key: string) => void>(() => undefined);
    pressRef.current = key => {
        if (key === 'shutter') {
            if (running) { cancel.current = true; return; }
            if (working || shooting || !session.ready && !recording) return;
            void (mode === 'photo' ? shoot() : roll());
        } else if (key === 'turn') change({ position: settings.position === 'back' ? 'front' : 'back' });
        else if (key === 'next' || key === 'prev') { const i = cameras.findIndex(c => c.id === camera.id); change({ cameraId: cameras[(i + (key === 'next' ? 1 : cameras.length - 1)) % cameras.length].id }); }
        else if (key === 'timer') change({ timer: settings.timer === 0 ? 3 : settings.timer === 3 ? 10 : 0 });
        else if (key === 'mode') void setMode(mode === 'photo' ? 'video' : 'photo').catch(problem);
        else if (key === 'sync') setAsked(n => n + 1);
        // The watch is used from afar, so it brings the viewfinder back by itself.
        if (key !== 'sync' && view !== 'camera' && RetroExport.hasWatchApp) { setDrawer(''); setView('camera'); }
    };
    const [asked, setAsked] = useState(0);
    const watchReady = session.ready && view === 'camera', watchBusy = working || shooting;
    useEffect(() => {
        if (!RetroExport.hasWatchApp || !loaded) return;
        RetroExport.tellWatch({ ready: watchReady || recording, mode, recording, seconds: session.recordingSince ? Math.max(0, (Date.now() - session.recordingSince) / 1000) : 0, busy: watchBusy, timer: settings.timer, countdown,
            camera: camera.name, accent: skin.accent, front: settings.position === 'front', pieces: mode === 'video' ? session.film.length : lab.shots.length }).catch(e => console.warn('watch', e));
    }, [asked, loaded, watchReady, recording, mode, session.recordingSince, watchBusy, settings.timer, countdown, camera, skin.accent, settings.position, session.film.length, lab.shots.length]);
    const listening = settings.remote && settings.welcomed && view === 'camera' && !drawer && session.foreground;
    useEffect(() => { RetroExport.listenShutter(listening).catch(e => console.warn('remote', e)); }, [listening]);
    useEffect(() => { const sub = RetroExport.onShutter(e => pressRef.current(e.key)); return () => sub.remove(); }, []);
    const placeFinder = usePlace(settings.place, update, session.foreground && loaded);
    useEffect(() => { if (drawer === 'clip') RetroExport.freeSpace().then(setFree).catch(() => setFree(0)); }, [drawer]);
    const pickRef = useRef<(id: string) => void>(() => undefined);
    const stripPick = useCallback((id: string) => pickRef.current(id), []), openShelf = useCallback(() => setView('shelf'), []);
    const lastFilm = useRef('film-8');
    if (camera.id !== 'clean') lastFilm.current = camera.id;
    const running = shooting && (drive === 'session' || drive === 'burst' || drive === 'lapse') && mode === 'photo';
    const steadyPossible = !!device?.formats.some(f => f.videoStabilizationModes.some(m => m === 'cinematic' || m === 'standard'));
    const fastPossible = !!device?.formats.some(f => f.maxFps >= 60 && Math.max(f.videoWidth, f.videoHeight) >= (settings.quality === '4k' ? 3840 : 1920));
    const pickCamera = (id: string) => { if (id !== camera.id) feel('load', 'medium'); change({ cameraId: id }); setView('camera'); };
    pickRef.current = pickCamera;
    const box = useMemo(() => {
        if (!area.w || !area.h) return { width: 0, height: 0 };
        const width = Math.min(area.w, area.h * ratio);
        // Whole even pixels: the picture is never stretched by half a pixel, and codecs of the preview like it too.
        const even = (v: number) => Math.floor(PixelRatio.getPixelSizeForLayoutSize(v) / 2) * 2 / PixelRatio.get();
        return { width: even(width), height: even(width / ratio) };
    }, [area, ratio]);
    const stamp = stampLines(camera.stamp, camera.year, stampChoice(settings, camera, where.place, where.coords), now);
    const active = session.foreground && view === 'camera' && settings.welcomed && !working || recording || ['starting', 'finalizing'].includes(session.state);
    const last = lab.shots.find(x => !isHidden(x, now)), lastClip = session.chunks.reduce<typeof session.chunks[number] | undefined>((a, c) => !a || c.createdAt >= a.createdAt ? c : a, undefined);
    const neutralZoom = device?.neutralZoom ?? 1, wide = !!settings.adjust.hdr;

    if (!loaded) return <View style={{ flex: 1, backgroundColor: '#0B0D12' }}/>;
    if (!settings.welcomed) return <Welcome onStart={() => { void start().catch(problem); }}/>;
    const filmMs = session.totalDurationMs, pieces = session.film.length;
    const press = () => { if (running) { cancel.current = true; return; } void (mode === 'photo' ? shoot() : roll()); };
    const aspects = mode === 'photo' ? ['3:4', '1:1', '9:16'] as const : ['9:16', '3:4', '1:1', '16:9'] as const;
    const nextAspect = () => { const next = aspects[(aspects.indexOf((mode === 'photo' ? settings.photoAspect : aspect) as never) + 1) % aspects.length]; change(mode === 'photo' ? { photoAspect: next } : { videoAspect: next }); };
    const focus = (x: number, y: number) => {
        if (!RetroExport.canFocusAt || !device) { cameraRef.current?.focus({ x, y }).catch(() => undefined); return; }
        const long = Math.max(format.width, format.height, 4), short = Math.min(format.width, format.height) || 3, quarters = heldQuarters(held.current, false), own = quarters % 2 ? long / short : short / long;
        const w = own > ratio ? ratio / own : 1, h = own > ratio ? 1 : own / ratio, spot = sensorPoint(x / box.width, y / box.height, { x: (1 - w) / 2, y: (1 - h) / 2, w, h }, quarters, device.position === 'front');
        RetroExport.focusAt(device.id, spot.x, spot.y, settings.manual.on && !!limits.sensor).catch(() => undefined);
    };
    const top = <View style={[s.top, { width: room }]}>
                <Round icon="settings-outline" label="Настройки" size={40} disabled={locked} onPress={() => setView('settings')}/>
                <View style={{ flex: 1, alignItems: 'center' }}>{recording ? <RecordTime since={session.recordingSince} limitMs={(seconds ?? 0) * 1000}/>
                    : <Pressable accessibilityRole="button" accessibilityLabel="Полка камер" disabled={locked} onPress={() => setView('shelf')}><Glass radius={20} style={s.name}><T face="title" size={19} numberOfLines={1} style={{ flexShrink: 1 }}>{camera.name}</T>{camera.id !== 'clean' && camera.year !== 'сейчас' && <T face="label" size={15} color={table.soft}>{camera.year}</T>}<Ionicons name="chevron-down" size={15} color={table.soft}/></Glass></Pressable>}</View>
                <Glass radius={20} style={s.count}><View accessible accessibilityLabel={mode === 'photo' ? `Снято кадров ${lab.shots.length}` : `Снято ${clock(filmMs)}`}>{mode === 'photo' ? <T face="label" size={16}>{lab.shots.length}</T> : <FilmTime since={session.recordingSince} baseMs={filmMs}/>}</View></Glass>
            </View>;
    return <View style={{ flex: 1, backgroundColor: table.ground }}>
        <StatusBar translucent backgroundColor="transparent" barStyle="light-content"/>
        <Aurora colors={[skin.leather[0], skin.accent]}/>
        <View style={{ flex: 1, paddingTop: insets.top + 2, flexDirection: side ? 'row' : 'column' }}>
            {/* The viewfinder never changes its parent, so turning an iPad does not restart the camera. */}
            <View style={{ flex: 1 }}>{!side && top}
            <View style={s.finder} onLayout={e => setArea({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
                <View style={[box, { overflow: 'hidden', borderRadius: 18, backgroundColor: '#000' }]}>
                    {permission.camera && device && box.width > 0 && <RetroCameraPreview key={restart} look={look} ratio={ratio} device={device} cameraRef={cameraRef} isActive={active} mode={live ? 'video' : mode} audio={audio} quality={live ? '1080' : settings.quality} steady={settings.steady} fast={settings.fps60 && mode === 'video'}
                        zoom={zoom} torch={(mode === 'video' || live) && flash === 'on'} onLost={reopen} onHeld={h => { held.current = h; }} onReady={session.onCameraReady} onError={session.onCameraError} onFormat={(width, height) => setFormat(f => f.width === width && f.height === height ? f : { width, height })}/>}
                    <FinderGlass prompt={prompt || (task && mode === 'photo' ? taskOf(today) : '') || (story && mode === 'video' && !recording ? story.story.shots[story.step].text : '')} camera={camera} stamp={stamp} tapeMs={mode === 'video' ? session.chunks.reduce((t, c) => t + (c.kind ? 0 : c.durationMs), 0) : 0} since={mode === 'video' ? session.recordingSince : 0} grid={settings.grid} ghost={firstExposure || pose} ghostOpacity={.42} countdown={countdown} zoom={zoom} minZoom={device?.minZoom ?? 1} maxZoom={Math.min(device?.maxZoom ?? 1, neutralZoom * 10)}
                        exposure={settings.exposure} recording={recording} onZoom={setZoom} onExposure={exposure => { if (!recording) update({ exposure }); }}
                        onFocus={focus}/>
                    {blink > 0 && <Blink key={blink}/>}
                    {permission.camera && !!device && !shooting && <ZoomBar zoom={zoom} neutral={neutralZoom} min={device.minZoom} max={Math.min(device.maxZoom, neutralZoom * 10)} onZoom={setZoom}/>}
                </View>
                {!permission.camera && <View style={s.notice}><T size={17} style={{ textAlign: 'center' }}>Нет доступа к камере телефона</T><Pressable accessibilityRole="button" onPress={() => void Linking.openSettings()} style={s.noticeButton}><T face="label" size={17} color={table.onInk}>Открыть настройки</T></Pressable></View>}
                {session.errorMessage && <Pressable accessibilityRole="button" onPress={() => { setRestart(v => v + 1); void session.initialize(); }} style={s.error}><T size={15} color="#fff" style={{ textAlign: 'center' }}>{session.errorMessage}. Нажми, чтобы перезапустить камеру.</T></Pressable>}
                <View style={s.hints} pointerEvents="none">
                    {!!notice && <Hint text={notice}/>}
                    {story && mode === 'video' && (recording ? <StoryLeft since={session.recordingSince} seconds={seconds ?? 0}/> : <Hint text={`${story.story.label}: кадр ${story.step + 1} из ${story.story.shots.length}, ${seconds} с`}/>)}
                    {double && mode === 'photo' && <Hint text={firstExposure ? 'Теперь второй кадр' : 'Первый кадр двойной экспозиции'}/>}
                    {paper === 'half' && !!halfId && mode === 'photo' && <Hint text="Теперь вторая половина"/>}
                    {live && shooting && !countdown && <Hint text="Живой кадр, держи ровно"/>}
                </View>
                {(recording || shooting) && <Awake/>}
                {fresh && <Developing key={fresh.key} uri={fresh.uri} slow={paper === 'instant'} onOpen={() => { setOpenShot(fresh.id); setView('lab'); setFresh(null); }} onDone={() => setFresh(null)}/>}
                {!appUpdate.ready && !!appUpdate.apk && !locked && <Pressable accessibilityRole="button" accessibilityLabel="Скачать новую версию" onPress={() => { setView('about'); void appUpdate.download().catch(problem); }} style={s.update}><Ionicons name="download" size={17} color={table.onInk}/><T face="label" size={16} color={table.onInk}>{appUpdate.progress >= 0 ? `Скачиваем ${appUpdate.progress}%` : `Вышла версия ${appUpdate.apk.version}. Обновить`}</T></Pressable>}
                {appUpdate.ready && <Pressable accessibilityRole="button" accessibilityLabel="Обновить приложение" onPress={() => { void appUpdate.apply(); }} style={s.update}><Ionicons name="sparkles" size={17} color={table.onInk}/><T face="label" size={16} color={table.onInk}>Обновление готово. Перезапустить</T></Pressable>}
            </View></View>
            <View style={{ width: room, alignSelf: 'center', paddingBottom: insets.bottom + 6, ...side ? { alignSelf: 'stretch' as const, justifyContent: 'space-between' as const } : {} }}>{side && top}<View>
                <Glass radius={24} style={{ marginHorizontal: 8, opacity: recording ? 0 : 1 }}><View style={s.tools} pointerEvents={recording ? 'none' : 'auto'}>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 4 }}>
                        <Tool icon={flash === 'off' ? 'flash-off-outline' : 'flash'} label={mode === 'video' ? 'Свет' : flash === 'auto' ? 'Авто' : 'Вспышка'} on={flash !== 'off'} accent={skin.accent} disabled={locked} onPress={() => setFlash(f => mode === 'video' ? f === 'on' ? 'off' : 'on' : f === 'off' ? 'on' : f === 'on' ? 'auto' : 'off')}/>
                        {mode === 'photo' ? <><Tool icon="layers-outline" label={drives.find(d => d.id === drive)!.label.split(' ')[0].replace('Один', 'Режим')} on={drive !== 'single'} accent={skin.accent} disabled={locked} onPress={() => setDrawer('drive')}/>
                            <Tool icon="timer-outline" label={settings.timer ? `${settings.timer} с` : 'Таймер'} on={settings.timer > 0} accent={skin.accent} disabled={locked} onPress={() => change({ timer: settings.timer === 0 ? 3 : settings.timer === 3 ? 10 : 0 })}/></>
                            : <><Tool icon="stopwatch-outline" label={settings.clipLimit ? `${settings.clipLimit} с` : 'Запись'} on={settings.clipLimit > 0 || drawer === 'clip'} accent={skin.accent} disabled={locked} onPress={() => setDrawer('clip')}/>
                                <Tool icon="clipboard-outline" label="Сюжет" on={!!story} accent={skin.accent} disabled={locked} onPress={() => setDrawer('story')}/></>}
                        <Tool icon="sunny-outline" label="HDR" on={wide} accent={skin.accent} disabled={locked} onPress={() => { change({ adjust: { ...settings.adjust, hdr: wide ? 0 : .7 } }); say(wide ? 'HDR-свет выключен' : 'HDR-свет: видно и небо, и тени'); }}/>
                        <Tool icon="location-outline" label="Надписи" on={settings.place.mode !== 'off'} accent={skin.accent} disabled={locked} onPress={() => setDrawer('words')}/>
                    </ScrollView>
                    <View style={s.divider}/>
                    <Tool icon="options-outline" label="Настроить" on={drawer === 'film'} accent={skin.accent} disabled={locked} onPress={() => setDrawer('film')}/>
                </View></Glass>
                <View style={{ marginTop: 8, height: 62, opacity: recording ? 0 : 1 }} pointerEvents={recording ? 'none' : 'auto'}><LookStrip value={camera.id} favorites={settings.favorites} accent={skin.accent} disabled={locked && !recording} onPick={stripPick} onAll={openShelf}/></View>
                <View style={s.main}>
                    <View style={s.side}>{recording ? <><Round icon="camera" label="Фото во время записи" size={54} onPress={snap}/><T face="label" size={13}>{snapMarks.current.length ? `Фото · ${snapMarks.current.length}` : 'Фото'}</T></>
                        : <Pressable accessibilityRole="button" accessibilityLabel={mode === 'photo' ? 'Лаборатория' : 'Монтаж'} disabled={locked} onPress={() => { setOpenShot(''); setView(mode === 'photo' ? 'lab' : 'cut'); }} style={[{ alignItems: 'center', gap: 4 }, locked && { opacity: .4 }]}>
                            {(mode === 'photo' ? last?.printUri : lastClip?.thumbnailUri) ? <Image source={{ uri: mode === 'photo' ? last!.printUri : lastClip!.thumbnailUri }} style={s.thumb}/>
                                : <Glass radius={16} style={[s.thumb, { alignItems: 'center', justifyContent: 'center' }]}><Ionicons name={mode === 'photo' ? 'images-outline' : 'film-outline'} size={24} color={table.ink}/></Glass>}
                            <T face="label" size={13}>{mode === 'photo' ? 'Лаборатория' : session.chunks.length ? `Монтаж · ${pieces}` : 'Монтаж'}</T></Pressable>}</View>
                    <Pressable accessibilityRole="button" accessibilityLabel={running ? 'Остановить съёмку' : mode === 'photo' ? 'Сделать фото' : recording ? 'Пауза' : 'Начать запись'} accessibilityState={{ disabled: working || shooting && !running || !session.ready }}
                        disabled={working || !session.ready && !recording || shooting && !running} onPress={press} style={({ pressed }) => ({ opacity: session.ready || recording ? 1 : .5, transform: [{ scale: pressed ? .93 : 1 }] })}>
                        <Shutter mode={mode} recording={recording} since={session.recordingSince} limitMs={(seconds ?? 0) * 1000} accent={skin.accent}/></Pressable>
                    <View style={s.side}>{!recording && <><Round icon="camera-reverse-outline" label="Повернуть камеру" size={54} disabled={locked} onPress={() => { feel('dial'); change({ position: settings.position === 'back' ? 'front' : 'back' }); }}/><T face="label" size={13} style={{ opacity: locked ? .4 : 1 }}>{settings.position === 'back' ? 'Селфи' : 'Вид'}</T></>}</View>
                </View>
                <View style={[s.modes, { opacity: recording ? 0 : 1 }]} pointerEvents={recording ? 'none' : 'auto'}>
                    <Pressable accessibilityRole="button" accessibilityLabel="Фильтр включён" accessibilityState={{ selected: camera.id !== 'clean' }} disabled={locked} hitSlop={6} onPress={() => pickCamera(camera.id === 'clean' ? lastFilm.current : 'clean')} style={s.corner}><Glass radius={17} style={s.pill}><Ionicons name={camera.id === 'clean' ? 'ellipse-outline' : 'color-filter'} size={16} color={camera.id === 'clean' ? table.ink : skin.accent}/><T face="label" size={14}>{camera.id === 'clean' ? 'Обычный' : 'Фильтр'}</T></Glass></Pressable>
                    <Glass radius={19} style={s.lever}>{(['photo', 'video'] as const).map(m => <Pressable key={m} accessibilityRole="button" accessibilityLabel={m === 'photo' ? 'Фото' : 'Видео'} accessibilityState={{ selected: mode === m }} disabled={locked}
                        onPress={() => { void setMode(m).catch(problem); }} style={[s.leverSide, mode === m && { backgroundColor: '#F5F6F8' }]}><T face="label" size={17} color={mode === m ? table.onInk : table.ink}>{m === 'photo' ? 'Фото' : 'Видео'}</T></Pressable>)}</Glass>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Формат кадра ${aspect}`} disabled={locked} hitSlop={6} onPress={() => { feel('dial'); nextAspect(); }} style={[s.corner, { alignItems: 'flex-end' }]}><Glass radius={17} style={[s.pill, { alignSelf: 'flex-end' }]}><Ionicons name="crop" size={15} color={table.ink}/><T face="label" size={14}>{aspect}</T></Glass></Pressable>
                </View></View>
            </View>
        </View>
        <Drawer visible={drawer === 'film'} title={camera.name} onClose={() => setDrawer('')}><FilmDrawer camera={camera} settings={settings} update={update} paper={paper} setPaper={p => { setPaper(p); setHalfId(''); }} caption={caption} setCaption={setCaption} format={format} limits={limits}/></Drawer>
        <Drawer visible={drawer === 'clip'} title="Запись" onClose={() => setDrawer('')}><ClipDrawer settings={settings} update={update} qualities={qualities} steadyPossible={steadyPossible} fastPossible={fastPossible} free={free}/></Drawer>
        <Drawer visible={drawer === 'words'} title="Надписи" onClose={() => setDrawer('')}><WordsDrawer settings={settings} update={update} camera={camera} looking={placeFinder.looking} onFind={() => { placeFinder.find(settings.place).catch(problem); }}/></Drawer>
        <Drawer visible={drawer === 'story'} title="Снять по сюжету" onClose={() => setDrawer('')}><StoryDrawer current={story?.story ?? null} onPick={pickStory} onStop={() => { setStory(null); setDrawer(''); }}/></Drawer>
        <Drawer visible={drawer === 'drive'} title="Режим съёмки" onClose={() => setDrawer('')}><DriveDrawer settings={settings} update={update} scene={scene} setScene={setScene} today={today} onTask={() => { setTask(true); setDrawer(''); }} onPick={d => { void pickDrive(d).catch(problem); if (d !== 'session' && d !== 'booth') setDrawer(''); }} posed={!!pose} onPose={() => { void pickPose().catch(problem); }}/></Drawer>
        <Shelf visible={view === 'shelf'} selected={camera.id} tried={new Set(lab.shots.map(x => x.cameraId)).size} favorites={settings.favorites} onFavorite={id => update({ favorites: settings.favorites.includes(id) ? settings.favorites.filter(x => x !== id) : [...settings.favorites, id] })} onClose={() => setView('camera')} onPick={pickCamera}/>
        <LabScreen visible={view === 'lab'} lab={lab} openId={openShot} film={settings} onClose={() => setView('camera')} current={camera.id}
            onCut={async items => { if (!await session.addItems(items)) throw new Error('Не удалось перенести кадры'); update({ mode: 'video' }); setView('cut'); }}/>
        <CutScreen visible={view === 'cut'} session={session} settings={settings} progress={filmProgress} onClose={() => setView('camera')}
            onStill={async (uri, c) => { const at = Date.now(), film = cameraById(c.plain ? 'clean' : c.cameraId ?? camera.id); await lab.add({ ...recipe(uri, at), cameraId: film.id, strength: c.strength ?? 1, exposure: c.exposure ?? 0, adjust: c.adjust ?? {}, lens: c.lens ?? 'none', aspect: settings.videoAspect, paper: 'none', readyAt: undefined, stamp: null, jolt: undefined }, at, settings.autoSave); }}/>
        <Page visible={view === 'settings'} title="Настройки" onClose={() => setView('camera')}><SettingsPage settings={settings} update={update} appUpdate={appUpdate} onAbout={() => setView('about')}/></Page>
        <Page visible={view === 'about'} title="О приложении" onClose={() => setView('settings')}><AboutPage update={appUpdate}/></Page>
    </View>;
}
/** The finder blinks when a photo is taken in the middle of a recording. */
function Blink() {
    const light = useRef(new Animated.Value(.85)).current;
    useEffect(() => { Animated.timing(light, { toValue: 0, duration: 260, useNativeDriver: Platform.OS !== 'web' }).start(); }, [light]);
    return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#fff', opacity: light }]}/>;
}
const s = StyleSheet.create({
    top: { flexDirection: 'row', alignItems: 'center', height: 48, gap: 10, paddingHorizontal: 12, alignSelf: 'center' },
    name: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 40, paddingHorizontal: 16 },
    count: { minWidth: 44, height: 40, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 9 },
    finder: { flex: 1, alignItems: 'center', justifyContent: 'center', marginHorizontal: 6, marginVertical: 6 },
    notice: { position: 'absolute', padding: 26, gap: 16, alignItems: 'center' },
    noticeButton: { backgroundColor: table.ink, borderRadius: 16, paddingHorizontal: 18, minHeight: 48, justifyContent: 'center' },
    error: { position: 'absolute', left: 14, right: 14, top: 14, backgroundColor: '#A32A20EE', borderRadius: 16, padding: 12 },
    hints: { position: 'absolute', top: 12, left: 12, right: 12, alignItems: 'center', gap: 6 },
    update: { position: 'absolute', top: 10, flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: '#FFC65C', borderRadius: 20, paddingHorizontal: 16, minHeight: 42 },
    tools: { flexDirection: 'row', alignItems: 'center', height: 50, paddingRight: 4 },
    divider: { width: 1, height: 26, backgroundColor: '#FFFFFF26' },
    main: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, marginTop: 4 },
    side: { width: 94, minHeight: 76, alignItems: 'center', justifyContent: 'center', gap: 4 },
    thumb: { width: 54, height: 54, borderRadius: 16, borderWidth: 1, borderColor: '#FFFFFF55' },
    modes: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, marginTop: 6 },
    corner: { width: 104 },
    pill: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 11, alignSelf: 'flex-start' },
    lever: { flexDirection: 'row', padding: 3 },
    leverSide: { minWidth: 76, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
