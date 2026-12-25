import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

/** Height of the keyboard on iPhone, where the system does not move the screen by itself. Android does: always 0 there. */
export function useKeyboard(): number {
    const [height, setHeight] = useState(0);
    useEffect(() => {
        if (Platform.OS !== 'ios') return;
        const show = Keyboard.addListener('keyboardWillShow', e => setHeight(e.endCoordinates.height)), hide = Keyboard.addListener('keyboardWillHide', () => setHeight(0));
        return () => { show.remove(); hide.remove(); };
    }, []);
    return height;
}
