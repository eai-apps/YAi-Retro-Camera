import { Asset } from 'expo-asset';
import { AlphaType, BlendMode, ClipOp, ColorType, FilterMode, ImageFormat, MipmapMode, PaintStyle, SkCanvas, SkImage, SkSurface, SkTypeface, Skia, TileMode } from '@shopify/react-native-skia';
import { CameraProfile, Paper } from '../cameras/types';
import { fontFiles } from '../ui/fonts';
import type { DuoLayout } from '../../modules/retro-export';
import { duoPlaces } from './duo';
import { locale, tr } from '../i18n';
import { Adjust, Aspect, aspectRatio, centreCrop, effectValues, LensId, lookFor } from './effect';
import { Backdrop, paintBackdrop } from './backdrop';
import { curveAt, curveMoved, EDIT_SKSL, EditPlan, editValues, frameOf, TILT, touchesColour } from './edit';
import { filmProgram } from './films';
import { drawOldFrame, oldFrames } from './frames';
import { counterText, daySeconds, isQuartzDate, StampLines, Ticks, TickSlot, unitSlot } from './stampText';

/** Photo laboratory. Pure Skia, so Android and iPhone print identical pictures and new papers arrive over the air. */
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
/** The picture so far; the surface stays usable. */
function canvasCopy(from: SkSurface): SkImage {
    from.flush();
    const live = from.makeImageSnapshot(), copy = live.makeNonTextureImage();
    live.dispose();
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
/** Collects the digits that must keep changing while the film runs. */
interface TickPlan { seconds: number; tapeMs: number; cellW: number; cellH: number; size: number; face: 'pixel' | 'label'; slots: TickSlot[] }
/** Text laid out in even cells; where the pattern names a time unit, the digit is left to the film engine. */
function running(canvas: SkCanvas, value: string, pattern: string, x: number, y: number, size: number, align: 'left' | 'right', ticks: TickPlan | undefined, base: number) {
    const face = ticks?.face ?? 'pixel', font = Skia.Font(faces[face], size), cell = digitCell(face, size);
    const widths = [...value].map(c => /\d/.test(c) ? cell : font.getTextWidth(c));
    let at = align === 'right' ? x - widths.reduce((a, b) => a + b, 0) : x;
    [...value].forEach((c, i) => {
        const unit = unitSlot(pattern[i]);
        if (ticks && unit) ticks.slots.push({ x: at, y: y - size, base, div: unit[0], mod: unit[1], sub: unit[2] });
        else drawDigit(canvas, c, at, y, size, face);
        at += widths[i];
    });
    if (ticks) { ticks.cellW = cell; ticks.cellH = size * 1.3; ticks.size = size; }
}
const digitCell = (face: 'pixel' | 'label', size: number) => Math.ceil(Math.max(...[...'0123456789'].map(d => Skia.Font(faces[face], size).getTextWidth(d))) * 1.02);
function drawDigit(canvas: SkCanvas, c: string, x: number, y: number, size: number, face: 'pixel' | 'label') {
    const d = size * .05;
    text(canvas, c, x + d, y + d, size, face, 'rgba(0,0,0,0.6)');
    text(canvas, c, x, y, size, face, '#F4F6F2');
}
export function drawStamp(canvas: SkCanvas, w: number, h: number, lines: StampLines, ticks?: TickPlan) {
    const u = Math.min(w, h) / 1080;
    if (lines.event) {
        // The name of the day stands at the top, where old camcorders had their title function.
        const tape = lines.style === 'tape', face = tape ? 'pixel' as const : lines.style === 'place' ? 'title' as const : 'label' as const, value = tape ? lines.event.toUpperCase() : lines.event;
        let size = (tape ? 58 : lines.style === 'place' ? 62 : 48) * u;
        const room = w - 148 * u;
        while (size > 24 * u && Skia.Font(faces[face], size).getTextWidth(value) > room) size *= .94;
        const y = (tape ? (lines.screen ? 262 : 192) : 118) * u, color = tape ? '#F4F6F2' : lines.style === 'quartz' ? '#FF9A3D' : lines.style === 'digicam' ? '#FFB54A' : '#FFFFFF';
        text(canvas, value, 74 * u + 3 * u, y + 3 * u, size, face, 'rgba(0,0,0,0.55)', 'left', tape ? 0 : 6 * u);
        text(canvas, value, 74 * u, y, size, face, color);
    }
    if (lines.style === 'label') {
        const big = lines.main.length <= 6, room = w * .86;
        let size = (big ? 190 : 78) * u;
        while (size > 30 * u && Skia.Font(faces.title, size).getTextWidth(lines.main) > room) size *= .92;
        text(canvas, lines.main, w / 2 + 4 * u, h - 150 * u + 4 * u, size, 'title', 'rgba(0,0,0,0.55)', 'center', 12 * u);
        text(canvas, lines.main, w / 2, h - 150 * u, size, 'title', '#FFF6E2', 'center');
        return;
    }
    if (lines.style === 'quartz') {
        if (lines.place) text(canvas, [lines.place, lines.coords].filter(Boolean).join('  '), 62 * u, h - 62 * u, 46 * u, 'label', '#FF9A3D', 'left', 6 * u);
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
    if (lines.style === 'place') {
        if (lines.main) text(canvas, lines.main, 60 * u, h - 104 * u, 62 * u, 'title', '#FFFFFF', 'left', 7 * u);
        text(canvas, [lines.second, lines.coords].filter(Boolean).join('   '), 60 * u, h - 56 * u, 34 * u, 'label', '#FFFFFF', 'left', 5 * u);
        return;
    }
    if (lines.style === 'tape') {
        const size = 58 * u;
        const put = (value: string, x: number, y: number, align: 'left' | 'right' = 'left') => {
            text(canvas, value, x + 3 * u, y + 3 * u, size, 'pixel', 'rgba(0,0,0,0.6)', align);
            text(canvas, value, x, y, size, 'pixel', '#F4F6F2', align);
        };
        const start = daySeconds(lines.at ?? 0), steady = !ticks || !lines.at || Math.floor(start / 3600) !== Math.floor((start + ticks.seconds) / 3600);
        if (lines.top) {
            put(lines.top, 74 * u, 118 * u);
            const dot = Skia.Paint();
            dot.setAntiAlias(true);
            dot.setColor(Skia.Color('#FF3B30'));
            canvas.drawCircle(74 * u + Skia.Font(faces.pixel, size).getTextWidth(lines.top) + 34 * u, 98 * u, 15 * u, dot);
        }
        if (lines.screen) {
            put('SP', w - 74 * u, 118 * u, 'right');
            const shell = Skia.Paint();
            shell.setAntiAlias(true);
            shell.setColor(Skia.Color('#F4F6F2'));
            shell.setStyle(PaintStyle.Stroke);
            shell.setStrokeWidth(5 * u);
            const bx = w - 252 * u, by = 80 * u;
            canvas.drawRect(Skia.XYWHRect(bx, by, 72 * u, 34 * u), shell);
            rounded(canvas, bx + 74 * u, by + 9 * u, 8 * u, 16 * u, 0, '#F4F6F2');
            for (let i = 0; i < 2; i++) rounded(canvas, bx + (9 + i * 20) * u, by + 8 * u, 15 * u, 18 * u, 0, '#F4F6F2');
            running(canvas, counterText(ticks?.tapeMs ?? 0), 'h:Mm:Ss', w - 74 * u, 186 * u, size, 'right', ticks, (ticks?.tapeMs ?? 0) / 1000);
        }
        if (steady) put(lines.main, 74 * u, h - 132 * u);
        else running(canvas, lines.main, lines.main.replace(/\d\d$/, 'Mm').replace(/[^Mm]/g, ' '), 74 * u, h - 132 * u, size, 'left', ticks, start);
        put(lines.second, 74 * u, h - 70 * u);
        if (lines.place) {
            // A long name of a city goes above the clock instead of running into the date.
            const long = lines.place.length > 11;
            put(lines.place.toUpperCase(), long ? 74 * u : w - 74 * u, long ? h - 194 * u : h - (lines.coords ? 132 : 70) * u, long ? 'left' : 'right');
            if (lines.coords) text(canvas, lines.coords, w - 74 * u, h - 74 * u, size * .66, 'pixel', '#F4F6F2', 'right', 3 * u);
        }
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
        const start = daySeconds(lines.at ?? 0);
        if (!ticks || !lines.at || Math.floor(start / 3600) !== Math.floor((start + ticks.seconds) / 3600)) text(canvas, lines.main, w - 62 * u, h - 104 * u, size, 'label', '#FFFFFF', 'right', 2 * u);
        else running(canvas, lines.main, lines.main.replace(/\d\d:\d\d$/, 'Mm:Ss').replace(/\d/g, ' '), w - 62 * u, h - 104 * u, size, 'right', ticks, start);
        text(canvas, lines.second, w - 62 * u, h - 58 * u, size, 'label', '#FFFFFF', 'right', 2 * u);
        if (lines.place) text(canvas, [lines.place, lines.coords].filter(Boolean).join('   '), 62 * u, h - 58 * u, size, 'label', '#FFFFFF', 'left', 2 * u);
        return;
    }
    text(canvas, lines.main, w - 56 * u, h - 54 * u, 46 * u, 'label', '#FFB54A', 'right', 3 * u);
    if (lines.place) text(canvas, [lines.place, lines.coords].filter(Boolean).join('  '), 56 * u, h - 54 * u, 46 * u, 'label', '#FFB54A', 'left', 3 * u);
}
export interface DevelopOptions {
    camera: CameraProfile;
    strength: number;
    exposure?: number;
    adjust?: Adjust;
    lens?: LensId;
    jolt?: number;
    maskUri?: string;
    backdrop?: Backdrop;
    aspect: Aspect;
    stamp: StampLines | null;
    /** Hand editing of the negative; then the whole negative is on the table and the frame is the person's own. */
    edit?: EditPlan;
    /** Second exposure on the same frame. */
    secondUri?: string;
    longSide: number;
    /** Same number gives the same grain, dust and leak. */
    seed: number;
}
/** The negative on the table: turned upright, cut to the frame, with its new background or second exposure. */
export async function exposeNegative(uri: string, options: Pick<DevelopOptions, 'aspect' | 'edit' | 'longSide' | 'maskUri' | 'backdrop' | 'secondUri'>): Promise<SkImage> {
    const source = await loadImage(uri);
    const portrait = source.height() >= source.width();
    let ratio = aspectRatio(options.aspect);
    // A landscape shot keeps its side: 3:4 becomes 4:3.
    if (!portrait && ratio < 1) ratio = 1 / ratio;
    if (options.edit) ratio = source.width() / source.height();
    const crop = centreCrop(source.width(), source.height(), ratio);
    const cw = source.width() * crop[2], ch = source.height() * crop[3];
    const left = options.edit?.crop, sides = options.edit && options.edit.turn % 2 ? [ch, cw] : [cw, ch];
    // A small piece of the negative keeps its own pixels, but the whole never outgrows the memory of the phone.
    const scale = Math.min(1, options.longSide / Math.max(sides[0] * (left?.[2] ?? 1), sides[1] * (left?.[3] ?? 1)), 4608 / Math.max(cw, ch));
    const w = Math.max(2, Math.round(cw * scale)), h = Math.max(2, Math.round(ch * scale));
    const frame = surface(w, h), canvas = frame.getCanvas(), paint = Skia.Paint();
    const place = (image: SkImage) => {
        const c = centreCrop(image.width(), image.height(), ratio);
        canvas.drawImageRectOptions(image, Skia.XYWHRect(image.width() * c[0], image.height() * c[1], image.width() * c[2], image.height() * c[3]),
            Skia.XYWHRect(0, 0, w, h), FilterMode.Linear, MipmapMode.Linear, paint);
    };
    place(source);
    source.dispose();
    if (options.maskUri && options.backdrop && options.backdrop !== 'none') {
        const flat = canvasCopy(frame), cutter = surface(w, h), mask = await loadImage(options.maskUri), over = cutter.getCanvas();
        const c = centreCrop(mask.width(), mask.height(), ratio), piece = Skia.XYWHRect(mask.width() * c[0], mask.height() * c[1], mask.width() * c[2], mask.height() * c[3]), whole = Skia.XYWHRect(0, 0, w, h);
        over.drawImageRectOptions(mask, piece, whole, FilterMode.Linear, MipmapMode.Linear, Skia.Paint());
        const shape = take(cutter), people = surface(w, h), cut = Skia.Paint();
        mask.dispose();
        people.getCanvas().drawImage(flat, 0, 0);
        cut.setBlendMode(BlendMode.DstIn);
        people.getCanvas().drawImage(shape, 0, 0, cut);
        const person = take(people);
        paintBackdrop(canvas, flat, shape, options.backdrop, w, h, person);
        [flat, shape, person].forEach(i => i.dispose());
    }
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
    return take(frame);
}
let editor: NonNullable<ReturnType<typeof Skia.RuntimeEffect.Make>> | undefined;
/** Small blurred copy; the shader stretches it back. */
function blurred(from: SkImage, longSide: number, sigma: number): SkImage {
    const k = Math.min(1, longSide / Math.max(from.width(), from.height())), w = Math.max(2, Math.round(from.width() * k)), h = Math.max(2, Math.round(from.height() * k));
    const small = surface(w, h), whole = Skia.XYWHRect(0, 0, w, h);
    small.getCanvas().drawImageRectOptions(from, Skia.XYWHRect(0, 0, from.width(), from.height()), whole, FilterMode.Linear, MipmapMode.Linear, Skia.Paint());
    // The same part of the picture at any size: the preview must not lie about the print.
    const plain = take(small), made = surface(w, h), paint = Skia.Paint(), soft = sigma * Math.max(w, h) / longSide;
    paint.setImageFilter(Skia.ImageFilter.MakeBlur(soft, soft, TileMode.Clamp, null));
    made.getCanvas().drawImage(plain, 0, 0, paint);
    const result = take(made);
    plain.dispose();
    return result;
}
/** Removes specks: a soft-edged patch from nearby covers each of them. */
function heal(from: SkImage, plan: EditPlan): SkImage {
    const w = from.width(), h = from.height(), made = surface(w, h), c = made.getCanvas();
    c.drawImage(from, 0, 0);
    for (const s of plan.spots) {
        const x = s.x * w, y = s.y * h, r = s.r * Math.min(w, h), box = Skia.XYWHRect(x - r, y - r, r * 2, r * 2), patch = Skia.Paint(), edge = Skia.Paint();
        patch.setColorFilter(Skia.ColorFilter.MakeMatrix([1, 0, 0, 0, s.shift[0], 0, 1, 0, 0, s.shift[1], 0, 0, 1, 0, s.shift[2], 0, 0, 0, 1, 0]));
        c.saveLayer(undefined, box);
        c.drawImageRectOptions(from, Skia.XYWHRect(x - r + s.dx * w, y - r + s.dy * h, r * 2, r * 2), box, FilterMode.Linear, MipmapMode.None, patch);
        edge.setBlendMode(BlendMode.DstIn);
        edge.setShader(Skia.Shader.MakeRadialGradient(Skia.Point(x, y), r, [Skia.Color('#000000FF'), Skia.Color('#000000FF'), Skia.Color('#00000000')], [0, .62, 1], TileMode.Clamp));
        c.drawRect(box, edge);
        c.restore();
    }
    return take(made);
}
/** The flash of an old compact camera comes back from the bottom of the eye. The glow is added to the pupil, so the catchlight stays white. */
function redden(from: SkImage, eyes: EditPlan['eyes']): SkImage {
    const w = from.width(), h = from.height(), made = surface(w, h), c = made.getCanvas();
    c.drawImage(from, 0, 0);
    for (const e of eyes) {
        const x = e.x * w, y = e.y * h, r = Math.max(1, e.r * Math.min(w, h)), glow = Skia.Paint();
        glow.setBlendMode(BlendMode.Screen);
        glow.setShader(Skia.Shader.MakeRadialGradient(Skia.Point(x, y), r, [Skia.Color('#FF5A3CFF'), Skia.Color('#E8281CFF'), Skia.Color('#B0140FE0'), Skia.Color('#70000000')], [0, .45, .74, 1], TileMode.Clamp));
        c.drawCircle(x, y, r, glow);
    }
    return take(made);
}
/** Light and colour. */
function tone(from: SkImage, plan: EditPlan): SkImage {
    if (!editor) { const made = Skia.RuntimeEffect.Make(EDIT_SKSL); if (!made) throw new Error('Не удалось подготовить редактор'); editor = made; }
    const w = from.width(), h = from.height(), soft = blurred(from, 900, 5), wide = blurred(from, 300, 7), bytes = new Uint8Array(1024);
    for (let i = 0; i < 256; i++) { const v = Math.round((curveMoved(plan) ? curveAt(plan.curve, i / 255) : i / 255) * 255); bytes.set([v, v, v, 255], i * 4); }
    const lut = Skia.Image.MakeImage({ width: 256, height: 1, alphaType: AlphaType.Opaque, colorType: ColorType.RGBA_8888 }, Skia.Data.fromBytes(bytes), 1024);
    if (!lut) throw new Error('Не удалось подготовить редактор');
    const read = (i: SkImage, filter = FilterMode.Linear) => i.makeShaderOptions(TileMode.Clamp, TileMode.Clamp, filter, MipmapMode.None), paint = Skia.Paint(), made = surface(w, h);
    paint.setShader(editor.makeShaderWithChildren(editValues(plan, w, h, soft.width(), soft.height(), wide.width(), wide.height()), [read(from), read(soft), read(wide), read(lut, FilterMode.Nearest)]));
    made.getCanvas().drawRect(Skia.XYWHRect(0, 0, w, h), paint);
    const result = take(made);
    [soft, wide, lut].forEach(i => i.dispose());
    return result;
}
/** Everything the person changed by hand, without letters: those lie on top of the film. The given picture stays alive. */
export function editNegative(base: SkImage, plan: EditPlan): SkImage {
    let now = base;
    const next = (made: SkImage) => { if (now !== base) now.dispose(); now = made; };
    if (plan.spots.length) next(heal(now, plan));
    if (plan.eyes?.length) next(redden(now, plan.eyes));
    if (touchesColour(plan)) next(tone(now, plan));
    const { W, H, zoom } = frameOf(plan, now.width(), now.height()), [x, y, w, h] = plan.crop, made = surface(Math.max(2, W * w), Math.max(2, H * h)), c = made.getCanvas(), paint = Skia.Paint();
    paint.setAntiAlias(true);
    c.translate((.5 - x) * W, (.5 - y) * H);
    c.rotate(plan.tilt * TILT, 0, 0);
    c.scale(zoom * (plan.flip ? -1 : 1), zoom);
    c.rotate(plan.turn * 90, 0, 0);
    c.drawImageOptions(now, -now.width() / 2, -now.height() / 2, FilterMode.Linear, MipmapMode.Linear, paint);
    next(take(made));
    return now;
}
/** The edited picture before any film. */
export async function editedNegative(shot: { negativeUri: string; aspect: Aspect; edit?: EditPlan; secondUri?: string }, longSide: number): Promise<SkImage> {
    const base = await exposeNegative(shot.negativeUri, { aspect: shot.aspect, edit: shot.edit, secondUri: shot.secondUri, longSide });
    if (!shot.edit) return base;
    const made = editNegative(base, shot.edit);
    if (made !== base) base.dispose();
    return made;
}
/** Lays the camera's film over a finished frame. The given picture stays alive. */
export function throughFilm(exposed: SkImage, options: Pick<DevelopOptions, 'camera' | 'strength' | 'exposure' | 'adjust' | 'lens' | 'jolt' | 'seed'>): SkImage {
    const w = exposed.width(), h = exposed.height(), numbers = lookFor(options.camera.filterConfig, options);
    // Stains and folds lie differently on every print and stay the same when it is printed again.
    if (numbers.aged || numbers.wear || numbers.plate) numbers.seed = options.seed % 97 + 1;
    const look = filmProgram(effectValues(numbers)), film = Skia.Paint();
    const child = exposed.makeShaderOptions(TileMode.Clamp, TileMode.Clamp, FilterMode.Linear, MipmapMode.None);
    film.setShader(look.effect.makeShaderWithChildren([w, h, w, h, 0, 0, 1, 1, 0, 0, (options.seed % 997) / 7, ...look.live], [child]));
    const print = surface(w, h);
    print.getCanvas().drawRect(Skia.XYWHRect(0, 0, w, h), film);
    return take(print);
}
/** Letters over the picture. */
export async function writeWords(from: SkImage, words: EditPlan['words']): Promise<SkImage> {
    if (!words.length) return from;
    await loadFaces();
    const w = from.width(), h = from.height(), made = surface(w, h), c = made.getCanvas();
    c.drawImage(from, 0, 0);
    for (const t of words) {
        // Long words shrink instead of leaving the picture.
        const wide = Skia.Font(faces[t.face], 100).getTextWidth(t.text) / 100, size = Math.min(t.size * w, w * .94 / Math.max(.1, wide)), half = wide * size / 2;
        const x = Math.max(half + w * .02, Math.min(w - half - w * .02, t.x * w)), y = Math.max(size, Math.min(h - size * .3, t.y * h + size * .35));
        text(c, t.text, x + size * .03, y + size * .03, size, t.face, '#00000080', 'center');
        text(c, t.text, x, y, size, t.face, t.color, 'center');
    }
    from.dispose();
    return take(made);
}
/** Exposes one negative through a camera. */
export async function developFrame(uri: string, options: DevelopOptions): Promise<SkImage> {
    if (options.stamp) await loadFaces();
    let exposed = await exposeNegative(uri, options);
    if (options.edit) { const made = editNegative(exposed, options.edit); if (made !== exposed) exposed.dispose(); exposed = made; }
    if (options.stamp) {
        const marked = surface(exposed.width(), exposed.height());
        marked.getCanvas().drawImage(exposed, 0, 0);
        drawStamp(marked.getCanvas(), exposed.width(), exposed.height(), options.stamp);
        exposed.dispose();
        exposed = take(marked);
    }
    const result = throughFilm(exposed, options);
    exposed.dispose();
    return options.edit ? writeWords(result, options.edit.words) : result;
}
const PAPER = '#F4F0E4';
function sheet(w: number, h: number, color: string) {
    const made = surface(w, h);
    made.getCanvas().clear(Skia.Color(color));
    return made;
}
function fit(canvas: SkCanvas, image: SkImage, x: number, y: number, w: number, h: number) {
    const c = centreCrop(image.width(), image.height(), w / h);
    // Heads are above the middle: a tall picture loses more of its bottom than of its top.
    c[1] *= .5;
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
export async function printOn(paper: Paper, frames: SkImage[], caption: string, longSide: number, labels: string[] = [], at = Date.now()): Promise<SkImage> {
    if (paper === 'none') return frames[0];
    await loadFaces();
    const first = frames[0];
    const note = caption.trim().slice(0, 40);
    let made: SkSurface;
    if (oldFrames.includes(paper)) {
        made = drawOldFrame(paper, first, note, longSide, at, { make: surface, text, words: { studio: tr('Фотография YAi'), plate: tr('Пластинка') },
            month: t => new Date(t).toLocaleDateString(locale(), { month: 'short', year: '2-digit' }).replace('.', '').toUpperCase() });
    } else if (paper === 'instant') {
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
        text(c, '12', pad * 1.4, band * .92, code, 'label', '#F0A33A');
    } else if (paper === 'slide') {
        const size = longSide, m = size * .13, wide = first.width() >= first.height();
        const pw = wide ? size - m * 2 : (size - m * 2) * .68, ph = wide ? (size - m * 2) * .68 : size - m * 2;
        made = sheet(size, size, '#EFEBDF');
        const c = made.getCanvas();
        rounded(c, (size - pw) / 2 - size * .008, (size - ph) / 2 - size * .008, pw + size * .016, ph + size * .016, size * .018, '#2A2724');
        fit(c, first, (size - pw) / 2, (size - ph) / 2, pw, ph);
        text(c, tr('YAI СЛАЙД'), m * .6, m * .62, size * .034, 'title', '#C2382E');
        text(c, note || tr('Обработано в лаборатории'), wide ? size - m * .6 : m * .6, size - m * .42, size * .03, note ? 'hand' : 'label', '#3A3530', wide ? 'right' : 'left');
    } else if (paper === 'white') {
        // Darkroom print with an even white edge; the line of text is printed small below.
        const wide = first.width() >= first.height(), w = wide ? longSide : longSide * first.width() / first.height(), m = Math.min(w, longSide) * .055;
        const pw = w - m * 2, ph = pw * first.height() / first.width(), foot = note ? m * 1.5 : 0;
        made = sheet(w, ph + m * 2 + foot, '#FBFAF6');
        const c = made.getCanvas();
        fit(c, first, m, m, pw, ph);
        if (note) text(c, note, w / 2, ph + m * 2.35, m * .72, 'title', '#2B2724', 'center');
    } else if (paper === 'wide') {
        const w = longSide, h = longSide * .8, m = w * .04;
        made = sheet(w, h, PAPER);
        const c = made.getCanvas();
        fit(c, first, m, m * 1.2, w - m * 2, h * .74);
        if (note) text(c, note, w / 2, h - m * 1.35, w * .062, 'hand', '#2B2F45', 'center');
    } else if (paper === 'cinema') {
        // Film still: black bars and a subtitle.
        const wide = first.width() >= first.height(), w = wide ? longSide : longSide * .75, h = wide ? longSide * 9 / 16 : longSide;
        const ph = wide ? w / 2.35 : w / 1.1;
        made = sheet(w, h, '#000000');
        const c = made.getCanvas(), top = (h - ph) / 2;
        fit(c, first, 0, top, w, ph);
        if (note) text(c, note, w / 2, top + ph - w * .035, w * .042, 'body', '#F6EFC9', 'center', w * .004);
    } else if (paper === 'half') {
        const list = frames.length > 1 ? frames.slice(0, 2) : [first, first], w = longSide, gap = w * .012, cell = (w - gap * 3) / 2, h = cell * 4 / 3;
        made = sheet(w, h + gap * 2, '#0E0C0B');
        list.forEach((f, i) => fit(made.getCanvas(), f, gap + i * (cell + gap), gap, cell, h));
        if (note) text(made.getCanvas(), note, w - gap * 3, h - gap, w * .03, 'hand', '#FFF4DC', 'right', w * .003);
    } else if (paper === 'collage') {
        // Album page: big picture plus smaller ones; every count has its own layout.
        const layouts: Record<number, number[][]> = {
            2: [[0, 0, 1, .5], [0, .5, 1, .5]], 3: [[0, 0, 1, .56], [0, .56, .5, .44], [.5, .56, .5, .44]], 4: [[0, 0, .5, .5], [.5, 0, .5, .5], [0, .5, .5, .5], [.5, .5, .5, .5]],
            5: [[0, 0, .5, .56], [.5, 0, .5, .56], [0, .56, 1 / 3, .44], [1 / 3, .56, 1 / 3, .44], [2 / 3, .56, 1 / 3, .44]],
            6: [[0, 0, 2 / 3, .5], [2 / 3, 0, 1 / 3, .25], [2 / 3, .25, 1 / 3, .25], [0, .5, 1 / 3, .5], [1 / 3, .5, 1 / 3, .5], [2 / 3, .5, 1 / 3, .5]],
        };
        const w = longSide * .8, m = w * .035, gap = w * .016, foot = note ? w * .1 : 0, iw = w - m * 2 + gap, ih = longSide - m * 2 + gap - foot;
        made = sheet(w, longSide, PAPER);
        const c = made.getCanvas();
        layouts[Math.min(6, Math.max(2, frames.length))].forEach(([x, y, cw, ch], i) => { if (frames[i]) fit(c, frames[i], m + x * iw, m + y * ih, cw * iw - gap, ch * ih - gap); });
        if (note) text(c, note, w / 2, longSide - m * 1.2, w * .07, 'hand', '#2B2F45', 'center');
    } else if (paper === 'poster') {
        const w = longSide * .7, h = longSide, u = w / 1000;
        made = sheet(w, h, '#12100E');
        const c = made.getCanvas();
        fit(c, first, 0, 0, w, h * .84);
        const fade = Skia.Paint();
        fade.setShader(Skia.Shader.MakeLinearGradient(Skia.Point(0, h * .5), Skia.Point(0, h * .84), [Skia.Color('rgba(18,16,14,0)'), Skia.Color('#12100E')], null, TileMode.Clamp));
        c.drawRect(Skia.XYWHRect(0, h * .5, w, h * .345), fade);
        const lines = wrap((note || tr('Главная роль')).toUpperCase(), 150 * u, w * .88).slice(0, 2);
        lines.forEach((l, i) => text(c, l, w / 2, h * .79 + (i - lines.length + 1) * 140 * u, 150 * u, 'title', '#F6E9CC', 'center'));
        text(c, tr('СНЯТО НА YAI RETRO CAMERA'), w / 2, h * .845, 30 * u, 'label', '#D9A441', 'center');
        text(c, tr('РЕЖИССЁР  ТЫ     ОПЕРАТОР  ТЫ     В ГЛАВНОЙ РОЛИ  ТЫ'), w / 2, h * .905, 27 * u, 'label', '#A89B86', 'center');
        text(c, tr(`В КИНО С ${new Date(at).toLocaleDateString(locale(), { day: 'numeric', month: 'long' }).toUpperCase()}`), w / 2, h * .955, 40 * u, 'title', '#F6E9CC', 'center');
    } else if (paper === 'magazine') {
        const w = longSide * .75, h = longSide, u = w / 1000, d = new Date(at);
        made = sheet(w, h, '#FFFFFF');
        const c = made.getCanvas();
        fit(c, first, 0, 0, w, h);
        let size = 230 * u;
        while (Skia.Font(faces.title, size).getTextWidth(tr('РЕТРО')) > w * .92) size *= .96;
        text(c, tr('РЕТРО'), w / 2, size * .86, size, 'title', '#FFF8E8', 'center', 6 * u);
        text(c, d.toLocaleDateString(locale(), { month: 'long', year: 'numeric' }), w * .955, size * .98, 34 * u, 'label', '#FFF8E8', 'right', 4 * u);
        wrap(note || tr('Человек, который остановил время'), 92 * u, w * .8).slice(0, 3).forEach((l, i) => text(c, l, w * .05, h * .8 + i * 92 * u, 92 * u, 'title', '#FFFFFF', 'left', 7 * u));
        text(c, `№ ${d.getMonth() + 1}`, w * .05, h * .965, 40 * u, 'label', '#F2C45A', 'left', 4 * u);
        rounded(c, w * .74, h * .9, w * .21, h * .07, 4 * u, '#FFFFFF');
        for (let i = 0; i < 26; i++) rounded(c, w * .755 + i * w * .007, h * .908, w * (i % 3 ? .002 : .004), h * .054, 0, '#111111');
    } else if (paper === 'stamp') {
        const wide = first.width() >= first.height(), w = wide ? longSide : longSide * .78, h = wide ? longSide * .78 : longSide, u = Math.min(w, h) / 1000, m = 95 * u, hole = 26 * u;
        made = sheet(w, h, '#C9B48E');
        const c = made.getCanvas();
        rounded(c, 34 * u, 34 * u, w - 68 * u, h - 68 * u, 0, '#FBF7EA');
        const across = Math.round((w - 68 * u) / (hole * 2.2)), down = Math.round((h - 68 * u) / (hole * 2.2));
        const bite = Skia.Paint();
        bite.setAntiAlias(true);
        bite.setColor(Skia.Color('#C9B48E'));
        for (let i = 0; i <= across; i++) for (const y of [34 * u, h - 34 * u]) c.drawCircle(34 * u + i * (w - 68 * u) / across, y, hole * .62, bite);
        for (let i = 0; i <= down; i++) for (const x of [34 * u, w - 34 * u]) c.drawCircle(x, 34 * u + i * (h - 68 * u) / down, hole * .62, bite);
        fit(c, first, m, m, w - m * 2, h - m * 2 - 70 * u);
        text(c, note || tr('ПОЧТА ВРЕМЕНИ'), m, h - m + 4 * u, 50 * u, 'title', '#7A2E22');
        text(c, String(new Date(at).getFullYear()), w - m, h - m + 4 * u, 50 * u, 'title', '#7A2E22', 'right');
    } else if (paper === 'postcard') {
        const w = longSide, h = longSide * .7, u = w / 1000, m = 28 * u;
        made = sheet(w, h, '#FBF6E8');
        const c = made.getCanvas();
        fit(c, first, m, m, w - m * 2, h - m * 2);
        const line = (note || tr('Привет отсюда!'));
        let size = 170 * u;
        while (Skia.Font(faces.hand, size).getTextWidth(line) > w * .82) size *= .94;
        text(c, line, w * .07 + 5 * u, h * .88 + 5 * u, size, 'hand', 'rgba(60,20,10,0.6)', 'left', 6 * u);
        text(c, line, w * .07, h * .88, size, 'hand', '#FFF3CF');
    } else if (paper === 'calendar') {
        const w = longSide * .72, h = longSide, u = w / 1000, d = new Date(at), month = d.getMonth(), year = d.getFullYear();
        made = sheet(w, h, '#F7F2E4');
        const c = made.getCanvas();
        fit(c, first, 50 * u, 50 * u, w - 100 * u, h * .56);
        text(c, note || d.toLocaleDateString(locale(), { month: 'long' }).toUpperCase(), 50 * u, h * .56 + 160 * u, 110 * u, 'title', '#A5362A');
        text(c, String(year), w - 50 * u, h * .56 + 160 * u, 80 * u, 'title', '#3A332C', 'right');
        const skip = (new Date(year, month, 1).getDay() + 6) % 7, days = new Date(year, month + 1, 0).getDate(), cw = (w - 100 * u) / 7, ch = (h - (h * .56 + 270 * u)) / 6;
        [tr('Пн'), tr('Вт'), tr('Ср'), tr('Чт'), tr('Пт'), tr('Сб'), tr('Вс')].forEach((n, i) => text(c, n, 50 * u + cw * (i + .5), h * .56 + 230 * u, 34 * u, 'label', i > 4 ? '#A5362A' : '#8A7E6C', 'center'));
        for (let i = 1; i <= days; i++) {
            const at7 = skip + i - 1, x = 50 * u + cw * (at7 % 7 + .5), y = h * .56 + 270 * u + ch * (Math.floor(at7 / 7) + .55);
            if (i === d.getDate()) rounded(c, x - 32 * u, y - 40 * u, 64 * u, 56 * u, 28 * u, '#F2C45A');
            text(c, String(i), x, y, 42 * u, 'label', at7 % 7 > 4 ? '#A5362A' : '#2B2622', 'center');
        }
    } else if (paper === 'newspaper') {
        const w = longSide * .78, h = longSide, u = w / 1000, d = new Date(at), ink = '#23201C';
        made = sheet(w, h, '#E9E0CB');
        const c = made.getCanvas();
        text(c, tr('ВЕЧЕРНИЙ КАДР'), w / 2, 120 * u, 128 * u, 'title', ink, 'center');
        rounded(c, 40 * u, 145 * u, w - 80 * u, 5 * u, 0, ink);
        text(c, d.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), 40 * u, 185 * u, 28 * u, 'body', ink);
        text(c, tr('Цена 2 коп.'), w - 40 * u, 185 * u, 28 * u, 'body', ink, 'right');
        rounded(c, 40 * u, 200 * u, w - 80 * u, 2 * u, 0, ink);
        const head = wrap(note || tr('Весь город говорит только об этом'), 82 * u, w - 80 * u).slice(0, 2);
        head.forEach((l, i) => text(c, l, w / 2, 285 * u + i * 82 * u, 82 * u, 'title', ink, 'center'));
        const top = 285 * u + head.length * 82 * u - 40 * u, ph = h - top - 210 * u, grey = Skia.Paint(), k = centreCrop(first.width(), first.height(), (w - 80 * u) / ph);
        k[1] *= .4;
        grey.setColorFilter(Skia.ColorFilter.MakeMatrix([.28, .5, .12, 0, .02, .27, .49, .11, 0, .01, .24, .45, .1, 0, 0, 0, 0, 0, 1, 0]));
        c.drawImageRectOptions(first, Skia.XYWHRect(first.width() * k[0], first.height() * k[1], first.width() * k[2], first.height() * k[3]), Skia.XYWHRect(40 * u, top, w - 80 * u, ph), FilterMode.Linear, MipmapMode.Linear, grey);
        const words = [tr('Наш корреспондент оказался на месте'), tr('с фотоаппаратом и успел сделать кадр.'), tr('Очевидцы говорят: такого город'), tr('не видел с прошлого лета.'), tr('Подробности читайте'), tr('в следующем номере.')];
        words.forEach((l, i) => text(c, l, i < 3 ? 40 * u : w / 2 + 14 * u, h - 150 * u + (i % 3) * 42 * u, 26 * u, 'body', ink));
    } else if (paper === 'eras') {
        const columns = 3, rows = Math.ceil(frames.length / columns), w = longSide * .8, m = w * .03, gap = w * .015, cell = (w - m * 2 - gap * 2) / 3, ch = cell * 1.25;
        made = sheet(w, m * 2 + rows * (ch + gap) + w * .07, '#15110E');
        const c = made.getCanvas();
        frames.forEach((f, i) => {
            const x = m + (i % columns) * (cell + gap), y = m + Math.floor(i / columns) * (ch + gap);
            fit(c, f, x, y, cell, ch);
            text(c, labels[i] ?? '', x + cell * .06, y + ch - cell * .07, cell * .15, 'title', '#FFF6E2', 'left', cell * .02);
        });
        text(c, note || tr('ОДИН КАДР, ДЕВЯТЬ ЭПОХ'), w / 2, m + rows * (ch + gap) + w * .05, w * .042, 'title', '#F0A33A', 'center');
    } else if (paper === 'grid') {
        const w = longSide * .8, m = w * .04, gap = w * .02, cell = (w - m * 2 - gap) / 2, ch = cell * 1.18, foot = w * .13;
        made = sheet(w, m * 2 + ch * 2 + gap + foot, '#F7F4EB');
        const c = made.getCanvas();
        frames.slice(0, 4).forEach((f, i) => fit(c, f, m + (i % 2) * (cell + gap), m + Math.floor(i / 2) * (ch + gap), cell, ch));
        text(c, note || tr('фотобудка'), w / 2, m * 2 + ch * 2 + gap + foot * .55, w * .075, 'hand', '#3A3530', 'center');
    } else if (paper === 'duo') {
        // The view fills the card, the person who saw it looks out of the corner.
        const w = longSide * .75, h = longSide, m = w * .045, iw = w * .34, ih = iw * 4 / 3, r = w * .035, c0 = frames[1] ?? first;
        made = sheet(w, h, '#000000');
        const c = made.getCanvas();
        fit(c, first, 0, 0, w, h);
        rounded(c, m - w * .008, m - w * .008, iw + w * .016, ih + w * .016, r + w * .008, '#FFFFFF');
        c.save();
        c.clipRRect(Skia.RRectXY(Skia.XYWHRect(m, m, iw, ih), r, r), ClipOp.Intersect, true);
        fit(c, c0, m, m, iw, ih);
        c.restore();
        if (note) text(c, note, w / 2, h - m * 1.3, w * .075, 'hand', '#FFF6E2', 'center', w * .008);
    } else if (paper === 'booth' || paper === 'booth3') {
        const w = longSide * .33, m = w * .07, cell = w - m * 2, rows = Math.min(4, frames.length), ch = cell * .82;
        made = sheet(w, m + rows * (ch + m) + w * .16, '#F7F4EB');
        const c = made.getCanvas();
        frames.slice(0, rows).forEach((f, i) => fit(c, f, m, m + i * (ch + m), cell, ch));
        text(c, note || tr('фотобудка'), w / 2, m + rows * (ch + m) + w * .08, w * .1, 'hand', '#3A3530', 'center');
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
        text(c, note || tr('КОНТАКТНЫЙ ЛИСТ'), m, m * 2 + rows * (ch + strip * 2 + gap) + w * .018, w * .03, 'label', '#F0A33A');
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
export async function stampOverlay(lines: StampLines[], ratio: number, run?: { seconds: number; tapeMs: number }): Promise<{ picture: string; atlas: string; ticks: Omit<Ticks, 'atlasUri'> | null }> {
    await loadFaces();
    const w = ratio >= 1 ? 1080 * ratio : 1080, h = ratio >= 1 ? 1080 : 1080 / ratio;
    const made = surface(w, h);
    made.getCanvas().clear(Skia.Color('transparent'));
    const plan: TickPlan | undefined = run && { ...run, cellW: 0, cellH: 0, size: 0, face: lines.some(l => l.style === 'dv') ? 'label' : 'pixel', slots: [] };
    for (const l of lines) drawStamp(made.getCanvas(), w, h, l, plan);
    const png = (from: SkSurface) => { const image = take(from), data = image.encodeToBase64(ImageFormat.PNG, 100); image.dispose(); return data; };
    if (!plan?.slots.length) return { picture: png(made), atlas: '', ticks: null };
    // Ten digits in a row; the engine copies the right one every second.
    const cellW = Math.ceil(plan.cellW), cellH = Math.ceil(plan.cellH), row = surface(cellW * 10, cellH);
    row.getCanvas().clear(Skia.Color('transparent'));
    for (let d = 0; d < 10; d++) drawDigit(row.getCanvas(), String(d), d * cellW, plan.size, plan.size, plan.face);
    return { picture: png(made), atlas: png(row), ticks: { cellW, cellH, slots: plan.slots.map(s => ({ ...s, x: Math.round(s.x), y: Math.round(s.y) })) } };
}

function wrap(value: string, size: number, room: number): string[] {
    const font = Skia.Font(faces.title, size), lines: string[] = [];
    for (const word of value.split(/\s+/).filter(Boolean)) {
        const last = lines[lines.length - 1];
        if (last !== undefined && font.getTextWidth(`${last} ${word}`) <= room) lines[lines.length - 1] = `${last} ${word}`;
        else lines.push(word);
    }
    return lines;
}
/** Card of a silent film with the title or the last words. */
export async function titleCard(value: string, ratio: number): Promise<string> {
    await loadFaces();
    const w = ratio >= 1 ? 1080 * ratio : 1080, h = ratio >= 1 ? 1080 : 1080 / ratio, m = 1080 * .09;
    const made = sheet(w, h, '#14100D'), c = made.getCanvas();
    const line = Skia.Paint();
    line.setAntiAlias(true);
    line.setStyle(PaintStyle.Stroke);
    line.setColor(Skia.Color('#EADFC6'));
    for (const [inset, stroke] of [[m, 5], [m + 20, 2]]) {
        line.setStrokeWidth(stroke);
        c.drawRRect(Skia.RRectXY(Skia.XYWHRect(inset, inset, w - inset * 2, h - inset * 2), 26, 26), line);
    }
    const words = value.trim().slice(0, 80);
    let size = 128, lines = wrap(words, size, w - m * 3.4);
    while (size > 54 && (lines.length * size * 1.1 > h - m * 4 || lines.some(l => Skia.Font(faces.title, size).getTextWidth(l) > w - m * 3.4))) { size -= 8; lines = wrap(words, size, w - m * 3.4); }
    lines.forEach((l, i) => text(c, l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * size * 1.12 + size * .34, size, 'title', '#F3E9D2', 'center'));
    const image = take(made), data = image.encodeToBase64(ImageFormat.JPEG, 94);
    image.dispose();
    return data;
}

/** Two photos taken one after another become one frame, like both cameras at once. */
export async function pairPicture(firstUri: string, secondUri: string, layout: DuoLayout, corner: number, ratio: number): Promise<string> {
    const w = 1620 * Math.min(1, ratio), h = w / ratio, made = surface(Math.round(w), Math.round(h)), c = made.getCanvas(), places = duoPlaces(layout, corner, w, h);
    for (const [i, uri] of [firstUri, secondUri].entries()) {
        const image = await loadImage(uri), p = places[i], own = image.width() / image.height(), room = p.w / p.h, cw = own > room ? room / own : 1, ch = own > room ? 1 : own / room;
        const rim = p.r ? Math.min(w, h) * .006 : 0, paint = Skia.Paint();
        if (p.r) rounded(c, p.x - rim, p.y - rim, p.w + rim * 2, p.h + rim * 2, p.r + rim, '#FFFFFF');
        c.save();
        if (p.r) c.clipRRect(Skia.RRectXY(Skia.XYWHRect(p.x, p.y, p.w, p.h), p.r, p.r), ClipOp.Intersect, true);
        c.drawImageRectOptions(image, Skia.XYWHRect(image.width() * (1 - cw) / 2, image.height() * (1 - ch) / 2, image.width() * cw, image.height() * ch), Skia.XYWHRect(p.x, p.y, p.w, p.h), FilterMode.Linear, MipmapMode.None, paint);
        c.restore();
        image.dispose();
    }
    return encodeJpeg(take(made), 96);
}

/** Red-and-blue picture for paper 3D glasses, from two moments of one sideways move. */
export async function anaglyph(leftUri: string, rightUri: string): Promise<SkImage> {
    const left = await loadImage(leftUri), right = await loadImage(rightUri), w = left.width(), h = left.height();
    const made = surface(w, h), c = made.getCanvas(), red = Skia.Paint(), cyan = Skia.Paint();
    c.clear(Skia.Color('#000000'));
    red.setColorFilter(Skia.ColorFilter.MakeMatrix([.6, .35, .05, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0]));
    cyan.setColorFilter(Skia.ColorFilter.MakeMatrix([0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0]));
    cyan.setBlendMode(BlendMode.Plus);
    c.drawImage(left, 0, 0, red);
    c.drawImage(right, 0, 0, cyan);
    left.dispose();
    right.dispose();
    return take(made);
}
