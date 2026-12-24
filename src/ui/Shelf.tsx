import React from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CameraProfile, cameras } from '../cameras';
import { art } from './art';
import { Page, T } from './kit';

const GROUPS: CameraProfile['group'][] = ['Кино', 'Плёнка', 'Кассета и цифра', 'Необычные', 'Фотосессия'];
export function Shelf({ visible, selected, tried, favorites, onFavorite, onClose, onPick }: { visible: boolean; selected: string; tried: number; favorites: string[]; onFavorite: (id: string) => void; onClose: () => void; onPick: (id: string) => void }) {
    const insets = useSafeAreaInsets();
    return <Page visible={visible} onClose={onClose} title="Полка камер" ground="#241B17" ink="#F3E9D8">
        <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
            <T size={15} color="#BBA88F" style={{ paddingHorizontal: 18 }}>{tried >= cameras.length ? 'Ты попробовал все камеры. Коллекция собрана!' : `Попробовано ${tried} из ${cameras.length} камер`}</T>
            {(favorites.length ? ['Любимые' as const, ...GROUPS] : GROUPS).map(group => {
                const list = group === 'Любимые' ? cameras.filter(c => favorites.includes(c.id)) : cameras.filter(c => c.group === group);
                const rows = Array.from({ length: Math.ceil(list.length / 2) }, (_, i) => list.slice(i * 2, i * 2 + 2));
                return <View key={group}>
                    <T face="title" size={21} color="#D9B98A" style={{ paddingHorizontal: 18, paddingTop: 16 }}>{group}</T>
                    {rows.map(row => <View key={row[0].id}>
                        <View style={s.row}>{row.map(c => <Pressable key={c.id} accessibilityRole="button" accessibilityLabel={`Камера ${c.name}`} accessibilityState={{ selected: c.id === selected }}
                            onPress={() => onPick(c.id)} style={({ pressed }) => [s.cell, { transform: [{ translateY: pressed ? 3 : 0 }] }]}>
                            {c.id === selected && <LinearGradient colors={[c.skin.accent + '00', c.skin.accent + '3D']} style={s.spot}/>}
                            <Image source={art[c.id]} style={s.art} resizeMode="contain"/>
                        </Pressable>)}{row.length === 1 && <View style={s.cell}/>}</View>
                        <LinearGradient colors={['#6B4B34', '#3F2B1E']} style={s.board}/>
                        <View style={s.row}>{row.map(c => <Pressable key={c.id} onPress={() => onPick(c.id)} style={s.caption} accessible={false}>
                            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 7 }}>
                                <T face="title" size={21} color={c.id === selected ? c.skin.accent : '#F3E9D8'}>{c.name}</T>
                                <T face="label" size={14} color="#BBA88F" style={{ flex: 1 }}>{c.year}</T>
                                <Pressable accessibilityRole="button" accessibilityLabel={`Любимая камера ${c.name}`} accessibilityState={{ selected: favorites.includes(c.id) }} hitSlop={10} onPress={() => onFavorite(c.id)}><Ionicons name={favorites.includes(c.id) ? 'heart' : 'heart-outline'} size={20} color={favorites.includes(c.id) ? '#E8705F' : '#BBA88F'}/></Pressable>
                            </View>
                            <T size={14.5} color="#CDBDA6" style={{ lineHeight: 18, marginTop: 1 }}>{c.note}</T>
                        </Pressable>)}{row.length === 1 && <View style={s.caption}/>}</View>
                    </View>)}
                </View>;
            })}
        </ScrollView>
    </Page>;
}
const s = StyleSheet.create({
    row: { flexDirection: 'row', paddingHorizontal: 12 },
    cell: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: 148 },
    art: { width: '88%', height: 140, marginBottom: -3 },
    spot: { position: 'absolute', bottom: 0, left: 6, right: 6, height: 120 },
    board: { height: 11, borderBottomWidth: 3, borderBottomColor: '#120C09' },
    caption: { flex: 1, paddingHorizontal: 8, paddingTop: 8, paddingBottom: 14 },
});
