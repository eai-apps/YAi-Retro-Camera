import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Image, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CameraProfile, cameras, nameOf } from '../cameras';
import { feel } from '../features/feel';
import { sceneAdvice, SceneKind } from '../features/scene';
import { Button, Glass, Page, T, table, useWideRoom } from './kit';
import { art } from './art';
import { looks } from './looks';
import { Pressable } from './speak';

type Tab = 'Все' | 'Избранное' | 'Недавние' | CameraProfile['group'];
export const groups: CameraProfile['group'][] = ['Старые снимки', 'Кино', 'Плёнка', 'Кассета и цифра', 'Старые телефоны', 'Необычные', 'Фотосессия', 'Фильтры'];
/** Every filter and camera on the whole screen, each shown on a real photo. */
export function Shelf({ visible, selected, tried, favorites, recent, short, onShort, advice, advising, onAdvice, onFavorite, onClose, onPick }: { visible: boolean; selected: string; tried: number; favorites: string[]; recent: string[]; /** the row under the finder is short */ short: boolean; onShort: (on: boolean) => void; advice: SceneKind | null; advising: boolean; /** missing where the phone has no recognition */ onAdvice?: () => void; onFavorite: (id: string) => void; onClose: () => void; onPick: (id: string) => void }) {
    const insets = useSafeAreaInsets(), room = useWideRoom(), [tab, setTab] = useState<Tab>('Все'), list = useRef<FlatList>(null);
    const columns = room > 860 ? 6 : room > 700 ? 5 : room > 560 ? 4 : 3, size = (room - 24 - 10 * (columns - 1)) / columns;
    const tabs: Tab[] = ['Все', 'Избранное', 'Недавние', ...groups];
    const shown = useMemo(() => {
        const clean = cameras.filter(c => c.id === 'clean');
        if (tab === 'Все') return [...clean, ...groups.flatMap(g => cameras.filter(c => c.group === g))];
        if (tab === 'Недавние') return recent.map(id => cameras.find(c => c.id === id)!);
        return tab === 'Избранное' ? cameras.filter(c => favorites.includes(c.id)) : [...tab === 'Фильтры' ? clean : [], ...cameras.filter(c => c.group === tab)];
    }, [tab, favorites, recent]);
    useEffect(() => { list.current?.scrollToOffset({ offset: 0, animated: false }); }, [tab]);
    const chosen = cameras.find(c => c.id === selected)!;
    return <Page wide visible={visible} onClose={onClose} title="Камеры и фильтры">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 12, paddingBottom: 10 }}>{tabs.map(t => <Pressable key={t} accessibilityRole="button" accessibilityLabel={`Раздел ${t}`} accessibilityState={{ selected: t === tab }} onPress={() => { feel('dial', 'light'); setTab(t); }}
            style={[s.tab, t === tab && { backgroundColor: table.ink, borderColor: table.ink }]}><T face="label" size={16} color={t === tab ? table.onInk : table.ink}>{t}</T></Pressable>)}</ScrollView>
        <FlatList ref={list} key={columns} data={shown} numColumns={columns} keyExtractor={c => c.id} extraData={[selected, favorites, advice]} initialNumToRender={12} columnWrapperStyle={{ gap: 10, paddingHorizontal: 12, marginBottom: 14 }} contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
            ListHeaderComponent={<View style={{ paddingHorizontal: 12, marginBottom: 12, gap: 10 }}>
                {onAdvice && tab === 'Все' && <Glass radius={20} style={{ padding: 12, gap: 10 }}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><Ionicons name="sparkles" size={22} color="#FFC65C"/><View style={{ flex: 1 }}><T face="label" size={17}>{advice ? `Вижу ${sceneAdvice[advice].label}. Попробуй эти` : 'ИИ подберёт фильтр'}</T>
                    {!advice && <T size={14.5} color={table.soft} style={{ lineHeight: 18 }}>Посмотрит на то, что сейчас в кадре. Работает на телефоне, без интернета и бесплатно.</T>}</View>
                    <Button tone={advice ? 'line' : 'ink'} label={advising ? 'Смотрю' : advice ? 'Ещё раз' : 'Подобрать'} disabled={advising} onPress={onAdvice}/></View>
                    {advice && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>{sceneAdvice[advice].cameras.map(id => cameras.find(c => c.id === id)!).map(c => <Pressable key={c.id} accessibilityRole="button" accessibilityLabel={`Совет ${c.name}`} onPress={() => onPick(c.id)} style={{ width: 92 }}><Image source={looks[c.id]} style={{ width: 92, height: 115, borderRadius: 14 }}/><T face="label" size={13.5} numberOfLines={1} style={{ marginTop: 4, textAlign: 'center' }}>{nameOf(c)}</T></Pressable>)}</ScrollView>}</Glass>}
                {tab === 'Все' && <Glass radius={20} style={s.now}>{art[chosen.id] ? <Image source={art[chosen.id]} style={{ width: 112, height: 96 }} resizeMode="contain"/> : <Image source={looks[chosen.id]} style={{ width: 76, height: 95, borderRadius: 12 }}/>}
                    <View style={{ flex: 1 }}><T face="title" size={20} numberOfLines={2}>{nameOf(chosen)}</T>{chosen.year !== 'сейчас' && <T face="label" size={15} color={chosen.skin.accent}>{chosen.year}</T>}<T size={15} color={table.soft} style={{ lineHeight: 19, marginTop: 2 }}>{chosen.note}</T></View></Glass>}
                {tab === 'Избранное' && favorites.length > 0 && <View style={{ flexDirection: 'row' }}><Button tone={short ? 'ink' : 'line'} label={short ? 'В ленте только мои' : 'Оставить в ленте только мои'} onPress={() => onShort(!short)}/></View>}
                <T size={15} color={table.soft} style={{ lineHeight: 19, paddingHorizontal: 2 }}>{tab === 'Все' ? 'На каждой карточке настоящий пример: так эта камера снимает один и тот же вид.' : tab === 'Старые снимки' ? 'По настоящим старым фотографиям: пластинки, выцветшие отпечатки, карточки из альбомов. С каждой идёт рамка её времени.' : tab === 'Старые телефоны' ? 'Как снимали телефоны от кнопочных до первых сенсорных: их разрешение, цвет, рывки и звук.' : tab === 'Избранное' ? favorites.length ? 'Твои камеры. В ленте на экране съёмки кнопка «Мои» оставит только их и недавние.' : 'Пока пусто. Нажми сердечко на карточке камеры или подержи палец на камере в ленте.' : tab === 'Недавние' ? recent.length ? 'Камеры, которые ты брал последними.' : 'Здесь появятся камеры, которые ты выберешь.' : tab === 'Фильтры' ? 'Готовый цвет для обычной съёмки, без зерна и царапин.' : `Опробовано ${tried} из ${cameras.length}`}</T></View>}
            renderItem={({ item: c }) => { const on = c.id === selected, liked = favorites.includes(c.id); return <View style={{ width: size }}>
                <Pressable accessibilityRole="button" accessibilityLabel={`Камера ${c.name}`} accessibilityState={{ selected: on }} onPress={() => onPick(c.id)} style={({ pressed }) => ({ opacity: pressed ? .75 : 1 })}>
                    <View style={[s.cell, { height: size * 1.25 }, on && { borderColor: c.skin.accent }]}>{/* A bundled picture keeps its own size unless both sides are given. */}<Image source={looks[c.id]} style={{ width: '100%', height: '100%' }} resizeMode="cover"/>
                        <LinearGradient colors={['#00000000', '#000000B8']} style={s.shade}/>{!!art[c.id] && <Image source={art[c.id]} style={{ position: 'absolute', left: 4, bottom: 4, width: size * .5, height: size * .43 }} resizeMode="contain"/>}{c.year !== 'сейчас' && <T face="label" size={13} color="#fff" style={s.year}>{c.year}</T>}</View>
                    <T face="label" size={14.5} numberOfLines={2} color={on ? c.skin.accent : table.ink} style={{ marginTop: 5, lineHeight: 16 }}>{nameOf(c)}</T></Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={`Любимая камера ${c.name}`} accessibilityState={{ selected: liked }} hitSlop={6} onPress={() => onFavorite(c.id)} style={s.heart}><Ionicons name={liked ? 'heart' : 'heart-outline'} size={18} color={liked ? '#FF6B5E' : '#fff'}/></Pressable></View>; }}/>
    </Page>;
}
const s = StyleSheet.create({
    tab: { height: 38, borderRadius: 19, paddingHorizontal: 15, borderWidth: 1, borderColor: '#FFFFFF2E', backgroundColor: '#FFFFFF12', justifyContent: 'center' },
    cell: { borderRadius: 18, overflow: 'hidden', borderWidth: 2.5, borderColor: 'transparent', backgroundColor: '#262A34' },
    shade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 64 },
    year: { position: 'absolute', right: 8, bottom: 6 },
    now: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 12 },
    heart: { position: 'absolute', right: 5, top: 5, width: 32, height: 32, borderRadius: 16, backgroundColor: '#0006', alignItems: 'center', justifyContent: 'center' },
});
