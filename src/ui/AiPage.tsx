import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Linking, Platform, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RetroExport } from '../../modules/retro-export';
import { editedNegative, encodeJpeg } from '../engine/develop';
import { aiGroups, aiPrompts, promptText, promptTitle } from '../features/aiPrompts';
import { feel } from '../features/feel';
import { Shot } from '../features/lab';
import { Alert, Pressable, TextInput } from './speak';
import { Sliding } from './Tuning';
import { Busy, Button, Chip, Page, T, table } from './kit';

const places = { chatgpt: { name: 'ChatGPT', site: 'https://chatgpt.com/' }, gemini: { name: 'Gemini', site: 'https://gemini.google.com/app' } } as const;
const apple = Platform.OS === 'ios';
/** Sends a photo and a ready request to the person's own AI app. Nothing is changed or uploaded here. */
export function AiPage({ shot, visible, onClose }: { shot: Shot; visible: boolean; onClose: () => void }) {
    const insets = useSafeAreaInsets();
    const [group, setGroup] = useState('eras'), [chosen, setChosen] = useState(''), [film, setFilm] = useState(!!shot.sheet), [text, setText] = useState(''), [busy, setBusy] = useState(false);
    const made = useRef<string[]>([]);
    useEffect(() => () => { const old = made.current; setTimeout(() => old.forEach(uri => { RetroExport.deleteSource(uri).catch(() => undefined); }), 60000); }, []);
    const list = useMemo(() => aiPrompts.filter(p => p.g === group), [group]);
    const pick = (id: string) => { feel('dial'); setChosen(id); setText(promptText(aiPrompts.find(p => p.id === id)!)); };
    const send = async (app: keyof typeof places, web = false) => {
        if (busy) return;
        setBusy(true);
        try {
            const place = places[app], data = film || shot.sheet ? '' : encodeJpeg(await editedNegative(shot, 2048), 92);
            const uri = data ? (await RetroExport.writeImage(data, 'print')).uri : shot.printUri;
            if (data) made.current.push(uri);
            // iPhone: the app is chosen in the system sheet, a site gets the words from the clipboard and the photo from the gallery.
            const how = await RetroExport.sendToAi(uri, text, apple && web ? 'site' : app);
            if (how === 'sent' || how === 'closed') return;
            // The app takes no pictures from others, or is not on this phone: the photo waits in the gallery.
            if (data) await RetroExport.writeImage(data, 'gallery');
            const waits = data ? 'Снимок лежит в галерее телефона, текст скопирован. Прикрепи снимок и вставь текст.' : 'Текст скопирован. Сохрани снимок в галерею, прикрепи его и вставь текст.';
            if (how === 'missing') Alert.alert(`Приложения ${place.name} нет на телефоне`, waits, [{ text: 'Закрыть', style: 'cancel' }, { text: 'Открыть сайт', onPress: () => { void Linking.openURL(place.site); } }]);
            else if (web) Alert.alert('Осталось прикрепить снимок', waits, [{ text: 'Закрыть', style: 'cancel' }, { text: 'Открыть сайт', onPress: () => { void Linking.openURL(place.site); } }]);
            else Alert.alert('Осталось прикрепить снимок', waits);
        } catch (e) { Alert.alert('Не получилось', e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
    };
    return <Page visible={visible} title="Снимок в нейросеть" onClose={onClose}>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: insets.bottom + (apple ? 230 : 180) }} keyboardShouldPersistTaps="handled">
            <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}><Image source={{ uri: film || shot.sheet ? shot.printUri : shot.editedUri ?? shot.negativeUri }} style={{ width: 96, height: 128, borderRadius: 14, backgroundColor: '#1A1E28' }} resizeMode="cover" resizeMethod="resize"/>
                <T size={15.5} color={table.soft} style={{ flex: 1, lineHeight: 20 }}>{apple ? 'Выбери, кем стать. Откроется меню «Поделиться»: нажми там ChatGPT или Gemini. Если текста в приложении нет, вставь его: он уже скопирован.' : 'Выбери, кем стать. Снимок и готовый текст откроются в твоём приложении ChatGPT или Gemini, там и появится новая картинка.'}</T></View>
            {!shot.sheet && <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}><Chip label="Чистый снимок" on={!film} onPress={() => setFilm(false)}/><Chip label="С плёнкой" on={film} onPress={() => setFilm(true)}/></View>}
            <View style={{ marginTop: 16 }}><Sliding>{aiGroups.map(g => <Chip key={g.id} label={promptTitle(g)} on={group === g.id} onPress={() => setGroup(g.id)}/>)}</Sliding></View>
            <View style={{ gap: 8, marginTop: 14 }}>{list.map(p => { const on = p.id === chosen; return <View key={p.id} style={[s.card, on && { borderColor: '#FF9D4D', backgroundColor: '#FFFFFF1C' }]}>
                <Pressable accessibilityRole="button" accessibilityLabel={`Промпт ${promptTitle(p)}`} accessibilityState={{ selected: on }} onPress={() => pick(p.id)} style={s.head}><T face="label" size={17.5} style={{ flex: 1 }}>{promptTitle(p)}</T><Ionicons name={on ? 'checkmark-circle' : 'chevron-down'} size={21} color={on ? '#FF9D4D' : table.soft}/></Pressable>
                {on && <TextInput accessibilityLabel="Текст для нейросети" multiline value={text} onChangeText={setText} style={s.text}/>}
            </View>; })}</View>
            <T size={14.5} color={table.soft} style={{ lineHeight: 19, marginTop: 16 }}>Картинку делает не наше приложение, а сервис, где ты входишь со своим аккаунтом. Доступ мы не выдаём. Сколько картинок бесплатно, решает сам сервис. Отправляй только свои снимки или снимки людей, которые согласны.</T>
        </ScrollView>
        <View style={[s.dock, { paddingBottom: insets.bottom + 12 }]}>
            {apple ? <><Button icon="share-outline" disabled={!text.trim() || busy} label="Отправить в приложение" onPress={() => { void send('chatgpt'); }}/>
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}><Button tone="line" style={{ flex: 1 }} disabled={!text.trim() || busy} label="Сайт ChatGPT" name="Открыть сайт ChatGPT" onPress={() => { void send('chatgpt', true); }}/><Button tone="line" style={{ flex: 1 }} disabled={!text.trim() || busy} label="Сайт Gemini" name="Открыть сайт Gemini" onPress={() => { void send('gemini', true); }}/></View></>
                : <View style={{ flexDirection: 'row', gap: 8 }}><Button style={{ flex: 1 }} disabled={!text.trim() || busy} label="В ChatGPT" onPress={() => { void send('chatgpt'); }}/><Button style={{ flex: 1 }} disabled={!text.trim() || busy} label="В Gemini" onPress={() => { void send('gemini'); }}/></View>}
            {!text.trim() && <T size={14.5} color={table.soft} style={{ textAlign: 'center', marginTop: 8 }}>Сначала выбери образ</T>}
        </View>
        {busy && <Busy label="Готовим снимок"/>}
    </Page>;
}
const s = StyleSheet.create({
    card: { borderRadius: 18, borderWidth: 1.5, borderColor: '#FFFFFF1F', backgroundColor: '#FFFFFF10' },
    head: { minHeight: 52, paddingHorizontal: 15, flexDirection: 'row', alignItems: 'center', gap: 10 },
    text: { marginHorizontal: 15, marginBottom: 14, fontFamily: 'ui', fontSize: 15.5, lineHeight: 21, color: table.ink, padding: 0, textAlignVertical: 'top' },
    dock: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 14, paddingTop: 12, backgroundColor: '#0E1016F2', borderTopWidth: 1, borderTopColor: table.line },
});
