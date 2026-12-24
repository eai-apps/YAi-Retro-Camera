import { Audio } from 'expo-av';
import * as Haptics from 'expo-haptics';

const files = {
    shutter: require('../../assets/sounds/shutter.wav'), advance: require('../../assets/sounds/advance.wav'), dial: require('../../assets/sounds/dial.wav'),
    load: require('../../assets/sounds/load.wav'), eject: require('../../assets/sounds/eject.wav'),
};
export type FeelSound = keyof typeof files;
const ready: Partial<Record<FeelSound, Audio.Sound>> = {};
let enabled = true;
export const setSounds = (on: boolean) => { enabled = on; };
/** Mechanical feedback. Never allowed to break shooting. */
export function feel(name: FeelSound, touch: 'light' | 'medium' | 'none' = 'light') {
    if (touch !== 'none') Haptics.impactAsync(touch === 'light' ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
    if (!enabled) return;
    void (async () => {
        const sound = ready[name] ?? (ready[name] = (await Audio.Sound.createAsync(files[name], { volume: .55 })).sound);
        await sound.replayAsync();
    })().catch(() => undefined);
}
export const tap = () => { Haptics.selectionAsync().catch(() => undefined); };
