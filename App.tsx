import React from 'react';
import { StatusBar, View } from 'react-native';
import { useFonts } from 'expo-font';
import Ionicons from '@expo/vector-icons/Ionicons';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { CameraScreen } from './src/ui/CameraScreen';
import { StageView } from './src/ui/stage';
import { fontFiles, interfaceFonts } from './src/ui/fonts';

export default function App() {
    const [fonts, failed] = useFonts({ ...fontFiles, ...interfaceFonts, ...Ionicons.font });
    return <GestureHandlerRootView style={{ flex: 1 }}><SafeAreaProvider>
        <StatusBar translucent backgroundColor="transparent" barStyle="light-content"/>
        {fonts || failed ? <StageView><CameraScreen/></StageView> : <View style={{ flex: 1, backgroundColor: '#0B0D12' }}/>}
    </SafeAreaProvider></GestureHandlerRootView>;
}
