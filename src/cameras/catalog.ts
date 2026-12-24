import { BodySkin, CameraProfile } from './types';

const silver: [string, string] = ['#E4E0D6', '#B4AFA3'];
const black: [string, string] = ['#3B3A39', '#1E1D1D'];
const skin = (plate: [string, string], plateInk: string, leather: [string, string], ink: string, accent: string): BodySkin =>
    ({ plate, plateInk, leather, ink, accent });
const clean = { lowpass: 1, highpass: 0, hiss: 0, motor: 0 };

export const cameras: CameraProfile[] = [
    {
        id: 'film-8', name: 'Супер 8', year: '1974', kind: 'cine', group: 'Кино', model: 'super8', stamp: 'none', paper: 'none', fps: 18, isPaid: false,
        note: 'Домашнее кино: 18 кадров в секунду, дрожь плёнки, закруглённый кадр.',
        skin: skin(silver, '#2A2724', ['#5B3A2B', '#38221A'], '#F1E4D0', '#F0A33A'),
        sound: { lowpass: .3, highpass: .02, hiss: .004, motor: .02 },
        filterConfig: { exposure: .06, warmth: .42, tint: -.08, contrast: 1.06, saturation: 1.12, lut0: .055, lut1: .25, lut2: .54, lut3: .8, lut4: .965, shR: .035, shG: .01, shB: -.02, hiR: .03, hiG: .012, hiB: -.055, skin: .5,
            soft: .42, halation: .45, bloom: .22, grain: .52, grainScale: 2.7, grainSpeed: 18, grainColor: .35, vignette: .34, dust: .8, scratches: .55, leak: .32, flicker: .55, weave: .75, gate: 1 },
    },
    {
        id: 'cine-16', name: 'Синема 16', year: '1968', kind: 'cine', group: 'Кино', model: 'cine16', stamp: 'none', paper: 'none', fps: 24, isPaid: false,
        note: 'Плёнка документалистов: 24 кадра, плотный цвет, красный ореол вокруг света.',
        skin: skin(['#8E9AA0', '#5E696F'], '#14191C', ['#2B3338', '#171C1F'], '#E3EAEC', '#E8563F'),
        sound: { lowpass: .5, highpass: .01, hiss: .002, motor: .008 },
        filterConfig: { exposure: .03, warmth: .12, contrast: 1.1, saturation: 1.06, lut0: .035, lut1: .225, lut2: .51, lut3: .79, lut4: .97, shR: -.02, shG: .008, shB: .03, hiR: .035, hiG: .015, hiB: -.03, skin: .35,
            soft: .16, sharpen: .1, halation: .6, bloom: .15, grain: .34, grainScale: 1.9, grainColor: .25, vignette: .22, dust: .35, scratches: .12, flicker: .16, weave: .3 },
    },
    {
        id: 'silent-20', name: 'Немое кино', year: '1924', kind: 'cine', group: 'Кино', model: 'handcrank', stamp: 'none', paper: 'none', fps: 16, isPaid: false,
        note: 'Ручка, треножник и 16 кадров в секунду. Монохром с тёплым серебром.',
        skin: skin(['#C9A66B', '#8F6E3C'], '#2A1D0C', ['#4A2F1B', '#2A190D'], '#F2DFBE', '#E3B866'),
        sound: { lowpass: .22, highpass: .06, hiss: .006, motor: .03 },
        filterConfig: { exposure: .1, contrast: 1.22, saturation: 0, mono: 1, lut0: .05, lut1: .2, lut2: .52, lut3: .84, lut4: .96, shR: .03, shG: .012, shB: -.012, hiR: .012, hiG: 0, hiB: -.045,
            soft: .5, bloom: .5, grain: .5, grainScale: 2.4, grainSpeed: 16, vignette: .72, corner: .8, dust: 1, scratches: 1, flicker: 1, weave: 1, gate: .8 },
    },
    {
        id: 'night-800', name: 'Ночь 800', year: '1999', kind: 'cine', group: 'Кино', model: 'night', stamp: 'none', paper: 'film35', fps: 24, isPaid: false,
        note: 'Киноплёнка для города после заката. Фонари светятся красным ореолом.',
        skin: skin(black, '#E8E4DA', ['#1D2B3A', '#0F1822'], '#DCE8F2', '#FF5A3C'),
        sound: clean,
        filterConfig: { exposure: .14, warmth: -.28, tint: -.12, contrast: 1.08, saturation: 1.14, lut0: .03, lut1: .235, lut2: .53, lut3: .8, lut4: .98, shR: -.045, shG: .012, shB: .06, hiR: .05, hiG: .015, hiB: -.045, skin: .3,
            soft: .08, halation: 1, bloom: .38, grain: .3, grainScale: 1.7, grainColor: .3, vignette: .26, weave: .06 },
    },
    {
        id: 'warm-film', name: 'Мыльница', year: '1996', kind: 'film', group: 'Плёнка', model: 'compact', stamp: 'quartz', paper: 'none', fps: 24, isPaid: false,
        note: 'Семейный альбом девяностых: вспышка в лоб, тёплая кожа, оранжевая дата.',
        skin: skin(['#4A4B50', '#26272A'], '#ECE9E1', ['#37383D', '#1D1E21'], '#F0EDE6', '#FF8A2B'),
        sound: { lowpass: .6, highpass: .01, hiss: 0, motor: 0 },
        filterConfig: { exposure: .1, warmth: .24, tint: .06, contrast: 1.12, saturation: 1.12, lut0: .03, lut1: .225, lut2: .53, lut3: .815, lut4: .985, shR: -.005, shG: .018, shB: .012, hiR: .03, hiG: .018, hiB: -.035, skin: .35,
            soft: .14, sharpen: .18, halation: .2, bloom: .12, grain: .27, grainScale: 1.7, grainColor: .4, vignette: .2, flash: .55, aberration: .2 },
    },
    {
        id: 'disposable', name: 'Одноразовая', year: '1998', kind: 'film', group: 'Плёнка', model: 'disposable', stamp: 'none', paper: 'none', fps: 24, isPaid: false,
        note: 'Картонная коробка с пластиковой линзой. Засветки, жёсткая вспышка, тёмные углы.',
        skin: skin(['#F3C53A', '#D79A16'], '#1F3A2C', ['#1F6B4A', '#124330'], '#FFF3CF', '#F3C53A'),
        sound: { lowpass: .5, highpass: .01, hiss: 0, motor: 0 },
        filterConfig: { exposure: .12, warmth: .3, tint: -.14, contrast: 1.2, saturation: 1.26, lut0: .05, lut1: .2, lut2: .51, lut3: .83, lut4: .98, shR: -.03, shG: .03, shB: .02, hiR: .045, hiG: .02, hiB: -.07,
            soft: .3, halation: .25, bloom: .2, grain: .42, grainScale: 2, grainColor: .55, vignette: .42, corner: .3, leak: .6, flash: .85, aberration: .7, distort: .12, dust: .2 },
    },
    {
        id: 'album-72', name: 'Альбом', year: '1972', kind: 'film', group: 'Плёнка', model: 'rangefinder', stamp: 'none', paper: 'none', fps: 24, isPaid: false,
        note: 'Отпечаток, который полвека лежал у окна: выцветшая синева, медовые света.',
        skin: skin(silver, '#2A2724', ['#7A2F2A', '#4C1917'], '#F6E4D4', '#E9B872'),
        sound: { lowpass: .4, highpass: .02, hiss: .002, motor: 0 },
        filterConfig: { exposure: .06, warmth: .46, tint: .16, contrast: .92, saturation: .78, lut0: .13, lut1: .31, lut2: .55, lut3: .775, lut4: .93, shR: .06, shG: .012, shB: .012, hiR: .02, hiG: .005, hiB: -.09, skin: .5,
            soft: .26, bloom: .2, grain: .26, grainScale: 2, grainColor: .2, vignette: .16, dust: .35, leak: .12 },
    },
    {
        id: 'slide-64', name: 'Слайд 64', year: '1983', kind: 'film', group: 'Плёнка', model: 'slr', stamp: 'none', paper: 'slide', fps: 24, isPaid: false,
        note: 'Обратимая плёнка путешественников: глубокие тени, звонкий красный и синее небо.',
        skin: skin(black, '#E8E4DA', ['#2A2928', '#141313'], '#F0ECE2', '#E2413A'),
        sound: clean,
        filterConfig: { exposure: -.05, warmth: .1, contrast: 1.24, saturation: 1.4, lut0: .005, lut1: .195, lut2: .5, lut3: .82, lut4: .995, shR: -.012, shG: -.006, shB: .025, hiR: .022, hiG: .008, hiB: -.018, skin: .25,
            sharpen: .3, halation: .1, grain: .13, grainScale: 1.4, grainColor: .2, vignette: .24 },
    },
    {
        id: 'noir-400', name: 'Репортаж 400', year: '1961', kind: 'film', group: 'Плёнка', model: 'folding', stamp: 'none', paper: 'film35', fps: 24, isPaid: false,
        note: 'Чёрно-белая плёнка репортёров. Плотный чёрный и честное крупное зерно.',
        skin: skin(silver, '#1D1C1B', ['#242322', '#100F0F'], '#EFEDE8', '#EFEDE8'),
        sound: { lowpass: .45, highpass: .02, hiss: .003, motor: 0 },
        filterConfig: { exposure: .05, contrast: 1.28, saturation: 0, mono: 1, lut0: .015, lut1: .185, lut2: .51, lut3: .84, lut4: .985, shR: .004, shG: .002, shB: -.002, hiR: .004, hiG: 0, hiB: -.008,
            sharpen: .35, bloom: .14, grain: .52, grainScale: 1.8, vignette: .32, dust: .12 },
    },
    {
        id: 'toy-120', name: 'Игрушка 120', year: '1982', kind: 'film', group: 'Плёнка', model: 'toy', stamp: 'none', paper: 'none', fps: 24, isPaid: false,
        note: 'Пластиковая линза рисует как хочет: чёрные углы, радуга по краям, лишний цвет.',
        skin: skin(['#3E6FA3', '#274B73'], '#F3EFE4', ['#20262E', '#101419'], '#E6F0F8', '#6FC3E8'),
        sound: { lowpass: .5, highpass: .01, hiss: 0, motor: 0 },
        filterConfig: { exposure: .12, warmth: .1, tint: -.3, contrast: 1.3, saturation: 1.42, lut0: .03, lut1: .17, lut2: .52, lut3: .86, lut4: .97, shR: -.05, shG: .012, shB: .09, hiR: .06, hiG: .055, hiB: -.11,
            soft: .42, halation: .15, bloom: .3, grain: .34, grainScale: 2.1, grainColor: .4, vignette: .62, corner: .95, distort: .3, aberration: 1, leak: .34 },
    },
    {
        id: 'polaroid', name: 'Моментальная', year: '1978', kind: 'instant', group: 'Плёнка', model: 'instant', stamp: 'none', paper: 'instant', fps: 24, isPaid: false,
        note: 'Карточка выезжает из камеры и проявляется у тебя на глазах.',
        skin: skin(['#F1ECDF', '#CFC7B4'], '#2B2723', ['#2C2A28', '#171615'], '#F4EFE4', '#F05A47'),
        sound: { lowpass: .4, highpass: .02, hiss: 0, motor: 0 },
        filterConfig: { exposure: .12, warmth: .16, tint: -.12, contrast: .96, saturation: .88, lut0: .105, lut1: .285, lut2: .555, lut3: .8, lut4: .945, shR: -.012, shG: .035, shB: .06, hiR: .03, hiG: .022, hiB: -.05, skin: .4,
            soft: .4, bloom: .34, grain: .18, grainScale: 2.3, grainColor: .3, vignette: .3, flash: .3 },
    },
    {
        id: 'vhs-80', name: 'Кассета', year: '1988', kind: 'tape', group: 'Кассета и цифра', model: 'camcorder', stamp: 'tape', paper: 'none', fps: 30, isPaid: false,
        note: 'Видеокамера на плече: цвет ползёт вправо, низ кадра рвётся, по экрану идёт помеха.',
        skin: skin(['#34363B', '#191A1D'], '#DDE2E6', ['#292B2F', '#141517'], '#E4E9ED', '#E23B3B'),
        sound: { lowpass: .32, highpass: .03, hiss: .005, motor: 0 },
        filterConfig: { exposure: .05, warmth: -.05, tint: .05, contrast: 1.02, saturation: 1.18, lut0: .075, lut1: .27, lut2: .52, lut3: .79, lut4: .96, shR: .012, shG: -.004, shB: .035, hiR: 0, hiG: .008, hiB: .012,
            soft: .55, sharpen: .75, bloom: .16, grain: .26, grainScale: 2.4, grainSpeed: 30, grainColor: 1, vignette: .1, scanlines: .55, jitter: .6, chroma: 1, tracking: .8 },
    },
    {
        id: 'dv-01', name: 'Мини DV', year: '2001', kind: 'tape', group: 'Кассета и цифра', model: 'handycam', stamp: 'dv', paper: 'none', fps: 30, isPaid: false,
        note: 'Выпускной, море, первый клип. Холодная цифра с перерезкостью и пятнами света.',
        skin: skin(['#C6CBD1', '#8C949C'], '#1A1E22', ['#4C545C', '#2A3036'], '#EEF3F6', '#57C7E8'),
        sound: { lowpass: .62, highpass: .02, hiss: .0015, motor: 0 },
        filterConfig: { exposure: .1, warmth: -.12, tint: -.08, contrast: 1.12, saturation: .96, lut0: .03, lut1: .235, lut2: .53, lut3: .84, lut4: 1, shR: -.006, shG: .012, shB: .022, hiR: -.004, hiG: .006, hiB: .018,
            soft: .3, sharpen: 1.15, bloom: .3, grain: .15, grainScale: 1.9, grainSpeed: 30, grainColor: .9, scanlines: .16, chroma: .4, jitter: .04 },
    },
    {
        id: 'ccd-2000', name: 'Цифра 2004', year: '2004', kind: 'digital', group: 'Кассета и цифра', model: 'digicam', stamp: 'digicam', paper: 'none', fps: 30, isPaid: false,
        note: 'Компакт с ПЗС-матрицей: сочный цвет, стеклянные блики и вспышка на вечеринке.',
        skin: skin(['#E3E6EA', '#AEB4BC'], '#23272C', ['#B9355D', '#7F1D3C'], '#FFEAF1', '#FF6F9C'),
        sound: { lowpass: .7, highpass: .02, hiss: 0, motor: 0 },
        filterConfig: { exposure: .12, warmth: -.14, tint: .1, contrast: 1.2, saturation: 1.24, lut0: .012, lut1: .215, lut2: .53, lut3: .85, lut4: 1, shR: .01, shG: -.004, shB: .04, hiR: .004, hiG: .004, hiB: .022, skin: .12,
            soft: .08, sharpen: .85, bloom: .34, grain: .13, grainScale: 1.5, grainColor: 1, vignette: .1, flash: .5, aberration: .3 },
    },
];
export const defaultCameraId = 'film-8';
export const cameraById = (id: string): CameraProfile => cameras.find(c => c.id === id) ?? cameras.find(c => c.id === defaultCameraId)!;
