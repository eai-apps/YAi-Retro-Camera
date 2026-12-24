import {SessionManager,StorageAdapter,CameraDriver,NativeExporterAdapter} from '../SessionManager';
import {cameraById} from '../../cameras';
const warmFilmCamera=cameraById('warm-film');
function setup(){const storage:jest.Mocked<StorageAdapter>={saveSession:jest.fn().mockResolvedValue(undefined),loadSession:jest.fn().mockResolvedValue(null),verifyFile:jest.fn().mockResolvedValue({exists:true,sizeBytes:1000}),deleteFile:jest.fn().mockResolvedValue(undefined)};
 const camera:jest.Mocked<CameraDriver>={startRecording:jest.fn().mockResolvedValue(undefined),stopRecording:jest.fn()};
 const exporter:jest.Mocked<NativeExporterAdapter>={exportChunks:jest.fn().mockResolvedValue({success:true,outputUri:'content://media/video/1',durationMs:3000})};
 const manager=new SessionManager(warmFilmCamera,{storage,cameraDriver:camera,nativeExporter:exporter});
 const add=(name:string)=>manager.importChunk({uri:`file:///private/${name}.mp4`,durationMs:1000,sizeBytes:1000});return{manager,storage,camera,exporter,add}}
test('deleting a clip changes both the persisted playlist and the export input',async()=>{const {manager,storage,exporter,add}=setup();await add('a');await add('b');await add('c');const id=manager.getChunks()[1].id;
 expect(await manager.editChunks('delete',id)).toBe(true);await manager.exportAndStitch();expect(storage.deleteFile).toHaveBeenCalledWith('file:///private/b.mp4');expect(exporter.exportChunks.mock.calls[0][0].inputUris).toEqual(['file:///private/a.mp4','file:///private/c.mp4']);expect(storage.saveSession.mock.calls[storage.saveSession.mock.calls.length-1][0].chunks).toHaveLength(2)});
test('move clips preserves the actual order supplied to the native compositor',async()=>{const {manager,exporter,add}=setup();await add('a');await add('b');await manager.editChunks('move',manager.getChunks()[1].id,-1);await manager.exportAndStitch();expect(exporter.exportChunks.mock.calls[0][0].inputUris).toEqual(['file:///private/b.mp4','file:///private/a.mp4'])});
test('clearing a previous take never appends its clips to the next recording',async()=>{const {manager,camera,exporter,add,storage}=setup();await add('old1');await add('old2');expect(await manager.editChunks('clear')).toBe(true);camera.stopRecording.mockResolvedValue({uri:'file:///private/new.mp4',durationMs:1000,sizeBytes:1000});await manager.startRecording();await manager.stopRecording();await manager.exportAndStitch();expect(exporter.exportChunks.mock.calls[0][0].inputUris).toEqual(['file:///private/new.mp4']);expect(storage.deleteFile).toHaveBeenCalledTimes(2)});
test('failed catalog write does not delete source files or lose the existing playlist',async()=>{const {manager,storage,add}=setup();await add('a');storage.saveSession.mockRejectedValueOnce(new Error('disk full'));expect(await manager.editChunks('clear')).toBe(false);expect(manager.getChunks()).toHaveLength(1);expect(storage.deleteFile).not.toHaveBeenCalled()});
test('editing is disabled during active capture',async()=>{const {manager,storage,add}=setup();await add('a');await manager.startRecording();expect(await manager.editChunks('clear')).toBe(false);expect(storage.deleteFile).not.toHaveBeenCalled()});

test('each clip remembers its camera and can be moved to another film without touching the source',async()=>{const {manager,exporter,add,storage}=setup();
 manager.configure(cameraById('vhs-80'),{strength:.8,exposure:.1});await add('a');manager.configure(cameraById('film-8'),{strength:1,exposure:0});await add('b');
 expect(manager.getChunks().map(c=>c.cameraId)).toEqual(['vhs-80','film-8']);
 expect(await manager.restyleChunk(manager.getChunks()[1].id,{cameraId:'noir-400'})).toBe(true);await manager.exportAndStitch();
 expect(exporter.exportChunks.mock.calls[0][0].chunks.map(c=>[c.cameraId,c.strength])).toEqual([['vhs-80',.8],['noir-400',1]]);expect(storage.deleteFile).not.toHaveBeenCalled()});

test('photos, trimming and the film plan survive a restart of the app',async()=>{const {manager,storage,add}=setup();await add('a');
 expect(await manager.addItems([{kind:'image',uri:'file:///private/p.jpg',durationMs:2000,fileSizeBytes:9,createdAt:1,cameraId:'film-8'}])).toBe(true);
 expect(await manager.restyleChunk(manager.getChunks()[0].id,{trimStartMs:400,speed:2,enter:'burn'})).toBe(true);expect(await manager.setPlan({music:'road',title:'Лето'})).toBe(true);
 const saved=JSON.parse(JSON.stringify(storage.saveSession.mock.calls[storage.saveSession.mock.calls.length-1][0]));storage.loadCurrentSession=jest.fn().mockResolvedValue(saved);
 const later=new SessionManager(warmFilmCamera,{storage});expect(await later.initialize()).toBe(true);expect(later.getChunks()).toEqual(manager.getChunks());expect(later.getPlan()).toEqual({music:'road',title:'Лето'});expect(later.getTotalDurationMs()).toBe(300+2000);
 expect(storage.verifyFile).toHaveBeenCalledWith('file:///private/p.jpg','image')});
