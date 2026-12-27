import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, ScrollView, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { AlphaType, Canvas, ColorType, Image as Picture, SkImage, Skia } from '@shopify/react-native-skia';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cameraById } from '../cameras';
import { editNegative, exposeNegative, throughFilm, writeWords } from '../engine/develop';
import { aspectRatio } from '../engine/effect';
import { autoTone, cropTo, curveAt, dragCrop, EditPlan, FLAT, frameOf, healFrom, HUES, mirrored, MOST_EYES, MOST_POINTS, MOST_SPOTS, MOST_WORDS, noEdit, Point, Tone, ToneKey, toNegative, toPrint, turned, Words } from '../engine/edit';
import { feel } from '../features/feel';
import { tr } from '../i18n';
import { Shot } from '../features/lab';
import { RetroExport } from '../../modules/retro-export';
import { Alert, Pressable, TextInput } from './speak';
import { Row, Sliding } from './Tuning';
import { useKeyboard } from './useKeyboard';
import { Busy, Button, Chip, IconName, Round, T, table, Tool, useRoom } from './kit';

type ToolId = 'crop' | 'light' | 'color' | 'curve' | 'hues' | 'points' | 'heal' | 'blur' | 'words' | 'eyes';
const tools: { id: ToolId; label: string; icon: IconName }[] = [
    { id: 'light', label: 'Свет', icon: 'sunny-outline' }, { id: 'color', label: 'Цвет', icon: 'color-palette-outline' }, { id: 'crop', label: 'Кадр', icon: 'crop-outline' }, { id: 'heal', label: 'Стереть', icon: 'bandage-outline' },
    { id: 'points', label: 'Точечно', icon: 'locate-outline' }, { id: 'curve', label: 'Кривая', icon: 'analytics-outline' }, { id: 'hues', label: 'Оттенки', icon: 'color-filter-outline' }, { id: 'blur', label: 'Размытие', icon: 'aperture-outline' }, { id: 'words', label: 'Текст', icon: 'text-outline' }, { id: 'eyes', label: 'Глаза', icon: 'eye-outline' },
];
const lightRows: [ToneKey, string][] = [['light', 'Яркость'], ['contrast', 'Контраст'], ['shadow', 'Тени'], ['high', 'Света'], ['black', 'Чёрный'], ['detail', 'Детали'], ['haze', 'Без дымки']];
const colorRows: [ToneKey, string][] = [['warm', 'Тепло'], ['tint', 'Розовый'], ['color', 'Цвет'], ['vivid', 'Сочность']];
const ratios: [string, number][] = [['Свободно', 0], ['3:4', 3 / 4], ['4:3', 4 / 3], ['1:1', 1], ['9:16', 9 / 16], ['16:9', 16 / 9]];
const hueInks = ['#F2564B', '#F2C230', '#4FBF5B', '#38C6D4', '#4C7DF0', '#C65BD6'], wordInks = ['#FFFFFF', '#111111', '#FFC65C', '#FF6B5E', '#7CC7FF', '#F2A0C8'];
const percent = (v: number) => `${v > .004 ? '+' : ''}${Math.round(v * 100)}`;
const clip = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
/** Light and colour of the last edited photo: one touch repeats them on the next one. */
let remembered: Pick<EditPlan, 'tone' | 'curve' | 'hues'> | null = null;
/** Small copy of a picture as plain numbers. */
function pixels(from: SkImage, most: number) {
    const k = Math.min(1, most / Math.max(from.width(), from.height())), w = Math.max(2, Math.round(from.width() * k)), h = Math.max(2, Math.round(from.height() * k)), made = Skia.Surface.MakeOffscreen(w, h);
    if (!made) return null;
    const c = made.getCanvas();
    c.scale(w / from.width(), h / from.height());
    c.drawImageOptions(from, 0, 0, 1, 2, Skia.Paint());
    made.flush();
    const live = made.makeImageSnapshot(), data = live.readPixels(0, 0, { width: w, height: h, alphaType: AlphaType.Premul, colorType: ColorType.RGBA_8888 });
    live.dispose(); made.dispose();
    return data ? { data, w, h } : null;
}
/** Full photo editor. Every step is a number in the plan; the negative stays as it was shot. */
export function EditorPage({ shot, busy, onClose, onDone }: { shot: Shot; busy: boolean; onClose: () => void; onDone: (plan: EditPlan) => void }) {
    const insets = useSafeAreaInsets(), room = useRoom(), keyboard = useKeyboard();
    const [base, setBase] = useState<{ large: SkImage; small: SkImage } | null>(null);
    const [plan, setPlan] = useState<EditPlan>(() => shot.edit ?? noEdit());
    const [past, setPast] = useState<EditPlan[]>([]), [next, setNext] = useState<EditPlan[]>([]);
    const [tool, setTool] = useState<ToolId>('light');
    const [ratio, setRatio] = useState(0);
    const [hue, setHue] = useState(0), [chosen, setChosen] = useState(0), [word, setWord] = useState(0), [brush, setBrush] = useState(.035);
    const [area, setArea] = useState({ w: 0, h: 0 });
    const [shown, setShown] = useState<SkImage | null>(null);
    const [compare, setCompare] = useState(false), [seeking, setSeeking] = useState(false);
    const [zoom, setZoom] = useState({ k: 1, x: 0, y: 0 });
    const live = useRef(plan), old = useRef<SkImage[]>([]), first = useRef(plan), timer = useRef<ReturnType<typeof setTimeout>>(), sharp = useRef<ReturnType<typeof setTimeout>>(), alive = useRef(true);
    const W = base?.large.width() ?? 3, H = base?.large.height() ?? 4;
    useEffect(() => {
        alive.current = true;
        let made: SkImage[] = [];
        void (async () => {
            const take = (longSide: number) => exposeNegative(shot.negativeUri, { aspect: shot.aspect, edit: noEdit(), longSide, maskUri: shot.maskUri, backdrop: shot.backdrop, secondUri: shot.secondUri });
            const large = await take(1500), small = await take(720);
            made = [large, small];
            if (!alive.current) { made.forEach(i => i.dispose()); return; }
            if (!shot.edit) {
                // The frame begins where the camera cut it; the rest of the negative can be brought back.
                let r = aspectRatio(shot.aspect);
                if (large.width() > large.height() && r < 1) r = 1 / r;
                const start = noEdit(cropTo([0, 0, 1, 1], large.width(), large.height(), r));
                first.current = start; live.current = start; setPlan(start);
            }
            setBase({ large, small });
        })().catch(e => { console.warn('editor', e); Alert.alert('Не получилось', e instanceof Error ? e.message : String(e)); onClose(); });
        return () => { alive.current = false; clearTimeout(timer.current); clearTimeout(sharp.current); setTimeout(() => { made.forEach(i => i.dispose()); old.current.forEach(i => i.dispose()); old.current = []; }, 400); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [shot.id]);
    const mode = useRef({ tool, compare });
    mode.current = { tool, compare };
    /** One picture at a time: while a finger moves, a smaller one, and a sharp one when it rests. */
    const draw = useCallback((quick: boolean) => {
        if (!base) return;
        clearTimeout(sharp.current);
        if (quick && timer.current) return;
        clearTimeout(timer.current);
        const paint = async (image: SkImage) => {
            const { tool: now, compare: bare } = mode.current, p = bare ? first.current : live.current, whole = now === 'crop' && !bare;
            const cut = editNegative(image, whole ? { ...p, crop: [0, 0, 1, 1] } : p), film = throughFilm(cut, { camera: cameraById(shot.cameraId), strength: shot.strength, exposure: shot.exposure, adjust: shot.adjust, lens: shot.lens, jolt: shot.jolt, seed: shot.seed });
            cut.dispose();
            const ready = whole ? film : await writeWords(film, p.words);
            if (!alive.current) { ready.dispose(); return; }
            old.current.push(ready);
            setShown(ready);
            // The canvas may still show the previous picture for a moment.
            while (old.current.length > 3) old.current.shift()!.dispose();
        };
        const go = (image: SkImage) => paint(image).catch(e => console.warn('editor', e));
        timer.current = setTimeout(() => { timer.current = undefined; void go(quick ? base.small : base.large); }, quick ? 12 : 0);
        if (quick) sharp.current = setTimeout(() => { void go(base.large); }, 260);
    }, [base, shot]);
    useEffect(() => { draw(false); }, [draw, plan, compare, tool === 'crop']); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => { setZoom({ k: 1, x: 0, y: 0 }); }, [tool === 'crop']); // eslint-disable-line react-hooks/exhaustive-deps
    /** Shows a change without writing it into the history. */
    const try_ = useCallback((patch: Partial<EditPlan>) => { live.current = { ...live.current, ...patch }; draw(true); }, [draw]);
    const commit = useCallback((to: EditPlan) => { setPast(p => [...p.slice(-39), plan]); setNext([]); live.current = to; setPlan(to); }, [plan]);
    const set = (patch: Partial<EditPlan>) => commit({ ...plan, ...patch });
    const back = () => { const to = past[past.length - 1]; if (!to) return; setPast(past.slice(0, -1)); setNext([plan, ...next]); live.current = to; setPlan(to); };
    const again = () => { const to = next[0]; if (!to) return; setNext(next.slice(1)); setPast([...past, plan]); live.current = to; setPlan(to); };
    const changed = JSON.stringify(plan) !== JSON.stringify(shot.edit ?? first.current);
    const leave = useCallback(() => { if (!changed) { onClose(); return; } Alert.alert('Выйти без сохранения?', 'Правки этого снимка пропадут.', [{ text: 'Остаться', style: 'cancel' }, { text: 'Выйти', style: 'destructive', onPress: onClose }]); }, [changed, onClose]);
    useEffect(() => { const sub = BackHandler.addEventListener('hardwareBackPress', () => { leave(); return true; }); return () => sub.remove(); }, [leave]);
    const done = () => { remembered = { tone: plan.tone, curve: plan.curve, hues: plan.hues }; onDone(plan); };

    const cropping = tool === 'crop' && !compare, turn = frameOf(plan, W, H), own = cropping ? turn.W / turn.H : turn.W * plan.crop[2] / (turn.H * plan.crop[3]);
    const width = Math.max(1, Math.min(area.w - 24, (area.h - 16) * own)), height = width / own;
    const screen = (x: number, y: number) => { const [u, v] = toPrint(plan, W, H, x, y); return { left: u * width, top: v * height }; };
    /** Radius on the negative -> pixels of the screen. */
    const far = (r: number) => r * Math.min(W, H) * turn.zoom / (cropping ? turn.W : turn.W * plan.crop[2]) * width;
    const grip = useRef<{ kind: 'corner' | 'point' | 'word' | 'blur' | ''; at: number; from: EditPlan; x: number; y: number }>({ kind: '', at: 0, from: plan, x: 0, y: 0 });
    const touch = useRef<(e: { x: number; y: number; dx: number; dy: number }, stage: 'start' | 'move' | 'end' | 'tap') => void>(() => undefined);
    touch.current = (e, stage) => {
        const u = e.x / width, v = e.y / height, [nx, ny] = toNegative(plan, W, H, u, v), g = grip.current, near = (x: number, y: number) => { const p = screen(x, y); return Math.hypot(p.left - e.x, p.top - e.y); };
        if (stage === 'tap') {
            if (nx < 0 || ny < 0 || nx > 1 || ny > 1) return;
            if (tool === 'heal') {
                if (plan.spots.length >= MOST_SPOTS) { Alert.alert('Достаточно', `Убрать можно до ${MOST_SPOTS} мест. Отмени лишние стрелкой назад.`); return; }
                const map = base && pixels(base.large, 420), r = brush / turn.zoom / zoom.k;
                if (map) { feel('dial'); set({ spots: [...plan.spots, { x: nx, y: ny, r, ...healFrom(map, nx, ny, r) }] }); }
            } else if (tool === 'eyes') {
                const hit = plan.eyes.findIndex(p => near(p.x, p.y) < 22);
                feel('dial');
                if (hit >= 0) set({ eyes: plan.eyes.filter((_, i) => i !== hit) });
                else if (plan.eyes.length < MOST_EYES) set({ eyes: [...plan.eyes, { x: nx, y: ny, r: plan.eyes[0]?.r ?? clip(.018 / turn.zoom / zoom.k, .002, .1) }] });
            } else if (tool === 'points') {
                const hit = plan.points.findIndex(p => near(p.x, p.y) < 30);
                if (hit >= 0) setChosen(hit); else if (plan.points.length < MOST_POINTS) { feel('dial'); setChosen(plan.points.length); set({ points: [...plan.points, { x: nx, y: ny, r: .3, light: .25, contrast: 0, color: 0, warm: 0 }] }); }
            } else if (tool === 'blur') { feel('dial'); set({ blur: { x: nx, y: ny, r: plan.blur?.r ?? .32, amount: plan.blur?.amount ?? .7 } }); }
            else if (tool === 'words') { const hit = plan.words.findIndex(t => Math.abs(t.y * height - e.y) < Math.max(26, t.size * width * .7)); if (hit >= 0) setWord(hit); }
            return;
        }
        if (stage === 'start') {
            let kind: typeof g.kind = '', at = 0;
            if (cropping) { const c = plan.crop, corners = [[c[0], c[1]], [c[0] + c[2], c[1]], [c[0] + c[2], c[1] + c[3]], [c[0], c[1] + c[3]]].map(([x, y]) => Math.hypot(x * width - e.x, y * height - e.y)), best = corners.indexOf(Math.min(...corners)); kind = 'corner'; at = corners[best] < 44 ? best : -1; }
            else if (tool === 'points' && plan.points.length) { at = plan.points.reduce((b, p, i) => near(p.x, p.y) < near(plan.points[b].x, plan.points[b].y) ? i : b, 0); if (near(plan.points[at].x, plan.points[at].y) < 44) { kind = 'point'; setChosen(at); } }
            else if (tool === 'blur' && plan.blur) kind = 'blur';
            else if (tool === 'words' && plan.words[word]) { kind = 'word'; at = word; }
            grip.current = { kind, at, from: plan, x: nx, y: ny };
            return;
        }
        if (!g.kind) return;
        let to = g.from;
        if (g.kind === 'corner') to = { ...g.from, crop: dragCrop(g.from.crop, g.at, e.dx / width, e.dy / height, turn.W, turn.H, ratio) };
        else if (g.kind === 'point') { const p = g.from.points[g.at]; to = { ...g.from, points: g.from.points.map((q, i) => i === g.at ? { ...q, x: clip(p.x + nx - g.x), y: clip(p.y + ny - g.y) } : q) }; }
        else if (g.kind === 'blur') to = { ...g.from, blur: { ...g.from.blur!, x: clip(g.from.blur!.x + nx - g.x), y: clip(g.from.blur!.y + ny - g.y) } };
        else to = { ...g.from, words: g.from.words.map((t, i) => i === g.at ? { ...t, x: clip(t.x + e.dx / width, .02, .98), y: clip(t.y + e.dy / height, .02, .98) } : t) };
        live.current = to;
        if (stage === 'end') { setPast(p => [...p.slice(-39), g.from]); setNext([]); grip.current = { ...g, kind: '' }; draw(false); }
        else if (g.kind !== 'corner') draw(true);
        setPlan(to);
    };
    const pinchFrom = useRef(zoom);
    const { inner, outer } = useMemo(() => ({
        inner: Gesture.Exclusive(
            Gesture.Pan().runOnJS(true).maxPointers(1).minDistance(6).onStart(e => touch.current({ x: e.x - e.translationX, y: e.y - e.translationY, dx: 0, dy: 0 }, 'start')).onUpdate(e => touch.current({ x: e.x, y: e.y, dx: e.translationX, dy: e.translationY }, 'move')).onEnd(e => touch.current({ x: e.x, y: e.y, dx: e.translationX, dy: e.translationY }, 'end')),
            Gesture.Tap().runOnJS(true).maxDuration(400).onEnd((e, ok) => { if (ok) touch.current({ x: e.x, y: e.y, dx: 0, dy: 0 }, 'tap'); })),
        outer: Gesture.Simultaneous(
            Gesture.Pinch().runOnJS(true).onStart(() => { setZoom(z => { pinchFrom.current = z; return z; }); }).onUpdate(e => setZoom(z => ({ ...z, k: clip(pinchFrom.current.k * e.scale, 1, 6), ...pinchFrom.current.k * e.scale <= 1.02 ? { x: 0, y: 0 } : {} }))),
            Gesture.Pan().runOnJS(true).minPointers(2).onUpdate(e => setZoom(z => ({ ...z, x: pinchFrom.current.x + e.translationX, y: pinchFrom.current.y + e.translationY })))),
    }), []);
    const reach = { x: width * (zoom.k - 1) / 2, y: height * (zoom.k - 1) / 2 };
    const tone = (rows: [ToneKey, string][]) => rows.map(([key, label]) => <Row key={key} label={label} value={plan.tone[key] ?? 0} min={-1} max={1} show={percent} onSlide={v => try_({ tone: { ...plan.tone, [key]: v } })} onChange={v => { const to: Tone = { ...plan.tone, [key]: v }; if (Math.abs(v) < .03) delete to[key]; set({ tone: to }); }}/>);
    const point = plan.points[chosen], points = (patch: Partial<Point>) => plan.points.map((p, i) => i === chosen ? { ...p, ...patch } : p);
    const letters = plan.words[word], words = (patch: Partial<Words>) => plan.words.map((t, i) => i === word ? { ...t, ...patch } : t);
    const hues = (at: number, v: number) => plan.hues.map((h, i) => i === hue ? h.map((x, j) => j === at ? v : x) : h);
    /** All pupils change together and keep their proportions. */
    const grown = (v: number) => plan.eyes.map(e => ({ ...e, r: clip(e.r * v / plan.eyes[0].r, .001, .1) }));
    const seek = async () => {
        if (seeking) return;
        setSeeking(true);
        try {
            const found = await RetroExport.eyesOf(shot.negativeUri);
            if (!alive.current) return;
            if (found.eyes.length) { feel('dial'); set({ eyes: found.eyes.slice(0, MOST_EYES) }); } else Alert.alert('Глаза не нашлись', 'Телефон видит лица, которые смотрят в камеру. Нажми на зрачки пальцем.');
        } catch (e) { Alert.alert('Не получилось', e instanceof Error ? e.message : String(e)); } finally { if (alive.current) setSeeking(false); }
    };
    const note = (text: string) => <T size={15} color={table.soft} style={{ lineHeight: 19, marginBottom: 6 }}>{text}</T>;
    const panel = () => {
        switch (tool) {
            case 'light': return <><Sliding><Chip icon="sparkles-outline" label="Авто" onPress={() => { const map = base && pixels(base.small, 96); if (map) set({ tone: { ...plan.tone, ...autoTone(map) } }); }}/>
                {remembered && <Chip icon="copy-outline" label="Как прошлый снимок" onPress={() => set({ ...remembered! })}/>}</Sliding>{tone(lightRows)}</>;
            case 'color': return <>{tone(colorRows)}</>;
            case 'crop': return <><Sliding>{ratios.map(([label, r]) => <Chip key={label} label={label} on={Math.abs(ratio - r) < .001} onPress={() => { setRatio(r); set({ crop: cropTo(plan.crop, turn.W, turn.H, r) }); }}/>)}</Sliding>
                <View style={{ height: 8 }}/><Sliding><Chip icon="refresh-outline" label="Повернуть" onPress={() => { set(turned(plan)); setRatio(r => r ? 1 / r : 0); }}/><Chip icon="swap-horizontal-outline" label="Отразить" onPress={() => set(mirrored(plan))}/>
                <Chip label="Весь негатив" onPress={() => { setRatio(0); set({ crop: [0, 0, 1, 1] }); }}/></Sliding>
                <Row label="Наклон" value={plan.tilt} min={-1} max={1} show={v => `${Math.round(v * 20)}°`} onSlide={v => try_({ tilt: v })} onChange={v => set({ tilt: Math.abs(v) < .02 ? 0 : v })}/></>;
            case 'curve': return <CurveBox key={past.length + next.length * 100} value={plan.curve} onSlide={curve => try_({ curve })} onChange={curve => set({ curve })}/>;
            case 'hues': return <><View style={s.inks}>{HUES.map((name, i) => <Pressable key={name} accessibilityRole="button" accessibilityLabel={name} accessibilityState={{ selected: hue === i }} onPress={() => setHue(i)} style={[s.ink, { backgroundColor: hueInks[i], borderColor: hue === i ? '#fff' : 'transparent' }]}/>)}</View>
                {['Оттенок', 'Цвет', 'Яркость'].map((label, i) => <Row key={label + hue} label={label} value={plan.hues[hue][i]} min={-1} max={1} show={percent} onSlide={v => try_({ hues: hues(i, v) })} onChange={v => set({ hues: hues(i, Math.abs(v) < .03 ? 0 : v) })}/>)}</>;
            case 'points': return point ? <><Sliding>{plan.points.map((_, i) => <Chip key={i} label={`Точка ${i + 1}`} on={i === chosen} onPress={() => setChosen(i)}/>)}<Chip icon="trash-outline" label="Убрать точку" onPress={() => { set({ points: plan.points.filter((_, i) => i !== chosen) }); setChosen(0); }}/></Sliding>
                {([['light', 'Яркость'], ['contrast', 'Контраст'], ['color', 'Цвет'], ['warm', 'Тепло']] as const).map(([key, label]) => <Row key={key + chosen} label={label} value={point[key]} min={-1} max={1} show={percent} onSlide={v => try_({ points: points({ [key]: v }) })} onChange={v => set({ points: points({ [key]: v }) })}/>)}
                <Row key={`r${chosen}`} label="Размер" value={point.r} min={.06} max={1} show={v => `${Math.round(v * 100)}%`} onSlide={v => try_({ points: points({ r: v }) })} onChange={v => set({ points: points({ r: v }) })}/></> : note('Нажми на лицо, небо или цветок: поменяется только это место. Точек может быть шесть.');
            case 'heal': return <>{note('Нажми на пятно, провод или прохожего вдали. Двумя пальцами снимок увеличивается.')}<Row label="Размер" value={brush} min={.01} max={.14} show={v => `${Math.round(v * 100)}%`} onChange={setBrush}/>
                {plan.spots.length > 0 && <Button tone="line" icon="refresh" label="Вернуть всё убранное" onPress={() => set({ spots: [] })}/>}</>;
            case 'eyes': return <>{note('Как от вспышки старой мыльницы. Нажми на зрачок: он загорится, второе нажатие погасит. Двумя пальцами снимок увеличивается.')}
                <Sliding><Chip icon="eye-outline" label={seeking ? 'Ищем лица' : 'Найти глаза'} onPress={() => { void seek(); }}/>{plan.eyes.length > 0 && <Chip icon="close" label="Убрать красные глаза" onPress={() => set({ eyes: [] })}/>}</Sliding>
                {plan.eyes.length > 0 && <Row label="Размер" value={plan.eyes[0].r} min={.002} max={.05} show={v => `${Math.round(v * 1000) / 10}%`} onSlide={v => try_({ eyes: grown(v) })} onChange={v => set({ eyes: grown(v) })}/>}</>;
            case 'blur': return plan.blur ? <><Row label="Размытие" value={plan.blur.amount} min={.05} max={1} show={v => `${Math.round(v * 100)}%`} onSlide={v => try_({ blur: { ...plan.blur!, amount: v } })} onChange={v => set({ blur: { ...plan.blur!, amount: v } })}/>
                <Row label="Резкий круг" value={plan.blur.r} min={.08} max={.9} show={v => `${Math.round(v * 100)}%`} onSlide={v => try_({ blur: { ...plan.blur!, r: v } })} onChange={v => set({ blur: { ...plan.blur!, r: v } })}/><Button tone="line" icon="close" label="Без размытия" onPress={() => set({ blur: null })}/></> : note('Нажми на то, что должно остаться резким. Всё вокруг мягко размоется.');
            case 'words': return <><Sliding>{plan.words.map((t, i) => <Chip key={i} label={`Надпись ${i + 1}`} on={i === word} onPress={() => setWord(i)}/>)}{plan.words.length < MOST_WORDS && <Chip icon="add" label="Новая надпись" onPress={() => { setWord(plan.words.length); set({ words: [...plan.words, { text: tr('Лето'), x: .5, y: .82, size: .12, face: 'hand', color: '#FFFFFF' }] }); }}/>}
                {letters && <Chip icon="trash-outline" label="Убрать надпись" onPress={() => { set({ words: plan.words.filter((_, i) => i !== word) }); setWord(0); }}/>}</Sliding>
                {letters && <><TextInput key={`w${word}`} accessibilityLabel="Слова на снимке" defaultValue={letters.text} onChangeText={text => try_({ words: words({ text: text || ' ' }) })} onEndEditing={e => { const text = e.nativeEvent.text.trim(); set({ words: text ? words({ text }) : plan.words.filter((_, i) => i !== word) }); }} maxLength={60} style={s.input}/>
                    <Sliding>{([['hand', 'От руки'], ['title', 'Плакат'], ['pixel', 'Кассета'], ['segment', '12:30']] as const).map(([face, label]) => <Chip key={face} label={label} on={letters.face === face} onPress={() => set({ words: words({ face }) })}/>)}</Sliding>
                    <View style={[s.inks, { marginTop: 10 }]}>{wordInks.map(color => <Pressable key={color} accessibilityRole="button" accessibilityLabel={`Цвет ${color}`} onPress={() => set({ words: words({ color }) })} style={[s.ink, { backgroundColor: color, borderColor: letters.color === color ? table.red : '#FFFFFF55' }]}/>)}</View>
                    <Row key={`s${word}`} label="Размер" value={letters.size} min={.03} max={.28} show={v => `${Math.round(v * 100)}%`} onSlide={v => try_({ words: words({ size: v }) })} onChange={v => set({ words: words({ size: v }) })}/></>}
                {!letters && note('Дата, имя или пара слов от руки. Надпись двигается пальцем прямо на снимке.')}</>;
        }
    };
    return <View style={[StyleSheet.absoluteFill, { backgroundColor: '#0B0D12', paddingBottom: keyboard }]}>
        <View style={[s.top, { paddingTop: insets.top + 4, width: room }]}>
            <Round icon="close" label="Закрыть редактор" size={42} onPress={leave}/>
            <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'center', gap: 10 }}>
                <Round icon="arrow-undo-outline" label="Отменить правку" size={42} disabled={!past.length} onPress={back}/><Round icon="arrow-redo-outline" label="Вернуть правку" size={42} disabled={!next.length} onPress={again}/>
                <Pressable accessibilityRole="button" accessibilityLabel="Показать, как было" onPressIn={() => setCompare(true)} onPressOut={() => setCompare(false)} style={s.compare}><Ionicons name="contrast-outline" size={21} color={table.ink}/><T face="label" size={15}>Было</T></Pressable></View>
            <Pressable accessibilityRole="button" accessibilityLabel="Сохранить правки" disabled={busy || !base} onPress={done} style={[s.done, { opacity: base ? 1 : .4 }]}><T face="label" size={17} color={table.onInk}>Готово</T></Pressable>
        </View>
        <GestureDetector gesture={outer}><View collapsable={false} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }} onLayout={e => setArea({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
            {area.w > 0 && <GestureDetector gesture={inner}><View collapsable={false} accessibilityLabel="Снимок в редакторе" style={{ width, height, transform: [{ translateX: clip(zoom.x, -reach.x, reach.x) }, { translateY: clip(zoom.y, -reach.y, reach.y) }, { scale: zoom.k }] }}>
                {shown && <Canvas style={StyleSheet.absoluteFill}><Picture image={shown} x={0} y={0} width={width} height={height} fit="fill"/></Canvas>}
                {cropping && shown && <CropFrame crop={plan.crop} width={width} height={height}/>}
                {!compare && tool === 'points' && plan.points.map((p, i) => <View key={i} pointerEvents="none" style={[s.dot, screen(p.x, p.y), { backgroundColor: i === chosen ? table.red : '#0009', transform: [{ scale: 1 / zoom.k }] }]}><T face="label" size={13} color="#fff">{i + 1}</T></View>)}
                {!compare && (tool === 'blur' && plan.blur || tool === 'points' && point) && (() => { const c = tool === 'blur' ? plan.blur! : point!, r = far(c.r), at = screen(c.x, c.y); return <View pointerEvents="none" style={[s.ring, { left: at.left - r, top: at.top - r, width: r * 2, height: r * 2, borderRadius: r }]}/>; })()}
            </View></GestureDetector>}
            {!shown && <Busy label="Достаём негатив"/>}
        </View></GestureDetector>
        <View style={{ width: room, alignSelf: 'center', backgroundColor: '#151922', borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingBottom: insets.bottom + 4 }}>
            {/* iPhone: while words are typed the keyboard takes half of the screen, the picture needs the rest. */}
            <ScrollView style={{ height: keyboard ? 128 : 190 }} contentContainerStyle={{ paddingHorizontal: 18, paddingVertical: 12 }} keyboardShouldPersistTaps="handled">{panel()}</ScrollView>
            {/* Every tool in sight: a row that has to be pushed hides the last ones, and near the edge the system takes the swipe. */}
            {!keyboard && <View style={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 6, borderTopWidth: 1, borderTopColor: '#FFFFFF1C', paddingTop: 6 }}>{tools.map(t => <View key={t.id} style={{ width: '20%', alignItems: 'center' }}><Tool icon={t.icon} label={t.label} on={tool === t.id} accent="#FFC65C" onPress={() => setTool(t.id)}/></View>)}</View>}
        </View>
        {busy && <Busy label="Печатаем заново"/>}
    </View>;
}
function CropFrame({ crop, width, height }: { crop: EditPlan['crop']; width: number; height: number }) {
    const [x, y, w, h] = [crop[0] * width, crop[1] * height, crop[2] * width, crop[3] * height], shade = { position: 'absolute' as const, backgroundColor: '#05070BB0' };
    return <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <View style={[shade, { left: 0, right: 0, top: 0, height: y }]}/><View style={[shade, { left: 0, right: 0, top: y + h, bottom: 0 }]}/><View style={[shade, { left: 0, width: x, top: y, height: h }]}/><View style={[shade, { left: x + w, right: 0, top: y, height: h }]}/>
        <View style={{ position: 'absolute', left: x, top: y, width: w, height: h, borderWidth: 1.5, borderColor: '#fff' }}>
            {[1 / 3, 2 / 3].map(k => <React.Fragment key={k}><View style={{ position: 'absolute', left: `${k * 100}%`, top: 0, bottom: 0, width: 1, backgroundColor: '#FFFFFF55' }}/><View style={{ position: 'absolute', top: `${k * 100}%`, left: 0, right: 0, height: 1, backgroundColor: '#FFFFFF55' }}/></React.Fragment>)}</View>
        {[[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([a, b], i) => <View key={i} style={{ position: 'absolute', left: a - 11, top: b - 11, width: 22, height: 22, borderRadius: 11, backgroundColor: '#fff' }}/>)}
    </View>;
}
/** Tone curve: five handles, dragged up and down. */
function CurveBox({ value, onSlide, onChange }: { value: number[]; onSlide: (v: number[]) => void; onChange: (v: number[]) => void }) {
    const [now, setNow] = useState(value), [size, setSize] = useState({ w: 1, h: 1 }), held = useRef({ at: 0, from: value, now: value });
    const act = useRef({ size, now, onSlide, onChange });
    act.current = { size, now, onSlide, onChange };
    const pan = useMemo(() => Gesture.Pan().runOnJS(true).minDistance(0)
        .onStart(e => { const { size: z, now: v } = act.current; held.current = { at: Math.round(clip((e.x - e.translationX) / z.w) * 4), from: v, now: v }; })
        .onUpdate(e => { const h = held.current; h.now = h.from.map((v, i) => i === h.at ? clip(v - e.translationY / act.current.size.h) : v); setNow(h.now); act.current.onSlide(h.now); })
        .onEnd(() => act.current.onChange(held.current.now)), []);
    const path = useMemo(() => Array.from({ length: 33 }, (_, i) => ({ x: i / 32, y: curveAt(now, i / 32) })), [now]);
    return <View><GestureDetector gesture={pan}><View collapsable={false} accessibilityLabel="Кривая света" onLayout={e => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })} style={s.chart}>
        {[.25, .5, .75].map(k => <View key={k} style={{ position: 'absolute', left: `${k * 100}%`, top: 0, bottom: 0, width: 1, backgroundColor: '#FFFFFF1A' }}/>)}
        {path.slice(1).map((p, i) => { const q = path[i], dx = (p.x - q.x) * size.w, dy = (q.y - p.y) * size.h, l = Math.hypot(dx, dy); return <View key={i} style={{ position: 'absolute', left: (p.x + q.x) / 2 * size.w - l / 2, top: (1 - (p.y + q.y) / 2) * size.h - 1.25, width: l + .8, height: 2.5, backgroundColor: '#FFC65C', transform: [{ rotate: `${Math.atan2(dy, dx)}rad` }] }}/>; })}
        {now.map((v, i) => <View key={i} style={{ position: 'absolute', left: i / 4 * size.w - 10, top: (1 - v) * size.h - 10, width: 20, height: 20, borderRadius: 10, backgroundColor: '#fff', borderWidth: 3, borderColor: '#151922' }}/>)}
    </View></GestureDetector>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}><T size={14} color={table.soft}>Тени</T><Pressable accessibilityRole="button" accessibilityLabel="Выпрямить кривую" onPress={() => onChange([...FLAT])}><T face="label" size={15}>Выпрямить</T></Pressable><T size={14} color={table.soft}>Света</T></View></View>;
}
const s = StyleSheet.create({
    top: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingBottom: 6, alignSelf: 'center' },
    compare: { height: 42, borderRadius: 21, paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FFFFFF14', borderWidth: 1, borderColor: '#FFFFFF24' },
    done: { height: 42, borderRadius: 21, paddingHorizontal: 18, justifyContent: 'center', backgroundColor: table.ink },
    inks: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6, paddingHorizontal: 4 },
    ink: { width: 38, height: 38, borderRadius: 19, borderWidth: 3 },
    dot: { position: 'absolute', width: 26, height: 26, marginLeft: -13, marginTop: -13, borderRadius: 13, borderWidth: 2, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
    ring: { position: 'absolute', borderWidth: 1.5, borderColor: '#FFFFFFB0', borderStyle: 'dashed' },
    chart: { height: 142, marginHorizontal: 12, borderRadius: 4, borderWidth: 1, borderColor: '#FFFFFF26', backgroundColor: '#FFFFFF08' },
    input: { minHeight: 46, marginVertical: 10, borderWidth: 1, borderColor: '#FFFFFF33', borderRadius: 16, paddingHorizontal: 14, fontFamily: 'hand', fontSize: 21, color: table.ink, backgroundColor: table.card },
});
