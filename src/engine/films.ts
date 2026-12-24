import { Skia } from '@shopify/react-native-skia';
import { liveValues, programKey, pruneShader } from './program';
import { uniformNames } from './effect';
import { FILM_SKSL } from './shaders.generated';

type Program = NonNullable<ReturnType<typeof Skia.RuntimeEffect.Make>>;
const ready = new Map<string, Program>();
/** Compiled film engine without the parts this look does not use. */
export function filmProgram(values: number[]): { effect: Program; live: number[] } {
    const key = programKey(values);
    let effect = ready.get(key);
    if (!effect) {
        const made = Skia.RuntimeEffect.Make(pruneShader(FILM_SKSL, uniformNames, values));
        if (!made) throw new Error('Не удалось подготовить плёнку');
        effect = made;
        ready.set(key, effect);
    }
    return { effect, live: liveValues(values) };
}
