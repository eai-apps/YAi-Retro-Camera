import React, { useState } from 'react';
import { ScrollView, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppSettings } from '../features/settings';
import { useAppUpdate } from '../features/useAppUpdate';
import { Button, T, table } from './kit';

function Toggle({ label, hint, value, onChange }: { label: string; hint: string; value: boolean; onChange: (v: boolean) => void }) {
    return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: table.line }}>
        <View style={{ flex: 1 }}><T face="label" size={18}>{label}</T><T size={15} color={table.soft} style={{ lineHeight: 19 }}>{hint}</T></View>
        <Switch accessibilityLabel={label} value={value} onValueChange={onChange} trackColor={{ true: table.ink, false: '#B9AF9C' }} thumbColor={table.card}/>
    </View>;
}
export function SettingsPage({ settings, update, appUpdate }: { settings: AppSettings; update: (p: Partial<AppSettings>) => void; appUpdate: ReturnType<typeof useAppUpdate> }) {
    const insets = useSafeAreaInsets();
    const [status, setStatus] = useState('');
    const check = async () => { setStatus('Проверяем'); try { setStatus(await appUpdate.check() ? 'Обновление скачано' : 'Стоит последняя версия'); } catch { setStatus('Не удалось проверить. Нужен интернет.'); } };
    return <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: insets.bottom + 30 }}>
        <Toggle label="Сразу сохранять фото" hint="Готовый снимок попадает в галерею телефона без лишних нажатий." value={settings.autoSave} onChange={autoSave => update({ autoSave })}/>
        <Toggle label="Звуки камеры" hint="Затвор, перемотка и щелчки. В запись видео они не попадают." value={settings.sounds} onChange={sounds => update({ sounds })}/>
        <Toggle label="Сетка" hint="Помогает держать горизонт. На снимке её не будет." value={settings.grid} onChange={grid => update({ grid })}/>
        <T face="title" size={22} style={{ marginTop: 28 }}>Версия {appUpdate.version}</T>
        {appUpdate.notes.map(n => <T key={n} size={16} color={table.soft} style={{ lineHeight: 21, marginTop: 6 }}>{n}</T>)}
        <View style={{ marginTop: 16, gap: 10 }}>{appUpdate.ready ? <Button icon="sparkles" label="Перезапустить и обновить" onPress={() => { void appUpdate.apply(); }}/> : <Button tone="line" icon="refresh" label="Проверить обновление" disabled={appUpdate.working} onPress={() => { void check(); }}/>}
            {!!status && <T size={16} color={table.soft}>{status}</T>}</View>
        <T size={15} color={table.soft} style={{ marginTop: 28, lineHeight: 20 }}>Снимки и видео обрабатываются на телефоне и никуда не отправляются. Без водяных знаков и без ограничения длины.</T>
    </ScrollView>;
}
