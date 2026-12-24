jest.mock('../../../modules/retro-export', () => ({ RetroExport: {} }));
import { defaultSettings, parseSettings } from '../settings';
import { orphanFiles, parseLab, Shot } from '../lab';

test('first launch uses Full HD and the live microphone', () => { expect(parseSettings(null)).toEqual(defaultSettings); });
test('damaged settings never reach native code', () => {
    expect(parseSettings({ strength: NaN, exposure: 9, quality: 'bad', audioMode: 'bad', timer: 7, cameraId: 'gone', photoDraft: ['https://foreign', 'file:///ours'] }))
        .toMatchObject({ strength: 1, exposure: .6, quality: '1080', audioMode: 'auto', timer: 0, cameraId: 'film-8', photoDraft: ['file:///ours'] });
});
test('settings of version 0.2 are understood', () => {
    expect(parseSettings({ cameraId: 'vhs-80', quality: '4k', aspect: '1:1', dateText: 'Море', theme: 'retro' })).toMatchObject({ cameraId: 'vhs-80', quality: '4k', videoAspect: '1:1', stampText: 'Море' });
});
const shot = (id: string, negativeUri: string, printUri: string): Shot => ({ id, negativeUri, printUri, cameraId: 'film-8', strength: 1, exposure: 0, aspect: '3:4', paper: 'none', caption: '', stamp: null, seed: 1, createdAt: 1, saved: false });
test('a negative shared with another print survives deletion', () => {
    const a = shot('a', 'file:///n1', 'file:///p1'), b = shot('b', 'file:///n1', 'file:///p2');
    expect(orphanFiles(a, [b])).toEqual(['file:///p1']);
    expect(orphanFiles(a, [])).toEqual(['file:///n1', 'file:///p1']);
});
test('unreadable laboratory records are skipped', () => {
    expect(parseLab({ items: [shot('a', 'file:///n', 'file:///p'), null, { id: 'x' }] })).toHaveLength(1);
    expect(parseLab('nonsense')).toEqual([]);
});
