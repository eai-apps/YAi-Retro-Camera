const { getDefaultConfig } = require('expo/metro-config');
const path = require('node:path');
const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('wasm');
// Desktop browser build is a design bench only: phone hardware is replaced by stand-ins.
const bench = { 'react-native-vision-camera': 'camera.tsx', 'expo-updates': 'updates.ts', 'expo-av': 'av.tsx', 'expo-haptics': 'haptics.ts' };
config.resolver.resolveRequest = (context, name, platform) => {
    if (platform === 'web') {
        if (bench[name]) return { type: 'sourceFile', filePath: path.join(__dirname, 'tools/web', bench[name]) };
        if (name.endsWith('modules/retro-export')) return { type: 'sourceFile', filePath: path.join(__dirname, 'tools/web/native.ts') };
        if (name === './src/ui/CameraScreen') return { type: 'sourceFile', filePath: path.join(__dirname, 'tools/web/Bench.tsx') };
    }
    return context.resolveRequest(context, name, platform);
};
module.exports = config;
