import { SceneInfo } from '../../modules/retro-export';

/** Advice of the recognition model: what is in the frame and which cameras love it. Everything runs on the phone. */
export type SceneKind = 'food' | 'animal' | 'nature' | 'flower' | 'sea' | 'city' | 'car' | 'people' | 'night' | 'sunset' | 'other';
const cars = [405, 408, 437, 467, 469, 512, 548, 556, 566, 570, 610, 628, 655, 657, 662, 666, 671, 672, 676, 706, 718, 735, 752, 780, 818, 821, 830, 865, 868, 875];
const houses = [416, 425, 426, 443, 455, 468, 484, 498, 499, 539, 563, 583, 625, 664, 669, 683, 699, 705, 707, 763, 789, 822, 833, 840, 859, 861, 866, 874, 885, 901, 920, 921];
const people = [400, 401, 434, 446, 453, 458, 466, 475, 516, 569, 579, 586, 602, 609, 611, 615, 618, 630, 639, 644, 653, 656, 679, 776, 786, 794, 809, 825, 835, 837, 838, 842, 843, 870, 904, 907, 982, 983, 984];
const dishes = [441, 442, 470, 505, 506, 533, 551, 568, 573, 660, 810, 850, 908, 910, 924, 967, 968, 969, 970];
const sea = [461, 473, 485, 511, 526, 537, 555, 577, 626, 629, 694, 719, 781, 815, 872, 914, 915, 974, 976, 977, 978, 979];
export function sceneKind(s: SceneInfo): SceneKind {
    // The first class of this model is «background», so every number is one higher than in ImageNet.
    const score = (test: (n: number) => boolean) => s.classes.reduce((sum, c, i) => sum + (test(c) ? s.scores[i] : 0), 0);
    const all: [SceneKind, number][] = [
        ['animal', score(n => n >= 1 && n <= 398)], ['food', score(n => n >= 924 && n <= 970 || dishes.includes(n))], ['flower', score(n => n >= 985 && n <= 999)],
        ['sea', score(n => sea.includes(n))], ['nature', score(n => n >= 971 && n <= 981)], ['car', score(n => cars.includes(n))], ['city', score(n => houses.includes(n))], ['people', score(n => people.includes(n))],
    ];
    const [kind, sure] = all.reduce((a, b) => b[1] > a[1] ? b : a);
    if (sure > .28) return kind;
    if (s.light < .2) return 'night';
    if (s.warm > .2 && s.light < .62) return 'sunset';
    if (s.green > .34) return 'nature';
    if (s.blue > .4) return 'sea';
    return sure > .14 ? kind : 'other';
}
export const sceneAdvice: Record<SceneKind, { label: string; cameras: string[] }> = {
    food: { label: 'еду', cameras: ['f-food', 'techni-55', 'f-vivid', 'golden-77', 'polaroid', 'ccd-2000'] },
    animal: { label: 'животное', cameras: ['album-72', 'f-crisp', 'film-8', 'polaroid', 'f-warm', 'noir-400'] },
    nature: { label: 'природу', cameras: ['f-forest', 'slide-64', 'infra-69', 'beach-71', 'f-fresh', 'golden-77'] },
    flower: { label: 'цветы', cameras: ['f-pastel', 'f-rose', 'slide-64', 'polaroid', 'infra-69', 'techni-55'] },
    sea: { label: 'воду или небо', cameras: ['beach-71', 'f-cool', 'slide-64', 'smart-12', 'cyan-1890', 'f-fade'] },
    city: { label: 'город', cameras: ['f-teal', 'noir-400', 'cine-16', 'block-35', 'reel-62', 'f-bw-hard'] },
    car: { label: 'транспорт', cameras: ['block-35', 'slide-64', 'f-teal', 'cine-16', 'vhs-80', 'golden-77'] },
    people: { label: 'человека', cameras: ['portrait-pro', 'f-warm', 'warm-film', 'f-rose', 'noir-47', 'film-8'] },
    night: { label: 'темноту', cameras: ['night-800', 'neon-84', 'f-night', 'night-91', 'noir-47', 'phone-05'] },
    sunset: { label: 'тёплый свет', cameras: ['golden-77', 'f-gold', 'beach-71', 'film-8', 'f-warm', 'slide-64'] },
    other: { label: 'что-то необычное', cameras: ['film-8', 'f-teal', 'cam-94', 'warm-film', 'f-bw', 'polaroid'] },
};
