import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Image, Linking, PixelRatio, Platform, ScrollView, StatusBar, StyleSheet, View } from 'react-native';
import { Alert, Pressable } from './speak';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Camera } from 'react-native-vision-camera';
import { CameraLimits, duoCamera, RetroExport } from '../../modules/retro-export';
import { pairPicture } from '../engine/develop';
import { duoPlaces, duoSpot } from '../engine/duo';
import { plain } from '../features/plain';
import { zoomFor } from '../engine/effect';
import { Movable } from './Movable';
import { sceneKind, SceneKind } from '../features/scene';
import { tr } from '../i18n';
import { ExportResult } from '../recorder/types';
import { cameraById, cameras, nameOf } from '../cameras';
import { Aspect, aspectRatio, lookFor } from '../engine/effect';
import { Held, heldQuarters, sensorPoint } from '../engine/turn';
import { placeOf, stampChoice } from '../features/stamp';
import { RetroCameraPreview } from '../engine/RetroCameraPreview';
import { stampLines } from '../engine/stampText';
import { drives, Scene, scenes } from '../features/drive';
import { dayNumber, finishTask, isHidden, NEVER, readyTime, ROLL, Story, taskOf } from '../features/extras';
import { feel, openEars, setSounds } from '../features/feel';
import { buildFilm, stopFilm } from '../features/filmExport';
import { AppSettings, Drive, Quality, useAppSettings } from '../features/settings';
import { useAppUpdate } from '../features/useAppUpdate';
import { useCameraHardware } from '../features/useCameraHardware';
import { usePlace } from '../features/usePlace';
import { useTune } from '../features/useTune';
import { useShake } from '../features/useShake';
import { useLab } from '../features/useLab';
import { VideoRecordingDriver } from '../recorder/VideoRecordingDriver';
import { useRecorderSession } from '../recorder/useRecorderSession';
import { AboutPage } from './AboutPage';
import { CineDrawer, ClipDrawer, DriveDrawer, DuoBar, DuoDrawer, FilmTime, Hint, LookStrip, RecordTime, Shutter, StoryLeft, TuneDrawer, WordsDrawer, ZoomBar } from './CameraParts';
import { Awake, CutScreen } from './CutScreen';
import { Developing } from './Developing';
import { FilmDrawer, FrameDrawer } from './FilmDrawer';
import { FinderGlass } from './Finder';
import { Aurora, Busy, clock, Drawer, Glass, Page, Round, T, table, Tool, useRoom } from './kit';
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
    const { settings: stored, loaded, update } = useAppSettings();
    // «Обычная» works on what is stored, minus everything the retro cameras put on top of a picture.
    const settings = useMemo(() => plain(stored), [stored]);
    const isClean = settings.cameraId === 'clean';
    const storedRef = useRef(stored);
    storedRef.current = stored;
    const lab = useLab(settings);
    const cameraRef = useRef<Camera>(null);
    const camera = cameraById(settings.cameraId);
    const { skin } = camera;
    // Two cameras: at once where the phone allows it, otherwise one after another.
    const { duo } = settings, DuoView = duoCamera(), both = duo.on && !duo.alone && !!DuoView, byTurns = duo.on && !both;
    const bothRef = useRef(both), soundRef = useRef(true);
    bothRef.current = both;
    const pairCamera = useMemo(() => {
        let job: Parameters<Camera['startRecording']>[0] | undefined;
        return {
            startRecording(options: NonNullable<typeof job>) { job = options; RetroExport.duoStart(soundRef.current).catch((e: unknown) => options.onRecordingError(e as never)); },
            async stopRecording() { const path = await RetroExport.duoStop(); job?.onRecordingFinished({ path } as never); },
            async takePhoto() { return { path: await RetroExport.duoPhoto() }; }, async focus() { /* both cameras focus by themselves */ },
        } as unknown as Camera;
    }, []);
    /** The camera that films now: one of the phone's or the pair. */
    const source = useMemo(() => ({ get current() { return bothRef.current ? pairCamera : cameraRef.current; } }), [pairCamera]);
    const [jolt, setJolt] = useState(0);
    const [zoom, setZoom] = useState(1);
    // Past the reach of the phone's own camera the picture is enlarged by the app: that is the «ultra zoom».
    const reach = useRef(1);
    const magnify = zoom / reach.current;
    const adjust = useMemo(() => magnify > 1.07 && !(settings.duo.on) ? { ...settings.adjust, zoom: zoomFor(magnify) } : settings.adjust, [settings.adjust, settings.duo.on, magnify]);
    const look = useMemo(() => lookFor(camera.filterConfig, { ...settings, adjust, jolt, bars: settings.cine.bars }), [camera, settings.strength, settings.exposure, adjust, settings.lens, settings.cine.bars, jolt]);
    const settingsRef = useRef(settings);
    settingsRef.current = settings;
    const [filmProgress, setFilmProgress] = useState(-1);
    const where = useMemo(() => placeOf(settings.place), [settings.place]);
    const session = useRecorderSession(camera, source, { strength: settings.strength, exposure: settings.exposure, adjust, lens: settings.lens, event: settings.eventText, cine: settings.cine.on && RetroExport.can.depth() ? settings.cine.blur : undefined, bars: settings.cine.bars || undefined, ...where }, (chunks, plan) => { setFilmProgress(-1); return buildFilm(chunks, plan, storedRef.current, setFilmProgress); });
    const [view, setView] = useState<View_>('camera');
    const [drawer, setDrawer] = useState<'' | 'film' | 'drive' | 'story' | 'clip' | 'words' | 'duo' | 'frame' | 'cine' | 'tune'>('');
    /** An unfinished video: pauses belong to it until «Готово». */
    const [take, setTake] = useState(false);
    const [film, setFilm] = useState<ExportResult | null>(null);
    const [advice, setAdvice] = useState<SceneKind | null>(null);
    const [advising, setAdvising] = useState(false);
    const [bringing, setBringing] = useState(0);
    const turn = useRef<{ id: string; uri: string; ms: number; home: 'front' | 'back' } | null>(null);
    const [turnMs, setTurnMs] = useState(0);
    const [openShot, setOpenShot] = useState('');
    const paper = settings.frame === 'auto' ? camera.paper : settings.frame;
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
    const [countdown, setCountdown] = useState(0);
    const [shooting, setShooting] = useState(false);
    const [fresh, setFresh] = useState<{ key: number; id: string; uri: string } | null>(null);
    const [area, setArea] = useState({ w: 0, h: 0 });
    const [format, setFormat] = useState({ width: 0, height: 0 });
    const [now, setNow] = useState(Date.now());
    const [permission, setPermission] = useState(() => ({ camera: Camera.getCameraPermissionStatus() === 'granted', microphone: Camera.getMicrophonePermissionStatus() === 'granted' }));
    const [restart, setRestart] = useState(0);
    const cancel = useRef(false), reopened = useRef(0);
    const filming = useRef(false), lost = useRef(false);
    /** A new viewfinder kills a running recording, while the camera library carries the recording over a short break by itself. So the restart waits for its end. */
    const reopen = useCallback(() => { if (filming.current) { lost.current = true; return; } if (Date.now() - reopened.current < 20000) return; reopened.current = Date.now(); setRestart(v => v + 1); }, []);
    const device = useCameraHardware(settings.position, settings.manual.on), deviceId = device?.id ?? '';
    const held = useRef<Held>('portrait');
    reach.current = device?.maxZoom ?? 1;
    const neutral = device?.neutralZoom ?? 1;
    /** Up to 50 times; with two cameras only as far as the phone itself reaches. */
    const farthest = settings.duo.on ? Math.min(device?.maxZoom ?? 1, neutral * 10) : Math.min(neutral * 50, (device?.maxZoom ?? 1) * 20);
    const [bare, setBare] = useState(false);
    /** A clip keeps the enlargement it started with: while filming only the phone's own zoom may move. */
    const zoomTo = (next: number) => {
        if (!filming.current) { setZoom(next); return; }
        if (zoom <= reach.current * 1.07) setZoom(Math.min(next, reach.current));
    };
    const deviceRef = useRef(device);
    deviceRef.current = device;
    const snapMarks = useRef<number[]>([]);
    const [blink, setBlink] = useState(0);
    const [free, setFree] = useState(0);
    const [pairing, setPairing] = useState(false);
    const live = settings.mode === 'photo' && drive === 'live';
    const readyRef = useRef(false);
    readyRef.current = session.ready;
    const liveDriver = useRef<VideoRecordingDriver>();
    liveDriver.current ??= new VideoRecordingDriver(() => source.current, () => readyRef.current, path => RetroExport.commitRecording(path), () => undefined, () => undefined);
    const mode = settings.mode, recording = session.state === 'recording';
    const working = ['starting', 'finalizing', 'exporting'].includes(session.state);
    const locked = recording || working || shooting;
    filming.current = ['starting', 'recording', 'finalizing'].includes(session.state) || shooting && live;
    useEffect(() => { if (lost.current && !recording && !working && !shooting) { lost.current = false; reopen(); } }, [recording, working, shooting, reopen]);
    const appUpdate = useAppUpdate(locked);
    const audio = settings.audioMode !== 'mute' && permission.microphone;
    const photoAspect = side && !booth ? lieDown[settings.photoAspect] ?? settings.photoAspect : settings.photoAspect;
    soundRef.current = audio;
    const one = settings.take === 'one' && !story && mode === 'video', paused = take && one && !recording && !working;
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
        setTake(false);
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
        if (!source.current) throw new Error('Камера ещё не готова');
        // Some phones lose a photo request; the camera is restarted instead of waiting forever.
        const photo = await new Promise<{ path: string }>((done, fail) => {
            const guard = setTimeout(() => fail(new Error('Камера не отдала снимок. Попробуй ещё раз.')), 12000);
            source.current!.takePhoto({ enableShutterSound: false, flash: deviceRef.current?.hasFlash ? flash : 'off' }).then(done, fail).finally(() => clearTimeout(guard));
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
    /** Both cameras one after another: first the view, then the person. */
    const exposePair = async () => {
        const home = settingsRef.current.position, taken: string[] = [];
        try {
            await turnTo('back');
            taken.push(await expose());
            setPrompt('Теперь ты');
            await turnTo('front');
            await count(3);
            setPrompt('');
            if (cancel.current) throw new Error('Съёмка прервана');
            taken.push(await expose());
        } finally { setPrompt(''); update({ position: home }); }
        const s = settingsRef.current, order = s.duo.swapped ? [taken[1], taken[0]] : taken;
        const { uri } = await RetroExport.writeImage(await pairPicture(order[0], order[1], s.duo.layout, s.duo.corner, aspectRatio(photoAspect)), 'print');
        for (const old of taken) await RetroExport.deleteSource(old).catch(() => undefined);
        return uri;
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
        negativeUri, ...settings.cine.on ? { backdrop: 'blur' as const } : {}, cameraId: camera.id, strength: settings.strength, exposure: settings.exposure, adjust, lens: settings.lens, jolt: jolt || undefined, readyAt: readyTime(settings.darkroom, at), aspect: photoAspect, caption, seed: at % 100000,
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
            const taken = live ? await exposeLive() : { negativeUri: byTurns ? await exposePair() : await expose() };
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
    /** By turns: after the view the phone turns round and films the person for as long, then both become one picture. */
    const nextTurn = async (piece: NonNullable<ReturnType<typeof session.latest>>) => {
        const first = turn.current;
        if (!first) {
            turn.current = { id: piece.id, uri: piece.uri, ms: piece.durationMs, home: settingsRef.current.position };
            cancel.current = false;
            setShooting(true);
            try { setPrompt('Теперь ты'); await turnTo('front'); await count(3); } catch (e) { turn.current = null; update({ position: 'back' }); throw e; } finally { setPrompt(''); setShooting(false); }
            if (cancel.current) { turn.current = null; return; }
            setTurnMs(Math.max(1000, piece.durationMs));
            joltMarks.current = [];
            if (!await session.start()) { turn.current = null; setTurnMs(0); throw new Error('Не удалось начать запись. Попробуй ещё раз.'); }
            recordedAt.current = Date.now();
            return;
        }
        turn.current = null;
        setTurnMs(0);
        update({ position: 'back' });
        const s = settingsRef.current;
        setPairing(true);
        try {
            const [a, b] = s.duo.swapped ? [piece.uri, first.uri] : [first.uri, piece.uri];
            const made = await RetroExport.joinPair({ first: a, second: b, layout: s.duo.layout, corner: s.duo.corner, aspect: s.videoAspect, quality: s.quality === '4k' ? '1080' : s.quality, sound: 'both' });
            const { id: _id, ...own } = piece;
            if (!await session.replace(first.id, [{ ...own, uri: made.uri, thumbnailUri: made.thumbnailUri, durationMs: made.durationMs, fileSizeBytes: made.sizeBytes, width: made.width, height: made.height, hasAudio: made.hasAudio }])) throw new Error('Не удалось соединить две съёмки');
            await session.remove([piece.id]);
            await RetroExport.deleteSource(first.uri).catch(() => undefined);
        } finally { setPairing(false); }
    };
    const finishPiece = async () => {
        feel('dial', 'medium');
        if (!await session.pause()) throw new Error(session.errorMessage ?? 'Не удалось закончить кусок');
        const marks = joltMarks.current.slice(0, 3), piece = session.latest(), snaps = snapMarks.current;
        snapMarks.current = [];
        if (piece && snaps.length) void takeSnaps(piece, snaps).catch(problem);
        if (marks.length && piece) await session.restyle(piece.id, { jolts: marks });
        if (byTurns && !story && piece && RetroExport.can.pair()) { await nextTurn(piece); return; }
        if (!story) return;
        const next = story.step + 1;
        if (next < story.story.shots.length) { setStory({ ...story, step: next }); update({ cameraId: story.story.shots[next].camera }); return; }
        const { title, finale, music } = story.story;
        setStory(null);
        await session.setPlan({ title: tr(title), finale: tr(finale), music });
        setFilm(null);
        setView('cut');
    };
    // The script stops every shot by itself.
    const finishRef = useRef(finishPiece);
    /** The video is ready: all its parts become one file in the gallery. */
    const done = async () => {
        if (recording) await finishPiece();
        if (turn.current) return;
        if (settings.tune.music) await session.setPlan(underTune());
        const result = await session.exportAndStitch();
        if (!result.success) throw new Error(result.error);
        setTake(false);
        feel('load', 'medium');
        setFilm(result);
        setView('cut');
    };
    const underTune = () => { const { music, musicName, voice } = settingsRef.current.tune; return { music, musicName, ownVolume: voice ? 1 : 0, musicVolume: voice ? .6 : 1 }; };
    useTune(mode === 'video' && !story && !byTurns ? settings.tune.music : '', recording, session.totalDurationMs);
    const drop = () => Alert.alert('Сбросить это видео?', 'Снятые части исчезнут с телефона.', [{ text: 'Оставить', style: 'cancel' }, { text: 'Сбросить', style: 'destructive', onPress: () => { setTake(false); void session.remove(session.film.map(c => c.id)); } }]);
    /** Turns to the other camera in the middle of a video and goes on filming. */
    const flip = async () => {
        const going = recording;
        if (going) await finishPiece();
        cancel.current = false;
        setShooting(true);
        try { feel('dial'); await turnTo(settingsRef.current.position === 'back' ? 'front' : 'back'); } finally { setShooting(false); }
        joltMarks.current = [];
        if (going) { if (!await session.start()) throw new Error('Не удалось начать запись. Попробуй ещё раз.'); recordedAt.current = Date.now(); }
    };
    finishRef.current = one && take && settings.clipLimit && !turnMs ? done : finishPiece;
    const seconds = turnMs ? turnMs / 1000 : story ? story.story.shots[story.step]?.sec : one && settings.clipLimit ? Math.max(1, settings.clipLimit - (take ? session.totalDurationMs / 1000 : 0)) : settings.clipLimit;
    useEffect(() => {
        if (!recording || !seconds) return;
        const timer = setTimeout(() => { finishRef.current().catch(problem); }, seconds * 1000);
        return () => clearTimeout(timer);
    }, [recording, seconds]);
    // A film put together on the cutting table ends the video as well.
    useEffect(() => { if (view === 'cut' && session.state === 'exporting') setTake(false); }, [view, session.state]);
    const pickStory = (picked: Story) => { setTake(false); setStory({ story: picked, step: 0 }); setDrawer(''); update({ cameraId: picked.shots[0].camera }); };
    const roll = async () => {
        try {
            if (recording) { await finishPiece(); return; }
            cancel.current = false;
            if (settings.timer && !story && !take) { setShooting(true); try { await count(settings.timer); } finally { setShooting(false); } if (cancel.current) return; }
            joltMarks.current = [];
            snapMarks.current = [];
            if (await RetroExport.freeSpace().catch(() => 1e12) < 150e6) throw new Error('На телефоне почти нет места. Удали что-нибудь и попробуй ещё раз.');
            if (byTurns && RetroExport.can.pair()) { setShooting(true); try { await turnTo('back'); } finally { setShooting(false); } }
            // A new video starts from an empty reel; older clips stay in the box.
            if (one && !take) { if (session.film.length) await session.arrange([]); await session.setPlan({ music: '', musicName: '', voice: '', title: '', finale: '' }); }
            if (!await session.start()) throw new Error('Не удалось начать запись. Попробуй ещё раз.');
            if (!one && !story && settings.tune.music) await session.setPlan(underTune());
            if (one) setTake(true);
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
        else if (key === 'swap') { if (pairOn) swapPair(); }
        else if (key === 'sync') setAsked(n => n + 1);
        // The watch is used from afar, so it brings the viewfinder back by itself.
        if (key !== 'sync' && view !== 'camera' && RetroExport.hasWatchApp) { setDrawer(''); setView('camera'); }
    };
    const pairOn = permission.camera && settings.duo.on && !shooting && !turnMs;
    const [asked, setAsked] = useState(0);
    const watchReady = session.ready && view === 'camera', watchBusy = working || shooting;
    useEffect(() => {
        if (!RetroExport.hasWatchApp || !loaded) return;
        RetroExport.tellWatch({ ready: watchReady || recording, mode, recording, seconds: session.recordingSince ? Math.max(0, (Date.now() - session.recordingSince) / 1000) : 0, busy: watchBusy, timer: settings.timer, countdown,
            camera: camera.name, accent: skin.accent, front: settings.position === 'front', pieces: mode === 'video' ? session.film.length : lab.shots.length, duo: pairOn }).catch(e => console.warn('watch', e));
    }, [asked, loaded, watchReady, recording, mode, session.recordingSince, watchBusy, settings.timer, countdown, camera, skin.accent, settings.position, session.film.length, lab.shots.length, pairOn]);
    const listening = settings.remote && settings.welcomed && view === 'camera' && !drawer && session.foreground;
    useEffect(() => { RetroExport.listenShutter(listening).catch(e => console.warn('remote', e)); }, [listening]);
    useEffect(() => { const sub = RetroExport.onShutter(e => pressRef.current(e.key)); return () => sub.remove(); }, []);
    const placeFinder = usePlace(settings.place, update, session.foreground && loaded);
    // The city may be found only after the shutter was pressed: the last clips get it too.
    useEffect(() => {
        if (settings.place.mode !== 'gps' || !where.place || recording || working) return;
        const late = session.film.filter(c => c.kind !== 'image' && c.place === undefined && Date.now() - c.createdAt < 10 * 60_000);
        void (async () => { for (const c of late) await session.restyle(c.id, where); })();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [where, recording, working]);
    useEffect(() => { if (both) session.onCameraReady(false); }, [both, ratio, session.onCameraReady]);
    /** Looks at what the camera sees and names cameras for it. A short clip is enough while the video mode is on. */
    const advise = async () => {
        setAdvising(true);
        setView('camera');
        try {
            for (let i = 0; i < 40 && !readyRef.current; i++) await wait(150);
            await wait(500);
            let uri: string;
            if (settingsRef.current.mode === 'photo') uri = (await RetroExport.importMedia((await source.current!.takePhoto({ enableShutterSound: false, flash: 'off' })).path, 'photo')).uri;
            else {
                await liveDriver.current!.startRecording();
                await wait(900);
                const clip = await liveDriver.current!.stopRecording();
                uri = (await RetroExport.frames(clip.uri, [clip.durationMs / 2]))[0].uri;
                await RetroExport.deleteSource(clip.uri).catch(() => undefined);
            }
            try { setAdvice(sceneKind(await RetroExport.sceneOf(uri))); } finally { await RetroExport.deleteSource(uri).catch(() => undefined); }
            setView('shelf');
        } finally { setAdvising(false); }
    };
    useEffect(() => { if (drawer === 'clip') RetroExport.freeSpace().then(setFree).catch(() => setFree(0)); }, [drawer]);
    const pickRef = useRef<(id: string) => void>(() => undefined);
    const stripPick = useCallback((id: string) => pickRef.current(id), []), openShelf = useCallback(() => setView('shelf'), []);
    const lastFilm = useRef('film-8');
    if (camera.id !== 'clean') lastFilm.current = camera.id;
    const running = shooting && (drive === 'session' || drive === 'burst' || drive === 'lapse') && mode === 'photo';
    const steadyPossible = !!device?.formats.some(f => f.videoStabilizationModes.some(m => m === 'cinematic' || m === 'standard'));
    const fastPossible = !!device?.formats.some(f => f.maxFps >= 60 && Math.max(f.videoWidth, f.videoHeight) >= (settings.quality === '4k' ? 3840 : 1920));
    const pickCamera = (id: string) => {
        if (id !== camera.id) feel('load', 'medium');
        // A camera already in the list keeps its place, so the row does not jump about under the finger.
        const recent = id === 'clean' || stored.recent.includes(id) ? stored.recent : [id, ...stored.recent].slice(0, 8);
        change({ cameraId: id, recent });
        setView('camera');
    };
    const like = (id: string) => update({ favorites: stored.favorites.includes(id) ? stored.favorites.filter(x => x !== id) : [...stored.favorites, id] });
    const likeRef = useRef(like);
    likeRef.current = like;
    const stripLike = useCallback((id: string) => { if (id === 'clean') return; feel('dial', 'medium'); say(storedRef.current.favorites.includes(id) ? 'Убрано из избранного' : 'Добавлено в избранное'); likeRef.current(id); }, [say]);
    // The whole screen is for the picture until a video is stopped.
    const filmed = useRef(false);
    useEffect(() => { if (filmed.current && !recording) setBare(false); filmed.current = recording; }, [recording]);
    pickRef.current = pickCamera;
    const box = useMemo(() => {
        if (!area.w || !area.h) return { width: 0, height: 0 };
        const width = Math.min(area.w, area.h * ratio);
        // Whole even pixels: the picture is never stretched by half a pixel, and codecs of the preview like it too.
        const even = (v: number) => Math.floor(PixelRatio.getPixelSizeForLayoutSize(v) / 2) * 2 / PixelRatio.get();
        return { width: even(width), height: even(width / ratio) };
    }, [area, ratio]);
    const stamp = stampLines(camera.stamp, camera.year, stampChoice(settings, camera, where.place, where.coords), now);
    const places = duoPlaces(duo.layout, duo.corner, 1, 1 / ratio).map(b => ({ x: b.x, y: b.y * ratio, w: b.w, h: b.h * ratio, r: b.r }));
    const little = duo.layout === 'pip' || duo.layout === 'round', [, spotV] = duoSpot(duo.corner);
    const swapPair = () => { feel('dial'); const now = settingsRef.current.duo; update({ duo: { ...now, swapped: !now.swapped } }); };
    const active = session.foreground && view === 'camera' && settings.welcomed && !working || recording || ['starting', 'finalizing'].includes(session.state);
    const last = lab.shots.find(x => !isHidden(x, now)), lastClip = session.chunks.reduce<typeof session.chunks[number] | undefined>((a, c) => !a || c.createdAt >= a.createdAt ? c : a, undefined);
    const neutralZoom = device?.neutralZoom ?? 1, wide = !!settings.adjust.hdr;

    if (!loaded) return <View style={{ flex: 1, backgroundColor: '#0B0D12' }}/>;
    if (!settings.welcomed) return <Welcome onStart={() => { void start().catch(problem); }} onLanguage={language => update({ language })}/>;
    const filmMs = session.totalDurationMs, pieces = session.film.length;
    const press = () => { if (running) { cancel.current = true; return; } void (mode === 'photo' ? shoot() : roll()); };
    const aspects = mode === 'photo' ? ['3:4', '1:1', '9:16'] as const : ['9:16', '3:4', '1:1', '16:9'] as const;
    const nextAspect = () => { const next = aspects[(aspects.indexOf((mode === 'photo' ? settings.photoAspect : aspect) as never) + 1) % aspects.length]; change(mode === 'photo' ? { photoAspect: next } : { videoAspect: next }); };
    const focus = (x: number, y: number) => {
        if (!RetroExport.canFocusAt || !device) { source.current?.focus({ x, y }).catch(() => undefined); return; }
        const long = Math.max(format.width, format.height, 4), short = Math.min(format.width, format.height) || 3, quarters = heldQuarters(held.current, false), own = quarters % 2 ? long / short : short / long;
        const w = own > ratio ? ratio / own : 1, h = own > ratio ? 1 : own / ratio, spot = sensorPoint(x / box.width, y / box.height, { x: (1 - w) / 2, y: (1 - h) / 2, w, h }, quarters, device.position === 'front');
        RetroExport.focusAt(device.id, spot.x, spot.y, settings.manual.on && !!limits.sensor).catch(() => undefined);
    };
    const top = !bare && <View style={[s.top, { width: room }]}>
                <Round icon="settings-outline" label="Настройки" size={40} disabled={locked} onPress={() => setView('settings')}/>
                <View style={{ flex: 1, alignItems: 'center' }}>{recording ? <RecordTime since={session.recordingSince} limitMs={(seconds ?? 0) * 1000}/>
                    : <Pressable accessibilityRole="button" accessibilityLabel="Полка камер" disabled={locked} onPress={() => setView('shelf')}><Glass radius={20} style={s.name}><T face="title" size={19} numberOfLines={1} style={{ flexShrink: 1 }}>{nameOf(camera)}</T>{camera.id !== 'clean' && camera.year !== 'сейчас' && <T face="label" size={15} color={table.soft}>{camera.year}</T>}<Ionicons name="chevron-down" size={15} color={table.soft}/></Glass></Pressable>}</View>
                <Glass radius={20} style={s.count}><View accessible accessibilityLabel={mode === 'photo' ? `Снято кадров ${lab.shots.length}` : `Снято ${clock(filmMs)}`}>{mode === 'photo' ? <T face="label" size={16}>{lab.shots.length}</T> : <FilmTime since={session.recordingSince} baseMs={filmMs}/>}</View></Glass>
                <Round icon="expand-outline" label="Убрать лишнее с экрана" size={40} disabled={locked} onPress={() => { setBare(true); say('Только камера. Значок справа вверху вернёт кнопки'); }}/>
            </View>;
    return <View style={{ flex: 1, backgroundColor: table.ground }}>
        <StatusBar translucent backgroundColor="transparent" barStyle="light-content"/>
        <Aurora colors={[skin.leather[0], skin.accent]}/>
        <View style={{ flex: 1, paddingTop: insets.top + 2, flexDirection: side ? 'row' : 'column' }}>
            {/* The viewfinder never changes its parent, so turning an iPad does not restart the camera. */}
            <View style={{ flex: 1 }}>{!side && top}
            <View style={[s.finder, bare && { marginHorizontal: 0, marginVertical: 0 }]} onLayout={e => setArea({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
                <View style={[box, { overflow: 'hidden', borderRadius: bare ? 0 : 18, backgroundColor: '#000' }]}>
                    {permission.camera && both && DuoView && box.width > 0 && <DuoView key={`${restart}:${ratio}`} style={StyleSheet.absoluteFill} layout={duo.layout} corner={duo.corner} swapped={duo.swapped} ratio={ratio} active={active} onReady={() => session.onCameraReady(true)}
                        onProblem={e => { session.onCameraReady(false); if (e.nativeEvent.kind === 'one') { update({ duo: { ...settingsRef.current.duo, alone: true } }); say('Две камеры сразу этот телефон не открывает. Снимем по очереди.'); } else session.onCameraError(new Error(e.nativeEvent.message)); }}/>}
                    {permission.camera && !both && device && box.width > 0 && <RetroCameraPreview key={restart} look={look} ratio={ratio} device={device} cameraRef={cameraRef} isActive={active} mode={live ? 'video' : mode} audio={audio} quality={live ? '1080' : settings.quality} steady={settings.steady} fast={settings.fps60 && mode === 'video'}
                        zoom={Math.min(zoom, device.maxZoom)} torch={(mode === 'video' || live) && flash === 'on'} onLost={reopen} onHeld={h => { held.current = h; }} onReady={session.onCameraReady} onError={session.onCameraError} onFormat={(width, height) => setFormat(f => f.width === width && f.height === height ? f : { width, height })}/>}
                    <FinderGlass prompt={prompt || (task && mode === 'photo' ? taskOf(today) : '') || (story && mode === 'video' && !recording ? story.story.shots[story.step].text : '')} camera={camera} stamp={stamp} tapeMs={mode === 'video' ? session.chunks.reduce((t, c) => t + (c.kind ? 0 : c.durationMs), 0) : 0} since={mode === 'video' ? session.recordingSince : 0} grid={settings.grid} ghost={firstExposure || pose} ghostOpacity={.42} countdown={countdown} zoom={zoom} minZoom={device?.minZoom ?? 1} maxZoom={farthest}
                        exposure={settings.exposure} recording={recording} onZoom={zoomTo} onExposure={exposure => { if (!recording) update({ exposure }); }}
                        onFocus={focus} onTwice={both ? swapPair : undefined} frame={byTurns && !recording && !shooting && (mode === 'photo' || RetroExport.can.pair()) ? places[duo.swapped ? 0 : 1] : null}/>
                    {blink > 0 && <Blink key={blink}/>}
                    {permission.camera && duo.on && little && !turnMs && !countdown && (both || !recording && !shooting) && <Movable size={box} box={places[1]} corner={duo.corner} onMove={corner => update({ duo: { ...settingsRef.current.duo, corner } })} onTap={swapPair}/>}
                    {permission.camera && !!device && !shooting && !both && <ZoomBar zoom={zoom} neutral={neutralZoom} min={device.minZoom} max={farthest} onZoom={zoomTo}/>}
                    {permission.camera && duo.on && !shooting && !turnMs && <DuoBar duo={duo} side={!both || (duo.layout === 'pip' || duo.layout === 'round') && duo.corner % 2 === 1 ? 'left' : 'right'} locked={locked} onChange={p => update({ duo: { ...settingsRef.current.duo, ...p } })}/>}
                </View>
                {!permission.camera && <View style={s.notice}><T size={17} style={{ textAlign: 'center' }}>Нет доступа к камере телефона</T><Pressable accessibilityRole="button" onPress={() => void Linking.openSettings()} style={s.noticeButton}><T face="label" size={17} color={table.onInk}>Открыть настройки</T></Pressable></View>}
                {session.errorMessage && <Pressable accessibilityRole="button" onPress={() => { setRestart(v => v + 1); void session.initialize(); }} style={s.error}><T size={15} color="#fff" style={{ textAlign: 'center' }}>{session.errorMessage}. Нажми, чтобы перезапустить камеру.</T></Pressable>}
                <View style={[s.hints, duo.on && little && spotV < .5 && { top: undefined, bottom: 14 }]} pointerEvents="none">
                    {!!notice && <Hint text={notice}/>}
                    {advising && <Hint text="Смотрю, что в кадре"/>}
                    {settings.place.mode === 'gps' && !where.place && !recording && <Hint text="Ищу город. Снимать уже можно, надпись добавится сама"/>}
                    {paused && <Hint text={`Пауза, снято ${clock(session.totalDurationMs)}. ${duo.on ? 'Нажми на маленькую картинку, чтобы поменять их местами' : 'Можно сменить камеру или повернуть её на себя'}`}/>}
                    {settings.cine.on && !recording && !paused && <Hint text="Киноэффект: фон размоется, когда будет готово"/>}
                    {both && !recording && !session.ready && <Hint text="Открываю обе камеры"/>}
                    {both && session.ready && camera.id !== 'clean' && !recording && !paused && <Hint text={`«${tr(nameOf(camera))}» ляжет на готовое ${mode === 'photo' ? 'фото' : 'видео'}`}/>}
                    {story && mode === 'video' && (recording ? <StoryLeft since={session.recordingSince} seconds={seconds ?? 0}/> : <Hint text={`${story.story.label}: кадр ${story.step + 1} из ${story.story.shots.length}, ${seconds} с`}/>)}
                    {double && mode === 'photo' && <Hint text={firstExposure ? 'Теперь второй кадр' : 'Первый кадр двойной экспозиции'}/>}
                    {paper === 'half' && !!halfId && mode === 'photo' && <Hint text="Теперь вторая половина"/>}
                    {live && shooting && !countdown && <Hint text="Живой кадр, держи ровно"/>}
                </View>
                {(recording || shooting) && <Awake/>}
                {bare && <View style={s.bareTop}>{recording ? <RecordTime since={session.recordingSince} limitMs={(seconds ?? 0) * 1000}/> : <View/>}
                    {!recording && <Round icon="contract-outline" label="Вернуть кнопки" size={42} onPress={() => setBare(false)}/>}</View>}
                {fresh && <Developing key={fresh.key} uri={fresh.uri} slow={paper === 'instant'} onOpen={() => { setOpenShot(fresh.id); setView('lab'); setFresh(null); }} onDone={() => setFresh(null)}/>}
                {!appUpdate.ready && !!appUpdate.apk && !locked && <Pressable accessibilityRole="button" accessibilityLabel="Скачать новую версию" onPress={() => { setView('about'); void appUpdate.download().catch(problem); }} style={s.update}><Ionicons name="download" size={17} color={table.onInk}/><T face="label" size={16} color={table.onInk}>{appUpdate.progress >= 0 ? `Скачиваем ${appUpdate.progress}%` : `Вышла версия ${appUpdate.apk.version}. Обновить`}</T></Pressable>}
                {appUpdate.ready && <Pressable accessibilityRole="button" accessibilityLabel="Обновить приложение" onPress={() => { void appUpdate.apply(); }} style={s.update}><Ionicons name="sparkles" size={17} color={table.onInk}/><T face="label" size={16} color={table.onInk}>Обновление готово. Перезапустить</T></Pressable>}
            </View></View>
            <View style={[{ width: room, alignSelf: 'center', paddingBottom: insets.bottom + 6 }, side && { alignSelf: 'stretch' as const, justifyContent: 'space-between' as const }, bare && (side ? s.bareSide : s.bareBottom)]}>{side && top}<View>
                {!bare && <>
                <Glass radius={24} style={{ marginHorizontal: 8, opacity: recording ? 0 : 1 }}><View style={s.tools} pointerEvents={recording ? 'none' : 'auto'}>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 4 }}>
                        <Tool icon={flash === 'off' ? 'flash-off-outline' : 'flash'} label={mode === 'video' ? 'Свет' : flash === 'auto' ? 'Авто' : 'Вспышка'} on={flash !== 'off'} accent={skin.accent} disabled={locked} onPress={() => setFlash(f => mode === 'video' ? f === 'on' ? 'off' : 'on' : f === 'off' ? 'on' : f === 'on' ? 'auto' : 'off')}/>
                        {isClean ? null : mode === 'photo' ? <><Tool icon="layers-outline" label={drives.find(d => d.id === drive)!.label.split(' ')[0].replace('Один', 'Режим')} on={drive !== 'single'} accent={skin.accent} disabled={locked} onPress={() => setDrawer('drive')}/></>
                            : <><Tool icon="stopwatch-outline" label={settings.clipLimit ? `${settings.clipLimit} с` : 'Запись'} on={settings.clipLimit > 0 || drawer === 'clip'} accent={skin.accent} disabled={locked} onPress={() => setDrawer('clip')}/>
                                <Tool icon="musical-notes-outline" label="Музыка" on={!!settings.tune.music} accent={skin.accent} disabled={locked} onPress={() => setDrawer('tune')}/>
                                <Tool icon="clipboard-outline" label="Сюжет" on={!!story} accent={skin.accent} disabled={locked} onPress={() => setDrawer('story')}/></>}
                        {isClean && mode === 'video' && <Tool icon="stopwatch-outline" label={settings.clipLimit ? `${settings.clipLimit} с` : 'Запись'} on={settings.clipLimit > 0 || drawer === 'clip'} accent={skin.accent} disabled={locked} onPress={() => setDrawer('clip')}/>}
                        {isClean && mode === 'video' && story && <Tool icon="clipboard-outline" label="Сюжет" on accent={skin.accent} disabled={locked} onPress={() => setDrawer('story')}/>}
                        {!isClean && mode === 'photo' && <Tool icon="square-outline" label="Рамка" on={settings.frame !== 'auto' && settings.frame !== 'none'} accent={skin.accent} disabled={locked} onPress={() => setDrawer('frame')}/>}
                        {!isClean && <Tool icon="film-outline" label="Киноэффект" on={settings.cine.on || settings.cine.bars} accent={skin.accent} disabled={locked} onPress={() => setDrawer('cine')}/>}
                        {!isClean && <Tool icon="location-outline" label="Надписи" on={settings.place.mode !== 'off' || settings.stampMode === 'on' || !!settings.eventText} accent={skin.accent} disabled={locked} onPress={() => setDrawer('words')}/>}
                        <Tool icon="people-outline" label="Две камеры" on={duo.on} accent={skin.accent} disabled={locked} onPress={() => setDrawer('duo')}/>
                        {mode === 'photo' && <Tool icon="timer-outline" label={settings.timer ? `${settings.timer} с` : 'Таймер'} on={settings.timer > 0} accent={skin.accent} disabled={locked} onPress={() => change({ timer: settings.timer === 0 ? 3 : settings.timer === 3 ? 10 : 0 })}/>}
                        {isClean && <Tool icon="grid-outline" label="Сетка" on={settings.grid} accent={skin.accent} disabled={locked} onPress={() => change({ grid: !settings.grid })}/>}
                        <Tool icon="sunny-outline" label="HDR" on={wide} accent={skin.accent} disabled={locked} onPress={() => { change({ adjust: { ...stored.adjust, hdr: wide ? 0 : .7 } }); say(wide ? 'HDR-свет выключен' : 'HDR-свет: видно и небо, и тени'); }}/>
                        <Tool icon="images-outline" label="Галерея" accent={skin.accent} disabled={locked || take} onPress={() => { setOpenShot(''); setFilm(null); setBringing(b => b + 1); setView(mode === 'photo' ? 'lab' : 'cut'); }}/>
                    </ScrollView>
                    {/* The row goes on: without a sign nobody would look for the rest. */}
                    <Ionicons name="chevron-forward" size={15} color={table.soft} style={{ marginHorizontal: -1 }}/>
                    <View style={s.divider}/>
                    <Tool icon="options-outline" label="Настроить" on={drawer === 'film'} accent={skin.accent} disabled={locked} onPress={() => setDrawer('film')}/>
                </View></Glass>
                <View style={{ marginTop: 8, height: 78, opacity: recording ? 0 : 1 }} pointerEvents={recording ? 'none' : 'auto'}><LookStrip value={camera.id} favorites={settings.favorites} accent={skin.accent} disabled={locked && !recording} onPick={stripPick} onAll={openShelf} recent={stored.recent} short={stored.shortRow} onShort={() => { say(stored.shortRow ? 'В ленте все камеры' : 'В ленте только избранные и недавние'); update({ shortRow: !stored.shortRow }); }} onLike={stripLike}/></View>
                </>}
                <View style={s.main}>
                    <View style={s.side}>{paused && duo.on ? <><Round icon="swap-vertical" label="Поменять камеры местами" size={54} disabled={working || shooting} onPress={swapPair}/><T face="label" size={13}>Поменять</T></> : paused ? <><Round icon="camera-reverse-outline" label="Повернуть камеру" size={54} disabled={locked} onPress={() => { void flip().catch(problem); }}/><T face="label" size={13}>{settings.position === 'back' ? 'На себя' : 'На вид'}</T></> : recording ? <><Round icon="camera" label="Фото во время записи" size={54} onPress={snap}/><T face="label" size={13}>{snapMarks.current.length ? `Фото · ${snapMarks.current.length}` : 'Фото'}</T></>
                        : <Pressable accessibilityRole="button" accessibilityLabel={mode === 'photo' ? 'Лаборатория' : 'Монтаж'} disabled={locked} onPress={() => { setOpenShot(''); setFilm(null); setView(mode === 'photo' ? 'lab' : 'cut'); }} style={[{ alignItems: 'center', gap: 4 }, locked && { opacity: .4 }]}>
                            {(mode === 'photo' ? last?.printUri : lastClip?.thumbnailUri) ? <Image source={{ uri: mode === 'photo' ? last!.printUri : lastClip!.thumbnailUri }} style={s.thumb}/>
                                : <Glass radius={16} style={[s.thumb, { alignItems: 'center', justifyContent: 'center' }]}><Ionicons name={mode === 'photo' ? 'images-outline' : 'film-outline'} size={24} color={table.ink}/></Glass>}
                            <T face="label" size={13}>{mode === 'photo' ? 'Лаборатория' : session.chunks.length ? `Монтаж · ${pieces}` : 'Монтаж'}</T></Pressable>}</View>
                    <Pressable accessibilityRole="button" accessibilityLabel={running ? 'Остановить съёмку' : mode === 'photo' ? 'Сделать фото' : recording ? 'Пауза' : paused ? 'Продолжить запись' : 'Начать запись'} accessibilityState={{ disabled: working || shooting && !running || !session.ready }}
                        disabled={working || !session.ready && !recording || shooting && !running} onPress={press} style={({ pressed }) => ({ opacity: session.ready || recording ? 1 : .5, transform: [{ scale: pressed ? .93 : 1 }] })}>
                        <Shutter mode={mode} recording={recording} since={session.recordingSince} limitMs={(seconds ?? 0) * 1000} accent={skin.accent}/></Pressable>
                    <View style={s.side}>{one && take && !turnMs ? <><Round icon="checkmark" label="Готово" size={54} on disabled={working || shooting} onPress={() => { void done().catch(problem); }}/><T face="label" size={13}>Готово</T></> : !recording && <><Round icon="camera-reverse-outline" label="Повернуть камеру" size={54} disabled={locked} onPress={() => { feel('dial'); change({ position: settings.position === 'back' ? 'front' : 'back' }); }}/><T face="label" size={13} style={{ opacity: locked ? .4 : 1 }}>{settings.position === 'back' ? 'Селфи' : 'Вид'}</T></>}</View>
                </View>
                {bare ? null : one && take ? <View style={s.modes}><View style={s.corner}>{paused && <Pressable accessibilityRole="button" accessibilityLabel="Сбросить видео" disabled={locked} hitSlop={6} onPress={drop}><Glass radius={17} style={s.pill}><Ionicons name="trash-outline" size={16} color={table.ink}/><T face="label" size={14}>Сбросить</T></Glass></Pressable>}</View>
                    {!both && !byTurns && !paused && <Pressable accessibilityRole="button" accessibilityLabel="Повернуть камеру" disabled={working || shooting} onPress={() => { void flip().catch(problem); }}><Glass radius={19} style={[s.pill, { height: 38, paddingHorizontal: 16 }]}><Ionicons name="camera-reverse-outline" size={19} color={table.ink}/><T face="label" size={15.5}>{settings.position === 'back' ? 'На себя' : 'На вид'}</T></Glass></Pressable>}<View style={s.corner}/></View>
                    : <View style={[s.modes, { opacity: recording ? 0 : 1 }]} pointerEvents={recording ? 'none' : 'auto'}>
                    <Pressable accessibilityRole="button" accessibilityLabel="Фильтр включён" accessibilityState={{ selected: camera.id !== 'clean' }} disabled={locked} hitSlop={6} onPress={() => pickCamera(camera.id === 'clean' ? lastFilm.current : 'clean')} style={s.corner}><Glass radius={17} style={s.pill}><Ionicons name={camera.id === 'clean' ? 'ellipse-outline' : 'color-filter'} size={16} color={camera.id === 'clean' ? table.ink : skin.accent}/><T face="label" size={14}>{camera.id === 'clean' ? 'Обычный' : 'Фильтр'}</T></Glass></Pressable>
                    <Glass radius={19} style={s.lever}>{(['photo', 'video'] as const).map(m => <Pressable key={m} accessibilityRole="button" accessibilityLabel={m === 'photo' ? 'Фото' : 'Видео'} accessibilityState={{ selected: mode === m }} disabled={locked}
                        onPress={() => { void setMode(m).catch(problem); }} style={[s.leverSide, mode === m && { backgroundColor: '#F5F6F8' }]}><T face="label" size={17} color={mode === m ? table.onInk : table.ink}>{m === 'photo' ? 'Фото' : 'Видео'}</T></Pressable>)}</Glass>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Формат кадра ${aspect}`} disabled={locked} hitSlop={6} onPress={() => { feel('dial'); nextAspect(); }} style={[s.corner, { alignItems: 'flex-end' }]}><Glass radius={17} style={[s.pill, { alignSelf: 'flex-end' }]}><Ionicons name="crop" size={15} color={table.ink}/><T face="label" size={14}>{aspect}</T></Glass></Pressable>
                </View>}</View>
            </View>
        </View>
        <Drawer visible={drawer === 'frame'} title="Рамка снимка" onClose={() => setDrawer('')}><FrameDrawer value={settings.frame} own={camera.paper} paper={paper} onPick={frame => { update({ frame }); setHalfId(''); }} caption={caption} setCaption={setCaption}/></Drawer>
        <Drawer visible={drawer === 'cine'} title="Киноэффект" onClose={() => setDrawer('')}><CineDrawer settings={stored} update={update} video={mode === 'video'} possible={RetroExport.can.depth()}/></Drawer>
        <Drawer visible={drawer === 'film'} title={nameOf(camera)} onClose={() => setDrawer('')}><FilmDrawer camera={camera} settings={stored} update={update} format={format} limits={limits}/></Drawer>
        <Drawer visible={drawer === 'clip'} title="Запись" onClose={() => setDrawer('')}><ClipDrawer settings={stored} update={update} qualities={qualities} steadyPossible={steadyPossible} fastPossible={fastPossible} free={free}/></Drawer>
        <Drawer visible={drawer === 'words'} title="Надписи" onClose={() => setDrawer('')}><WordsDrawer settings={stored} update={update} camera={camera} looking={placeFinder.looking} onFind={() => { placeFinder.find().catch(problem); }}/></Drawer>
        <Drawer visible={drawer === 'tune'} title="Снимать под музыку" onClose={() => setDrawer('')}><TuneDrawer settings={stored} update={update}/></Drawer>
        <Drawer visible={drawer === 'duo'} title="Две камеры" onClose={() => setDrawer('')}><DuoDrawer settings={stored} update={update} video={mode === 'video'}/></Drawer>
        <Drawer visible={drawer === 'story'} title="Снять по сюжету" onClose={() => setDrawer('')}><StoryDrawer current={story?.story ?? null} onPick={pickStory} onStop={() => { setStory(null); setDrawer(''); }}/></Drawer>
        <Drawer visible={drawer === 'drive'} title="Режим съёмки" onClose={() => setDrawer('')}><DriveDrawer settings={stored} update={update} scene={scene} setScene={setScene} today={today} onTask={() => { setTask(true); setDrawer(''); }} onPick={d => { void pickDrive(d).catch(problem); if (d !== 'session' && d !== 'booth') setDrawer(''); }} posed={!!pose} onPose={() => { void pickPose().catch(problem); }}/></Drawer>
        <Shelf advice={advice} advising={advising} onAdvice={RetroExport.can.scene() ? () => { void advise().catch(problem); } : undefined} visible={view === 'shelf'} selected={camera.id} tried={new Set(lab.shots.map(x => x.cameraId)).size} favorites={settings.favorites} recent={stored.recent} onFavorite={like} short={stored.shortRow} onShort={shortRow => update({ shortRow })} onClose={() => setView('camera')} onPick={pickCamera}/>
        <LabScreen bringing={bringing} visible={view === 'lab'} lab={lab} openId={openShot} film={stored} onClose={() => setView('camera')} current={camera.id}
            onCut={async items => { if (!await session.addItems(items)) throw new Error('Не удалось перенести кадры'); update({ mode: 'video' }); setView('cut'); }}/>
        <CutScreen ready={film} bringing={bringing} visible={view === 'cut'} session={session} settings={stored} progress={filmProgress} onClose={() => { setFilm(null); setView('camera'); }}
            onStill={async (uri, c) => { const at = Date.now(), film = cameraById(c.plain ? 'clean' : c.cameraId ?? camera.id); await lab.add({ ...recipe(uri, at), cameraId: film.id, strength: c.strength ?? 1, exposure: c.exposure ?? 0, adjust: c.adjust ?? {}, lens: c.lens ?? 'none', aspect: settings.videoAspect, paper: 'none', readyAt: undefined, stamp: null, jolt: undefined }, at, settings.autoSave); }}/>
        {view === 'camera' && session.state === 'exporting' && <Busy label="Собираю видео" value={filmProgress} onCancel={() => { void stopFilm(); }}/>}
        {view === 'camera' && session.state === 'exporting' && <Awake/>}
        {pairing && <Busy label="Соединяю обе съёмки"/>}
        <Page visible={view === 'settings'} title="Настройки" onClose={() => setView('camera')}><SettingsPage settings={stored} update={update} appUpdate={appUpdate} onAll={() => setView('shelf')} onAbout={() => setView('about')}/></Page>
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
    bareTop: { position: 'absolute', top: 6, left: 12, right: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    bareBottom: { position: 'absolute', left: 0, right: 0, bottom: 0 },
    bareSide: { position: 'absolute', right: 0, top: 0, bottom: 0, justifyContent: 'flex-end' },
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
