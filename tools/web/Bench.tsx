import React, { useEffect, useState } from 'react';
import { LoadSkiaWeb } from '@shopify/react-native-skia/lib/module/web';
export function CameraScreen() {
    const [Screen, set] = useState<React.ComponentType | null>(null);
    useEffect(() => { void LoadSkiaWeb({ locateFile: () => '/canvaskit.wasm' }).then(() => { const m = require('../../src/ui/CameraScreen'); set(() => m.CameraScreen); }); }, []);
    if (Screen) (globalThis as Record<string, unknown>).printer = async (uri: string, camera: string, paper: never, note: string, long = 900) => { const d = require('../../src/engine/develop'), { cameraById } = require('../../src/cameras'); return d.encodeJpeg(await d.printOn(paper, [await d.developFrame(uri, { camera: cameraById(camera), strength: 1, aspect: '3:4', stamp: null, longSide: long, seed: 7 })], note, long, [], Date.now()), 90); };
    return Screen ? <Screen/> : null;
}
