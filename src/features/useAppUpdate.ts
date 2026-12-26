import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Linking, Platform } from 'react-native';
import * as Updates from 'expo-updates';
import { RetroExport } from '../../modules/retro-export';
import release from '../release.json';

const NEWEST = 'https://raw.githubusercontent.com/eai-apps/YAi-Retro-Camera/ota/apk.json';
export const DOWNLOAD = 'https://github.com/eai-apps/YAi-Retro-Camera/releases/download/beta-retro-1/YAi-Retro-Camera-beta.apk';
export const SITE = 'https://yaicam.pages.dev';
/** Google Play and other stores bring new versions themselves. */
const STORE = process.env.EXPO_PUBLIC_STORE === '1';
export const generation = (runtime: unknown) => Number(/^retro-(\d+)$/.exec(String(runtime))?.[1] ?? 0);
export interface FreshApk { runtime: string; version: string; sha256: string; size: number; notes: string[] }
/** The file comes from the internet: take only what looks right and is really newer than this app. */
export function parseApk(raw: unknown, runtime: unknown): FreshApk | null {
    const v = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    if (generation(v.runtime) <= generation(runtime) || typeof v.version !== 'string' || typeof v.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(v.sha256) || typeof v.size !== 'number') return null;
    return { runtime: String(v.runtime), version: v.version.slice(0, 30), sha256: v.sha256, size: v.size, notes: Array.isArray(v.notes) ? v.notes.filter((n): n is string => typeof n === 'string').slice(0, 12) : [] };
}
/**
 * Two roads to a new version. Screens and films arrive over the air and need a restart.
 * New native parts arrive as an APK: the app downloads it, checks it and opens the system installer.
 */
export function useAppUpdate(busy: boolean) {
    const { isUpdatePending, isDownloading, isChecking } = Updates.useUpdates();
    const [apk, setApk] = useState<FreshApk | null>(null);
    const [progress, setProgress] = useState(-1);
    const [file, setFile] = useState('');
    /** How many times the installer was opened and the old version is still here. */
    const [tries, setTries] = useState(0);
    const [trouble, setTrouble] = useState('');
    const asked = useRef(false);
    const check = useCallback(async () => {
        if (!Updates.isEnabled || __DEV__) return false;
        let fresh = false;
        if (Platform.OS === 'android' && !STORE) try {
            const answer = await fetch(`${NEWEST}?t=${Date.now()}`), found = answer.ok ? parseApk(await answer.json(), Updates.runtimeVersion) : null;
            setApk(found);
            fresh = !!found;
        } catch (e) { console.warn('apk', e); }
        const found = await Updates.checkForUpdateAsync();
        if (found.isAvailable) await Updates.fetchUpdateAsync();
        return fresh || found.isAvailable;
    }, []);
    const install = useCallback(async (name: string, other = false) => { setTrouble(''); asked.current = await RetroExport.installUpdate(name, other) === 'permission'; if (!asked.current) setTries(n => n + 1); }, []);
    const download = useCallback(async () => {
        if (!apk || progress >= 0) return;
        if (file) { await install(file); return; }
        setProgress(0);
        const watch = setInterval(() => { RetroExport.updateProgress().then(p => setProgress(old => p >= 0 ? p : old)).catch(() => undefined); }, 400);
        try {
            const name = await RetroExport.downloadUpdate(DOWNLOAD, apk.sha256, apk.size);
            setFile(name);
            await install(name);
        } catch (e) {
            // Up to retro-5 the app could not read the signature of a file on Android 10-12 and refused a good one. The browser and the system installer do not need that check.
            if (!/подпись/i.test(e instanceof Error ? e.message : String(e))) throw e;
            await Linking.openURL(DOWNLOAD);
        } finally { clearInterval(watch); setProgress(-1); }
    }, [apk, progress, file, install]);
    useEffect(() => {
        check().catch(e => console.warn('update', e));
        // An installed update needs its file no more.
        if (Platform.OS === 'android' && !__DEV__) RetroExport.cleanUpdate().catch(() => undefined);
    }, [check]);
    useEffect(() => {
        const sub = AppState.addEventListener('change', state => {
            if (state !== 'active') return;
            // Back from the system page with the permission: go on without another tap.
            if (asked.current && file) { asked.current = false; install(file).catch(e => Alert.alert('Не получилось', e instanceof Error ? e.message : String(e))); return; }
            RetroExport.updateTrouble().then(setTrouble).catch(() => undefined);
            check().catch(() => undefined);
        });
        return () => sub.remove();
    }, [check, file, install]);
    return { ready: isUpdatePending && !busy, working: isDownloading || isChecking, check, apply: () => Updates.reloadAsync(), apk: busy ? null : apk, progress, downloaded: !!file, tries, trouble, download, otherWay: async () => { if (file) await install(file, true); }, browser: () => Linking.openURL(DOWNLOAD), stop: () => RetroExport.stopUpdate(), version: release.version, notes: release.notes };
}
export type AppUpdate = ReturnType<typeof useAppUpdate>;
