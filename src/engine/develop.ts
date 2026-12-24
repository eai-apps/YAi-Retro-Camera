import { Asset } from 'expo-asset';
import { BlendMode, FilterMode, ImageFormat, MipmapMode, PaintStyle, SkCanvas, SkImage, SkSurface, SkTypeface, Skia, TileMode } from '@shopify/react-native-skia';
import { CameraProfile, Paper } from '../cameras/types';
import { fontFiles } from '../ui/fonts';
import { Aspect, aspectRatio, centreCrop, effectValues, resolveEffect, withExposure } from './effect';
import { FILM_SKSL } from './shaders.generated';
import { isQuartzDate, StampLines } from './stampText';

/** Photo laboratory. Pure Skia, so Android and iPhone print identical pictures and new papers arrive over the air. */
let compiled: ReturnType<typeof Skia.RuntimeEffect.Make> | undefined;
function filmEffect() {
    compiled ??= Skia.RuntimeEffect.Make(FILM_SKSL);
    if (!compiled) throw new Error('Не удалось подготовить плёнку');
    return compiled;
}
const faces: Partial<Record<keyof typeof fontFiles, SkTypeface>> = {};
export async function loadFaces() {
    for (const name of Object.keys(fontFiles) as (keyof typeof fontFiles)[]) {
        if (faces[name]) continue;
        const asset = Asset.fromModule(fontFiles[name]);
        if (!asset.localUri) await asset.downloadAsync();
        const face = Skia.Typeface.MakeFreeTypeFaceFromData(await Skia.Data.fromURI(asset.localUri ?? asset.uri));
        if (face) faces[name] = face;
    }
}
const surface = (w: number, h: number): SkSurface => {
    const made = Skia.Surface.MakeOffscreen(Math.round(w), Math.round(h));
    if (!made) throw new Error('Не хватило памяти для снимка');
    return made;
};
export async function loadImage(uri: string): Promise<SkImage> {
    const image = Skia.Image.MakeImageFromEncoded(await Skia.Data.fromURI(uri));
    if (!image) throw new Error('Не удалось открыть снимок');
    return image;
}
/** Detaches a picture from the GPU surface it was drawn on. */
function take(from: SkSurface): SkImage {
    from.flush();
    const live = from.makeImageSnapshot();
    const copy = live.makeNonTextureImage();
    live.dispose();
    from.dispose();
    return copy;
}
function text(canvas: SkCanvas, value: string, x: number, y: number, size: number, face: keyof typeof fontFiles, color: string, align: 'left' | 'right' | 'center' = 'left', glow = 0) {
    const font = Skia.Font(faces[face], size);
    const width = font.getTextWidth(value);
    const left = align === 'right' ? x - width : align === 'center' ? x - width / 2 : x;
    const paint = Skia.Paint();
    paint.setAntiAlias(true);
    paint.setColor(Skia.Color(color));
    if (glow) {
        const halo = Skia.Paint();
        halo.setAntiAlias(true);
        halo.setColor(Skia.Color(color));
        halo.setAlphaf(.55);
        halo.setMaskFilter(Skia.MaskFilter.MakeBlur(0, glow, true));
        canvas.drawText(value, left, y, halo, font);
    }
    canvas.drawText(value, left, y, paint, font);
    return { left, width };
}
export function drawStamp(canvas: SkCanvas, w: number, h: number, lines: StampLines) {
    const u = Math.min(w, h) / 1080;
    if (lines.style === 'quartz') {
        const size = 44 * u, x = w - 62 * u, y = h - 62 * u, date = isQuartzDate(lines.main);
        const drawn = text(canvas, lines.main, x, y, date ? size : size * 1.1, date ? 'segment' : 'label', '#FF9A3D', 'right', 7 * u);
        if (date) {
            const tick = Skia.Paint();
            tick.setAntiAlias(true);
            tick.setColor(Skia.Color('#FF9A3D'));
            tick.setStyle(PaintStyle.Stroke);
            tick.setStrokeWidth(5 * u);
            canvas.drawLine(drawn.left - 8 * u, y - size, drawn.left - 12 * u, y - size * .72, tick);
        }
        return;
    }
    if (lines.style === 'tape') {
        const size = 58 * u;
        const put = (value: string, x: number, y: number) => {
            text(canvas, value, x + 3 * u, y + 3 * u, size, 'pixel', 'rgba(0,0,0,0.6)');
            text(canvas, value, x, y, size, 'pixel', '#F4F6F2');
        };
        if (lines.top) put(lines.top, 74 * u, 118 * u);
        put(lines.main, 74 * u, h - 132 * u);
        put(lines.second, 74 * u, h - 70 * u);
        return;
    }
    if (lines.style === 'dv') {
        const size = 42 * u;
        if (lines.top) {
            text(canvas, lines.top, w - 104 * u, 92 * u, size, 'label', '#FFFFFF', 'right');
            const dot = Skia.Paint();
            dot.setAntiAlias(true);
            dot.setColor(Skia.Color('#FF3B30'));
            canvas.drawCircle(w - 76 * u, 78 * u, 13 * u, dot);
        }
        text(canvas, lines.main, w - 62 * u, h - 104 * u, size, 'label', '#FFFFFF', 'right', 2 * u);
        text(canvas, lines.second, w - 62 * u, h - 58 * u, size, 'label', '#FFFFFF', 'right', 2 * u);
        return;
    }
    text(canvas, lines.main, w - 56 * u, h - 54 * u, 46 * u, 'label', '#FFB54A', 'right', 3 * u);
}
export interface DevelopOptions {
    camera: CameraProfile;
    strength: number;
    exposure?: number;
    aspect: Aspect;
    stamp: StampLines | null;
    /** Second exposure on the same frame. */
    secondUri?: string;
    longSide: number;
    /** Same number gives the same grain, dust and leak. */
    seed: number;
}
/** Exposes one negative through a camera. */
export async function developFrame(uri: string, options: DevelopOptions): Promise<SkImage> {
    if (options.stamp) await loadFaces();
    const source = await loadImage(uri);
    const portrait = source.height() >= source.width();
    let ratio = aspectRatio(options.aspect);
    // A landscape shot keeps its side: 3:4 becomes 4:3.
    if (!portrait && ratio < 1) ratio = 1 / ratio;
    const crop = centreCrop(source.width(), source.height(), ratio);
    const cw = source.width() * crop[2], ch = source.height() * crop[3];
    const scale = Math.min(1, options.longSide / Math.max(cw, ch));
    const w = Math.max(2, Math.round(cw * scale)), h = Math.max(2, Math.round(ch * scale));
    const frame = surface(w, h), canvas = frame.getCanvas(), paint = Skia.Paint();
    const place = (image: SkImage) => {
        const c = centreCrop(image.width(), image.height(), ratio);
        canvas.drawImageRectOptions(image, Skia.XYWHRect(image.width() * c[0], image.height() * c[1], image.width() * c[2], image.height() * c[3]),
            Skia.XYWHRect(0, 0, w, h), FilterMode.Linear, MipmapMode.Linear, paint);
    };
    place(source);
    source.dispose();
    if (options.secondUri) {
        const second = await loadImage(options.secondUri);
        paint.setBlendMode(BlendMode.Screen);
        place(second);
        second.dispose();
        const hold = Skia.Paint();
        hold.setBlendMode(BlendMode.Multiply);
        hold.setColor(Skia.Color('#D8D8D8'));
        canvas.drawRect(Skia.XYWHRect(0, 0, w, h), hold);
    }
    if (options.stamp) drawStamp(canvas, w, h, options.stamp);
    const exposed = take(frame);
    const look = effectValues(withExposure(resolveEffect(options.camera.filterConfig, options.strength), options.exposure ?? 0));
    const film = Skia.Paint();
    const child = exposed.makeShaderOptions(TileMode.Clamp, TileMode.Clamp, FilterMode.Linear, MipmapMode.None);
    film.setShader(filmEffect().makeShaderWithChildren([w, h, w, h, 0, 0, 1, 1, 0, 0, (options.seed % 997) / 7, ...look], [child]));
    const print = surface(w, h);
    print.getCanvas().drawRect(Skia.XYWHRect(0, 0, w, h), film);
    const result = take(print);
    exposed.dispose();
    return result;
}
const PAPER = '#F4F0E4';
function sheet(w: number, h: number, color: string) {
    const made = surface(w, h);
    made.getCanvas().clear(Skia.Color(color));
    return made;
}
function fit(canvas: SkCanvas, image: SkImage, x: number, y: number, w: number, h: number) {
    const c = centreCrop(image.width(), image.height(), w / h);
    canvas.drawImageRectOptions(image, Skia.XYWHRect(image.width() * c[0], image.height() * c[1], image.width() * c[2], image.height() * c[3]),
        Skia.XYWHRect(x, y, w, h), FilterMode.Linear, MipmapMode.Linear, Skia.Paint());
}
function rounded(canvas: SkCanvas, x: number, y: number, w: number, h: number, r: number, color: string) {
    const p = Skia.Paint();
    p.setAntiAlias(true);
    p.setColor(Skia.Color(color));
    canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(x, y, w, h), r, r), p);
}
/** Lays developed frames on paper. Takes ownership of the frames. */
export async function printOn(paper: Paper, frames: SkImage[], caption: string, longSide: number): Promise<SkImage> {
    if (paper === 'none') return frames[0];
    await loadFaces();
    const first = frames[0];
    const note = caption.trim().slice(0, 40);
    let made: SkSurface;
    if (paper === 'instant') {
        // Square picture, thin sides, wide chin for a handwritten line.
        const w = Math.round(longSide * .835), m = w * .062, side = w - m * 2;
        made = sheet(w, longSide, PAPER);
        const c = made.getCanvas();
        fit(c, first, m, m * 1.25, side, side);
        const shade = Skia.Paint();
        shade.setStyle(PaintStyle.Stroke);
        shade.setStrokeWidth(w * .0025);
        shade.setColor(Skia.Color('rgba(40,30,20,0.35)'));
        c.drawRect(Skia.XYWHRect(m, m * 1.25, side, side), shade);
        if (note) text(c, note, w / 2, longSide - m * 1.75, w * .086, 'hand', '#2B2F45', 'center');
    } else if (paper === 'film35') {
        const wide = first.width() >= first.height();
        const pictureW = wide ? longSide * .9 : longSide * .62, pictureH = pictureW * first.height() / first.width();
        const band = Math.min(pictureW, pictureH) * .15, pad = pictureW * .045;
        const w = pictureW + pad * 2, h = pictureH + band * 2;
        made = sheet(w, h, '#0D0B0A');
        const c = made.getCanvas(), hole = band * .46, step = hole * 1.75;
        for (let x = step * .35; x < w; x += step) {
            rounded(c, x, band * .2, hole * .8, hole, hole * .2, '#F2EEE4');
            rounded(c, x, h - band * .2 - hole, hole * .8, hole, hole * .2, '#F2EEE4');
        }
        fit(c, first, pad, band, pictureW, pictureH);
        const code = band * .2;
        text(c, note || 'YAI RETRO 400', pad * 1.4, h - band * .8, code, 'label', '#F0A33A');
        text(c, '12A', w - pad * 1.4, h - band * .8, code, 'label', '#F0A33A', 'right');
        text(c, '▸ 12', pad * 1.4, band * .92, code, 'label', '#F0A33A');
    } else if (paper === 'slide') {
        const size = longSide, m = size * .13, wide = first.width() >= first.height();
        const pw = wide ? size - m * 2 : (size - m * 2) * .68, ph = wide ? (size - m * 2) * .68 : size - m * 2;
        made = sheet(size, size, '#1B1A19');
        const c = made.getCanvas();
        rounded(c, 0, 0, size, size, size * .03, '#EFEBDF');
        rounded(c, (size - pw) / 2 - size * .008, (size - ph) / 2 - size * .008, pw + size * .016, ph + size * .016, size * .018, '#2A2724');
        fit(c, first, (size - pw) / 2, (size - ph) / 2, pw, ph);
        text(c, 'YAI СЛАЙД', m * .6, m * .62, size * .034, 'title', '#C2382E');
        text(c, note || 'Обработано в лаборатории', wide ? size - m * .6 : m * .6, size - m * .42, size * .03, note ? 'hand' : 'label', '#3A3530', wide ? 'right' : 'left');
    } else if (paper === 'booth') {
        const w = longSide * .33, m = w * .07, cell = w - m * 2, rows = Math.min(4, frames.length), ch = cell * .82;
        made = sheet(w, m + rows * (ch + m) + w * .16, '#F7F4EB');
        const c = made.getCanvas();
        frames.slice(0, rows).forEach((f, i) => fit(c, f, m, m + i * (ch + m), cell, ch));
        text(c, note || 'фотобудка', w / 2, m + rows * (ch + m) + w * .08, w * .1, 'hand', '#3A3530', 'center');
    } else {
        // Contact sheet: strips of negatives on black photographic paper.
        const columns = frames.length <= 4 ? 2 : 3, rows = Math.ceil(frames.length / columns), w = longSide * .8;
        const m = w * .035, gap = w * .02, cell = (w - m * 2 - gap * (columns - 1)) / columns, strip = cell * .075, ch = cell * .75;
        made = sheet(w, m * 2 + rows * (ch + strip * 2 + gap) + w * .05, '#100E0D');
        const c = made.getCanvas();
        frames.forEach((f, i) => {
            const x = m + (i % columns) * (cell + gap), y = m + Math.floor(i / columns) * (ch + strip * 2 + gap);
            for (let k = 0; k < 9; k++) {
                rounded(c, x + k * cell / 9 + cell * .02, y + strip * .22, cell * .055, strip * .55, strip * .12, '#E9E5DA');
                rounded(c, x + k * cell / 9 + cell * .02, y + strip * 1.22 + ch, cell * .055, strip * .55, strip * .12, '#E9E5DA');
            }
            fit(c, f, x, y + strip, cell, ch);
        });
        text(c, note || 'КОНТАКТНЫЙ ЛИСТ', m, m * 2 + rows * (ch + strip * 2 + gap) + w * .018, w * .03, 'label', '#F0A33A');
    }
    const result = take(made);
    frames.forEach(f => f.dispose());
    return result;
}
export function encodeJpeg(image: SkImage, quality = 95): string {
    const data = image.encodeToBase64(ImageFormat.JPEG, quality);
    image.dispose();
    if (!data) throw new Error('Не удалось сохранить снимок');
    return data;
}
/** Transparent title layer for one video clip. */
export async function stampOverlay(lines: StampLines, ratio: number): Promise<string> {
    await loadFaces();
    const w = ratio >= 1 ? 1080 * ratio : 1080, h = ratio >= 1 ? 1080 : 1080 / ratio;
    const made = surface(w, h);
    made.getCanvas().clear(Skia.Color('transparent'));
    drawStamp(made.getCanvas(), w, h, lines);
    const image = take(made);
    const data = image.encodeToBase64(ImageFormat.PNG, 100);
    image.dispose();
    return data;
}
