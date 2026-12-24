import { useCallback, useEffect } from 'react';
import { AppState } from 'react-native';
import * as Updates from 'expo-updates';
import release from '../release.json';

/** Over-the-air updates: checks on start and on every return, downloads quietly, restarts only when asked. */
export function useAppUpdate(busy: boolean) {
    const { isUpdatePending, isDownloading, isChecking } = Updates.useUpdates();
    const check = useCallback(async () => {
        if (!Updates.isEnabled || __DEV__) return false;
        const found = await Updates.checkForUpdateAsync();
        if (found.isAvailable) await Updates.fetchUpdateAsync();
        return found.isAvailable;
    }, []);
    useEffect(() => {
        check().catch(e => console.warn('update', e));
        const sub = AppState.addEventListener('change', state => { if (state === 'active') check().catch(() => undefined); });
        return () => sub.remove();
    }, [check]);
    return { ready: isUpdatePending && !busy, working: isDownloading || isChecking, check, apply: () => Updates.reloadAsync(), version: release.version, notes: release.notes, embedded: Updates.isEmbeddedLaunch };
}
