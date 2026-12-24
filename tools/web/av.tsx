import React from 'react';
import { View } from 'react-native';
export const Audio = { Sound: { createAsync: async () => ({ sound: { replayAsync: async () => undefined, unloadAsync: async () => undefined } }) } };
export const ResizeMode = { CONTAIN: 'contain' };
export const Video = (p: { style: object }) => <View style={p.style}/>;
