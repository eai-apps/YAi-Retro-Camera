import { cameras } from '../../cameras';
import { dayNumber, finishTask, isHidden, NEVER, readyTime, stories, taskOf } from '../extras';
jest.mock('expo-updates', () => ({}));
jest.mock('react-native', () => ({ Alert: {}, AppState: {}, Platform: { OS: 'android' } }));
jest.mock('../../../modules/retro-export', () => ({ RetroExport: {} }));
import { parseApk } from '../useAppUpdate';

test('hidden shots open at the promised time', () => {
    const evening = new Date(2026, 11, 24, 21, 30).getTime(), night = new Date(2026, 11, 25, 2, 0).getTime(), nine = new Date(2026, 11, 25, 9).getTime();
    expect(readyTime('off', evening)).toBeUndefined();
    expect(readyTime('hour', evening)).toBe(evening + 3600e3);
    expect(readyTime('morning', evening)).toBe(nine);
    expect(readyTime('morning', night)).toBe(nine);
    expect(isHidden({ readyAt: readyTime('roll', evening) }, evening + 1e12)).toBe(true);
    expect(isHidden({ readyAt: nine }, nine)).toBe(false);
    expect(NEVER).toBeGreaterThan(1e15);
});
test('a streak grows only day after day', () => {
    const d = dayNumber(new Date(2026, 11, 24).getTime());
    expect(finishTask({ day: d - 1, streak: 4 }, d)).toEqual({ day: d, streak: 5 });
    expect(finishTask({ day: d - 2, streak: 4 }, d)).toEqual({ day: d, streak: 1 });
    expect(finishTask({ day: d, streak: 5 }, d)).toEqual({ day: d, streak: 5 });
    expect(new Set(Array.from({ length: 31 }, (_, i) => taskOf(d + i))).size).toBe(31);
});
test('scripts use cameras that exist', () => { for (const s of stories) for (const x of s.shots) { expect(cameras.some(c => c.id === x.camera)).toBe(true); expect(x.sec).toBeGreaterThan(0); } });
test('only a newer, fully described APK is offered', () => {
    const good = { runtime: 'retro-10', version: '2.0', sha256: 'a'.repeat(64), size: 5, notes: ['x', 3] };
    expect(parseApk(good, 'retro-9')).toMatchObject({ version: '2.0', notes: ['x'] });
    expect(parseApk(good, 'retro-10')).toBeNull();
    expect(parseApk({ ...good, sha256: 'zz' }, 'retro-3')).toBeNull();
    expect(parseApk({ runtime: 'retro-10', version: '2.0' }, 'retro-3')).toBeNull();
    expect(parseApk('nonsense', 'retro-3')).toBeNull();
});
