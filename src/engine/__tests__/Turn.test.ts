import { heldQuarters, sensorPoint } from '../turn';
import { stageOf } from '../../ui/stage';

jest.mock('react-native', () => ({ Platform: { OS: 'ios' }, useWindowDimensions: () => ({ width: 1, height: 1 }), View: 'View' }));
const whole = { x: 0, y: 0, w: 1, h: 1 };
test('a finger on an upright iPhone finds the same place on the lying sensor', () => {
    expect(sensorPoint(.5, .5, whole, 0, false)).toEqual({ x: .5, y: .5 });
    // The top of the picture is the left edge of the sensor, its right side is the upper edge.
    expect(sensorPoint(1, 0, whole, 0, false)).toEqual({ x: 0, y: 0 });
    // A selfie is shown like in a mirror.
    expect(sensorPoint(0, 0, whole, 0, true)).toEqual({ x: 0, y: 0 });
});
test('the hidden edges of a narrow frame are taken into account', () => {
    const { x, y } = sensorPoint(0, .5, { x: .25, y: 0, w: .5, h: 1 }, 0, false);
    expect([x, y]).toEqual([.5, .75]);
});
test('a lying iPad with the home button on the right sees the sensor as it is', () => {
    const held = heldQuarters('landscape-right', false);
    expect(sensorPoint(.2, .3, whole, held, false)).toEqual({ x: .2, y: .3 });
    expect(heldQuarters('landscape-right', true)).toBe(1);
    expect(heldQuarters('portrait', false)).toBe(0);
});
test('controls move aside only on a lying tablet, never on Android', () => {
    expect(stageOf(1180, 820, 'ios').side).toBe(true);
    expect(stageOf(820, 1180, 'ios').side).toBe(false);
    expect(stageOf(500, 480, 'ios').side).toBe(false);
    expect(stageOf(1180, 820, 'android').side).toBe(false);
});
