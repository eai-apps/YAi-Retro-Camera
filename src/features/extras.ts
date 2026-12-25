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
    { id: 'street-15', label: 'Улица за 15 секунд', hint: 'Четыре быстрых кадра, пока ждёшь зелёный.', music: 'lofi', title: '', finale: '', shots: [
        { text: 'Ноги идут по тротуару', sec: 4, camera: 'beach-71' }, { text: 'Вывеска или витрина', sec: 3, camera: 'neon-84' }, { text: 'Люди проходят мимо', sec: 4, camera: 'film-8' }, { text: 'Небо между домами', sec: 4, camera: 'film-8' }] },
    { id: 'coffee', label: 'Чашка кофе', hint: 'Уютный ролик на завтрак.', music: 'dream', title: '', finale: '', shots: [
        { text: 'Пар над чашкой, крупно', sec: 4, camera: 'golden-77' }, { text: 'Рука берёт чашку', sec: 3, camera: 'golden-77' }, { text: 'Глоток и улыбка', sec: 4, camera: 'album-72' }, { text: 'Вид из окна', sec: 4, camera: 'golden-77' }] },
    { id: 'pet', label: 'Звезда с хвостом', hint: 'Питомец играет главную роль.', music: 'disco', title: 'Наш герой', finale: '', shots: [
        { text: 'Он спит или делает вид', sec: 4, camera: 'film-8' }, { text: 'Нос крупно', sec: 3, camera: 'film-8' }, { text: 'Он бежит к тебе', sec: 5, camera: 'film-8' }, { text: 'Получает награду', sec: 4, camera: 'album-72' }, { text: 'Прощальный взгляд', sec: 3, camera: 'film-8' }] },
    { id: 'food', label: 'Готовим дома', hint: 'Рецепт без единого слова.', music: 'road', title: 'Сегодня на ужин', finale: 'Приятного аппетита', shots: [
        { text: 'Продукты на столе', sec: 4, camera: 'techni-55' }, { text: 'Нож, доска, руки', sec: 5, camera: 'techni-55' }, { text: 'Сковорода шипит', sec: 5, camera: 'techni-55' }, { text: 'Секретная приправа', sec: 4, camera: 'techni-55' }, { text: 'Готовая тарелка', sec: 4, camera: 'techni-55' }, { text: 'Первая проба', sec: 5, camera: 'techni-55' }] },
    { id: 'sport', label: 'Тренировка', hint: 'Рывок, пот, победа. Снимай с пола.', music: 'neon', title: '', finale: '', shots: [
        { text: 'Шнурки затянуты', sec: 3, camera: 'block-35' }, { text: 'Первое движение', sec: 5, camera: 'block-35' }, { text: 'Лицо крупно, тяжело', sec: 4, camera: 'noir-47' }, { text: 'Последний повтор', sec: 6, camera: 'block-35' }, { text: 'Ты сел и выдохнул', sec: 5, camera: 'block-35' }] },
    { id: 'night', label: 'Ночной город', hint: 'Фонари, окна и мокрый асфальт.', music: 'neon', title: '', finale: 'До утра', shots: [
        { text: 'Огни издалека', sec: 5, camera: 'neon-84' }, { text: 'Отражение в луже или стекле', sec: 5, camera: 'neon-84' }, { text: 'Машины проезжают мимо', sec: 6, camera: 'night-800' }, { text: 'Кто-то под фонарём', sec: 5, camera: 'night-800' }, { text: 'Витрина крупно', sec: 4, camera: 'neon-84' }, { text: 'Ты уходишь в темноту', sec: 6, camera: 'neon-84' }] },
    { id: 'home-tour', label: 'Мой дом', hint: 'Запомни эти стены такими.', music: 'lofi', title: 'Здесь мы живём', finale: '', shots: [
        { text: 'Входная дверь открывается', sec: 5, camera: 'cam-94' }, { text: 'Проход по коридору', sec: 6, camera: 'cam-94' }, { text: 'Любимый угол', sec: 5, camera: 'cam-94' }, { text: 'Кухня и кто на ней', sec: 6, camera: 'cam-94' }, { text: 'Окно и то, что за ним', sec: 5, camera: 'cam-94' }, { text: 'Помаши в зеркало', sec: 5, camera: 'cam-94' }] },
    { id: 'street-60', label: 'Прогулка на минуту', hint: 'Настоящий маленький фильм об одной улице.', music: 'road', title: 'Одна улица', finale: 'Конец прогулки', shots: [
        { text: 'Дверь закрывается за тобой', sec: 4, camera: 'film-8' }, { text: 'Дорога под ногами', sec: 5, camera: 'film-8' }, { text: 'Самый старый дом', sec: 6, camera: 'reel-62' }, { text: 'Кто-то занят делом', sec: 6, camera: 'film-8' }, { text: 'Деталь: ручка, замок, трещина', sec: 5, camera: 'beach-71' }, { text: 'Транспорт проезжает мимо', sec: 6, camera: 'film-8' }, { text: 'Животное или птица', sec: 5, camera: 'beach-71' }, { text: 'Лавка, рынок или кафе', sec: 7, camera: 'beach-71' }, { text: 'Обернись назад', sec: 5, camera: 'film-8' }, { text: 'Твоя тень на земле', sec: 5, camera: 'reel-62' }, { text: 'Небо, камера медленно вверх', sec: 6, camera: 'film-8' }] },
    { id: 'trip-60', label: 'Путешествие на минуту', hint: 'Один день в дороге. Телефон можно убирать между кадрами.', music: 'road', title: 'В пути', finale: 'Мы ещё вернёмся', shots: [
        { text: 'Чемодан или рюкзак закрывается', sec: 4, camera: 'film-8' }, { text: 'Билет, карта или навигатор', sec: 4, camera: 'album-72' }, { text: 'Колёса, крыло или рельсы', sec: 6, camera: 'beach-71' }, { text: 'Вид из окна', sec: 7, camera: 'beach-71' }, { text: 'Лицо того, кто едет рядом', sec: 5, camera: 'album-72' }, { text: 'Первый шаг на новом месте', sec: 5, camera: 'film-8' }, { text: 'Главное место целиком', sec: 7, camera: 'golden-77' }, { text: 'Местная еда', sec: 5, camera: 'techni-55' }, { text: 'Мелочь, которую ты запомнишь', sec: 5, camera: 'album-72' }, { text: 'Все вместе машут', sec: 5, camera: 'film-8' }, { text: 'Последний свет дня', sec: 7, camera: 'golden-77' }] },
    { id: 'day-60', label: 'Один мой день', hint: 'От будильника до лампы у кровати.', music: 'lofi', title: 'Обычный день', finale: 'И завтра снова', shots: [
        { text: 'Будильник или утренний свет', sec: 5, camera: 'cam-94' }, { text: 'Зеркало, зубная щётка', sec: 5, camera: 'cam-94' }, { text: 'Завтрак', sec: 5, camera: 'cam-94' }, { text: 'Дорога', sec: 7, camera: 'cam-94' }, { text: 'Чем заняты руки', sec: 7, camera: 'cam-94' }, { text: 'Кто рассмешил тебя сегодня', sec: 7, camera: 'cam-94' }, { text: 'Обед', sec: 4, camera: 'cam-94' }, { text: 'Путь домой', sec: 7, camera: 'cam-94' }, { text: 'Вечер, лампа', sec: 6, camera: 'cam-94' }, { text: 'Свет гаснет', sec: 5, camera: 'cam-94' }] },
    { id: 'love-60', label: 'Двое, целая минута', hint: 'Прогулка, взгляды, руки. Попроси друга подержать телефон.', music: 'dream', title: 'Двое', finale: 'Продолжение следует', shots: [
        { text: 'Она ждёт', sec: 6, camera: 'golden-77' }, { text: 'Он подходит', sec: 6, camera: 'golden-77' }, { text: 'Встреча взглядов', sec: 5, camera: 'album-72' }, { text: 'Идёте рядом, камера сзади', sec: 8, camera: 'film-8' }, { text: 'Смех над чем-то глупым', sec: 6, camera: 'album-72' }, { text: 'Руки крупно', sec: 5, camera: 'golden-77' }, { text: 'Танец без музыки', sec: 8, camera: 'film-8' }, { text: 'Лоб ко лбу', sec: 6, camera: 'golden-77' }, { text: 'Уходите вдаль', sec: 9, camera: 'film-8' }] },
    { id: 'holiday-60', label: 'Праздник дома', hint: 'Новый год, юбилей, встреча друзей. Как кассета из шкафа.', music: 'disco', title: 'Наш праздник', finale: 'До новых встреч', shots: [
        { text: 'Накрытый стол', sec: 6, camera: 'cam-89' }, { text: 'Гости у двери', sec: 7, camera: 'cam-89' }, { text: 'Общий тост', sec: 7, camera: 'cam-89' }, { text: 'Самый маленький гость', sec: 6, camera: 'cam-89' }, { text: 'Самый старший гость', sec: 6, camera: 'cam-89' }, { text: 'Подарок открывают', sec: 7, camera: 'cam-89' }, { text: 'Все танцуют', sec: 9, camera: 'cam-89' }, { text: 'Кто моет посуду', sec: 4, camera: 'cam-89' }, { text: 'Общий кадр, все кричат', sec: 7, camera: 'cam-89' }] },
    { id: 'letter-60', label: 'Письмо в будущее', hint: 'Поговори с собой, каким ты станешь через десять лет.', music: 'dream', title: 'Мне через десять лет', finale: 'До встречи', shots: [
        { text: 'Назови сегодняшнее число', sec: 8, camera: 'worn-86' }, { text: 'Покажи, где ты живёшь', sec: 9, camera: 'worn-86' }, { text: 'Чему ты сейчас радуешься', sec: 10, camera: 'worn-86' }, { text: 'Чего ты боишься', sec: 10, camera: 'worn-86' }, { text: 'Кто сейчас рядом', sec: 8, camera: 'worn-86' }, { text: 'О чём не забудь', sec: 10, camera: 'worn-86' }, { text: 'Помаши себе', sec: 5, camera: 'worn-86' }] },
];
export const storySeconds = (s: Story) => s.shots.reduce((a, x) => a + x.sec, 0);
/** Short, half a minute, a minute. */
export const storyLength = (s: Story): 0 | 1 | 2 => { const t = storySeconds(s); return t <= 22 ? 0 : t < 45 ? 1 : 2; };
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
