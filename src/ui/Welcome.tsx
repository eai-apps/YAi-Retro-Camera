import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cameras } from '../cameras';
import { looks } from './looks';
import { language, langs, Lang } from '../i18n';
import { Pressable } from './speak';
import { Aurora, Button, Glass, T, table, useRoom } from './kit';

const shown = ['film-8', 'cam-94', 'polaroid', 'neon-84', 'album-72', 'clean'];
export function Welcome({ onStart, onLanguage }: { onStart: () => void; onLanguage: (l: Lang) => void }) {
    const insets = useSafeAreaInsets(), room = useRoom();
    return <View style={{ flex: 1, backgroundColor: table.ground }}><Aurora colors={['#C4571B', '#2B63C9']}/>
        <View style={{ flex: 1, width: room, alignSelf: 'center', paddingTop: insets.top + 34, paddingBottom: insets.bottom + 20, paddingHorizontal: 22 }}>
            <View style={{ flexDirection: 'row', gap: 6, marginBottom: 20, marginTop: -14 }}>{langs.map(l => { const on = l.id === language(); return <Pressable key={l.id} accessibilityRole="button" accessibilityLabel={l.label} accessibilityState={{ selected: on }} onPress={() => onLanguage(l.id)} style={{ flex: 1, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? '#F5F6F8' : '#FFFFFF17' }}><T raw face="label" size={14.5} numberOfLines={1} color={on ? table.onInk : table.ink}>{l.label}</T></Pressable>; })}</View>
            <T face="title" size={44} style={{ lineHeight: 43 }}>Сними это так, будто сейчас 1988</T>
            <View style={{ flex: 1, justifyContent: 'center' }}><View style={s.grid}>{shown.map(id => <Glass key={id} radius={26} style={s.cell}><Image source={looks[id]} style={{ width: '100%', height: '100%' }} resizeMode="cover"/></Glass>)}</View></View>
            <T size={18.5} color="#D5DAE3" style={{ lineHeight: 23, marginBottom: 20 }}>{`${cameras.length} камер и фильтров для фото и видео. Обычная съёмка, две камеры сразу, пауза и продолжение, фильм с музыкой прямо в телефоне.`}</T>
            <Button label="Взять камеру" name="Начать" onPress={onStart}/>
        </View></View>;
}
const s = StyleSheet.create({ grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }, cell: { width: '47%', height: 118, alignItems: 'center', justifyContent: 'center' } });
