/** Small daily reasons to pick the camera up, and ready scripts for short films. No network, nothing is sent anywhere. */
const TASKS = ['Сними чью-то тень', 'Найди что-нибудь красное', 'Сними отражение', 'Руки за делом', 'Самое старое, что есть дома', 'Окно с необычной стороны', 'Кто-то смеётся', 'Дорога, по которой ты ходишь каждый день', 'Небо прямо сейчас',
    'Еда, как на открытке', 'Две одинаковые вещи', 'Портрет без лица', 'Лестница', 'Свет лампы вечером', 'Животное крупно', 'Друг, который не позирует', 'Что лежит в кармане', 'Дверь', 'Сними с пола', 'Сними сверху вниз', 'Старый дом', 'Обувь',
    'Чашка и пар', 'Что-то круглое', 'Пустая улица', 'Деревья на фоне неба', 'Вывеска или надпись', 'Своё отражение', 'Вещь из детства', 'Последний луч солнца', 'Движение: пусть кадр смажется'];
export const dayNumber = (at: number) => { const d = new Date(at); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); };
export const taskOf = (day: number) => TASKS[((day * 7) % TASKS.length + TASKS.length) % TASKS.length];
export interface Daily { day: number; streak: number }
export const finishTask = (old: Daily, day: number): Daily => old.day === day ? old : { day, streak: old.day === day - 1 ? old.streak + 1 : 1 };

export interface Story { id: string; label: string; hint: string; music: string; title: string; finale: string; shots: { text: string; sec: number; camera: string }[] }
export const stories: Story[] = [
    { id: 'trailer', label: 'Трейлер', hint: 'Пять кадров, и твой день выглядит как кино.', music: 'neon', title: 'Скоро на экранах', finale: 'Продолжение следует', shots: [
        { text: 'Общий план: где всё происходит', sec: 4, camera: 'cine-16' }, { text: 'Ноги идут к камере', sec: 3, camera: 'night-800' }, { text: 'Глаза крупно', sec: 2, camera: 'night-800' }, { text: 'Рука берёт предмет', sec: 2, camera: 'cine-16' }, { text: 'Герой уходит вдаль', sec: 4, camera: 'golden-77' }] },
    { id: 'silent', label: 'Немая комедия', hint: 'Играй жестами, звук не нужен.', music: 'cinema', title: 'Удивительный случай', finale: 'Конец', shots: [
        { text: 'Герой входит и кланяется', sec: 4, camera: 'silent-20' }, { text: 'Он что-то ищет', sec: 4, camera: 'silent-20' }, { text: 'Удивление крупно', sec: 2, camera: 'silent-20' }, { text: 'Погоня', sec: 5, camera: 'silent-20' }, { text: 'Общий поклон', sec: 3, camera: 'silent-20' }] },
    { id: 'trip', label: 'Поездка', hint: 'Собирай кадры весь день, приложение подождёт.', music: 'road', title: 'Наша поездка', finale: 'Домой', shots: [
        { text: 'Сборы: сумка или билет', sec: 3, camera: 'film-8' }, { text: 'Вид из окна в пути', sec: 4, camera: 'film-8' }, { text: 'Первый взгляд на место', sec: 4, camera: 'golden-77' }, { text: 'Кто рядом с тобой', sec: 3, camera: 'album-72' }, { text: 'Что ели', sec: 2, camera: 'album-72' }, { text: 'Закат или огни', sec: 4, camera: 'golden-77' }] },
    { id: 'tape', label: 'Домашнее видео', hint: 'Кассета из 1988 года, которую нашли на антресоли.', music: '', title: '', finale: '', shots: [
        { text: 'Проведи камерой по комнате', sec: 5, camera: 'vhs-80' }, { text: 'Кто-нибудь машет в камеру', sec: 4, camera: 'vhs-80' }, { text: 'Резко приблизь лицо', sec: 3, camera: 'vhs-80' }, { text: 'Все вместе', sec: 5, camera: 'vhs-80' }] },
    { id: 'date', label: 'История двоих', hint: 'Подарок на годовщину за пять минут.', music: 'dream', title: 'Мы', finale: 'И это только начало', shots: [
        { text: 'Руки рядом', sec: 3, camera: 'golden-77' }, { text: 'Она или он улыбается', sec: 3, camera: 'album-72' }, { text: 'Вы идёте, камера сзади', sec: 4, camera: 'film-8' }, { text: 'Смех', sec: 3, camera: 'album-72' }, { text: 'Объятие', sec: 4, camera: 'golden-77' }] },
    { id: 'birthday', label: 'День рождения', hint: 'Снимок праздника, который захочется пересмотреть.', music: 'disco', title: 'С днём рождения!', finale: 'До следующего года', shots: [
        { text: 'Стол или торт', sec: 3, camera: 'disposable' }, { text: 'Гости говорят «Поздравляем!»', sec: 4, camera: 'vhs-80' }, { text: 'Именинник задувает свечи', sec: 4, camera: 'film-8' }, { text: 'Танцы', sec: 5, camera: 'disposable' }, { text: 'Все в камеру', sec: 3, camera: 'vhs-80' }] },
];
/** When a hidden shot may be seen. A roll waits for its last frame. */
export type Darkroom = 'off' | 'hour' | 'morning' | 'roll';
export const ROLL = 24;
export const NEVER = 8.64e15;
export function readyTime(mode: Darkroom, at: number): number | undefined {
    if (mode === 'off') return undefined;
    if (mode === 'hour') return at + 3600e3;
    if (mode === 'roll') return NEVER;
    const d = new Date(at);
    if (d.getHours() >= 9) d.setDate(d.getDate() + 1);
    d.setHours(9, 0, 0, 0);
    return d.getTime();
}
export const isHidden = (shot: { readyAt?: number }, now: number) => (shot.readyAt ?? 0) > now;
