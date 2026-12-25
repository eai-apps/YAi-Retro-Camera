import { useCallback, useEffect, useRef, useState } from 'react';
import { PermissionsAndroid, Platform } from 'react-native';
import { RetroExport } from '../../modules/retro-export';
import { language } from '../i18n';
import { AppSettings } from './settings';
import { coordsText } from './stamp';

const FRESH_MS = 15 * 60_000;
/** Finds the city only while the person wants it on the picture. The answer stays on the phone. */
export function usePlace(place: AppSettings['place'], update: (p: Partial<AppSettings>) => void, foreground: boolean) {
    const [looking, setLooking] = useState(false);
    const latest = useRef(place);
    latest.current = place;
    const ask = useCallback(async () => {
        const spot = await RetroExport.findPlace(language());
        // Written over what is there now: while the phone was looking, the person may have changed their mind.
        if (latest.current.mode === 'gps') update({ place: { ...latest.current, found: spot.city, coords: coordsText(spot.lat, spot.lon), at: Date.now() } });
    }, [update]);
    const find = useCallback(async () => {
        setLooking(true);
        // Chosen at once: the viewfinder says that the city is being looked for, and the answer is added when it comes.
        update({ place: { ...latest.current, mode: 'gps', at: Date.now() } });
        latest.current = { ...latest.current, mode: 'gps' };
        try {
            if (Platform.OS === 'android') {
                // On Android 10 and 11 the exact permission is the only one that lets the satellite receiver work without Google.
                const { ACCESS_FINE_LOCATION: fine, ACCESS_COARSE_LOCATION: coarse } = PermissionsAndroid.PERMISSIONS;
                const answer = await PermissionsAndroid.requestMultiple([fine, coarse]);
                if (answer[fine] !== 'granted' && answer[coarse] !== 'granted') { update({ place: { ...latest.current, mode: 'off' } }); throw new Error('Без доступа к местоположению город не определить. Его можно вписать самому.'); }
            }
            // iPhone asks by itself inside this call; after a refusal there is nothing to look for.
            await ask().catch(e => { if (Platform.OS === 'ios' && /Нет доступа/.test(String(e?.message))) update({ place: { ...latest.current, mode: 'off' } }); throw e; });
        } finally { setLooking(false); }
    }, [update, ask]);
    // Quietly refreshes the city after a trip; no dialogs here.
    const { mode, at } = place, known = !!(place.found || place.coords);
    useEffect(() => {
        if (!foreground || mode !== 'gps' || looking || known && Date.now() - at < FRESH_MS) return;
        let alive = true;
        const look = () => { ask().catch(e => console.warn('place', e)); };
        look();
        const again = known ? undefined : setInterval(() => { if (alive) look(); }, 45_000);
        return () => { alive = false; clearInterval(again); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [foreground, mode, known, looking]);
    return { looking, find };
}
