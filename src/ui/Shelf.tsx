import React from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CameraProfile, cameras } from '../cameras';
import { art } from './art';
import { Page, T } from './kit';

const GROUPS: CameraProfile['group'][] = ['Кино', 'Плёнка', 'Кассета и цифра'];
export function Shelf({ visible, selected, onClose, onPick }: { visible: boolean; selected: string; onClose: () => void; onPick: (id: string) => void }) {
    const insets = useSafeAreaInsets();
    return <Page visible={visible} onClose={onClose} title="Полка камер" ground="#241B17" ink="#F3E9D8">
        <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
            {GROUPS.map(group => {
                const list = cameras.filter(c => c.group === group);
                const rows = Array.from({ length: Math.ceil(list.length / 2) }, (_, i) => list.slice(i * 2, i * 2 + 2));
                return <View key={group}>
                    <T face="title" size={21} color="#D9B98A" style={{ paddingHorizontal: 18, paddingTop: 16 }}>{group}</T>
                    {rows.map(row => <View key={row[0].id}>
                        <View style={s.row}>{row.map(c => <Pressable key={c.id} accessibilityRole="button" accessibilityLabel={`Камера ${c.name}`} accessibilityState={{ selected: c.id === selected }}
                            onPress={() => onPick(c.id)} style={({ pressed }) => [s.cell, { transform: [{ translateY: pressed ? 3 : 0 }] }]}>
                            {c.id === selected && <View style={[s.spot, { backgroundColor: c.skin.accent }]}/>}
                            <Image source={art[c.id]} style={s.art} resizeMode="contain"/>
                        </Pressable>)}{row.length === 1 && <View style={s.cell}/>}</View>
                        <LinearGradient colors={['#6B4B34', '#3F2B1E']} style={s.board}/>
                        <View style={s.row}>{row.map(c => <Pressable key={c.id} onPress={() => onPick(c.id)} style={s.caption} accessible={false}>
                            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 7 }}>
                                <T face="title" size={21} color={c.id === selected ? c.skin.accent : '#F3E9D8'}>{c.name}</T>
                                <T face="label" size={14} color="#BBA88F">{c.year}</T>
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
    spot: { position: 'absolute', bottom: 0, width: '78%', height: 104, borderRadius: 60, opacity: .16 },
    board: { height: 11, borderBottomWidth: 3, borderBottomColor: '#120C09' },
    caption: { flex: 1, paddingHorizontal: 8, paddingTop: 8, paddingBottom: 14 },
});
