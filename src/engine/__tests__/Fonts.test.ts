import fs from 'fs';
import path from 'path';

/** Characters a font can draw (cmap format 4 or 12). */
function letters(file: string) {
    const b = fs.readFileSync(path.join(__dirname, '../../../assets/fonts', file)), has = new Set<number>();
    let cmap = 0;
    for (let i = 0; i < b.readUInt16BE(4); i++) if (b.toString('latin1', 12 + i * 16, 16 + i * 16) === 'cmap') cmap = b.readUInt32BE(20 + i * 16);
    for (let i = 0; i < b.readUInt16BE(cmap + 2); i++) {
        const t = cmap + b.readUInt32BE(cmap + 8 + i * 8), kind = b.readUInt16BE(t);
        if (kind === 12) for (let g = 0; g < b.readUInt32BE(t + 12); g++) for (let c = b.readUInt32BE(t + 16 + g * 12); c <= b.readUInt32BE(t + 20 + g * 12); c++) has.add(c);
        if (kind !== 4) continue;
        const n = b.readUInt16BE(t + 6), end = t + 14, start = end + n + 2, delta = start + n, range = delta + n;
        for (let s = 0; s < n; s += 2) for (let c = b.readUInt16BE(start + s); c <= b.readUInt16BE(end + s) && c < 0xffff; c++) {
            const r = b.readUInt16BE(range + s), glyph = r ? b.readUInt16BE(range + s + r + (c - b.readUInt16BE(start + s)) * 2) : (c + b.readUInt16BE(delta + s)) & 0xffff;
            if (glyph) has.add(c);
        }
    }
    return has;
}

// A missing letter is printed as an empty box, on the film for ever. DSEG7 writes only numbers.
const all = 'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯҐЄІЇABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜ';
test.each(fs.readdirSync(path.join(__dirname, '../../../assets/fonts')).filter(f => f.endsWith('.ttf') && !f.startsWith('DSEG7')))('%s knows every letter of the four languages', file => {
    const has = letters(file);
    expect([...all + all.toLowerCase() + 'ß0123456789.,:;!?-–—«»„“’'].filter(c => !has.has(c.codePointAt(0)!))).toEqual([]);
});
