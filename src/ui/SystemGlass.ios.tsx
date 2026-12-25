import React from 'react';
import { Platform, StyleSheet, ViewProps } from 'react-native';
import { requireNativeViewManager } from 'expo-modules-core';

/** Liquid Glass came with iOS 26. Older systems get the drawn glass of kit.tsx. */
export const hasSystemGlass = parseInt(String(Platform.Version), 10) >= 26;
const Native = hasSystemGlass ? requireNativeViewManager<ViewProps & { radius: number; dark: boolean }>('RetroExport') : null;
export function SystemGlass({ radius, dark = false }: { radius: number; dark?: boolean }) {
    return Native ? <Native pointerEvents="none" style={StyleSheet.absoluteFill} radius={radius} dark={dark}/> : null;
}
