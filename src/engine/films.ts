import { Skia } from '@shopify/react-native-skia';
import { lightLive, liveValues, programKey, pruneShader, unused, unusedLive } from './program';
import { uniformNames } from './effect';
import { FILM_SKSL } from './shaders.generated';

type Program = NonNullable<ReturnType<typeof Skia.RuntimeEffect.Make>>;
const ready = new Map<string, Program>();
/** Compiled film engine without the parts this look does not use. */
export function filmProgram(values: number[], viewfinder = false): { effect: Program; live: number[] } {
    if (viewfinder) values = lightLive(uniformNames, values);
    const off = viewfinder ? unusedLive(uniformNames, values) : unused(values), key = programKey(off);
    let effect = ready.get(key);
    if (!effect) {
        const made = Skia.RuntimeEffect.Make(pruneShader(FILM_SKSL, uniformNames, off));
        if (!made) throw new Error('Не удалось подготовить плёнку');
        effect = made;
        ready.set(key, effect);
    }
    return { effect, live: liveValues(values, off) };
}
