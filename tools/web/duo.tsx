import React, { useEffect } from 'react';
import { Image, View } from 'react-native';
import { duoPlaces } from '../../src/engine/duo';
/** Stand-in for both cameras: two pictures in the same places. */
export function Duo(p: any) {
    useEffect(() => { const t = setTimeout(() => p.onReady?.(), 60); return () => clearTimeout(t); }, []);
    const at = duoPlaces(p.layout, p.corner, 1, 1 / p.ratio), pics = p.swapped ? ['/chelsea.png', '/rocket.png'] : ['/rocket.png', '/chelsea.png'];
    return <View style={p.style}>{at.map((b, i) => <Image key={i} source={{ uri: pics[i] }} resizeMode="cover" style={{ position: 'absolute', left: `${b.x * 100}%`, top: `${b.y * p.ratio * 100}%`, width: `${b.w * 100}%`, height: `${b.h * p.ratio * 100}%`, borderRadius: b.r ? b.r * 380 : 0, borderWidth: b.r ? 2 : 0, borderColor: '#fff' }}/>)}</View>;
}
