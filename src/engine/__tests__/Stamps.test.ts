jest.mock('../../../modules/retro-export', () => ({ RetroExport: {} }));
import { cameraById } from '../../cameras';
import { stampChoice, soundMode, placeOf, coordsText } from '../../features/stamp';
import { defaultSettings, parseSettings } from '../../features/settings';
import { counterText, daySeconds, slotDigit, stampLines, unitSlot } from '../stampText';

const at = new Date(2026, 11, 24, 21, 59, 58, 500).getTime(), auto = { mode: 'auto' as const, year: 'camera' as const, text: '' };
test('the camcorder writes the city and its own screen', () => {
    const camera = cameraById('cam-94'), lines = stampLines(camera.stamp, camera.year, stampChoice({ ...defaultSettings, stampYear: 'camera' }, camera, 'Берлин', '52.52N 13.40E'), at, true);
    expect(lines).toMatchObject({ style: 'tape', main: 'PM 9:59', second: 'DEC.24 1994', top: 'REC', place: 'Берлин', coords: '52.52N 13.40E', screen: true, at });
});
test('a city is printed even on a camera without a date, but never on a clean frame', () => {
    expect(stampLines('none', '1974', { ...auto, place: 'Рим' }, at)).toMatchObject({ style: 'place', main: 'Рим', second: '24.12.1974' });
    expect(stampLines('tape', '1994', { ...auto, mode: 'off', place: 'Рим', screen: true }, at)).toBeNull();
    expect(stampLines('none', '1974', auto, at)).toBeNull();
});
test('the real year is the default, and a holiday can be written at the top of any camera', () => {
    const camera = cameraById('film-8');
    expect(stampLines(camera.stamp, camera.year, stampChoice({ ...defaultSettings, eventText: ' Юбилей ' }, camera), at)).toMatchObject({ style: 'place', main: '', event: 'Юбилей', second: '24.12.2026' });
    expect(stampLines(camera.stamp, camera.year, stampChoice({ ...defaultSettings, stampMode: 'on', tapeScreen: 'on' }, camera, 'Кёльн'), at, true)).toMatchObject({ style: 'tape', second: 'DEC.24 2026', top: 'REC', place: 'Кёльн', screen: true });
    expect(parseSettings({ stampYear: 'camera' }).stampYear).toBe('now'); expect(parseSettings({ stampYear: 'camera', take: 'clips' })).toMatchObject({ stampYear: 'camera', take: 'clips' });
});
test('digits of the clock and the counter run like on a real tape', () => {
    const read = (pattern: string, base: number, t: number) => [...pattern].map(p => { const u = unitSlot(p); return u ? slotDigit({ base, div: u[0], mod: u[1], sub: u[2] }, t) : p; }).join('');
    expect(read('Mm:Ss', daySeconds(at), 0)).toBe('59:58'); expect(read('h:Mm:Ss', 0, 75.2)).toBe('0:01:15'); expect(read('h:Mm:Ss', 3599, 1)).toBe('1:00:00');
    expect(counterText(75200)).toBe('0:01:15');
});
test('old tape hisses by itself, the ordinary camera never does', () => {
    expect(soundMode('auto', cameraById('worn-86'))).toBe('vintage'); expect(soundMode('auto', cameraById('clean'))).toBe('live'); expect(soundMode('mute', cameraById('worn-86'))).toBe('mute');
});
test('place settings survive any rubbish on disk', () => {
    expect(parseSettings({ place: 'x', booth: 4, clipLimit: -3, tapeScreen: 9 })).toMatchObject({ place: { mode: 'off' }, booth: { sheet: 'booth', faces: 'same' }, clipLimit: 0, tapeScreen: 'auto' });
    expect(placeOf({ mode: 'gps', text: '', found: '', coords: '1.00N 2.00E', showCoords: false, at: 0 })).toEqual({ place: '1.00N 2.00E' }); expect(placeOf({ ...defaultSettings.place, found: 'Рим' })).toEqual({});
    expect(coordsText(-33.861, 151.2)).toBe('33.86S 151.20E');
});
