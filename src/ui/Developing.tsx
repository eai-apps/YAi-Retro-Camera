import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Image, Platform, StyleSheet } from 'react-native';
import { Pressable } from './speak';
import { T } from './kit';

/** A fresh print slides out and comes up like in a tray of developer. */
export function Developing({ uri, slow, onOpen, onDone }: { uri: string; slow: boolean; onOpen: () => void; onDone: () => void }) {
    const out = useRef(new Animated.Value(0)).current, dark = useRef(new Animated.Value(1)).current;
    const done = useRef(onDone);
    done.current = onDone;
    const native = Platform.OS !== 'web';
    useEffect(() => { Animated.timing(out, { toValue: 1, duration: slow ? 1300 : 320, easing: slow ? Easing.linear : Easing.out(Easing.cubic), useNativeDriver: native }).start(); }, [out, slow, native]);
    useEffect(() => {
        if (!uri) return;
        dark.setValue(1);
        const run = Animated.sequence([
            Animated.timing(dark, { toValue: 0, duration: slow ? 4200 : 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: native }),
            Animated.delay(slow ? 1800 : 1100),
            Animated.timing(out, { toValue: 0, duration: 260, useNativeDriver: native }),
        ]);
        run.start(({ finished }) => { if (finished) done.current(); });
        return () => run.stop();
    }, [uri, dark, out, slow, native]);
    return <Animated.View style={[s.card, { opacity: out, transform: [{ translateY: out.interpolate({ inputRange: [0, 1], outputRange: [190, 0] }) }, { rotate: '-2.5deg' }] }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Открыть снимок" disabled={!uri} onPress={onOpen} style={s.paper}>
            {!!uri && <Image source={{ uri }} style={s.image} resizeMode="contain"/>}
            <Animated.View style={[s.fog, { opacity: uri ? dark : 1 }]} pointerEvents="none">{!uri && <T face="label" size={15} color="#C9D2C6">Проявляется</T>}</Animated.View>
        </Pressable>
    </Animated.View>;
}
const s = StyleSheet.create({
    card: { position: 'absolute', bottom: 12, left: 12, width: 142, height: 178, shadowColor: '#000', shadowOpacity: .5, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 10 },
    paper: { flex: 1, backgroundColor: '#F4F0E4', padding: 6, borderRadius: 2 },
    image: { flex: 1, width: '100%' },
    fog: { position: 'absolute', top: 6, left: 6, right: 6, bottom: 6, backgroundColor: '#2C3530', alignItems: 'center', justifyContent: 'center' },
});
