import { useEffect, useRef, useState } from 'react';
import { Audio } from 'expo-av';
import { ambience, tunes } from './music';

/** Plays the chosen tune while the camera films. A pause of the video is a pause of the tune, so the finished film stays in step with it. */
export function useTune(music: string, playing: boolean, atMs: number) {
    const sound = useRef<Audio.Sound>(), [ready, setReady] = useState(false), at = useRef(atMs);
    at.current = atMs;
    useEffect(() => {
        setReady(false);
        if (!music) return;
        let alive = true;
        const own = [...tunes, ...ambience].find(t => t.id === music);
        void Audio.Sound.createAsync(own ? own.file : { uri: music }, { volume: 1, isLooping: true }).then(({ sound: made }) => {
            if (!alive) { made.unloadAsync().catch(() => undefined); return; }
            sound.current = made;
            setReady(true);
        }).catch(e => console.warn('tune', e));
        return () => { alive = false; const old = sound.current; sound.current = undefined; old?.unloadAsync().catch(() => undefined); };
    }, [music]);
    useEffect(() => {
        const tune = sound.current;
        if (!ready || !tune) return;
        if (!playing) { tune.pauseAsync().catch(() => undefined); return; }
        void (async () => {
            const status = await tune.getStatusAsync(), length = status.isLoaded ? status.durationMillis ?? 0 : 0;
            await tune.playFromPositionAsync(length > 0 ? at.current % length : 0);
        })().catch(e => console.warn('tune', e));
    }, [ready, playing]);
}
