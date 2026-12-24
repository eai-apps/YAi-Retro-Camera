import React from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import Slider from '@react-native-community/slider';
import { CameraProfile, Paper } from '../cameras';
import { Aspect } from '../engine/effect';
import { AppSettings, Quality } from '../features/settings';
import { AdjustPanel, LensPicker } from './Tuning';
import { Chip, Chips, Field, T, table } from './kit';

export const papers: { id: Paper; label: string }[] = [{ id: 'none', label: 'Без рамки' }, { id: 'instant', label: 'Карточка' }, { id: 'film35', label: 'Плёнка 35 мм' }, { id: 'slide', label: 'Слайд' }, { id: 'white', label: 'Белые поля' }, { id: 'wide', label: 'Широкая карточка' }, { id: 'cinema', label: 'Кадр из кино' }, { id: 'half', label: 'Полукадр' }];
export function Strength({ value, onChange }: { value: number; onChange: (v: number) => void }) {
    return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Slider accessibilityLabel="Сила плёнки" style={{ flex: 1, height: 40 }} minimumValue={0} maximumValue={1} value={value} onSlidingComplete={onChange}
        minimumTrackTintColor={table.ink} maximumTrackTintColor="#A79D8B" thumbTintColor={table.red}/><T face="label" size={17} style={{ width: 48, textAlign: 'right' }}>{Math.round(value * 100)}%</T></View>;
}
export function FilmDrawer({ camera, settings, update, paper, setPaper, caption, setCaption, qualities, format, steadyPossible }: {
    steadyPossible: boolean;
    camera: CameraProfile; settings: AppSettings; update: (p: Partial<AppSettings>) => void; paper: Paper; setPaper: (p: Paper) => void;
    caption: string; setCaption: (v: string) => void; qualities: Quality[]; format: { width: number; height: number };
}) {
    const photo = settings.mode === 'photo';
    const aspects: { id: Aspect; label: string }[] = photo ? [{ id: '3:4', label: '3:4' }, { id: '1:1', label: 'Квадрат' }, { id: '9:16', label: '9:16' }]
        : [{ id: '9:16', label: '9:16 для Reels' }, { id: '3:4', label: '3:4' }, { id: '1:1', label: 'Квадрат' }, { id: '16:9', label: '16:9' }];
    return <View>
        <Field label={`Сила плёнки «${camera.name}»`}><Strength value={settings.strength} onChange={strength => update({ strength })}/></Field>
        <Field label="Объектив"><LensPicker value={settings.lens} onChange={lens => update({ lens })}/></Field>
        <Field label="Подкрутить плёнку" hint="Середина значит «как у камеры». Меняется сразу в видоискателе."><AdjustPanel value={settings.adjust} onChange={adjust => update({ adjust })}/></Field>
        {photo && <Field label="Бумага" hint={paper === 'half' ? 'Два нажатия подряд дают два снимка на одном листе.' : paper === 'cinema' ? 'Подпись станет субтитром.' : undefined}><Chips>{papers.map(p => <Chip key={p.id} label={p.label} on={paper === p.id} onPress={() => setPaper(p.id)}/>)}</Chips>
            {paper !== 'none' && <TextInput accessibilityLabel="Подпись на снимке" value={caption} onChangeText={setCaption} maxLength={40} placeholder="Подпись от руки" placeholderTextColor={table.soft} style={s.input}/>}</Field>}
        <Field label="Кадр"><Chips>{aspects.map(a => <Chip key={a.id} label={a.label} on={(photo ? settings.photoAspect : settings.videoAspect) === a.id} onPress={() => update(photo ? { photoAspect: a.id } : { videoAspect: a.id })}/>)}</Chips></Field>
        <Field label="Дата на снимке" hint={settings.stampMode === 'off' ? undefined : settings.stampYear === 'camera' ? `Год отмотан назад: на снимке будет ${camera.year}.` : 'На снимке будет сегодняшний год.'}>
            <Chips><Chip label="Как у камеры" on={settings.stampMode === 'auto'} onPress={() => update({ stampMode: 'auto' })}/><Chip label="Всегда" on={settings.stampMode === 'on'} onPress={() => update({ stampMode: 'on' })}/><Chip label="Без даты" on={settings.stampMode === 'off'} onPress={() => update({ stampMode: 'off' })}/></Chips>
            {settings.stampMode !== 'off' && <><View style={{ height: 8 }}/><Chips><Chip label={`Год камеры, ${camera.year}`} on={settings.stampYear === 'camera'} onPress={() => update({ stampYear: 'camera' })}/><Chip label="Настоящий год" on={settings.stampYear === 'now'} onPress={() => update({ stampYear: 'now' })}/></Chips>
                <TextInput accessibilityLabel="Свой текст вместо даты" value={settings.stampText} onChangeText={stampText => update({ stampText })} maxLength={32} placeholder="Свой текст вместо даты" placeholderTextColor={table.soft} style={s.input}/></>}
        </Field>
        {!photo && steadyPossible && <Field label="Стабилизация" hint="Сглаживает ходьбу, но немного обрезает края."><Chips><Chip label="Выключена" on={!settings.steady} onPress={() => update({ steady: false })}/><Chip label="Включена" on={settings.steady} onPress={() => update({ steady: true })}/></Chips></Field>}
        {!photo && <Field label="Качество видео" hint={format.width ? `Камера телефона пишет ${format.width} × ${format.height}.` : undefined}><Chips>{(['720', '1080', '4k'] as Quality[]).map(q => <Chip key={q} label={{ '720': 'HD', '1080': 'Full HD', '4k': '4K' }[q]} disabled={!qualities.includes(q)} on={settings.quality === q} onPress={() => update({ quality: q })}/>)}</Chips></Field>}
    </View>;
}
const s = StyleSheet.create({ input: { marginTop: 10, minHeight: 48, borderWidth: 1.5, borderColor: table.line, borderRadius: 6, paddingHorizontal: 14, fontFamily: 'body', fontSize: 17, color: table.ink, backgroundColor: table.card } });
