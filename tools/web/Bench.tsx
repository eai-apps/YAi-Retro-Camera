import React, { useEffect, useState } from 'react';
import { LoadSkiaWeb } from '@shopify/react-native-skia/lib/module/web';
export function CameraScreen() {
    const [Screen, set] = useState<React.ComponentType | null>(null);
    useEffect(() => { void LoadSkiaWeb({ locateFile: () => '/canvaskit.wasm' }).then(() => { const m = require('../../src/ui/CameraScreen'); set(() => m.CameraScreen); }); }, []);
    return Screen ? <Screen/> : null;
}
