import React, { useState } from 'react';
import { Image, Linking, Platform, ScrollView, Share, View } from 'react-native';
import { Alert } from './speak';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cameras } from '../cameras';
import { AppUpdate, SITE } from '../features/useAppUpdate';
import { lastBuild } from '../features/filmExport';
import { tr } from '../i18n';
import { Button, T, table } from './kit';

const problem = (e: unknown) => Alert.alert('Не получилось', e instanceof Error ? e.message : String(e));
export function UpdateBox({ update }: { update: AppUpdate }) {
    const [status, setStatus] = useState('');
    const check = async () => { setStatus('Проверяем'); try { setStatus(await update.check() ? '' : 'У тебя последняя версия'); } catch { setStatus('Не удалось проверить. Нужен интернет.'); } };
    if (update.progress >= 0) return <View style={{ gap: 10 }}>
        <View style={{ height: 12, borderRadius: 6, backgroundColor: table.line, overflow: 'hidden' }}><View style={{ width: `${Math.max(2, update.progress)}%`, height: '100%', backgroundColor: table.red }}/></View>
        <T face="label" size={17} style={{ textAlign: 'center' }}>Скачиваем {update.apk?.version}, {update.progress}%</T>
        <Button tone="line" label="Остановить" onPress={() => { void update.stop(); }}/></View>;
    if (update.ready) return <View style={{ gap: 8 }}><T face="label" size={18}>Обновление уже здесь</T><Button icon="sparkles" label="Перезапустить и обновить" onPress={() => { void update.apply(); }}/></View>;
    if (update.apk) return <View style={{ gap: 8 }}>
        <T face="title" size={22}>Вышла версия {update.apk.version}</T>
        {update.apk.notes.map(n => <T key={n} size={16} color={table.soft} style={{ lineHeight: 21 }}>{n}</T>)}
        <Button icon={update.downloaded ? 'checkmark' : 'download-outline'} label={update.downloaded ? 'Установить' : `Скачать и установить, ${Math.round(update.apk.size / 1e6)} МБ`} onPress={() => { update.download().catch(problem); }}/>
        {update.tries > 0 && <><T size={16} style={{ lineHeight: 21, marginTop: 6 }}>Телефон не установил файл? Есть ещё два пути, снимки останутся на месте.</T>
            {!!update.trouble && <T raw size={14} color={table.soft}>{update.trouble}</T>}
            <Button tone="line" icon="construct-outline" label="Установить другим способом" onPress={() => { update.otherWay().catch(problem); }}/>
            <Button tone="line" icon="globe-outline" label="Скачать через браузер" onPress={() => { update.browser().catch(problem); }}/></>}
        <T size={15} color={table.soft} style={{ lineHeight: 20 }}>Снимки и черновики останутся. В первый раз Android спросит разрешение устанавливать из этого приложения: включи переключатель и вернись назад.</T></View>;
    return <View style={{ gap: 8 }}><Button tone="line" icon="refresh" label="Проверить обновление" disabled={update.working} onPress={() => { void check(); }}/>{!!status && <T size={16} color={table.soft} style={{ textAlign: 'center' }}>{status}</T>}</View>;
}
export function AboutPage({ update }: { update: AppUpdate }) {
    const insets = useSafeAreaInsets();
    const invite = () => Share.share({ message: `${tr('Снимаю на YAi Retro Camera: старая плёнка, кассеты, две камеры сразу и фильм прямо в телефоне.')} ${SITE}` });
    const head = (label: string) => <T face="title" size={22} style={{ marginTop: 28, marginBottom: 6 }}>{label}</T>;
    const line = (text: string) => <T key={text} size={16} color={table.soft} style={{ lineHeight: 22, marginBottom: 6 }}>{text}</T>;
    return <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: insets.bottom + 30 }}>
        <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center', marginTop: 8, marginBottom: 20 }}>
            <Image source={require('../../assets/brand/icon.png')} style={{ width: 84, height: 84, borderRadius: 20 }}/>
            <View style={{ flex: 1 }}><T face="title" size={26}>YAi Retro Camera</T><T face="label" size={17} color={table.soft}>Версия {update.version}</T></View>
        </View>
        <UpdateBox update={update}/>
        {!!lastBuild && <View style={{ marginTop: 14 }}>
            {line(`Последнее видео: ${lastBuild.film} с, собрано за ${lastBuild.seconds} с.`)}
            {lastBuild.road === 'long' && <T raw size={14} color={table.soft}>long road: {lastBuild.why}</T>}
        </View>}
        {head('Что нового')}{update.notes.filter(n => Platform.OS === 'android' || !n.includes('Xiaomi')).map(line)}
        {head('Что умеет')}
        {line(`${cameras.length} камеры и фильтра: от стеклянных пластин до первых смартфонов. Каждая снимает и фото, и видео.`)}
        {line('Одно видео с паузами: останови, поверни камеру на себя, продолжи. Или отдельные клипы и монтаж.')}
        {line('Вид и ты в одном кадре: окошко, кружок или экран пополам.')}
        {line('Каждый снимок хранится с негативом, поэтому камеру, рамку и фон можно менять сколько угодно раз.')}
        {Platform.OS === 'android' && <Button icon="gift-outline" tone="line" label="Отправить приложение другу" style={{ marginTop: 12 }} onPress={() => { invite().catch(problem); }}/>}
        <Button icon="globe-outline" tone="line" label="Сайт и инструкция" style={{ marginTop: 8 }} onPress={() => { Linking.openURL(SITE).catch(problem); }}/>
        {head('Твои данные')}
        {line('Снимки, видео, голос и музыка обрабатываются на телефоне и никуда не отправляются. Нет аккаунтов, рекламы и слежки.')}
        {line('Распознавание кадра и вырезание человека тоже работают без интернета. Он нужен только для проверки и загрузки новой версии с GitHub. GitHub при этом видит адрес подключения, как любой сайт.')}
        {line('Местоположение нужно, только если ты включишь город по GPS. Название города подсказывает служба карт телефона, для этого она получает координаты.')}
        {line('Камера нужна для съёмки, микрофон для звука и голоса за кадром. Удалишь приложение, удалятся и черновики. Сохранённое в галерею останется.')}
        {head('Лицензии')}
        {line('Плёнки, рисунки камер, звуки и мелодии сделаны для этого приложения. Открытые библиотеки: React Native, Expo, VisionCamera (MIT), Skia (BSD), AndroidX Media3, TensorFlow Lite, модели MediaPipe Selfie Segmentation и MobileNet (Apache 2.0). Шрифты: Onest, Fira Sans, Caveat, Pixelify Sans, DSEG (OFL).')}
        <Button tone="line" icon="open-outline" label="Полный список" onPress={() => { Linking.openURL('https://github.com/eai-apps/YAi-Retro-Camera/blob/beta/assets/LICENSES.md').catch(problem); }}/>
    </ScrollView>;
}
