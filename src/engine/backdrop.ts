import { BlendMode, FilterMode, MipmapMode, SkCanvas, SkImage, Skia, TileMode } from '@shopify/react-native-skia';

export type Backdrop = 'none' | 'blur' | 'grey' | 'coral' | 'sea' | 'dusk' | 'neon' | 'sticker';
export const backdrops: { id: Backdrop; label: string }[] = [{ id: 'none', label: 'Как есть' }, { id: 'blur', label: 'Размыть' }, { id: 'grey', label: 'Цветной герой' }, { id: 'neon', label: 'Неон' }, { id: 'sticker', label: 'Наклейка' },
    { id: 'coral', label: 'Коралловый' }, { id: 'sea', label: 'Бирюзовый' }, { id: 'dusk', label: 'Закат' }];
const sheets: Partial<Record<Backdrop, [string, string]>> = { coral: ['#F2A48C', '#D9604C'], sea: ['#8FD0C6', '#2F7F82'], dusk: ['#F6B26B', '#6B3F6E'], sticker: ['#F5D66B', '#E8A93A'] };
/**
 * Paints the scene behind the people. "flat" is the framed negative, "mask" has the same frame and carries people in its transparency.
 * Everything happens before the film effect, so grain and light lie on both alike.
 */
export function paintBackdrop(canvas: SkCanvas, flat: SkImage, mask: SkImage, kind: Exclude<Backdrop, 'none'>, w: number, h: number, person: SkImage) {
    const u = Math.min(w, h) / 1080, whole = Skia.XYWHRect(0, 0, w, h);
    const draw = (image: SkImage, setup?: (p: ReturnType<typeof Skia.Paint>) => void, dx = 0, dy = 0) => {
        const p = Skia.Paint();
        p.setAntiAlias(true);
        setup?.(p);
        canvas.drawImageRectOptions(image, Skia.XYWHRect(0, 0, image.width(), image.height()), Skia.XYWHRect(dx, dy, w, h), FilterMode.Linear, MipmapMode.Linear, p);
    };
    const tint = (color: string) => Skia.ColorFilter.MakeBlend(Skia.Color(color), BlendMode.SrcIn);
    const blur = (r: number) => Skia.ImageFilter.MakeBlur(r * u, r * u, TileMode.Clamp, null);
    const soft = (r: number) => Skia.ImageFilter.MakeBlur(r * u, r * u, TileMode.Decal, null);
    if (kind === 'blur') {
        // The person is taken out before the blur, otherwise a halo of hair and clothes would glow around the head.
        const away = Skia.Surface.MakeOffscreen(Math.round(w), Math.round(h))!, hole = Skia.Paint();
        away.getCanvas().drawImage(flat, 0, 0);
        hole.setBlendMode(BlendMode.DstOut);
        away.getCanvas().drawImageRectOptions(mask, Skia.XYWHRect(0, 0, mask.width(), mask.height()), whole, FilterMode.Linear, MipmapMode.Linear, hole);
        away.flush();
        const far = away.makeImageSnapshot();
        // Wide blur first, so that something lies behind the person; the finer ones cover it where the background is known.
        for (const r of [70, 34, 34, 22, 22]) draw(far, p => p.setImageFilter(blur(r)));
        far.dispose();
        away.dispose();
    }
    else if (kind === 'grey') draw(flat, p => p.setColorFilter(Skia.ColorFilter.MakeMatrix([.27, .55, .1, 0, 0, .27, .55, .1, 0, 0, .27, .55, .1, 0, 0, 0, 0, 0, 1, 0])));
    else if (kind === 'neon') {
        draw(flat, p => p.setColorFilter(Skia.ColorFilter.MakeMatrix([.16, .1, .05, 0, 0, .05, .14, .1, 0, 0, .1, .12, .3, 0, .02, 0, 0, 0, 1, 0])));
        draw(mask, p => { p.setColorFilter(tint('#FF2E9A')); p.setImageFilter(soft(34)); });
        draw(mask, p => { p.setColorFilter(tint('#3CE7FF')); p.setImageFilter(soft(11)); });
        draw(mask, p => { p.setColorFilter(tint('#FFFFFF')); p.setImageFilter(soft(4)); });
    } else {
        const [top, bottom] = sheets[kind]!, paper = Skia.Paint();
        paper.setShader(Skia.Shader.MakeLinearGradient(Skia.Point(0, 0), Skia.Point(0, h), [Skia.Color(top), Skia.Color(bottom)], null, TileMode.Clamp));
        canvas.drawRect(whole, paper);
        draw(mask, p => { p.setColorFilter(tint('#1A0F0A')); p.setAlphaf(.38); p.setImageFilter(soft(26)); }, 14 * u, 22 * u);
        if (kind === 'sticker') for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2; draw(mask, p => p.setColorFilter(tint('#FFFDF6')), Math.cos(a) * 15 * u, Math.sin(a) * 15 * u); }
    }
    draw(person);
}
