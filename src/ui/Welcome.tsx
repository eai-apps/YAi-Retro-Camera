import React from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cameraById } from '../cameras';
import { art } from './art';
import { Leather, T } from './kit';

export function Welcome({ onStart }: { onStart: () => void }) {
    const insets = useSafeAreaInsets();
    const board = <LinearGradient colors={['#7A563B', '#442E20']} style={s.board}/>;
    return <Leather skin={cameraById('film-8').skin} style={{ flex: 1, paddingTop: insets.top + 26, paddingBottom: insets.bottom + 22 }}>
        <T face="title" size={46} color="#F6EAD6" style={s.title}>Сними это так, будто сейчас 1988</T>
        <View style={{ flex: 1, justifyContent: 'center' }}>
            <View style={s.row}><Image source={art['polaroid']} style={s.camera} resizeMode="contain"/><Image source={art['film-8']} style={s.camera} resizeMode="contain"/></View>{board}
            <View style={s.row}><Image source={art['vhs-80']} style={s.camera} resizeMode="contain"/><Image source={art['album-72']} style={s.camera} resizeMode="contain"/></View>{board}
        </View>
        <T size={19} color="#EBDCC4" style={s.text}>Двадцать восемь камер для фото и видео. Снимай кусками когда угодно, собирай фильм с музыкой, превращай снимки в кино.</T>
        <Pressable accessibilityRole="button" accessibilityLabel="Начать" onPress={onStart} style={({ pressed }) => [s.button, { opacity: pressed ? .8 : 1 }]}><T face="title" size={24} color="#2A1A10">Взять камеру</T></Pressable>
    </Leather>;
}
const s = StyleSheet.create({
    title: { paddingHorizontal: 24, lineHeight: 48 },
    row: { flexDirection: 'row', paddingHorizontal: 14, height: '38%', maxHeight: 190, alignItems: 'flex-end' },
    camera: { flex: 1, height: '100%', marginBottom: -4 },
    board: { height: 12, borderBottomWidth: 3, borderBottomColor: '#160D08' },
    text: { paddingHorizontal: 24, lineHeight: 25, marginBottom: 20 },
    button: { marginHorizontal: 24, minHeight: 60, borderRadius: 8, backgroundColor: '#F0A33A', alignItems: 'center', justifyContent: 'center' },
});
