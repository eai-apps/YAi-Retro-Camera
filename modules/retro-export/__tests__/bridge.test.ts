jest.mock('expo-modules-core', () => ({ requireNativeModule: jest.fn() }));
import { requireNativeModule } from 'expo-modules-core';
import { JoinRequest, RetroExport } from '../index';
const getNative = requireNativeModule as jest.Mock;
const request: JoinRequest = { parts: ['file:///part.mp4'], volume: 1, musicUri: '', musicVolume: 1, voiceUri: '', voiceVolume: 1, private: false };
test('missing native exporter rejects rather than claiming the first source is a saved movie', async () => {
    getNative.mockImplementation(() => { throw new Error('missing'); });
    await expect(RetroExport.joinParts(request)).rejects.toThrow('не подключён');
});
test.each([['file:///source.mp4', false], ['content://media/external/video/media/7', true], ['file:///x/retro_sessions/films/YAi_Retro_1.mp4', true]])('output %s accepted: %s', async (outputUri, ok) => {
    getNative.mockReturnValue({ joinParts: jest.fn().mockResolvedValue({ success: true, outputUri, durationMs: 1000 }) });
    const job = RetroExport.joinParts(request);
    await (ok ? expect(job).resolves.toMatchObject({ outputUri }) : expect(job).rejects.toThrow('не вернула'));
});
