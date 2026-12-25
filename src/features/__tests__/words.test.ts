import { plural, setLanguage, systemLang, tr } from '../../i18n';
import words from '../../i18n/words.json';
const { collect } = require('../../../scripts/strings.cjs') as { collect: () => { texts: Map<string, string>; plurals: Map<string, string[]> } };
afterEach(() => setLanguage('ru'));
test('every text of the interface is translated into three languages', () => {
    const { texts, plurals } = collect(), known = words.texts as Record<string, string[]>;
    expect([...texts.keys()].filter(k => known[k]?.length !== 3)).toEqual([]);
    expect([...plurals.keys()].filter(k => !(words.plurals as Record<string, unknown>)[k])).toEqual([]);
    for (const [key, [de, en, uk]] of Object.entries(known)) {
        for (const t of [de, en, uk]) { expect(t.trim().length).toBeGreaterThan(0); expect(t.split('{}').length).toBe(key.split('{}').length); }
        expect(`${de} ${en}`).not.toMatch(/[А-Яа-яЁёІіЇїЄє]/); expect(uk).not.toMatch(/[ыэъё]/i);
    }
});
test('phrases with values, spaces and names inside are translated whole', () => {
    expect(tr('Монтаж · 3')).toBe('Монтаж · 3');
    setLanguage('de');
    expect(tr('Монтаж · 3')).toBe('Schnitt · 3'); expect(tr('Камера Супер 8')).toBe('Kamera Super 8'); expect(tr('Версия 1.4.0')).toBe('Version 1.4.0');
    expect(tr('Скачиваем 1.4.0, 42%')).toBe('Lade 1.4.0 herunter, 42%'); expect(tr('РЕЖИССЁР  ТЫ     ОПЕРАТОР  ТЫ     В ГЛАВНОЙ РОЛИ  ТЫ')).toMatch(/^REGIE DU/);
    expect(tr('Юбилей бабушки')).toBe('Юбилей бабушки'); expect(plural(1, 'клип', 'клипа', 'клипов')).toBe('1 Clip'); expect(plural(5, 'клип', 'клипа', 'клипов')).toBe('5 Clips');
    setLanguage('uk'); expect(plural(3, 'клип', 'клипа', 'клипов')).toBe('3 кліпи'); expect(plural(11, 'кадр', 'кадра', 'кадров')).toBe('11 кадрів');
    setLanguage('en'); expect(tr(`Фильм: ${plural(2, 'клип', 'клипа', 'клипов')}, 0:12`)).toBe('Film: 2 clips, 0:12');
});
test('the language of the phone is used when the app knows it', () => { expect(['ru-RU', 'de-AT', 'uk-UA', 'fr-FR', 'kk-KZ'].map(systemLang)).toEqual(['ru', 'de', 'uk', 'en', 'ru']); });
