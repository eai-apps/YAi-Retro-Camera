import React, { createContext, useContext, useMemo, useState } from 'react';
import { Platform, useWindowDimensions, View } from 'react-native';

export interface Stage { width: number; height: number; /** Lying tablet: picture on the left, controls in a column on the right. */ side: boolean }
/** Width of the column with controls on a lying tablet. */
export const SIDE = 400;
/** Android stays upright on phones and keeps its own layout. */
export const stageOf = (width: number, height: number, system: string): Stage => ({ width, height, side: system !== 'android' && width > height && width >= 720 });
const Context = createContext<Stage | null>(null);
/** On iPad the app lives in a window of any size, so the real size of the app is measured, not the screen. */
export function StageView({ children }: { children: React.ReactNode }) {
    const [size, setSize] = useState<{ width: number; height: number } | null>(null);
    const stage = useMemo(() => size && stageOf(size.width, size.height, Platform.OS), [size]);
    if (Platform.OS === 'android') return <>{children}</>;
    return <Context.Provider value={stage}><View style={{ flex: 1 }} onLayout={({ nativeEvent: { layout: { width, height } } }) => { if (width > 0 && height > 0) setSize(old => old && old.width === width && old.height === height ? old : { width, height }); }}>{children}</View></Context.Provider>;
}
export function useStage(): Stage {
    const window = useWindowDimensions(), measured = useContext(Context);
    return measured ?? stageOf(window.width, window.height, Platform.OS);
}
