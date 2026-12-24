import { useEffect, useRef } from 'react';
import { Accelerometer } from 'expo-sensors';

/** Calls back on a short sharp knock, not on walking. */
export function useShake(active: boolean, onShake: () => void) {
    const call = useRef(onShake);
    call.current = onShake;
    useEffect(() => {
        if (!active) return;
        let last = 0;
        // A phone without this sensor simply has no knocks.
        try {
            Accelerometer.setUpdateInterval(60);
            const sub = Accelerometer.addListener(({ x, y, z }) => {
                const force = Math.hypot(x, y, z), now = Date.now();
                if (Math.abs(force - 1) > 1.15 && now - last > 900) { last = now; call.current(); }
            });
            return () => sub.remove();
        } catch (e) { console.warn('shake', e); }
    }, [active]);
}
