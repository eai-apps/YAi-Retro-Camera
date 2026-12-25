import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, BackHandler, Easing, Image, Platform, Pressable, ScrollView, StyleProp, StyleSheet, Text, TextStyle, View, ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { tap } from '../features/feel';
import { SIDE, useStage } from './stage';
import { hasSystemGlass, SystemGlass } from './SystemGlass';
import { useKeyboard } from './useKeyboard';

export type IconName = React.ComponentProps<typeof Ionicons>['name'];
export const table = { ground: '#0B0D12', card: '#1B1E27', ink: '#F5F6F8', onInk: '#10131A', soft: '#A3ABBA', line: '#FFFFFF26', red: '#FF6B5E', gold: '#FFC65C' };
/** Phones use the whole width; on a tablet controls and pages stay within reach. */
export const useRoom = () => Math.min(useStage().width, 640);
/** Pages with many pictures take more of a big screen. */
export const useWideRoom = () => Math.min(useStage().width, 960);

/** Soft light of the current camera behind the glass. Drawn once, so it costs nothing while filming. */
export function Aurora({ colors, dim = 1 }: { colors: [string, string]; dim?: number }) {
    const { width, height } = useStage(), size = Math.max(width, 380) * 1.5;
    return <View style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]} pointerEvents="none">
        <LinearGradient colors={['#171A22', '#0B0D12', '#0E1017']} style={StyleSheet.absoluteFill}/>
        <Image source={require('../../assets/brand/glow.png')} style={{ position: 'absolute', width: size, height: size, left: -size * .42, top: height * .5, tintColor: colors[0], opacity: .5 * dim }}/>
        <Image source={require('../../assets/brand/glow.png')} style={{ position: 'absolute', width: size, height: size, right: -size * .5, top: height * .1, tintColor: colors[1], opacity: .42 * dim }}/>
    </View>;
}
/** Clear pane with a bright rim: light comes from above, the lower edge catches a reflection. */
export function Glass({ style, radius = 22, on, dark, children }: { style?: StyleProp<ViewStyle>; radius?: number; on?: boolean; /** over a live picture */ dark?: boolean; children?: React.ReactNode }) {
    if (hasSystemGlass && !on) {
        // The system draws the glass; our own colour would only make it dull.
        return <View style={[{ borderRadius: radius, overflow: 'hidden' }, style, { backgroundColor: 'transparent' }]}><SystemGlass radius={radius} dark={dark}/>{children}</View>;
    }
    return <View style={[{ borderRadius: radius, overflow: 'hidden', backgroundColor: on ? '#F5F6F8' : dark ? '#10131A8C' : '#FFFFFF14' }, style]}>
        {!on && <><LinearGradient pointerEvents="none" colors={['#FFFFFF33', '#FFFFFF0A', '#FFFFFF05', '#FFFFFF1C']} locations={[0, .38, .72, 1]} start={{ x: .1, y: 0 }} end={{ x: .55, y: 1 }} style={StyleSheet.absoluteFill}/>
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, borderWidth: 1, borderColor: '#FFFFFF2E' }]}/>
            <LinearGradient pointerEvents="none" colors={['#FFFFFF00', '#FFFFFFB0', '#FFFFFF00']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ position: 'absolute', top: 0, left: '14%', right: '30%', height: 1 }}/></>}
        {children}
    </View>;
}
type Face = 'title' | 'label' | 'body' | 'hand' | 'pixel' | 'segment' | 'stamp';
const faces: Record<Face, { font: string; scale: number }> = { title: { font: 'uiBold', scale: .84 }, label: { font: 'uiMid', scale: .84 }, body: { font: 'ui', scale: .88 }, hand: { font: 'hand', scale: 1 }, pixel: { font: 'pixel', scale: 1 }, segment: { font: 'segment', scale: 1 }, stamp: { font: 'label', scale: 1 } };
export function T({ children, style, face = 'body', size = 16, color = table.ink, ...rest }: React.ComponentProps<typeof Text> & { face?: Face; size?: number; color?: string }) {
    return <Text {...rest} maxFontSizeMultiplier={1.2} style={[{ fontFamily: faces[face].font, fontSize: size * faces[face].scale, color }, style as StyleProp<TextStyle>]}>{children}</Text>;
}
export function Round({ icon, label, size = 44, on, dark, disabled, color = table.ink, onPress }: { icon: IconName; label: string; size?: number; on?: boolean; dark?: boolean; disabled?: boolean; color?: string; onPress: () => void }) {
    return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!on, disabled }} disabled={disabled} hitSlop={6} onPress={() => { tap(); onPress(); }} style={({ pressed }) => ({ opacity: disabled ? .35 : 1, transform: [{ scale: pressed ? .92 : 1 }] })}>
        <Glass radius={size / 2} on={on} dark={dark} style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={icon} size={size * .5} color={on ? table.onInk : color}/></Glass>
    </Pressable>;
}
export function Tool({ icon, label, on, accent, disabled, onPress }: { icon: IconName; label: string; on?: boolean; accent: string; disabled?: boolean; onPress: () => void }) {
    return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!on, disabled }} disabled={disabled} hitSlop={2}
        onPress={() => { tap(); onPress(); }} style={({ pressed }) => [s.tool, { opacity: disabled ? .35 : pressed ? .6 : 1 }]}>
        <Ionicons name={icon} size={22} color={on ? accent : table.ink}/>
        <T face="label" size={13} color={on ? accent : '#D5DAE3'} numberOfLines={1}>{label}</T>
    </Pressable>;
}
export function Chip({ label, on, onPress, disabled, icon }: { label: string; on?: boolean; onPress: () => void; disabled?: boolean; icon?: IconName }) {
    return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!on, disabled }} disabled={disabled} onPress={() => { tap(); onPress(); }}
        style={({ pressed }) => [s.chip, { borderColor: on ? table.ink : '#FFFFFF24', backgroundColor: on ? table.ink : '#FFFFFF12', opacity: disabled ? .35 : pressed ? .7 : 1 }]}>
        {icon && <Ionicons name={icon} size={16} color={on ? table.onInk : table.ink}/>}
        <T face="label" size={16.5} color={on ? table.onInk : table.ink}>{label}</T>
    </Pressable>;
}
export function Button({ label, icon, onPress, disabled, tone = 'ink', style, name }: { label: string; /** for screen readers when the label is empty */ name?: string; icon?: IconName; onPress: () => void; disabled?: boolean; tone?: 'ink' | 'line' | 'danger'; style?: StyleProp<ViewStyle> }) {
    const color = tone === 'ink' ? table.onInk : tone === 'danger' ? table.red : table.ink;
    return <Pressable accessibilityRole="button" accessibilityLabel={name ?? label} disabled={disabled} onPress={() => { tap(); onPress(); }}
        style={({ pressed }) => [{ opacity: disabled ? .38 : pressed ? .75 : 1 }, style]}>
        <Glass radius={16} on={tone === 'ink'} style={s.button}>
            {icon && <Ionicons name={icon} size={19} color={color}/>}
            {!!label && <T face="label" size={17.5} color={color} numberOfLines={1} style={{ flexShrink: 1 }}>{label}</T>}
        </Glass>
    </Pressable>;
}
/** Full page that slides over the camera; Android's back button closes it. */
export function Page({ visible, onClose, title, right, wide, children }: { visible: boolean; onClose: () => void; title: string; right?: React.ReactNode; wide?: boolean; children: React.ReactNode }) {
    const insets = useSafeAreaInsets(), narrow = useRoom(), broad = useWideRoom(), room = wide ? broad : narrow, { height } = useStage(), keyboard = useKeyboard();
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
    return <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: table.ground, opacity: slide.interpolate({ inputRange: [0, 1], outputRange: [1, .4] }), transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [0, Math.max(900, height)] }) }] }]}>
        <Aurora colors={['#7A3B12', '#1E3F74']} dim={.7}/>
        <View style={{ flex: 1, width: room, alignSelf: 'center', paddingTop: insets.top, paddingBottom: keyboard }}>
            <View style={s.head}>
                <Round icon="chevron-down" label="Назад к камере" size={40} onPress={onClose}/>
                <T face="title" size={26} style={{ flex: 1 }} numberOfLines={1}>{title}</T>
                {right}
            </View>
            {children}
        </View>
    </Animated.View>;
}
/** Panel for tuning while the picture stays visible. */
export function Drawer({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title?: string; children: React.ReactNode }) {
    const insets = useSafeAreaInsets(), room = useRoom(), { side, height } = useStage(), keyboard = useKeyboard();
    useEffect(() => {
        if (!visible) return;
        const sub = BackHandler.addEventListener('hardwareBackPress', () => { onClose(); return true; });
        return () => sub.remove();
    }, [visible, onClose]);
    if (!visible) return null;
    // On a lying tablet the panel covers the controls, never the picture.
    const place = side ? { width: SIDE - 12, alignSelf: 'flex-end' as const, marginRight: 6, maxHeight: height - insets.top - 12 - Math.max(6, insets.bottom, keyboard + 6) }
        : keyboard ? { width: room - 12, maxHeight: Math.min(height * .62, height - insets.top - 120 - keyboard) } : { width: room - 12 };
    return <View style={[StyleSheet.absoluteFill, side && { justifyContent: 'flex-end' }]}>
        <Pressable accessibilityLabel="Закрыть панель" style={side ? StyleSheet.absoluteFill : { flex: 1 }} onPress={onClose}/>
        {/* Glass over a live picture is too restless for reading, so the panel gets a dark ground. */}
        <Glass radius={28} dark style={[s.drawer, place, { marginBottom: Math.max(6, insets.bottom, keyboard && keyboard + 6) }]}>{hasSystemGlass && <View style={[StyleSheet.absoluteFill, { backgroundColor: '#14171FB8' }]}/>}<View style={s.handle}/>
            {!!title && <T face="title" size={23} style={{ paddingHorizontal: 18, paddingTop: 8 }}>{title}</T>}
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 18, paddingTop: 4 }}>{children}</ScrollView></Glass>
    </View>;
}
export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
    return <View style={{ marginTop: 18 }}><T face="label" size={17} style={{ marginBottom: 8 }}>{label}</T>{children}{!!hint && <T size={15} color={table.soft} style={{ marginTop: 7, lineHeight: 18 }}>{hint}</T>}</View>;
}
export const Chips = ({ children }: { children: React.ReactNode }) => <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{children}</View>;
export function Busy({ label, value, onCancel }: { label: string; value?: number; onCancel?: () => void }) {
    return <View style={s.busy}><View style={s.busyCard}>
        {value === undefined || value < 0 ? <ActivityIndicator color={table.ink}/> : <View style={s.bar}><LinearGradient colors={['#FF9D4D', '#FF5F7A']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ width: `${Math.max(3, value)}%`, height: '100%', borderRadius: 5 }}/></View>}
        <T face="label" size={17} style={{ textAlign: 'center' }}>{label}{value !== undefined && value >= 0 ? ` ${value}%` : ''}</T>
        {onCancel && <Button tone="line" label="Остановить" onPress={onCancel}/>}
    </View></View>;
}
export const plural = (n: number, one: string, few: string, many: string) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? few : many}`;
export const clock = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
const s = StyleSheet.create({
    tool: { alignItems: 'center', justifyContent: 'center', gap: 3, minWidth: 62, height: 46 },
    chip: { minHeight: 40, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 },
    button: { minHeight: 50, paddingHorizontal: 14, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
    head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, minHeight: 58, gap: 12 },
    drawer: { maxHeight: '62%', alignSelf: 'center', backgroundColor: '#1A1E28FB' },
    handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#FFFFFF4D', marginTop: 9 },
    busy: { ...StyleSheet.absoluteFillObject, backgroundColor: '#05070BB8', alignItems: 'center', justifyContent: 'center', padding: 32 },
    busyCard: { backgroundColor: '#1D212CF8', borderRadius: 26, borderWidth: 1, borderColor: '#FFFFFF2E', padding: 24, gap: 16, width: '100%', maxWidth: 340 },
    bar: { height: 10, borderRadius: 5, backgroundColor: '#FFFFFF1F', overflow: 'hidden' },
});
