import React, { useEffect, useRef, useState } from 'react';
import { Image, ScrollView, StyleSheet, View } from 'react-native';
import { Alert, Pressable } from './speak';
import Slider from '@react-native-community/slider';
import { Audio } from 'expo-av';
import * as DocumentPicker from 'expo-document-picker';
import { RetroExport } from '../../modules/retro-export';
import { cameras, nameOf } from '../cameras';
import { Adjust, LensId } from '../engine/effect';
import { feel } from '../features/feel';
import { ambience, tunes } from '../features/music';
import { FilmPlan } from '../recorder/types';
import { art } from './art';
import { looks } from './looks';
import { Button, Chip, T, table } from './kit';

export const lenses: { id: LensId; label: string }[] = [
    { id: 'none', label: 'Обычный' }, { id: 'fish', label: 'Рыбий глаз' }, { id: 'prism', label: 'Призма' }, { id: 'star', label: 'Лучи' }, { id: 'mirror', label: 'Зеркало' },
    { id: 'mist', label: 'Дымка' }, { id: 'pink', label: 'Розовый свет' }, { id: 'blue', label: 'Синий свет' }, { id: 'green', label: 'Зелёный свет' }, { id: 'glitch', label: 'Помехи' },
];
const sliders: { key: keyof Adjust; label: string }[] = [
    { key: 'hdr', label: 'HDR-свет' }, { key: 'sharp', label: 'Резкость' }, { key: 'warmth', label: 'Тепло' }, { key: 'contrast', label: 'Контраст' }, { key: 'color', label: 'Цвет' }, { key: 'fade', label: 'Выцветание' },
    { key: 'grain', label: 'Зерно' }, { key: 'glow', label: 'Сияние' }, { key: 'vignette', label: 'Тёмные края' }, { key: 'leak', label: 'Засветка' }, { key: 'sun', label: 'Солнце' }, { key: 'hare', label: 'Зайчики' }, { key: 'leaves', label: 'Листва' }, { key: 'beauty', label: 'Гладкая кожа' },
];
export function Row({ label, value, min, max, show, onChange, onSlide }: { label: string; value: number; min: number; max: number; show: (v: number) => string; onChange: (v: number) => void; onSlide?: (v: number) => void }) {
    const [live, setLive] = useState(value);
    useEffect(() => { setLive(value); }, [value]);
    return <View style={s.row}><T face="label" size={16} style={{ width: 104 }}>{label}</T>
        <Slider accessibilityLabel={label} style={{ flex: 1, height: 40 }} minimumValue={min} maximumValue={max} value={value} onValueChange={v => { setLive(v); onSlide?.(v); }} onSlidingComplete={onChange}
            minimumTrackTintColor={table.ink} maximumTrackTintColor="#FFFFFF40" thumbTintColor="#FFFFFF"/>
        <T face="label" size={16} style={{ width: 50, textAlign: 'right' }}>{show(live)}</T></View>;
}
export function Sliding({ children }: { children: React.ReactNode }) {
    return <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -18 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 18 }}>{children}</ScrollView>;
}
export function LensPicker({ value, onChange }: { value: LensId; onChange: (v: LensId) => void }) {
    return <Sliding>{lenses.map(l => <Chip key={l.id} label={l.label} on={value === l.id} onPress={() => onChange(l.id)}/>)}</Sliding>;
}
const lights = [['sun', 'Солнце в объективе'], ['hare', 'Солнечные зайчики'], ['leaves', 'Сквозь листву'], ['leak', 'Засветка плёнки']] as const;
/** Light that moves by itself. Every kind can be joined with the others; the exact strength is in the sliders. */
export function LightPicker({ value, onChange }: { value: Adjust; onChange: (v: Adjust) => void }) {
    const on = (k: keyof Adjust) => (value[k] ?? 0) > .02, plain = !lights.some(([k]) => value[k]);
    return <Sliding><Chip label="Как у камеры" on={plain} onPress={() => onChange({ ...value, sun: 0, hare: 0, leaves: 0, leak: 0 })}/>{lights.map(([k, label]) => <Chip key={k} label={label} on={on(k)} onPress={() => onChange({ ...value, [k]: on(k) ? 0 : .7 })}/>)}</Sliding>;
}
export function AdjustPanel({ value, onChange }: { value: Adjust; onChange: (v: Adjust) => void }) {
    return <View>{sliders.map(x => <Row key={x.key} label={x.label} value={value[x.key] ?? 0} min={['beauty', 'hdr', 'hare', 'leaves'].includes(x.key) ? 0 : -1} max={1} show={v => `${v > .02 ? '+' : ''}${Math.round(v * 100)}`} onChange={v => onChange({ ...value, [x.key]: Math.abs(v) < .04 ? 0 : v })}/>)}
        {Object.values(value).some(Boolean) && <Button tone="line" icon="refresh" label="Вернуть как было" style={{ marginTop: 6 }} onPress={() => onChange({})}/>}</View>;
}
export function CameraStrip({ value, prefix, onPick }: { value: string; prefix: string; onPick: (id: string) => void }) {
    return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 10 }}>{cameras.map(c => { const on = c.id === value; return <Pressable key={c.id} accessibilityRole="button" accessibilityLabel={`${prefix} ${c.name}`} accessibilityState={{ selected: on }}
        onPress={() => { feel('dial'); onPick(c.id); }} style={[s.option, on && { backgroundColor: '#FFFFFF1F', borderColor: '#FFFFFF80' }]}><Image source={looks[c.id]} style={{ width: 80, height: 100, borderRadius: 12 }} resizeMode="cover"/>{!!art[c.id] && <View style={s.body}><Image source={art[c.id]} style={{ width: 42, height: 36 }} resizeMode="contain"/></View>}<T face="label" size={13.5} numberOfLines={2} style={{ textAlign: 'center', lineHeight: 15, marginTop: art[c.id] ? 0 : 4 }}>{nameOf(c)}</T></Pressable>; })}</ScrollView>;
}
/** Tune under the film: built-in or the person's own file. Tapping plays a piece of it. */
export function MusicPicker({ plan, volume = true, onChange }: { plan: FilmPlan; volume?: boolean; onChange: (patch: FilmPlan) => void }) {
    const sound = useRef<Audio.Sound>();
    const stop = () => { const old = sound.current; sound.current = undefined; old?.unloadAsync().catch(() => undefined); };
    useEffect(() => stop, []);
    const hear = async (file: number | { uri: string }) => {
        stop();
        const made = (await Audio.Sound.createAsync(file, { shouldPlay: true, volume: .7 })).sound;
        sound.current = made;
        setTimeout(() => { if (sound.current === made) stop(); }, 7000);
    };
    const own = async () => {
        const picked = await DocumentPicker.getDocumentAsync({ type: 'audio/*', copyToCacheDirectory: true });
        if (picked.canceled) return;
        const file = await RetroExport.importMedia(picked.assets[0].uri, 'audio');
        onChange({ music: file.uri, musicName: picked.assets[0].name });
        await hear({ uri: file.uri });
    };
    const bad = (e: unknown) => Alert.alert('Не получилось', e instanceof Error ? e.message : String(e));
    const mine = !!plan.music && ![...tunes, ...ambience].some(t => t.id === plan.music);
    return <View>
        <Sliding><Chip label="Без музыки" on={!plan.music} onPress={() => { stop(); onChange({ music: '', musicName: '' }); }}/>
            {tunes.map(t => <Chip key={t.id} label={t.name} on={plan.music === t.id} onPress={() => { onChange({ music: t.id, musicName: '' }); hear(t.file).catch(() => undefined); }}/>)}
            <Chip icon="folder-open-outline" label={mine ? plan.musicName || 'Моя музыка' : 'Своя из файлов'} on={mine} onPress={() => { own().catch(bad); }}/></Sliding>
        <T size={14.5} color={table.soft} style={{ marginTop: 10, marginBottom: 6 }}>Звуки места</T>
        <Sliding>{ambience.map(t => <Chip key={t.id} label={t.name} on={plan.music === t.id} onPress={() => { onChange({ music: t.id, musicName: '' }); hear(t.file).catch(() => undefined); }}/>)}</Sliding>
        <T size={14} color={table.soft} style={{ lineHeight: 18, marginTop: 8 }}>Встроенные мелодии и звуки сделаны для этого приложения: авторских прав третьих лиц нет, их можно публиковать где угодно.</T>
        {volume && !!plan.music && <Row label="Громкость" value={plan.musicVolume ?? .7} min={0} max={1} show={v => `${Math.round(v * 100)}%`} onChange={musicVolume => onChange({ musicVolume })}/>}
    </View>;
}
const s = StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    body: { width: 52, height: 40, borderRadius: 14, marginTop: -26, marginBottom: 2, backgroundColor: '#1B1E27', alignItems: 'center', justifyContent: 'center' },
    option: { width: 98, alignItems: 'center', paddingVertical: 7, borderRadius: 16, borderWidth: 1.5, borderColor: 'transparent' },
});
