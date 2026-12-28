/** Which effects may be left out completely. For prints and films: everything that is switched off. */
export const unused = (values: number[]): boolean[] => values.map(v => v === 0);
const TAPE = ['uScanlines', 'uJitter', 'uChroma', 'uTracking', 'uSlip', 'uPixel', 'uDistort', 'uJolt'];
/** Light and colour, always kept adjustable. Sizes and speeds of grain do nothing without grain. */
const BASIC = /^u(Magnify|Exposure|Warmth|Tint|Contrast|Saturation|Lut\d|GrainScale|GrainSpeed)$/;
/** Ready filters of the ordinary camera: colour only, no grain, no optics that read many pixels. */
const COLOUR = /^u(Sh[RGB]|Hi[RGB]|Mono|Dens|Skin|Sharpen|Soft|Vignette|Halation|Bloom)$/;
/** Damage of an old reel and the sun in its lens share one program. */
const OLD = ['uBurn', 'uEdge', 'uStain', 'uSun'];
/** Age of a paper print and processes older than film: they come together and share one program. */
const PRINT = ['uDyeC', 'uDyeM', 'uDyeY', 'uPaper', 'uAged', 'uWear', 'uSilk', 'uSeed', 'uPlate', 'uStarch', 'uDots', 'uHand'];
const RARE = ['uHare', 'uLeaves', 'uFish', 'uFold', 'uPrism', 'uStar', 'uGel', 'uHue', 'uInfra', 'uHeat', 'uCrt', 'uBeauty', 'uHdr', 'uStreak', 'uBlock', 'uJoltA', 'uJoltB', 'uJoltC', 'uMove', 'uLength', 'uEnter', 'uLeave'];
/**
 * For the live picture: most cameras share one compiled program, so changing the camera does not stop the viewfinder.
 * Compiling holds camera frames; on a slow GPU (Android 10 emulator, run 12) that made the phone's camera fail.
 */
export function unusedLive(names: string[], values: number[]): boolean[] {
    // A camera without any effect gets the lightest program of all: only light and colour.
    if (names.every((n, i) => BASIC.test(n) || values[i] === 0)) return names.map(n => !BASIC.test(n));
    if (names.every((n, i) => BASIC.test(n) || COLOUR.test(n) || values[i] === 0)) return names.map(n => !BASIC.test(n) && !COLOUR.test(n));
    const noTape = names.every((n, i) => !TAPE.includes(n) || values[i] === 0);
    const noOld = names.every((n, i) => !OLD.includes(n) || values[i] === 0);
    const noPrint = names.every((n, i) => !PRINT.includes(n) || n === 'uSeed' || values[i] === 0);
    return names.map((n, i) => RARE.includes(n) ? values[i] === 0 : PRINT.includes(n) ? noPrint : OLD.includes(n) ? noOld : TAPE.includes(n) && noTape);
}
/**
 * Old film cameras are the heaviest for a phone: wide glow and soft corners read two dozen points for every pixel,
 * and on a Xiaomi Mi 8 the viewfinder of Super 8 stuttered (owner, 27.12.2026). The viewfinder leaves these out;
 * the photo and the finished film keep them.
 */
const HEAVY = ['uHalation', 'uBloom', 'uField', 'uStain'];
export function lightLive(names: string[], values: number[]): number[] {
    const reel = (values[names.indexOf('uGate')] ?? 0) > 0;
    return reel ? values.map((v, i) => HEAVY.includes(names[i]) ? 0 : v) : values;
}
/** A switched-off effect becomes the constant 0, so the GPU compiler deletes its whole branch. */
export function pruneShader(source: string, names: string[], off: boolean[]): string {
    const gone = new Set(names.filter((_, i) => off[i]));
    return source
        .replace(/^uniform float (u\w+);$/gm, (line, name: string) => gone.has(name) ? `const float ${name} = 0.0;` : line)
        .replace(/^#define (u\w+) u\.\1Value$/gm, (line, name: string) => gone.has(name) ? `#define ${name} 0.0` : line);
}
/** Values for the uniforms that are left, in shader order. */
export const liveValues = (values: number[], off: boolean[]) => values.filter((_, i) => !off[i]);
/** Same key = same compiled program. */
export const programKey = (off: boolean[]) => off.map(v => v ? '0' : '1').join('');
