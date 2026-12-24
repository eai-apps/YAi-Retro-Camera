import { useCallback, useEffect, useState } from 'react';
import { PermissionsAndroid, Platform } from 'react-native';
import { RetroExport } from '../../modules/retro-export';
import { AppSettings } from './settings';
import { coordsText } from './stamp';

const FRESH_MS = 15 * 60_000;
/** Finds the city only while the person wants it on the recording. The answer stays on the phone. */
export function usePlace(place: AppSettings['place'], update: (p: Partial<AppSettings>) => void, foreground: boolean) {
    const [looking, setLooking] = useState(false);
    const find = useCallback(async (base: AppSettings['place']) => {
        setLooking(true);
        try {
            if (Platform.OS === 'android') {
                const answer = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION);
                if (answer !== PermissionsAndroid.RESULTS.GRANTED) throw new Error('Без доступа к местоположению город не определить. Его можно вписать самому.');
            }
            const spot = await RetroExport.findPlace('ru');
            update({ place: { ...base, mode: 'gps', found: spot.city, coords: coordsText(spot.lat, spot.lon), at: Date.now() } });
        } finally { setLooking(false); }
    }, [update]);
    // Quietly refreshes the city after a trip; no dialogs here.
    const { mode, at } = place;
    useEffect(() => {
        if (!foreground || mode !== 'gps' || Date.now() - at < FRESH_MS) return;
        let alive = true;
        RetroExport.findPlace('ru').then(spot => { if (alive) update({ place: { ...place, found: spot.city, coords: coordsText(spot.lat, spot.lon), at: Date.now() } }); }).catch(e => console.warn('place', e));
        return () => { alive = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [foreground, mode, at, update]);
    return { looking, find };
}
