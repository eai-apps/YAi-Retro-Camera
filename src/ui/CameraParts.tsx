import React, { useEffect, useMemo, useRef } from 'react';
import { FlatList, Image, StyleSheet, View } from 'react-native';
import { Pressable, TextInput } from './speak';
import Slider from '@react-native-community/slider';
import { Canvas, Path, Skia } from '@shopify/react-native-skia';
import { CameraProfile, cameras, nameOf } from '../cameras';
import { drives, Scene, scenes } from '../features/drive';
import { feel } from '../features/feel';
import { AppSettings, Drive, Quality } from '../features/settings';
import { art } from './art';
import { looks } from './looks';
import { DuoLayout } from '../../modules/retro-export';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { duoAt, duoSpot } from '../engine/duo';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Chip, Chips, clock, Field, Glass, IconName, T, table, useRoom } from './kit';
import { MusicPicker } from './Tuning';
import { taskOf } from '../features/extras';
import { useElapsed } from './ticking';

const ITEM = 84;
/** Every camera with its own body in one row under the picture; colour filters without a body stand at the end. The ordinary camera is always first. */
export const LookStrip = React.memo(function LookStrip({ value, favorites, recent, short, accent, disabled, onPick, onAll, onShort, onLike }: { value: string; favorites: string[]; recent: string[]; /** only the chosen and the recent ones */ short: boolean; accent: string; disabled: boolean; onPick: (id: string) => void; onAll: () => void; onShort: () => void; /** a long press keeps a camera */ onLike: (id: string) => void }) {
    const list = useRef<FlatList<CameraProfile>>(null), room = useRoom() - 62;
    const row = useMemo(() => {
        const first = cameras.filter(c => c.id === 'clean'), liked = cameras.filter(c => c.id !== 'clean' && favorites.includes(c.id));
        if (short) return [...first, ...liked, ...recent.filter(id => !favorites.includes(id)).map(id => cameras.find(c => c.id === id)!)];
        return [...first, ...liked, ...cameras.filter(c => c.id !== 'clean' && c.group !== 'Фильтры' && !favorites.includes(c.id)), ...cameras.filter(c => c.group === 'Фильтры' && !favorites.includes(c.id))];
    }, [favorites, recent, short]);
    const at = row.findIndex(c => c.id === value);
    useEffect(() => { if (at >= 0) list.current?.scrollToOffset({ offset: Math.max(0, at * ITEM + ITEM / 2 + 8 - room / 2), animated: true }); }, [at, room]);
    return <View style={{ flexDirection: 'row' }}><View style={{ width: 62, opacity: disabled ? .3 : 1, gap: 4 }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Все камеры и фильтры" disabled={disabled} onPress={onAll} style={{ alignItems: 'center' }}><Glass radius={12} style={s.shelfKey}><Ionicons name="grid" size={18} color="#F5F6F8"/><T face="label" size={12}>Все</T></Glass></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Лента: только мои камеры" accessibilityState={{ selected: short }} disabled={disabled} onPress={onShort} style={{ alignItems: 'center' }}><Glass radius={12} style={[s.shelfKey, short && { backgroundColor: '#F5F6F8' }]}><Ionicons name="heart" size={16} color={short ? '#E0453A' : '#F5F6F8'}/><T face="label" size={12} color={short ? '#111318' : '#F5F6F8'}>Мои</T></Glass></Pressable></View>
        <FlatList ref={list} horizontal data={row} keyExtractor={c => c.id} showsHorizontalScrollIndicator={false} extraData={[value, favorites]} style={{ flex: 1, opacity: disabled ? .3 : 1 }} contentContainerStyle={{ paddingHorizontal: 8 }}
        initialNumToRender={9} getItemLayout={(_, i) => ({ length: ITEM, offset: 8 + ITEM * i, index: i })}
        renderItem={({ item }) => { const on = item.id === value; return <Pressable accessibilityRole="button" accessibilityLabel={`Фильтр ${item.name}`} accessibilityState={{ selected: on }} disabled={disabled} onPress={() => onPick(item.id)} onLongPress={() => onLike(item.id)} style={s.look}>
            <View style={[s.lookArt, on && { borderColor: accent, backgroundColor: '#FFFFFF26' }]}><Image source={art[item.id] ?? looks[item.id]} style={art[item.id] ? { width: 72, height: 54 } : { width: '100%', height: '100%' }} resizeMode={art[item.id] ? 'contain' : 'cover'}/>{favorites.includes(item.id) && <Ionicons name="heart" size={13} color="#FF6B5E" style={{ position: 'absolute', right: 4, top: 3 }}/>}</View>
            <T face="label" size={12.5} numberOfLines={1} color={on ? accent : '#C6CCD8'} style={{ maxWidth: ITEM - 4 }}>{nameOf(item)}</T></Pressable>; }}/></View>;
});
/** Red time of the running clip. */
export function RecordTime({ since, limitMs }: { since: number; limitMs: number }) {
    const ms = useElapsed(since);
    return <View style={s.time}><View style={s.dot}/><T face="label" size={20} color="#fff" style={{ fontVariant: ['tabular-nums'] }}>{clock(ms)}{limitMs ? ` из ${clock(limitMs)}` : ''}</T></View>;
}
/** Length of the film together with the clip that is being filmed. */
export function FilmTime({ since, baseMs }: { since: number; baseMs: number }) { return <T face="label" size={16} style={{ fontVariant: ['tabular-nums'] }}>{clock(baseMs + useElapsed(since, 500))}</T>; }
export function StoryLeft({ since, seconds }: { since: number; seconds: number }) { return <Hint text={`Ещё ${Math.max(0, Math.ceil(seconds - useElapsed(since) / 1000))} с`}/>; }
export const Hint = ({ text }: { text: string }) => <Glass dark radius={16} style={s.hint}><T face="label" size={15.5} color="#fff" style={{ textAlign: 'center' }}>{text}</T></Glass>;
/** Zoom like on a camcorder: marks for a jump, + and − for a smooth move. Works while filming. */
export function ZoomBar({ zoom, neutral, min, max, onZoom }: { zoom: number; neutral: number; min: number; max: number; onZoom: (z: number) => void }) {
    const now = useRef(zoom), timer = useRef<ReturnType<typeof setInterval>>();
    now.current = zoom;
    const stop = () => { clearInterval(timer.current); timer.current = undefined; };
    useEffect(() => stop, []);
    const go = (side: 1 | -1) => { stop(); const step = () => { const z = Math.max(min, Math.min(max, now.current * (side > 0 ? 1.035 : 1 / 1.035))); if (Math.abs(z - now.current) < .001) stop(); else { now.current = z; onZoom(z); } }; step(); timer.current = setInterval(step, 50); };
    const marks = [min < neutral ? min : 0, neutral, neutral * 2, neutral * 5, neutral * 10, neutral * 50].filter(z => z && z <= max * 1.001);
    if (max / min < 1.2) return null;
    const near = marks.reduce((a, b) => Math.abs(Math.log(b / zoom)) < Math.abs(Math.log(a / zoom)) ? b : a);
    const name = (z: number) => { const v = z / neutral; return v < 1 || v % 1 > .05 && v < 10 ? v.toFixed(1).replace('.', ',') : String(Math.round(v)); };
    const end = (side: 1 | -1) => <Pressable accessibilityRole="button" accessibilityLabel={side > 0 ? 'Приблизить' : 'Отдалить'} onPressIn={() => go(side)} onPressOut={stop} hitSlop={4} style={s.zoomEnd}><T face="label" size={24} color="#fff">{side > 0 ? '+' : '−'}</T></Pressable>;
    return <Glass dark radius={21} style={s.zoom}>{end(1)}
        {[...marks].reverse().map(z => { const on = z === near; return <Pressable key={z} accessibilityRole="button" accessibilityLabel={`Увеличение ${name(z)}`} onPress={() => { feel('dial'); onZoom(z); }} style={[s.zoomMark, on && { backgroundColor: '#F5F6F8' }]}><T face="label" size={14} color={on ? table.onInk : '#fff'}>{on ? name(zoom) : name(z)}×</T></Pressable>; })}
        {end(-1)}</Glass>;
}
/** Shutter with a ring that fills up while a clip of a set length is being filmed. */
export function Shutter({ mode, recording, since, limitMs, accent }: { mode: 'photo' | 'video'; recording: boolean; since: number; limitMs: number; accent: string }) {
    const share = useElapsed(limitMs ? since : 0, 100) / (limitMs || 1);
    const ring = useMemo(() => { const p = Skia.Path.Make(); p.addArc(Skia.XYWHRect(4, 4, 70, 70), -90, 359.9); return p; }, []);
    return <View style={{ width: 78, height: 78, alignItems: 'center', justifyContent: 'center' }}>
        <Glass radius={39} style={StyleSheet.absoluteFill}/>
        {recording && share > 0 && <Canvas style={StyleSheet.absoluteFill}><Path path={ring} style="stroke" strokeWidth={4} strokeCap="round" color="#FF4D42" start={0} end={Math.min(1, share)}/></Canvas>}
        {recording ? <View style={s.pause}><View style={s.pauseBar}/><View style={s.pauseBar}/></View>
            : <View style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: mode === 'photo' ? '#FFFFFF' : '#FF4438', borderWidth: 3, borderColor: mode === 'photo' ? accent : '#FF8379' }}/>}
    </View>;
}
const lengths = [0, 5, 10, 15, 30, 60];
/** Everything about the next recording in one place. */
export function ClipDrawer({ settings, update, qualities, steadyPossible, fastPossible, free }: { settings: AppSettings; update: (p: Partial<AppSettings>) => void; qualities: Quality[]; steadyPossible: boolean; fastPossible: boolean; free: number }) {
    const own = settings.clipLimit > 0 && !lengths.includes(settings.clipLimit);
    // Camera files: about 20, 9 and 45 megabits a second plus sound.
    const minutes = free > 0 ? Math.floor(free / ({ '720': 9, '1080': 20, '4k': 45 }[settings.quality] * 1e6 / 8 * 60)) : 0;
    return <View>
        <Field label="Что делает пауза" hint={settings.take === 'one' ? 'Пауза останавливает запись, а «Продолжить» идёт с того же места. Всё вместе станет одним видео, когда нажмёшь «Готово». На паузе можно повернуть камеру и сменить фильтр.' : 'Каждая пауза заканчивает клип. Клипы ждут в «Монтаже», там их можно выбрать и переставить.'}>
            <Chips><Chip icon="pause" label="Одно видео" on={settings.take === 'one'} onPress={() => update({ take: 'one' })}/><Chip icon="film-outline" label="Отдельные клипы" on={settings.take === 'clips'} onPress={() => update({ take: 'clips' })}/></Chips></Field>
        <Field label="Длина клипа" hint={settings.clipLimit ? `Запись сама остановится через ${settings.clipLimit} секунд. Остановить раньше тоже можно.` : `Запись идёт, пока не остановишь.${minutes ? ` Места на телефоне примерно на ${minutes} минут.` : ''}`}>
            <Chips>{lengths.map(n => <Chip key={n} label={n === 0 ? 'Без ограничения' : n === 60 ? '1 минута' : `${n} секунд`} on={settings.clipLimit === n} onPress={() => update({ clipLimit: n })}/>)}<Chip label={own ? `Своя: ${settings.clipLimit} с` : 'Своя'} on={own} onPress={() => update({ clipLimit: 20 })}/></Chips>
            {own && <Slider accessibilityLabel="Своя длина" style={{ height: 40, marginTop: 6 }} minimumValue={3} maximumValue={180} step={1} value={settings.clipLimit} onSlidingComplete={v => update({ clipLimit: lengths.includes(v) ? v + 1 : v })} minimumTrackTintColor={table.ink} maximumTrackTintColor="#FFFFFF40" thumbTintColor="#FFFFFF"/>}</Field>
        <Field label="Отсчёт перед записью"><Chips>{([0, 3, 10] as const).map(n => <Chip key={n} label={n ? `${n} секунд` : 'Сразу'} on={settings.timer === n} onPress={() => update({ timer: n })}/>)}</Chips></Field>
        <Field label="Звук" hint={{ auto: 'Кассетные камеры шипят, как настоящие. Остальные пишут чистый звук.', live: 'Чистый звук телефона на любой камере.', vintage: 'Старый звук на любой камере: шипение, мотор, узкий голос.', mute: 'Фильм без звука.' }[settings.audioMode]}>
            <Chips>{([['auto', 'Как у камеры'], ['live', 'Чистый'], ['vintage', 'Старый'], ['mute', 'Без звука']] as const).map(([id, label]) => <Chip key={id} label={label} on={settings.audioMode === id} onPress={() => update({ audioMode: id })}/>)}</Chips></Field>
        <Field label="Качество"><Chips>{(['720', '1080', '4k'] as Quality[]).map(q => <Chip key={q} label={{ '720': 'HD', '1080': 'Full HD', '4k': '4K' }[q]} disabled={!qualities.includes(q)} on={settings.quality === q} onPress={() => update({ quality: q })}/>)}</Chips></Field>
        {steadyPossible && <Field label="Стабилизация" hint="Сглаживает ходьбу, но немного обрезает края."><Chips><Chip label="Выключена" on={!settings.steady} onPress={() => update({ steady: false })}/><Chip label="Включена" on={settings.steady} onPress={() => update({ steady: true })}/></Chips></Field>}
        {fastPossible && <Field label="Плавность" hint="60 кадров нужны для красивого замедления. Плёночные камеры всё равно покажут свои 16–24."><Chips><Chip label="30 кадров" on={!settings.fps60} onPress={() => update({ fps60: false })}/><Chip label="60 кадров" on={settings.fps60} onPress={() => update({ fps60: true })}/></Chips></Field>}
    </View>;
}
/** Cinema effect: a large lens the phone does not have. */
export function CineDrawer({ settings, update, video, possible }: { settings: AppSettings; update: (p: Partial<AppSettings>) => void; video: boolean; /** this build melts the background in films */ possible: boolean }) {
    const { cine } = settings, set = (patch: Partial<AppSettings['cine']>) => update({ cine: { ...cine, ...patch } });
    return <View>
        <Field label="Киноэффект" hint={video && !possible ? 'Для видео нужна новая версия приложения. На фото уже работает.' : video ? 'Человек остаётся резким, фон мягко размывается, 24 кадра в секунду, как в кино. В кадре пока всё обычно: фон размоется в готовом видео.' : 'Человек остаётся резким, а фон мягко размывается, как у большого объектива. Видно на готовом снимке.'}>
            <Chips><Chip label="Выключен" on={!cine.on} onPress={() => set({ on: false })}/><Chip icon="film-outline" label="Включён" on={cine.on} onPress={() => set({ on: true })}/></Chips></Field>
        {cine.on && video && <Field label="Размытие фона"><Chips>{([[.4, 'Лёгкое'], [.7, 'Среднее'], [1, 'Сильное']] as const).map(([blur, label]) => <Chip key={blur} label={label} on={Math.abs(cine.blur - blur) < .16} onPress={() => set({ blur })}/>)}</Chips></Field>}
        <Field label="Широкий экран" hint="Чёрные полосы сверху и снизу, как в кинотеатре."><Chips><Chip label="Без полос" on={!cine.bars} onPress={() => set({ bars: false })}/><Chip label="Чёрные полосы" on={cine.bars} onPress={() => set({ bars: true })}/></Chips></Field>
        <T size={15} color={table.soft} style={{ marginTop: 14, lineHeight: 19 }}>Если людей в кадре нет, фон остаётся резким. Для цвета возьми камеру из раздела «Кино»: «Широкий экран», «Блокбастер» или «Золотой час».</T>
    </View>;
}
/** Date, city and the camcorder screen: everything that is written on the picture. */
export function WordsDrawer({ settings, update, camera, looking, onFind }: { settings: AppSettings; update: (p: Partial<AppSettings>) => void; camera: CameraProfile; looking: boolean; onFind: () => void }) {
    const { place } = settings, screen = settings.tapeScreen === 'on', dated = settings.stampMode === 'on', none = settings.stampMode === 'off';
    const ready: { label: string; icon: React.ComponentProps<typeof Ionicons>['name']; on: boolean; set: () => void }[] = [
        { label: 'Как у камеры', icon: 'camera-outline', on: settings.stampMode === 'auto' && settings.tapeScreen === 'auto' && place.mode === 'off', set: () => update({ stampMode: 'auto', tapeScreen: 'auto', place: { ...place, mode: 'off' } }) },
        { label: 'Дата', icon: 'calendar-outline', on: dated && !screen && place.mode === 'off', set: () => update({ stampMode: 'on', tapeScreen: 'auto', place: { ...place, mode: 'off' } }) },
        { label: 'Дата и город', icon: 'location-outline', on: dated && !screen && place.mode === 'gps', set: () => { update({ stampMode: 'on', tapeScreen: 'auto' }); onFind(); } },
        { label: 'Видеокамера: REC, часы, счётчик', icon: 'videocam-outline', on: dated && screen, set: () => update({ stampMode: 'on', tapeScreen: 'on' }) },
        { label: 'Ничего', icon: 'close', on: none, set: () => update({ stampMode: 'off' }) }];
    return <View>
        <Field label="Что печатать на фото и видео" hint={place.mode !== 'gps' ? 'Надписи видны в кадре сразу и останутся на снимке и на записи.' : place.found || place.coords ? `Место найдено: ${place.found || place.coords}` : 'Ищу город. Это занимает до минуты, у окна быстрее. Снимать уже можно.'}><Chips>{ready.map(r => <Chip key={r.label} icon={r.icon} label={r.label} on={r.on} onPress={r.set}/>)}</Chips></Field>
        {!none && <Field label="Праздник, сюжет или место" hint="Стоит вверху кадра, как заставка на старых видеокамерах."><TextInput accessibilityLabel="Название вверху кадра" value={settings.eventText} onChangeText={eventText => update({ eventText })} maxLength={40} placeholder="Например: День рождения Миши" placeholderTextColor={table.soft} style={[s.input, { marginTop: 0 }]}/></Field>}
        <Field label="Город на записи" hint={place.mode === 'gps' ? place.found ? 'Обновляется сам, когда ты переезжаешь. Город по координатам называет служба карт телефона.' : place.coords ? 'Служба карт телефона не назвала город. Можно вписать его самому.' : undefined : undefined}>
            <Chips><Chip label="Нет" on={place.mode === 'off'} onPress={() => update({ place: { ...place, mode: 'off' } })}/>
                <Chip icon="navigate" label={looking ? 'Ищем место' : place.mode === 'gps' ? place.found || place.coords || 'Ещё ищем' : 'По GPS'} on={place.mode === 'gps'} disabled={looking} onPress={onFind}/>
                <Chip icon="pencil" label="Свой текст" on={place.mode === 'text'} onPress={() => update({ place: { ...place, mode: 'text' } })}/></Chips>
            {place.mode === 'text' && <TextInput accessibilityLabel="Город или место" value={place.text} onChangeText={text => update({ place: { ...place, text } })} maxLength={28} placeholder="Например: Берлин" placeholderTextColor={table.soft} style={s.input}/>}
            {place.mode === 'gps' && !!place.coords && <View style={{ marginTop: 8 }}><Chips><Chip label="Показывать координаты" on={place.showCoords} onPress={() => update({ place: { ...place, showCoords: !place.showCoords } })}/></Chips></View>}</Field>
        <Field label="Экран видеокамеры" hint="REC, батарея и счётчик ленты прямо на записи. Часы и счётчик идут вместе с фильмом."><Chips>{([['auto', 'Как у камеры'], ['on', 'На любой'], ['off', 'Убрать']] as const).map(([id, label]) => <Chip key={id} label={label} on={settings.tapeScreen === id} onPress={() => update({ tapeScreen: id })}/>)}</Chips></Field>
        <Field label="Дата и время" hint={settings.stampMode === 'off' ? 'Город и экран камеры тоже не печатаются.' : undefined}>
            <Chips><Chip label="Как у камеры" on={settings.stampMode === 'auto'} onPress={() => update({ stampMode: 'auto' })}/><Chip label="Всегда" on={settings.stampMode === 'on'} onPress={() => update({ stampMode: 'on' })}/><Chip label="Чистый кадр" on={settings.stampMode === 'off'} onPress={() => update({ stampMode: 'off' })}/></Chips>
            {settings.stampMode !== 'off' && <><View style={{ height: 8 }}/><Chips>{camera.year !== 'сейчас' && <Chip label={`Год камеры, ${camera.year}`} on={settings.stampYear === 'camera'} onPress={() => update({ stampYear: 'camera' })}/>}<Chip label="Настоящий год" on={settings.stampYear === 'now' || camera.year === 'сейчас'} onPress={() => update({ stampYear: 'now' })}/></Chips>
                <TextInput accessibilityLabel="Свой текст вместо даты" value={settings.stampText} onChangeText={stampText => update({ stampText })} maxLength={32} placeholder="Свой текст вместо даты" placeholderTextColor={table.soft} style={s.input}/></>}</Field>
    </View>;
}
export const duoLayouts: { id: DuoLayout; label: string; icon: React.ComponentProps<typeof Ionicons>['name'] }[] = [{ id: 'pip', label: 'Окошко в углу', icon: 'albums-outline' }, { id: 'round', label: 'Кружок', icon: 'ellipse-outline' }, { id: 'rows', label: 'Пополам: сверху и снизу', icon: 'reorder-two-outline' }, { id: 'sides', label: 'Пополам: рядом', icon: 'pause-outline' }];
/** Two cameras in one picture. */
/** Swaps the two pictures, moves the small one and switches the second camera off without opening the panel. */
export function DuoBar({ duo, locked, side, onChange }: { duo: AppSettings['duo']; side: 'left' | 'right'; /** while filming only the picture may change */ locked: boolean; onChange: (p: Partial<AppSettings['duo']>) => void }) {
    const small = duo.layout === 'pip' || duo.layout === 'round', at = duoLayouts.findIndex(l => l.id === duo.layout), next = duoLayouts[(at + 1) % duoLayouts.length];
    const key = (icon: IconName, label: string, onPress: () => void, off = false) => <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={off} onPress={() => { feel('dial'); onPress(); }} hitSlop={3} style={({ pressed }) => [s.duoKey, { opacity: off ? .35 : pressed ? .6 : 1 }]}><Ionicons name={icon} size={23} color="#fff"/></Pressable>;
    return <Glass dark radius={23} style={[s.duoBar, side === 'left' ? { left: 6 } : { right: 6 }, small && duoSpot(duo.corner)[1] < .4 && (duoSpot(duo.corner)[0] < .5) === (side === 'left') && { top: '40%' }]}>
        {key('swap-vertical', 'Поменять картинки местами', () => onChange({ swapped: !duo.swapped }))}
        {key(next.icon, `Расположить: ${next.label}`, () => onChange({ layout: next.id }))}
        {small && key('move-outline', 'Переставить окошко', () => onChange({ corner: duo.corner < 4 ? [1, 3, 0, 2][duo.corner] : 1 }))}
        {key('close', 'Выключить вторую камеру', () => onChange({ on: false }), locked)}
    </Glass>;
}
/** The tune one films to. */
export function TuneDrawer({ settings, update }: { settings: AppSettings; update: (p: Partial<AppSettings>) => void }) {
    const { tune } = settings, set = (p: Partial<typeof tune>) => update({ tune: { ...tune, ...p } });
    return <View>
        <T size={15.5} color={table.soft} style={{ lineHeight: 20, marginTop: 8, marginBottom: 12 }}>Мелодия играет, пока идёт запись, замолкает на паузе и продолжается с того же места. В готовом видео она ляжет чисто, без шума комнаты.</T>
        <MusicPicker plan={{ music: tune.music, musicName: tune.musicName }} volume={false} onChange={p => set({ music: p.music ?? tune.music, musicName: p.musicName ?? tune.musicName })}/>
        {!!tune.music && <Field label="Звук вокруг" hint={tune.voice ? 'Слышно и мелодию, и голос. Лучше снимать в наушниках, иначе мелодия прозвучит дважды.' : 'В видео только мелодия.'}><Chips><Chip label="Не записывать" on={!tune.voice} onPress={() => set({ voice: false })}/><Chip icon="mic-outline" label="Записывать" on={tune.voice} onPress={() => set({ voice: true })}/></Chips></Field>}
        <Field label="Музыка из другого плеера" hint="Включи её на телефоне и снимай как обычно: приложение её не остановит, микрофон запишет её вместе со звуком вокруг. Громче динамик, чище звук."><View/></Field>
    </View>;
}
/** A little phone: the window goes where the finger takes it. */
function DuoPad({ corner, round, onMove }: { corner: number; round: boolean; onMove: (corner: number) => void }) {
    const width = 130, height = 200, w = 40, h = round ? 40 : 52, gap = 6, [u, v] = duoSpot(corner);
    const put = (x: number, y: number) => onMove(duoAt((x - gap - w / 2) / (width - 2 * gap - w), (y - gap - h / 2) / (height - 2 * gap - h)));
    const drag = Gesture.Pan().runOnJS(true).minDistance(0).onBegin(e => put(e.x, e.y)).onUpdate(e => put(e.x, e.y));
    return <GestureDetector gesture={drag}><View collapsable={false} accessibilityLabel="Место окошка" style={{ alignSelf: 'center', width, height, borderRadius: 18, borderWidth: 1.5, borderColor: '#FFFFFF4D', backgroundColor: '#FFFFFF12', marginBottom: 10 }}>
        <View style={{ position: 'absolute', left: gap + (width - 2 * gap - w - 3) * u, top: gap + (height - 2 * gap - h - 3) * v, width: w, height: h, borderRadius: round ? w / 2 : 8, backgroundColor: '#F5F6F8' }}/></View></GestureDetector>;
}
export function DuoDrawer({ settings, update, video }: { settings: AppSettings; update: (p: Partial<AppSettings>) => void; video: boolean }) {
    const { duo } = settings, set = (p: Partial<typeof duo>) => update({ duo: { ...duo, ...p } }), small = duo.layout === 'pip' || duo.layout === 'round';
    return <View>
        <Field label="Вид и ты в одном кадре" hint={!duo.on ? 'Снимай то, что перед тобой, и своё лицо вместе.' : duo.alone ? video ? 'Этот телефон не открывает две камеры сразу, поэтому снимаем по очереди: сначала вид, потом ты столько же секунд. Приложение само повернёт камеру и соединит.' : 'Этот телефон не открывает две камеры сразу. Приложение само снимет вид, повернёт камеру и снимет тебя.' : 'Обе камеры снимают одновременно. Нажми на маленькую картинку, и она станет большой, даже во время записи.'}>
            <Chips><Chip label="Выключено" on={!duo.on} onPress={() => set({ on: false })}/><Chip icon="people-outline" label="Две камеры" on={duo.on} onPress={() => set({ on: true })}/></Chips></Field>
        {duo.on && <><Field label="Как расположить"><Chips>{duoLayouts.map(l => <Chip key={l.id} icon={l.icon} label={l.label} on={duo.layout === l.id} onPress={() => set({ layout: l.id })}/>)}</Chips></Field>
            <Field label={small ? 'Что крупно' : 'Что первым'}><Chips><Chip label="Вид" on={!duo.swapped} onPress={() => set({ swapped: false })}/><Chip label="Я" on={duo.swapped} onPress={() => set({ swapped: true })}/></Chips></Field>
            {small && <Field label="Где окошко" hint="Двигай квадратик пальцем. На экране съёмки окошко двигается так же."><DuoPad corner={duo.corner} round={duo.layout === 'round'} onMove={corner => set({ corner })}/><Chips>{['Вверху слева', 'Вверху справа', 'Внизу слева', 'Внизу справа'].map((label, i) => <Chip key={label} label={label} on={duo.corner === i} onPress={() => set({ corner: i })}/>)}</Chips></Field>}
            {duo.alone && <Field label="Проверить ещё раз" hint="Иногда вторая камера занята другой программой."><Chips><Chip icon="refresh" label="Попробовать обе сразу" onPress={() => set({ alone: false })}/></Chips></Field>}</>}
    </View>;
}
const boothSheets = [['booth', 'Лента из 4'], ['booth3', 'Лента из 3'], ['grid', 'Открытка 2 × 2'], ['duo', 'Я и вид']] as const;
/** What one press of the shutter does. */
export function DriveDrawer({ settings, update, scene, setScene, today, onTask, onPick, onPose, posed }: { settings: AppSettings; update: (p: Partial<AppSettings>) => void; scene: Scene; setScene: (s: Scene) => void; today: number; onTask: () => void; onPick: (d: Drive) => void; onPose: () => void; posed: boolean }) {
    const { drive, booth, daily } = settings;
    return <View style={{ paddingTop: 8 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Задание дня" onPress={onTask} style={[s.drive, { backgroundColor: '#FFC65C', marginBottom: 8 }]}>
            <T face="label" size={18} color={table.onInk}>Задание дня: {taskOf(today)}</T><T size={15} color="#4A3510" style={{ lineHeight: 18 }}>{daily.day === today ? `Сегодня сделано. Подряд дней: ${daily.streak}` : daily.day === today - 1 ? `Не прерви серию: уже ${daily.streak}` : 'Одно задание в день, чтобы было что снять'}</T></Pressable>
        {drives.map(d => { const on = d.id === drive; return <View key={d.id}><Pressable accessibilityRole="button" accessibilityLabel={`Режим ${d.label}`} accessibilityState={{ selected: on }} onPress={() => { feel('dial'); onPick(d.id); }} style={[s.drive, on && { borderColor: '#FFFFFF66', backgroundColor: '#FFFFFF1C' }]}>
            <T face="label" size={18}>{d.label}</T><T size={15} color={table.soft} style={{ lineHeight: 18 }}>{d.hint}</T></Pressable>
            {on && d.id === 'session' && <View style={s.inner}><Chips>{scenes.map(x => <Chip key={x.id} label={x.label} on={scene === x.id} onPress={() => setScene(x.id)}/>)}</Chips></View>}
            {on && d.id === 'booth' && <View style={s.inner}><Chips>{boothSheets.map(([id, label]) => <Chip key={id} label={label} on={booth.sheet === id} onPress={() => update({ booth: { sheet: id, faces: id === 'duo' ? 'turn' : booth.faces } })}/>)}</Chips>
                {booth.sheet !== 'duo' && <><View style={{ height: 8 }}/><Chips><Chip label="Одна камера" on={booth.faces === 'same'} onPress={() => update({ booth: { ...booth, faces: 'same' } })}/><Chip label="Селфи и вид по очереди" on={booth.faces === 'turn'} onPress={() => update({ booth: { ...booth, faces: 'turn' } })}/></Chips></>}</View>}</View>; })}
        <Field label="Ещё"><Chips><Chip icon="shuffle" label="Сюрприз: каждый кадр на новой камере" on={settings.surprise} onPress={() => update({ surprise: !settings.surprise })}/><Chip icon="body" label={posed ? 'Убрать позу' : 'Поза с картинки'} on={posed} onPress={onPose}/></Chips></Field>
    </View>;
}
const s = StyleSheet.create({
    look: { width: ITEM, height: 78, alignItems: 'center', gap: 3 },
    shelfKey: { width: 54, height: 37, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3 },
    lookArt: { width: 76, height: 58, overflow: 'hidden', borderRadius: 14, borderWidth: 1.5, borderColor: 'transparent', backgroundColor: '#FFFFFF0F', alignItems: 'center', justifyContent: 'center' },
    time: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 40, paddingHorizontal: 16, borderRadius: 20, backgroundColor: '#E5372CE6' },
    dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#fff' },
    hint: { paddingHorizontal: 14, paddingVertical: 7 },
    duoBar: { position: 'absolute', top: '26%', width: 46, alignItems: 'center', paddingVertical: 4 },
    duoKey: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
    zoom: { position: 'absolute', right: 6, top: '26%', width: 42, alignItems: 'center', paddingVertical: 2 },
    zoomEnd: { width: 42, height: 38, alignItems: 'center', justifyContent: 'center' },
    zoomMark: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', marginVertical: 1 },
    pause: { flexDirection: 'row', gap: 8 },
    pauseBar: { width: 9, height: 28, borderRadius: 3, backgroundColor: '#FF4D42' },
    input: { marginTop: 10, minHeight: 48, borderWidth: 1, borderColor: '#FFFFFF33', borderRadius: 16, paddingHorizontal: 14, fontFamily: 'ui', fontSize: 16, color: table.ink, backgroundColor: '#FFFFFF12' },
    drive: { borderWidth: 1, borderColor: 'transparent', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 9, gap: 2 },
    inner: { paddingHorizontal: 10, paddingVertical: 8 },
});
