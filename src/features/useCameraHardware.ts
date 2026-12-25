import {useEffect,useMemo,useState} from 'react';
import {NativeModules,Platform} from 'react-native';
import {Camera,CameraDevice,getCameraDevice,PhysicalCameraDeviceType} from 'react-native-vision-camera';

// The native provider may finish before JS has subscribed to its first event.
// Read a snapshot as well as listening; retry only while initialization is empty.
/** All lenses of an iPhone work as one camera, so 0.5x and the telephoto are under one zoom. Settings by hand need a single lens. */
const together:PhysicalCameraDeviceType[]=['ultra-wide-angle-camera','wide-angle-camera','telephoto-camera'];
export function useCameraHardware(position:'front'|'back',single=false){
  const [devices,setDevices]=useState<CameraDevice[]>(()=>Camera.getAvailableCameraDevices());
  useEffect(()=>{
    let alive=true;let timer:ReturnType<typeof setTimeout>|undefined;
    const listener=Camera.addCameraDevicesChangedListener(list=>{if(alive)setDevices(current=>list.length||!current.length?list:current)});
    const refresh=async()=>{
      try{
        const list:CameraDevice[]=await NativeModules.CameraDevices.getCurrentDevices();
        if(!alive)return;
        setDevices(list);
        if(!list.length)timer=setTimeout(()=>{void refresh()},300);
      }catch{if(alive)timer=setTimeout(()=>{void refresh()},600)}
    };
    // Only the patched Android part has this call; an iPhone knows its cameras at once.
    if(Platform.OS!=='ios')void refresh();
    return()=>{alive=false;if(timer)clearTimeout(timer);listener.remove()};
  },[]);
  return useMemo(()=>getCameraDevice(devices,position,Platform.OS==='ios'&&position==='back'&&!single?{physicalDevices:together}:{}),[devices,position,single]);
}
