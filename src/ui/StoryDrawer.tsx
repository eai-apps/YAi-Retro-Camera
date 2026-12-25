import React, { useState } from 'react';
import { View } from 'react-native';
import { cameraById } from '../cameras';
import { stories, Story, storyLength, storySeconds } from '../features/extras';
import { feel } from '../features/feel';
import { Button, Chip, Chips, plural, T, table } from './kit';
import { Pressable } from './speak';

/** Ready scripts: the app says what to film, stops the camera itself and puts the film together. */
export function StoryDrawer({ current, onPick, onStop }: { current: Story | null; onPick: (story: Story) => void; onStop: () => void }) {
    const [length, setLength] = useState<0 | 1 | 2>(current ? storyLength(current) : 0);
    return <View>
        <T size={16} color={table.soft} style={{ lineHeight: 21, marginBottom: 12 }}>Приложение подскажет каждый кадр, само остановит запись и соберёт фильм с титрами и музыкой. Между кадрами телефон можно убрать.</T>
        {current && <Button tone="line" icon="close" label={`Закончить «${current.label}» без сюжета`} style={{ marginBottom: 12 }} onPress={onStop}/>}
        <Chips>{(['До 20 секунд', 'Полминуты', 'Целая минута'] as const).map((label, i) => <Chip key={label} label={label} on={length === i} onPress={() => setLength(i as 0 | 1 | 2)}/>)}</Chips>
        <View style={{ height: 8 }}/>
        {stories.filter(s => storyLength(s) === length).map(s => <Pressable key={s.id} accessibilityRole="button" accessibilityLabel={`Сюжет ${s.label}`} accessibilityState={{ selected: current?.id === s.id }} onPress={() => { feel('dial'); onPick(s); }}
            style={{ borderWidth: 1.5, borderColor: current?.id === s.id ? table.ink : 'transparent', borderRadius: 18, paddingHorizontal: 12, paddingVertical: 9, marginHorizontal: -12 }}>
            <T face="label" size={18}>{s.label}</T><T size={15} color={table.soft} style={{ lineHeight: 19 }}>{s.hint}</T>
            <T size={14} color={table.soft}>{`${plural(s.shots.length, 'кадр', 'кадра', 'кадров')}, ${storySeconds(s)} секунд. Камера: ${cameraById(s.shots[0].camera).name}`}</T></Pressable>)}
    </View>;
}
