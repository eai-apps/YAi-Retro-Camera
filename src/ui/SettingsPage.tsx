import React from 'react';
import { Image, Platform, ScrollView, Switch, View } from 'react-native';
import { cameras, cameraById, nameOf } from '../cameras';
import { art } from './art';
import { Pressable } from './speak';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppSettings } from '../features/settings';
import { AppUpdate } from '../features/useAppUpdate';
import { langs, tr } from '../i18n';
import { Button, Chip, Chips, T, table } from './kit';

function Toggle({ label, hint, value, onChange }: { label: string; hint: string; value: boolean; onChange: (v: boolean) => void }) {
    return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: table.line }}>
        <View style={{ flex: 1 }}><T face="label" size={18}>{label}</T><T size={15} color={table.soft} style={{ lineHeight: 19 }}>{hint}</T></View>
        <Switch style={Platform.OS === 'ios' ? { marginRight: 14 } : undefined /* iOS 26 draws it wider than React Native measures */} accessibilityLabel={tr(label)} value={value} onValueChange={onChange} trackColor={{ true: '#FF9D4D', false: '#FFFFFF33' }} thumbColor="#FFFFFF"/>
    </View>;
}
/** Every camera once more, by kind, for those who look for it in the settings. */
function CameraChoice({ settings, update, onAll }: { settings: AppSettings; update: (p: Partial<AppSettings>) => void; onAll: () => void }) {
    const now = cameraById(settings.cameraId);
    return <View><T face="title" size={22} style={{ marginTop: 18, marginBottom: 4 }}>Камера</T>
        <T size={15} color={table.soft} style={{ marginBottom: 10 }}>Сейчас: {nameOf(now)}</T>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -18 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 18 }}>{cameras.filter(c => art[c.id]).map(c => { const on = c.id === now.id; return <Pressable key={c.id} accessibilityRole="button" accessibilityLabel={`Выбрать камеру ${c.name}`} accessibilityState={{ selected: on }} onPress={() => update({ cameraId: c.id })}
            style={{ width: 104, padding: 7, borderRadius: 16, borderWidth: 2, borderColor: on ? c.skin.accent : '#FFFFFF1F', backgroundColor: '#FFFFFF10', alignItems: 'center' }}><Image source={art[c.id]} style={{ width: 88, height: 74 }} resizeMode="contain"/><T face="label" size={13.5} numberOfLines={2} color={on ? c.skin.accent : table.ink} style={{ textAlign: 'center', lineHeight: 15, marginTop: 4, height: 30 }}>{nameOf(c)}</T>{c.year !== 'сейчас' && <T size={13} color={table.soft}>{c.year}</T>}</Pressable>; })}</ScrollView>
        <Button tone="line" icon="grid-outline" label="Все камеры с примерами" style={{ marginTop: 10 }} onPress={onAll}/>
        <T face="label" size={17} style={{ marginTop: 16, marginBottom: 8 }}>Названия камер</T>
        <Chips><Chip label="Понятные" on={!settings.marks} onPress={() => update({ marks: false })}/><Chip label="Как на корпусе: Kino 16" on={settings.marks} onPress={() => update({ marks: true })}/></Chips>
    </View>;
}
export function SettingsPage({ settings, update, appUpdate, onAbout, onAll }: { onAll: () => void; onAbout: () => void; settings: AppSettings; update: (p: Partial<AppSettings>) => void; appUpdate: AppUpdate }) {
    const insets = useSafeAreaInsets();
    return <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: insets.bottom + 30 }}>
        <Button tone={appUpdate.apk || appUpdate.ready ? 'ink' : 'line'} icon="information-circle-outline" label={appUpdate.apk ? `О приложении: вышла ${appUpdate.apk.version}` : 'О приложении'} style={{ marginTop: 6 }} onPress={onAbout}/>
        <T size={15} color={table.soft} style={{ marginTop: 8, marginBottom: 6, textAlign: 'center' }}>Версия {appUpdate.version}</T>
        <CameraChoice settings={settings} update={update} onAll={onAll}/>
        <T face="title" size={22} style={{ marginTop: 22, marginBottom: 10 }}>Язык</T>
        <Chips><Chip label="Как в телефоне" on={settings.language === 'auto'} onPress={() => update({ language: 'auto' })}/>{langs.map(l => <Chip key={l.id} label={l.label} on={settings.language === l.id} onPress={() => update({ language: l.id })}/>)}</Chips>
        <View style={{ height: 10 }}/>
        <Toggle label="Сразу сохранять фото" hint="Готовый снимок попадает в галерею телефона без лишних нажатий." value={settings.autoSave} onChange={autoSave => update({ autoSave })}/>
        <Toggle label="Звуки камеры" hint="Затвор, перемотка и щелчки. В запись видео они не попадают." value={settings.sounds} onChange={sounds => update({ sounds })}/>
        <Toggle label="Сетка" hint="Помогает держать горизонт. На снимке её не будет." value={settings.grid} onChange={grid => update({ grid })}/>
        <Toggle label="Помехи от удара" hint="На кассетных камерах картинка рвётся, если стукнуть по телефону." value={settings.shake} onChange={shake => update({ shake })}/>
        <Toggle label="Красные глаза" hint="Телефон сам находит лица, и зрачки горят, как от вспышки старой мыльницы. Убрать можно в редакторе." value={settings.redEyes} onChange={redEyes => update({ redEyes })}/>
        <Toggle label="Кнопки громкости, пульт и часы" hint={Platform.OS === 'ios' ? 'Снимают кнопки громкости, кнопка камеры и Bluetooth-пульт. Для Apple Watch есть своё приложение.' : 'Снимают кнопки громкости, Bluetooth-пульт и наушники. На часах открой управление музыкой: «пуск» нажимает затвор, «дальше» меняет камеру, «назад» поворачивает.'} value={settings.remote} onChange={remote => update({ remote })}/>
        <T face="title" size={22} style={{ marginTop: 26 }}>Проявка</T>
        <T size={15} color={table.soft} style={{ lineHeight: 20, marginBottom: 10 }}>{{ off: 'Снимок виден сразу.', hour: 'Снимок откроется через час, как у срочной лаборатории.', morning: 'Всё снятое сегодня откроется завтра в девять утра.', roll: 'Плёнка на 24 кадра. Снимки откроются, когда она закончится или когда ты сам её проявишь.' }[settings.darkroom]}</T>
        <Chips>{([['off', 'Сразу'], ['hour', 'Через час'], ['morning', 'Утром'], ['roll', 'Плёнка 24 кадра']] as const).map(([id, label]) => <Chip key={id} label={label} on={settings.darkroom === id} onPress={() => update({ darkroom: id })}/>)}</Chips>
    </ScrollView>;
}
