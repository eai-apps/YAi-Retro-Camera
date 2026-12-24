/**
 * Leaves out everything the current look does not use. A switched-off effect becomes the constant 0,
 * so the GPU compiler deletes its whole branch: preview and export only pay for what is visible.
 */
export function pruneShader(source: string, names: string[], values: number[]): string {
    const off = new Set(names.filter((_, i) => values[i] === 0));
    return source
        .replace(/^uniform float (u\w+);$/gm, (line, name: string) => off.has(name) ? `const float ${name} = 0.0;` : line)
        .replace(/^#define (u\w+) u\.\1Value$/gm, (line, name: string) => off.has(name) ? `#define ${name} 0.0` : line);
}
/** Values for the uniforms that are left, in shader order. */
export const liveValues = (values: number[]) => values.filter(v => v !== 0);
/** Same key = same compiled program. */
export const programKey = (values: number[]) => values.map(v => v === 0 ? '0' : '1').join('');
