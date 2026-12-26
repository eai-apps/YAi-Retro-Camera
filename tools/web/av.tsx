import React from 'react';
import { View } from 'react-native';
export const Audio = { Sound: { createAsync: async () => ({ sound: { replayAsync: async () => undefined, unloadAsync: async () => undefined, pauseAsync: async () => { (window as any).tune = 'pause'; }, getStatusAsync: async () => ({ isLoaded: true, durationMillis: 30000 }), playFromPositionAsync: async (ms: number) => { (window as any).tune = ms; } } }) } };
export const ResizeMode = { CONTAIN: 'contain' };
export const Video = (p: { style: object }) => <View style={p.style}/>;
