import { Asset } from 'expo-asset';
import { RetroExport } from '../../modules/retro-export';

/** Tunes synthesized for this app by scripts/make-music.py; free to use anywhere. */
export const tunes: { id: string; name: string; file: number }[] = [
    { id: 'cinema', name: 'Немое кино', file: require('../../assets/music/cinema.m4a') },
    { id: 'chase', name: 'Погоня', file: require('../../assets/music/chase.m4a') },
    { id: 'road', name: 'Дорога', file: require('../../assets/music/road.m4a') },
    { id: 'lofi', name: 'Лоу-фай', file: require('../../assets/music/lofi.m4a') },
    { id: 'neon', name: 'Неон 80-х', file: require('../../assets/music/neon.m4a') },
    { id: 'disco', name: 'Диско', file: require('../../assets/music/disco.m4a') },
    { id: 'dream', name: 'Сон', file: require('../../assets/music/dream.m4a') },
    { id: 'summer', name: 'Лето', file: require('../../assets/music/summer.m4a') },
    { id: 'party', name: 'Праздник', file: require('../../assets/music/party.m4a') },
    { id: 'waltz', name: 'Вальс', file: require('../../assets/music/waltz.m4a') },
    { id: 'detective', name: 'Детектив', file: require('../../assets/music/detective.m4a') },
    { id: 'chip', name: 'Восемь бит', file: require('../../assets/music/chip.m4a') },
];
/** Quiet sounds of a place, played like a tune. */
export const ambience: typeof tunes = [
    { id: 'projector', name: 'Кинопроектор', file: require('../../assets/music/projector.m4a') },
    { id: 'vinyl', name: 'Треск пластинки', file: require('../../assets/music/vinyl.m4a') },
    { id: 'rain', name: 'Дождь', file: require('../../assets/music/rain.m4a') },
    { id: 'sea', name: 'Море', file: require('../../assets/music/sea.m4a') },
];
const every = [...tunes, ...ambience];
const copied: Record<string, string> = {};
/** Private file the film engine can read; '' means no music. */
export async function musicFile(music?: string): Promise<string> {
    if (!music) return '';
    const tune = every.find(t => t.id === music);
    if (!tune) return music;
    if (!copied[tune.id]) {
        const asset = Asset.fromModule(tune.file);
        if (!asset.localUri) await asset.downloadAsync();
        copied[tune.id] = (await RetroExport.importMedia(asset.localUri ?? asset.uri, 'audio')).uri;
    }
    return copied[tune.id];
}
