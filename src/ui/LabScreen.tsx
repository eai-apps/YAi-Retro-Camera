import React, { useEffect, useState } from 'react';
import { Alert, FlatList, Image, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RetroExport } from '../../modules/retro-export';
import { cameraById, cameras, Paper } from '../cameras';
import { Shot } from '../features/lab';
import { Lab } from '../features/useLab';
import { art } from './art';
import { papers, Strength } from './FilmDrawer';
import { Busy, Button, Chip, Chips, Field, Page, plural, T, table } from './kit';

const problem = (e: unknown) => Alert.alert('Не получилось', e instanceof Error ? e.message : String(e));
/** Light table with every print; a negative can be printed again on any camera. */
export function LabScreen({ visible, lab, openId, current, onClose }: { visible: boolean; lab: Lab; openId: string; current: string; onClose: () => void }) {
    const insets = useSafeAreaInsets(), { width } = useWindowDimensions();
    const [picked, setPicked] = useState<string[] | null>(null);
    const [open, setOpen] = useState('');
    const [busy, setBusy] = useState('');
    useEffect(() => { if (visible) { setOpen(openId); setPicked(null); } }, [visible, openId]);
    const run = async (label: string, work: () => Promise<unknown>) => { setBusy(label); try { await work(); } catch (e) { problem(e); } finally { setBusy(''); } };
    const shot = lab.shots.find(s => s.id === open);
    const cell = (width - 12 * 4) / 3;
    const bring = () => run('Печатаем снимки', async () => {
        const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: 12, quality: 1 });
        if (result.canceled) return;
        for (const asset of result.assets) {
            const item = await RetroExport.importMedia(asset.uri, 'photo');
            const camera = cameraById(current);
            await lab.add({ negativeUri: item.uri, cameraId: camera.id, strength: 1, exposure: 0, aspect: '3:4', paper: 'none', caption: '', stamp: null, seed: Date.now() % 100000 }, Date.now(), false);
        }
    });
    const sheet = (paper: Paper) => run('Печатаем лист', async () => { const made = await lab.sheet(picked!, paper, ''); setPicked(null); setOpen(made.id); });
    const removeMany = (ids: string[], after: () => void) => Alert.alert(ids.length === 1 ? 'Удалить снимок?' : `Удалить ${plural(ids.length, 'снимок', 'снимка', 'снимков')}?`, 'Негатив исчезнет из лаборатории. То, что уже сохранено в галерею телефона, останется.',
        [{ text: 'Оставить', style: 'cancel' }, { text: 'Удалить', style: 'destructive', onPress: () => { after(); void run('Удаляем', () => lab.remove(ids)); } }]);
    return <Page visible={visible} title={shot ? cameraById(shot.cameraId).name : 'Лаборатория'} onClose={shot && !openId ? () => setOpen('') : onClose}
        right={!shot && lab.shots.length > 1 ? <Pressable accessibilityRole="button" hitSlop={10} onPress={() => setPicked(p => p ? null : [])} style={{ padding: 10 }}><T face="label" size={17}>{picked ? 'Готово' : 'Выбрать'}</T></Pressable> : undefined}>
        {shot ? <Print key={shot.id} shot={shot} lab={lab} run={run} onDelete={() => removeMany([shot.id], () => setOpen(''))} bottom={insets.bottom}/> : <>
            <FlatList data={lab.shots} numColumns={3} keyExtractor={x => x.id} extraData={picked} contentContainerStyle={{ padding: 12, paddingBottom: insets.bottom + 110 }} columnWrapperStyle={{ gap: 12, marginBottom: 12 }}
                ListEmptyComponent={<View style={s.none}><T face="title" size={24}>Здесь будут твои снимки</T><T size={17} color={table.soft} style={{ textAlign: 'center', lineHeight: 23 }}>Каждый кадр хранится вместе с негативом. Его можно в любой момент перепечатать на другой камере.</T></View>}
                renderItem={({ item }) => { const at = picked?.indexOf(item.id) ?? -1; return <Pressable accessibilityRole="button" accessibilityLabel={`Снимок, ${cameraById(item.cameraId).name}`} onLongPress={() => setPicked([item.id])}
                    onPress={() => picked ? setPicked(at >= 0 ? picked.filter(x => x !== item.id) : [...picked, item.id]) : setOpen(item.id)} style={{ width: cell, height: cell * 1.33, backgroundColor: item.paper === 'none' ? '#D8D1C2' : 'transparent' }}>
                    <Image source={{ uri: item.printUri }} style={{ flex: 1 }} resizeMode={item.paper === 'none' ? 'cover' : 'contain'}/>
                    {at >= 0 && <View style={s.chosen}><View style={s.number}><T face="label" size={16} color="#fff">{at + 1}</T></View></View>}
                </Pressable>; }}/>
            <View style={[s.dock, { paddingBottom: insets.bottom + 12 }]}>{picked ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                <Button icon="grid-outline" label="Контактный лист" disabled={picked.length < 2 || picked.length > 12} onPress={() => { void sheet('contact'); }}/>
                <Button icon="albums-outline" tone="line" label="Лента из 4" disabled={picked.length !== 4} onPress={() => { void sheet('booth'); }}/>
                <Button icon="share-outline" tone="line" label="Поделиться" disabled={!picked.length} onPress={() => { void run('Готовим', () => RetroExport.share(picked.map(id => lab.shots.find(x => x.id === id)!.printUri))); }}/>
                <Button icon="trash-outline" tone="danger" label="Удалить" disabled={!picked.length} onPress={() => removeMany(picked, () => setPicked(null))}/>
            </ScrollView> : <Button icon="add" label="Перепечатать фото из галереи" onPress={() => { void bring(); }}/>}</View>
        </>}
        {!!busy && <Busy label={busy}/>}
    </Page>;
}
function Print({ shot, lab, run, onDelete, bottom }: { shot: Shot; lab: Lab; run: (label: string, work: () => Promise<unknown>) => Promise<void>; onDelete: () => void; bottom: number }) {
    const { height } = useWindowDimensions();
    const [caption, setCaption] = useState(shot.caption);
    const again = (patch: Parameters<Lab['reprint']>[1]) => { void run('Печатаем заново', () => lab.reprint(shot.id, patch)); };
    return <ScrollView contentContainerStyle={{ paddingBottom: bottom + 24 }} keyboardShouldPersistTaps="handled">
        <View style={{ height: height * .5, marginHorizontal: 14 }}><Image accessibilityLabel="Готовый снимок" source={{ uri: shot.printUri }} style={s.big} resizeMode="contain"/></View>
        <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingTop: 14 }}>
            <Button style={{ flex: 1 }} icon={shot.saved ? 'checkmark' : 'download-outline'} label={shot.saved ? 'В галерее' : 'Сохранить'} disabled={shot.saved} onPress={() => { void run('Сохраняем в полном размере', () => lab.saveToGallery(shot.id)); }}/>
            <Button style={{ flex: 1.2 }} icon="share-outline" tone="line" label="Поделиться" onPress={() => { void run('Готовим', () => RetroExport.share([shot.printUri])); }}/>
            <Button icon="trash-outline" tone="danger" label="" onPress={onDelete}/>
        </View>
        {!shot.sheet && <>
            <T face="label" size={17} style={{ paddingHorizontal: 14, marginTop: 18, marginBottom: 6 }}>Перепечатать на другой камере</T>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 10 }}>{cameras.map(c => <Pressable key={c.id} accessibilityRole="button" accessibilityLabel={`Печать на ${c.name}`} accessibilityState={{ selected: c.id === shot.cameraId }}
                onPress={() => { if (c.id !== shot.cameraId) again({ cameraId: c.id, stamp: null }); }} style={[s.option, c.id === shot.cameraId && { backgroundColor: table.card, borderColor: table.ink }]}>
                <Image source={art[c.id]} style={{ width: 78, height: 62 }} resizeMode="contain"/><T face="label" size={14} numberOfLines={1}>{c.name}</T></Pressable>)}</ScrollView>
            <View style={{ paddingHorizontal: 14 }}>
                <Field label="Сила плёнки"><Strength value={shot.strength} onChange={strength => again({ strength })}/></Field>
                <Field label="Бумага"><Chips>{papers.map(p => <Chip key={p.id} label={p.label} on={shot.paper === p.id} onPress={() => again({ paper: p.id })}/>)}</Chips>
                    {shot.paper !== 'none' && <TextInput accessibilityLabel="Подпись на снимке" value={caption} onChangeText={setCaption} onEndEditing={() => { if (caption !== shot.caption) again({ caption }); }} maxLength={40} placeholder="Подпись от руки" placeholderTextColor={table.soft} style={s.input}/>}</Field>
            </View>
        </>}
    </ScrollView>;
}
const s = StyleSheet.create({
    none: { alignItems: 'center', gap: 10, paddingTop: 110, paddingHorizontal: 34 },
    chosen: { ...StyleSheet.absoluteFillObject, borderWidth: 4, borderColor: table.red, alignItems: 'flex-end', padding: 6 },
    number: { minWidth: 26, height: 26, backgroundColor: table.red, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
    dock: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 14, paddingTop: 12, backgroundColor: '#E8E3D7F5', borderTopWidth: 1, borderTopColor: table.line },
    big: { flex: 1, width: '100%' },
    option: { width: 98, alignItems: 'center', paddingVertical: 7, borderRadius: 7, borderWidth: 1.5, borderColor: 'transparent' },
    input: { marginTop: 10, minHeight: 48, borderWidth: 1.5, borderColor: table.line, borderRadius: 6, paddingHorizontal: 14, fontFamily: 'hand', fontSize: 22, color: table.ink, backgroundColor: table.card },
});
