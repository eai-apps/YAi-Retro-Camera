package expo.modules.retroexport

import android.os.Handler
import android.os.Looper
import android.util.AtomicFile
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.concurrent.Executors
import org.json.JSONObject

class RetroExportModule:Module(){
    private val io=Executors.newSingleThreadExecutor();private val main=Handler(Looper.getMainLooper())
    private val context get()=appContext.reactContext?:error("Приложение закрыто")
    private val files get()=MediaFiles(context)
    private var exporter:VideoExporter?=null
    private var keys:ShutterKeys?=null
    private val network=Executors.newSingleThreadExecutor()
    @Volatile private var updater:AppInstaller?=null
    @Synchronized private fun installer()=updater?:AppInstaller(context.applicationContext,MediaFiles(context.applicationContext)).also{updater=it}
    /** The helper lives inside VisionCamera (scripts/ManualControls.kt), so it is reached by name. */
    private fun manual(name:String,vararg values:Any?):Any? {val type=Class.forName("com.mrousavy.camera.core.ManualControls");val method=type.methods.first{it.name==name&&it.parameterTypes.size==values.size}
        return try{method.invoke(null,*values)}catch(e:java.lang.reflect.InvocationTargetException){throw (e.targetException as? Exception)?:e}}
    private fun duo()=(DuoCameraView.current?:error("Две камеры ещё не готовы")).engine()
    override fun definition()=ModuleDefinition {
        Name("RetroExport")
        Events("onShutter")
        AsyncFunction("listenShutter"){on:Boolean,promise:Promise->main.post{try{(keys?:ShutterKeys(context.applicationContext){sendEvent("onShutter",mapOf("key" to it))}.also{keys=it}).listen(on,appContext.currentActivity);promise.resolve(null)}catch(e:Exception){promise.reject("KEYS",e.message,e)}}}
        AsyncFunction("findPlace"){language:String,promise:Promise->network.execute{try{promise.resolve(PlaceFinder(context.applicationContext).find(language))}catch(e:Exception){promise.reject("PLACE",e.message,e)}}}
        Function("knowsDepth"){true}
        Function("exportRoad"){mapOf("road" to (exporter?.road?:""),"why" to (exporter?.why?.lineSequence()?.firstOrNull()?:""))}
        AsyncFunction("freeSpace"){promise:Promise->background(promise){android.os.StatFs(files.root.path).availableBytes.toDouble()}}
        AsyncFunction("commitRecording"){path:String,promise:Promise->background(promise){files.commit(path,"video")}}
        AsyncFunction("importMedia"){uri:String,type:String,promise:Promise->background(promise){files.commit(uri,type)}}
        AsyncFunction("inspectVideo"){uri:String,promise:Promise->background(promise){files.inspectAny(files.privateFile(uri))}}
        AsyncFunction("analyzeAudio"){uri:String,promise:Promise->background(promise){AudioTools.analyze(files.privateFile(uri))}}
        AsyncFunction("deleteSource"){uri:String,promise:Promise->background(promise){files.deleteSource(uri);null}}
        AsyncFunction("writeImage"){base64:String,kind:String,promise:Promise->background(promise){files.writeImage(base64,kind)}}
        AsyncFunction("clearOverlays"){promise:Promise->background(promise){files.clearOverlays();null}}
        AsyncFunction("shareApps"){promise:Promise->background(promise){files.apps()}}
        AsyncFunction("shareTo"){uris:List<String>,app:String,promise:Promise->main.post{try{files.share(uris,app);promise.resolve(null)}catch(e:Exception){promise.reject("SHARE",e.message,e)}}}
        AsyncFunction("sceneOf"){uri:String,promise:Promise->background(promise){SceneGuess(context.applicationContext,files).look(uri)}}
        AsyncFunction("joinPair"){options:Map<String,Any?>,promise:Promise->exporting(promise){it.pair(options,promise)}}
        AsyncFunction("duoStart"){sound:Boolean,promise:Promise->network.execute{try{duo().record(sound);promise.resolve(null)}catch(e:Exception){promise.reject("DUO",e.message,e)}}}
        AsyncFunction("duoStop"){promise:Promise->network.execute{try{promise.resolve(duo().stop())}catch(e:Exception){promise.reject("DUO",e.message,e)}}}
        AsyncFunction("duoPhoto"){promise:Promise->network.execute{try{promise.resolve(duo().photo())}catch(e:Exception){promise.reject("DUO",e.message,e)}}}
        View(DuoCameraView::class){Events("onReady","onProblem")
            Prop("layout"){view:DuoCameraView,value:String->view.layout=value};Prop("corner"){view:DuoCameraView,value:Int->view.corner=value};Prop("swapped"){view:DuoCameraView,value:Boolean->view.swapped=value}
            Prop("ratio"){view:DuoCameraView,value:Float->view.ratio=value};Prop("active"){view:DuoCameraView,value:Boolean->view.active=value}}
        AsyncFunction("share"){uris:List<String>,promise:Promise->main.post{try{files.share(uris);promise.resolve(null)}catch(e:Exception){promise.reject("SHARE",e.message,e)}}}
        AsyncFunction("saveDocument"){name:String,json:String,promise:Promise->background(promise){atomic(document(name),json);null}}
        AsyncFunction("loadDocument"){name:String,promise:Promise->background(promise){read(document(name))}}
        AsyncFunction("exportProgress"){promise:Promise->main.post{promise.resolve(exporter?.progress()?:-1)}}
        AsyncFunction("cancelExport"){promise:Promise->main.post{exporter?.cancel();promise.resolve(null)}}
        AsyncFunction("listMedia"){promise:Promise->background(promise){files.library()}}
        AsyncFunction("deleteMedia"){uri:String,promise:Promise->background(promise){files.deleteSaved(uri);null}}
        AsyncFunction("openVideo"){uri:String,promise:Promise->main.post{try{files.open(uri);promise.resolve(null)}catch(e:Exception){promise.reject("OPEN",e.message,e)}}}
        AsyncFunction("loadSettings"){context.getSharedPreferences("retro_settings",0).getString("settings",null)}
        AsyncFunction("saveSettings"){json:String,promise:Promise->background(promise){JSONObject(json);check(context.getSharedPreferences("retro_settings",0).edit().putString("settings",json).commit()){ "Не удалось сохранить настройки" };null}}
        AsyncFunction("saveCatalog"){json:String,promise:Promise->background(promise){
            val data=JSONObject(json);val id=data.getString("sessionId");require(id.matches(Regex("[A-Za-z0-9_-]{1,120}")))
            val chunks=data.getJSONArray("chunks");for(i in 0 until chunks.length())files.privateFile(chunks.getJSONObject(i).getString("uri"))
            atomic(File(files.root,"$id.json"),json);atomic(File(files.root,"current.json"),json);null
        }}
        AsyncFunction("loadCatalog"){promise:Promise->background(promise){read(File(files.root,"current.json"))}}
        AsyncFunction("renderPart"){options:Map<String,Any?>,promise:Promise->exporting(promise){it.render(options,promise)}}
        AsyncFunction("joinParts"){options:Map<String,Any?>,promise:Promise->exporting(promise){it.join(options,promise)}}
        AsyncFunction("trimParts"){limit:Double,promise:Promise->background(promise){files.trimParts(limit.toLong());null}}
        AsyncFunction("duplicateSource"){uri:String,kind:String,promise:Promise->background(promise){files.duplicate(uri,kind)}}
        AsyncFunction("extractMotion"){uri:String,promise:Promise->background(promise){MotionPhotos(files).extract(uri)}}
        AsyncFunction("writeMotionPhoto"){jpeg:String,video:String,promise:Promise->background(promise){MotionPhotos(files).write(jpeg,video)}}
        AsyncFunction("frames"){uri:String,times:List<Double>,promise:Promise->background(promise){MotionPhotos(files).frames(uri,times)}}
        AsyncFunction("eyesOf"){uri:String,promise:Promise->background(promise){EyeFinder.look(files.privateFile(uri))}}
        AsyncFunction("sendToAi"){uri:String,text:String,app:String,promise:Promise->main.post{try{promise.resolve(files.sendToAi(uri,text,app))}catch(e:Exception){promise.reject("SHARE",e.message,e)}}}
        AsyncFunction("personMask"){uri:String,promise:Promise->background(promise){PersonMask(context.applicationContext,files).create(uri)}}
        AsyncFunction("cameraLimits"){promise:Promise->main.post{try{promise.resolve(manual("limits"))}catch(e:Exception){promise.reject("CAMERA",e.message,e)}}}
        AsyncFunction("cameraManual"){values:Map<String,Any?>,promise:Promise->main.post{try{manual("apply",values);promise.resolve(null)}catch(e:Exception){promise.reject("CAMERA",e.message,e)}}}
        // Somebody else's player is heard now: our clicks must not make it quieter.
        Function("musicActive"){(context.getSystemService(android.content.Context.AUDIO_SERVICE) as android.media.AudioManager).isMusicActive}
        AsyncFunction("downloadUpdate"){url:String,sha:String,size:Double,promise:Promise->network.execute{try{promise.resolve(installer().download(url,sha,size.toLong()))}catch(e:Exception){promise.reject("UPDATE",e.message,e)}}}
        AsyncFunction("updateProgress"){promise:Promise->promise.resolve(updater?.progress?:-1)}
        AsyncFunction("stopUpdate"){promise:Promise->updater?.stop();promise.resolve(null)}
        AsyncFunction("installUpdate"){name:String,other:Boolean?,promise:Promise->if(other==true)network.execute{try{promise.resolve(installer().install(name,true))}catch(e:Exception){promise.reject("UPDATE",e.message,e)}}else main.post{try{promise.resolve(installer().install(name))}catch(e:Exception){promise.reject("UPDATE",e.message,e)}}}
        AsyncFunction("updateTrouble"){promise:Promise->promise.resolve(installer().trouble)}
        AsyncFunction("cleanUpdate"){promise:Promise->background(promise){installer().clean();null}}
        OnDestroy {main.post{keys?.close();keys=null};updater?.stop();network.shutdown();exporter?.close();io.shutdown()}
    }
    private fun exporting(promise:Promise,work:(VideoExporter)->Unit)=main.post{try{if(exporter==null)exporter=VideoExporter(context.applicationContext,MediaFiles(context.applicationContext));work(exporter!!)}catch(e:Exception){promise.reject("EXPORT",e.message,e)}}
    private fun background(promise:Promise,work:()->Any?){io.execute{try{promise.resolve(work())}catch(e:Exception){promise.reject("MEDIA",e.message,e)}}}
    private fun document(name:String):File {require(name.matches(Regex("[a-z]{1,24}"))){"Некорректное имя"};return File(files.root,"doc_$name.json")}
    private fun read(target:File):String? {val file=AtomicFile(target);return if(target.exists()||File(target.path+".bak").exists())String(file.readFully(),Charsets.UTF_8)else null}
    private fun atomic(file:File,json:String){val af=AtomicFile(file);val stream=af.startWrite();try{stream.write(json.toByteArray(Charsets.UTF_8));af.finishWrite(stream)}catch(e:Exception){af.failWrite(stream);throw e}}
}
