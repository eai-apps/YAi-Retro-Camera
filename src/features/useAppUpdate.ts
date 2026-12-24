import { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, Platform } from 'react-native';
import * as Updates from 'expo-updates';
import release from '../release.json';

const NEWEST = 'https://raw.githubusercontent.com/eai-apps/YAi-Retro-Camera/ota/apk.json';
const DOWNLOAD = 'https://github.com/eai-apps/YAi-Retro-Camera/releases/download/beta-retro-1/YAi-Retro-Camera-beta.apk';
export const generation = (runtime: unknown) => Number(/^retro-(\d+)$/.exec(String(runtime))?.[1] ?? 0);
/** Over-the-air updates: checks on start and on every return, downloads quietly, restarts only when asked. */
export function useAppUpdate(busy: boolean) {
    const { isUpdatePending, isDownloading, isChecking } = Updates.useUpdates();
    // New camera hardware features cannot travel by air: then the app itself offers the fresh APK.
    const [freshApk, setFreshApk] = useState('');
    const check = useCallback(async () => {
        if (!Updates.isEnabled || __DEV__) return false;
        if (Platform.OS === 'android') fetch(`${NEWEST}?t=${Date.now()}`).then(r => r.ok ? r.json() : null).then(found => { if (found && generation(found.runtime) > generation(Updates.runtimeVersion)) setFreshApk(String(found.version)); }).catch(() => undefined);
        const found = await Updates.checkForUpdateAsync();
        if (found.isAvailable) await Updates.fetchUpdateAsync();
        return found.isAvailable;
    }, []);
    useEffect(() => {
        check().catch(e => console.warn('update', e));
        const sub = AppState.addEventListener('change', state => { if (state === 'active') check().catch(() => undefined); });
        return () => sub.remove();
    }, [check]);
    return { ready: isUpdatePending && !busy, working: isDownloading || isChecking, check, apply: () => Updates.reloadAsync(), freshApk, download: () => Linking.openURL(DOWNLOAD), version: release.version, notes: release.notes, embedded: Updates.isEmbeddedLaunch };
}
