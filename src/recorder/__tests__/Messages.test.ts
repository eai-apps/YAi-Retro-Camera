import { cameraById } from '../../cameras';
import { SessionManager } from '../SessionManager';
test('a broken camera is explained in words, not as an object', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const manager = new SessionManager(cameraById('film-8'));
    manager.recordingFailed({ code: 'capture/recorder-error', message: 'The recorder failed' });
    expect(manager.getErrorMessage()).toBe('Камера телефона прервала запись');
    manager.recordingFailed(new Error('disk full'));
    expect(manager.getErrorMessage()).toBe('disk full');
    warn.mockRestore();
});
