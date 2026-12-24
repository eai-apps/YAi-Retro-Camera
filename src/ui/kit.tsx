import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, BackHandler, Easing, Image, Platform, Pressable, ScrollView, StyleProp, StyleSheet, Text, TextStyle, View, ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BodySkin } from '../cameras';
import { tap } from '../features/feel';

export type IconName = React.ComponentProps<typeof Ionicons>['name'];
export const table = { ground: '#E8E3D7', card: '#F8F5EC', ink: '#26211D', soft: '#6B6259', line: '#CFC7B6', red: '#B5372B', gold: '#9A6A17' };

/** Grip covering of the current camera. */
export function Leather({ skin, style, children }: { skin: BodySkin; style?: StyleProp<ViewStyle>; children?: React.ReactNode }) {
    return <View style={[{ overflow: 'hidden', backgroundColor: skin.leather[1] }, style]}>
        <LinearGradient colors={skin.leather} style={StyleSheet.absoluteFill}/>
        <Image source={require('../../assets/brand/leather.png')} resizeMode="repeat" style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', opacity: .34 }}/>
        {children}
    </View>;
}
/** Machined top plate. */
export function Plate({ skin, style, children }: { skin: BodySkin; style?: StyleProp<ViewStyle>; children?: React.ReactNode }) {
    return <View style={style}>
        <LinearGradient colors={[skin.plate[0], skin.plate[1]]} style={StyleSheet.absoluteFill}/>
        <View style={[StyleSheet.absoluteFill, { borderBottomWidth: 2, borderBottomColor: '#0008' }]} pointerEvents="none"/>
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 2, height: 1, backgroundColor: '#FFF5' }} pointerEvents="none"/>
        {children}
    </View>;
}
export function T({ children, style, face = 'body', size = 16, color = table.ink, ...rest }: React.ComponentProps<typeof Text> & { face?: 'title' | 'label' | 'body' | 'hand' | 'pixel' | 'segment'; size?: number; color?: string }) {
    return <Text {...rest} maxFontSizeMultiplier={1.25} style={[{ fontFamily: face, fontSize: size, color }, style as StyleProp<TextStyle>]}>{children}</Text>;
}
export function Tool({ icon, label, on, color, accent, disabled, onPress }: { icon: IconName; label: string; on?: boolean; color: string; accent: string; disabled?: boolean; onPress: () => void }) {
    return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!on, disabled }} disabled={disabled} hitSlop={4}
        onPress={() => { tap(); onPress(); }} style={({ pressed }) => [s.tool, { opacity: disabled ? .35 : pressed ? .6 : 1 }]}>
        <Ionicons name={icon} size={23} color={on ? accent : color}/>
        <T face="label" size={13} color={on ? accent : color} numberOfLines={1}>{label}</T>
    </Pressable>;
}
export function Chip({ label, on, onPress, disabled, dark }: { label: string; on?: boolean; onPress: () => void; disabled?: boolean; dark?: boolean }) {
    const ink = dark ? '#F2EADB' : table.ink;
    return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!on, disabled }} disabled={disabled} onPress={() => { tap(); onPress(); }}
        style={({ pressed }) => [s.chip, { borderColor: on ? ink : dark ? '#FFFFFF3A' : table.line, backgroundColor: on ? ink : 'transparent', opacity: disabled ? .35 : pressed ? .7 : 1 }]}>
        <T face="label" size={16} color={on ? dark ? '#1E1815' : table.card : ink}>{label}</T>
    </Pressable>;
}
export function Button({ label, icon, onPress, disabled, tone = 'ink', style }: { label: string; icon?: IconName; onPress: () => void; disabled?: boolean; tone?: 'ink' | 'line' | 'danger'; style?: StyleProp<ViewStyle> }) {
    const fill = tone === 'ink' ? table.ink : 'transparent', color = tone === 'ink' ? table.card : tone === 'danger' ? table.red : table.ink;
    return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={() => { tap(); onPress(); }}
        style={({ pressed }) => [s.button, { backgroundColor: fill, borderColor: tone === 'ink' ? fill : tone === 'danger' ? '#B5372B66' : table.line, opacity: disabled ? .4 : pressed ? .75 : 1 }, style]}>
        {icon && <Ionicons name={icon} size={20} color={color}/>}
        <T face="label" size={17} color={color} numberOfLines={1}>{label}</T>
    </Pressable>;
}
/** Full page that slides over the camera; Android's back button closes it. */
export function Page({ visible, onClose, title, right, children, ground = table.ground, ink = table.ink }: {
    visible: boolean; onClose: () => void; title: string; right?: React.ReactNode; children: React.ReactNode; ground?: string; ink?: string;
}) {
    const insets = useSafeAreaInsets();
    const slide = useRef(new Animated.Value(visible ? 0 : 1)).current;
    const [mounted, setMounted] = useState(visible);
    useEffect(() => {
        if (visible) setMounted(true);
        Animated.timing(slide, { toValue: visible ? 0 : 1, duration: visible ? 280 : 200, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start(({ finished }) => { if (finished && !visible) setMounted(false); });
    }, [visible, slide]);
    useEffect(() => {
        if (!visible) return;
        const sub = BackHandler.addEventListener('hardwareBackPress', () => { onClose(); return true; });
        return () => sub.remove();
    }, [visible, onClose]);
    if (!mounted) return null;
    return <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: ground, paddingTop: insets.top, opacity: slide.interpolate({ inputRange: [0, 1], outputRange: [1, .4] }), transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [0, 900] }) }] }]}>
        <View style={s.head}>
            <Pressable accessibilityRole="button" accessibilityLabel="Назад к камере" hitSlop={12} onPress={onClose} style={s.back}><Ionicons name="chevron-down" size={27} color={ink}/></Pressable>
            <T face="title" size={27} color={ink} style={{ flex: 1 }} numberOfLines={1}>{title}</T>
            {right}
        </View>
        {children}
    </Animated.View>;
}
/** Half-height panel for tuning while the picture stays visible. */
export function Drawer({ visible, onClose, children }: { visible: boolean; onClose: () => void; children: React.ReactNode }) {
    const insets = useSafeAreaInsets();
    useEffect(() => {
        if (!visible) return;
        const sub = BackHandler.addEventListener('hardwareBackPress', () => { onClose(); return true; });
        return () => sub.remove();
    }, [visible, onClose]);
    if (!visible) return null;
    return <View style={StyleSheet.absoluteFill}>
        <Pressable accessibilityLabel="Закрыть панель" style={{ flex: 1 }} onPress={onClose}/>
        <View style={[s.drawer, { paddingBottom: insets.bottom + 10 }]}><View style={s.handle}/><ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 10 }}>{children}</ScrollView></View>
    </View>;
}
export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
    return <View style={{ marginTop: 18 }}><T face="label" size={17} style={{ marginBottom: 8 }}>{label}</T>{children}{!!hint && <T size={14.5} color={table.soft} style={{ marginTop: 7, lineHeight: 19 }}>{hint}</T>}</View>;
}
export const Chips = ({ children }: { children: React.ReactNode }) => <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{children}</View>;
export function Busy({ label, value, onCancel }: { label: string; value?: number; onCancel?: () => void }) {
    return <View style={s.busy}><View style={s.busyCard}>
        {value === undefined || value < 0 ? <ActivityIndicator color={table.ink}/> : <View style={s.bar}><View style={{ width: `${Math.max(2, value)}%`, backgroundColor: table.red, height: '100%' }}/></View>}
        <T face="label" size={17} style={{ textAlign: 'center' }}>{label}{value !== undefined && value >= 0 ? ` ${value}%` : ''}</T>
        {onCancel && <Button tone="line" label="Остановить" onPress={onCancel}/>}
    </View></View>;
}
export const plural = (n: number, one: string, few: string, many: string) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? few : many}`;
export const clock = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
const s = StyleSheet.create({
    tool: { alignItems: 'center', justifyContent: 'center', gap: 2, minWidth: 58, minHeight: 48, flex: 1 },
    chip: { minHeight: 42, paddingHorizontal: 14, borderRadius: 6, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
    button: { minHeight: 50, borderRadius: 7, borderWidth: 1.5, paddingHorizontal: 12, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
    head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, minHeight: 56, gap: 4 },
    back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    drawer: { maxHeight: '64%', backgroundColor: table.ground, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
    handle: { alignSelf: 'center', width: 44, height: 4, borderRadius: 2, backgroundColor: '#0003', marginTop: 9 },
    busy: { ...StyleSheet.absoluteFillObject, backgroundColor: '#0008', alignItems: 'center', justifyContent: 'center', padding: 36 },
    busyCard: { backgroundColor: table.card, borderRadius: 10, padding: 24, gap: 16, width: '100%', maxWidth: 340 },
    bar: { height: 8, borderRadius: 2, backgroundColor: '#0002', overflow: 'hidden' },
});
