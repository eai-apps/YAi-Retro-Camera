import React, { useRef } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Box, duoAt, duoSpot } from '../engine/duo';
import { feel } from '../features/feel';

/**
 * The little window of two cameras under the finger: drag it anywhere, tap it to make it the big picture.
 * «box» is where it stands now, in shares of the picture (x and w of its width, y and h of its height).
 */
export function Movable({ size, box, corner, onMove, onTap }: { size: { width: number; height: number }; box: Box; corner: number; onMove: (corner: number) => void; onTap?: () => void }) {
    const start = useRef<[number, number]>([0, 0]);
    const w = box.w * size.width, h = box.h * size.height, gap = Math.min(size.width, size.height) * .045;
    const roomX = Math.max(1, size.width - 2 * gap - w), roomY = Math.max(1, size.height * .9 - 2 * gap - h);
    const drag = Gesture.Pan().runOnJS(true).minDistance(4)
        .onStart(() => { start.current = duoSpot(corner); feel('dial', 'light'); })
        .onUpdate(e => onMove(duoAt(start.current[0] + e.translationX / roomX, start.current[1] + e.translationY / roomY)));
    const tap = Gesture.Tap().runOnJS(true).onEnd((_, ok) => { if (ok) onTap?.(); });
    return <GestureDetector gesture={Gesture.Exclusive(drag, tap)}>
        <View collapsable={false} accessible accessibilityLabel="Маленькое окно, двигай пальцем" style={{ position: 'absolute', left: box.x * size.width, top: box.y * size.height, width: w, height: h, borderRadius: box.r * size.width, borderWidth: 1.5, borderColor: '#FFFFFF66' }}/>
    </GestureDetector>;
}
