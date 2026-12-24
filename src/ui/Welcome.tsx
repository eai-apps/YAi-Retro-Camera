import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cameras } from '../cameras';
import { art } from './art';
import { Aurora, Button, Glass, T, table, useRoom } from './kit';

const shown = ['film-8', 'cam-94', 'polaroid', 'neon-84', 'album-72', 'clean'];
export function Welcome({ onStart }: { onStart: () => void }) {
    const insets = useSafeAreaInsets(), room = useRoom();
    return <View style={{ flex: 1, backgroundColor: table.ground }}><Aurora colors={['#C4571B', '#2B63C9']}/>
        <View style={{ flex: 1, width: room, alignSelf: 'center', paddingTop: insets.top + 34, paddingBottom: insets.bottom + 20, paddingHorizontal: 22 }}>
            <T face="title" size={44} style={{ lineHeight: 43 }}>Сними это так, будто сейчас 1988</T>
            <View style={{ flex: 1, justifyContent: 'center' }}><View style={s.grid}>{shown.map(id => <Glass key={id} radius={26} style={s.cell}><Image source={art[id]} style={{ width: '82%', height: '82%' }} resizeMode="contain"/></Glass>)}</View></View>
            <T size={18.5} color="#D5DAE3" style={{ lineHeight: 23, marginBottom: 20 }}>{cameras.length} камеры для фото и видео, а обычная съёмка без фильтра всегда под рукой. Снимай кусками и собирай фильм с музыкой прямо здесь.</T>
            <Button label="Взять камеру" name="Начать" onPress={onStart}/>
        </View></View>;
}
const s = StyleSheet.create({ grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }, cell: { width: '47%', height: 118, alignItems: 'center', justifyContent: 'center' } });
