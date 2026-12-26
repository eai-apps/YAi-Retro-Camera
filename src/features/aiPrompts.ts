import data from '../data/prompts.json';
import { language } from '../i18n';

export interface AiPrompt { id: string; g: string; app: number; t: string[]; ru: string; en: string }
const order = ['ru', 'de', 'en', 'uk'];
/** The site shows all of them, the app the ones that suit a photo just taken. */
export const aiPrompts = (data.items as AiPrompt[]).filter(p => p.app === 1);
export const aiGroups = (data.groups as { id: string; t: string[] }[]).filter(g => aiPrompts.some(p => p.g === g.id));
export const promptTitle = (x: { t: string[] }) => x.t[Math.max(0, order.indexOf(language()))];
/** Services understand Russian and English best among the languages we write in. */
export const promptText = (p: AiPrompt) => language() === 'ru' ? p.ru : p.en;
