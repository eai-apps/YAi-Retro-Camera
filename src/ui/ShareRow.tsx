import React, { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { RetroExport } from '../../modules/retro-export';
import { Glass, IconName, T } from './kit';
import { Alert, Pressable } from './speak';

const names: Record<string, { label: string; icon: IconName; color: string }> = {
    instagram: { label: 'Instagram', icon: 'logo-instagram', color: '#E95AA0' }, telegram: { label: 'Telegram', icon: 'paper-plane', color: '#4CB4EE' }, whatsapp: { label: 'WhatsApp', icon: 'logo-whatsapp', color: '#4BD86B' },
    youtube: { label: 'YouTube', icon: 'logo-youtube', color: '#FF5148' }, tiktok: { label: 'TikTok', icon: 'logo-tiktok', color: '#F5F6F8' }, viber: { label: 'Viber', icon: 'call', color: '#9B7BF2' }, vk: { label: 'VK', icon: 'logo-vk', color: '#5B9BF5' },
};
/** One tap to the apps people really send films to, and everything else behind «Ещё». */
export function ShareRow({ uris }: { uris: () => string[] }) {
    const [apps, setApps] = useState<string[]>([]);
    useEffect(() => { RetroExport.shareApps().then(list => setApps(list.filter(a => names[a]))).catch(() => undefined); }, []);
    const send = (app: string) => { (app ? RetroExport.shareTo(uris(), app) : RetroExport.share(uris())).catch((e: unknown) => Alert.alert('Не получилось', e instanceof Error ? e.message : String(e))); };
    const one = (key: string, label: string, icon: IconName, color: string) => <Pressable key={key || 'more'} accessibilityRole="button" accessibilityLabel={key ? `Отправить в ${label}` : 'Поделиться'} onPress={() => send(key)} style={({ pressed }) => ({ alignItems: 'center', gap: 5, width: 74, opacity: pressed ? .7 : 1 })}>
        <Glass radius={27} style={{ width: 54, height: 54, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={icon} size={26} color={color}/></Glass><T face="label" size={13} numberOfLines={1}>{label}</T></Pressable>;
    return <View><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 10, flexGrow: 1, justifyContent: 'center' }}>{apps.map(a => one(a, names[a].label, names[a].icon, names[a].color))}{one('', apps.length ? 'Ещё' : 'Поделиться', 'share-social', '#F5F6F8')}</ScrollView></View>;
}
