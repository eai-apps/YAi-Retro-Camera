import React, { useEffect, useState } from 'react';
import { LoadSkiaWeb } from '@shopify/react-native-skia/lib/module/web';
export function CameraScreen() {
    const [Screen, set] = useState<React.ComponentType | null>(null);
    useEffect(() => { void LoadSkiaWeb({ locateFile: () => '/canvaskit.wasm' }).then(() => { (globalThis as Record<string, unknown>).edited = async (uri: string, plan: object, camera = 'clean', long = 420, seed = 5, adjust = {}) => {
        // Calculated without the video card: a browser soon runs out of video contexts for offscreen pictures.
        const { Skia } = require('@shopify/react-native-skia'), card = Skia.Surface.MakeOffscreen, d = require('../../src/engine/develop'), e = require('../../src/engine/edit'), { cameraById } = require('../../src/cameras');
        Skia.Surface.MakeOffscreen = Skia.Surface.Make.bind(Skia.Surface);
        try { return d.encodeJpeg(await d.developFrame(uri, { camera: cameraById(camera), strength: 1, aspect: '3:4', stamp: null, longSide: long, seed, adjust, edit: { ...e.noEdit(), ...plan } })); } finally { Skia.Surface.MakeOffscreen = card; }
    }; const m = require('../../src/ui/CameraScreen'); set(() => m.CameraScreen); }); }, []);
    if (Screen) (globalThis as Record<string, unknown>).printer = async (uri: string, camera: string, paper: never, note: string, long = 900) => { const d = require('../../src/engine/develop'), { cameraById } = require('../../src/cameras'); return d.encodeJpeg(await d.printOn(paper, [await d.developFrame(uri, { camera: cameraById(camera), strength: 1, aspect: '3:4', stamp: null, longSide: long, seed: 7 })], note, long, [], Date.now()), 90); };
    return Screen ? <Screen/> : null;
}
