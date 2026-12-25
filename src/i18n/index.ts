import { useSyncExternalStore } from 'react';
import words from './words.json';

/** Russian is the source language of the app: every other language is looked up by the Russian text. */
export type Lang = 'ru' | 'de' | 'en' | 'uk';
export const langs: { id: Lang; label: string; locale: string }[] = [{ id: 'ru', label: 'Русский', locale: 'ru-RU' }, { id: 'de', label: 'Deutsch', locale: 'de-DE' }, { id: 'en', label: 'English', locale: 'en-GB' }, { id: 'uk', label: 'Українська', locale: 'uk-UA' }];
const order: Lang[] = ['de', 'en', 'uk'];
/** Russian text -> [German, English, Ukrainian]. "{}" stands for a number, a name or another phrase. */
const texts = (words as unknown as { texts: Record<string, string[]>; plurals: Record<string, string[][]> }).texts;
const plurals = (words as unknown as { plurals: Record<string, string[][]> }).plurals;
export const systemLang = (tag = (() => { try { return Intl.DateTimeFormat().resolvedOptions().locale; } catch { return 'ru'; } })()): Lang => {
    const own = tag.slice(0, 2).toLowerCase();
    return own === 'de' || own === 'en' || own === 'uk' || own === 'ru' ? own : ['be', 'kk', 'ky', 'uz', 'tg', 'hy', 'az', 'ka'].includes(own) ? 'ru' : 'en';
};
let lang: Lang = 'ru';
let known = new Map<string, string>();
const listeners = new Set<() => void>();
export const language = () => lang;
export const locale = () => langs.find(l => l.id === lang)!.locale;
export function setLanguage(next: Lang) { if (next === lang) return; lang = next; known = new Map(); listeners.forEach(f => f()); }
/** Redraws the caller when the language changes. */
export const useLanguage = () => useSyncExternalStore(f => { listeners.add(f); return () => { listeners.delete(f); }; }, language, language);

const patterns = Object.keys(texts).filter(k => k.includes('{}')).sort((a, b) => b.replace(/\{\}/g, '').length - a.replace(/\{\}/g, '').length)
    .map(k => ({ key: k, test: new RegExp(`^${k.split('{}').map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('([\\s\\S]+?)')}$`) }));
/** Text in the language of the person. Unknown text stays as it is. */
export function tr(text: string): string {
    if (lang === 'ru' || !/[А-Яа-яЁё]/.test(text)) return text;
    const ready = known.get(text);
    if (ready !== undefined) return ready;
    const at = order.indexOf(lang), core = text.trim().replace(/\s+/g, ' '), exact = texts[core]?.[at];
    const [, before, after] = /^(\s*)[\s\S]*?(\s*)$/.exec(text)!, whole = (words: string) => before + words + after;
    let made = exact === undefined ? undefined : whole(exact);
    if (made === undefined) for (const p of patterns) {
        const found = p.test.exec(core);
        if (!found) continue;
        let i = 0;
        const parts = found.slice(1).map(tr);
        made = whole(texts[p.key][at].replace(/\{(\d?)\}/g, (_, n: string) => parts[n ? Number(n) - 1 : i++] ?? ''));
        break;
    }
    made ??= text;
    if (known.size > 1500) known.clear();
    known.set(text, made);
    return made;
}
/** 1 клип, 2 клипа, 5 клипов in any language. */
export function plural(n: number, one: string, few: string, many: string): string {
    const a = Math.abs(n) % 100, b = a % 10, slavic = a > 10 && a < 20 ? 2 : b === 1 ? 0 : b > 1 && b < 5 ? 1 : 2;
    if (lang === 'ru') return `${n} ${[one, few, many][slavic]}`;
    const forms = plurals[one]?.[order.indexOf(lang)] ?? [one, many];
    return `${n} ${lang === 'uk' ? forms[slavic] ?? forms[forms.length - 1] : forms[Math.abs(n) === 1 ? 0 : 1]}`;
}
