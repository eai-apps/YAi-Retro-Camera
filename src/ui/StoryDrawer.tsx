import React from 'react';
import { Pressable, View } from 'react-native';
import { cameraById } from '../cameras';
import { stories, Story } from '../features/extras';
import { feel } from '../features/feel';
import { Button, plural, T, table } from './kit';

/** Ready scripts: the app says what to film, stops the camera itself and puts the film together. */
export function StoryDrawer({ current, onPick, onStop }: { current: Story | null; onPick: (story: Story) => void; onStop: () => void }) {
    return <View>
        <T face="title" size={24}>Снять по сюжету</T>
        <T size={16} color={table.soft} style={{ lineHeight: 21, marginBottom: 8 }}>Приложение подскажет каждый кадр, само остановит запись и соберёт фильм с титрами и музыкой. Между кадрами телефон можно убрать.</T>
        {current && <Button tone="line" icon="close" label={`Закончить «${current.label}» без сюжета`} style={{ marginBottom: 8 }} onPress={onStop}/>}
        {stories.map(s => <Pressable key={s.id} accessibilityRole="button" accessibilityLabel={`Сюжет ${s.label}`} accessibilityState={{ selected: current?.id === s.id }} onPress={() => { feel('dial'); onPick(s); }}
            style={{ borderWidth: 1.5, borderColor: current?.id === s.id ? table.ink : 'transparent', borderRadius: 7, paddingHorizontal: 12, paddingVertical: 9, marginHorizontal: -12 }}>
            <T face="label" size={18}>{s.label}</T><T size={15} color={table.soft} style={{ lineHeight: 19 }}>{s.hint} {plural(s.shots.length, 'кадр', 'кадра', 'кадров')}, {s.shots.reduce((a, x) => a + x.sec, 0)} секунд. Камера: {cameraById(s.shots[0].camera).name}.</T></Pressable>)}
    </View>;
}
