package expo.modules.retroexport

import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.util.UnstableApi
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import expo.modules.kotlin.Promise
import org.junit.*
import org.junit.Assert.*
import org.junit.runner.RunWith
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

@RunWith(AndroidJUnit4::class)
@androidx.annotation.OptIn(UnstableApi::class)
class MediaPipelineTest {
    private val instrumentation=InstrumentationRegistry.getInstrumentation()
    private val context=instrumentation.targetContext
    private val files=MediaFiles(context)
    private val created=mutableListOf<Uri>()
    @After fun cleanup(){created.forEach{context.contentResolver.delete(it,null,null)}}
    private fun photo():String {val file=File(File(files.root,"photos").apply{mkdirs()},"native-test.jpg");val bitmap=Bitmap.createBitmap(240,180,Bitmap.Config.ARGB_8888)
        val pixels=IntArray(240*180){i->Color.rgb(70+i%240/2,100,120)};bitmap.setPixels(pixels,0,240,0,0,240,180);file.outputStream().use{bitmap.compress(Bitmap.CompressFormat.JPEG,95,it)};bitmap.recycle();return Uri.fromFile(file).toString()}
    @Test fun printsReachTheGalleryAndCanBeDeleted(){val uri=photo();val bytes=File(Uri.parse(uri).path!!).readBytes()
        val base64=android.util.Base64.encodeToString(bytes,android.util.Base64.NO_WRAP)
        val print=files.writeImage(base64,"print")["uri"] as String;assertTrue(files.privateFile(print).length()==bytes.size.toLong())
        val saved=Uri.parse(files.writeImage(base64,"gallery")["uri"] as String);created.add(saved)
        assertTrue(files.library().any{it["uri"]==saved.toString()});files.deleteSaved(saved.toString());created.remove(saved);assertFalse(files.library().any{it["uri"]==saved.toString()})
        files.deleteSource(print);files.deleteSource(uri);assertFalse(File(Uri.parse(uri).path!!).exists())
    }
    @Test fun importedPhotoIsStoredUpright(){val source=File(Uri.parse(photo()).path!!);val turned=File(context.cacheDir,"turned.jpg");source.copyTo(turned,true)
        androidx.exifinterface.media.ExifInterface(turned).apply{setAttribute("Orientation","6");saveAttributes()}
        val info=files.commit(turned.path,"photo");assertEquals(180,info["width"]);assertEquals(240,info["height"]);files.deleteSource(info["uri"] as String)
    }
    @Test fun privateDeletionCannotReachCatalogOrOutsideFiles(){val catalog=File(files.root,"current.json").apply{writeText("preserve")}
        try{files.deleteSource(Uri.fromFile(catalog).toString());fail("must refuse catalog deletion")}catch(_:IllegalArgumentException){}
        assertEquals("preserve",catalog.readText())
        try{files.deleteSaved("content://media/external/video/media/999999");fail("must refuse unrelated media")}catch(_:IllegalArgumentException){}
    }
    @Test fun vintageAudioDoesNotInventCrackleInSilence(){val audio=CharacterAudioProcessor(mapOf("lowpass" to .3,"hiss" to 0,"motor" to 0),18f);audio.configure(AudioProcessor.AudioFormat(48000,2,C.ENCODING_PCM_16BIT));audio.flush()
        val input=ByteBuffer.allocateDirect(4096).order(ByteOrder.nativeOrder());while(input.hasRemaining())input.putShort(0);input.flip();audio.queueInput(input);val out=audio.output.order(ByteOrder.nativeOrder());while(out.hasRemaining())assertEquals(0,out.short.toInt());audio.reset()}
    private fun clip(i:Int):String {val source=File(context.cacheDir,"native-$i.mp4");instrumentation.context.assets.open("clip-$i.mp4").use{input->source.outputStream().use{input.copyTo(it)}};return files.commit(source.path,"video")["uri"] as String}
    @Suppress("UNCHECKED_CAST") private fun wait(result:ResultPromise,what:String):Map<String,Any> {assertTrue("$what timed out",result.done.await(300,TimeUnit.SECONDS));result.error?.let{throw AssertionError("$what failed: ${result.reason}",it)};return result.value as Map<String,Any>}
    private var made=0
    private fun part(exporter:VideoExporter,options:Map<String,Any?>):Map<String,Any> {val result=ResultPromise();exporter.render(mapOf("key" to "test${System.nanoTime()}x${made++}","kind" to "video","quality" to "720","aspect" to "9:16","audioMode" to "live","fps" to 30)+options,result);return wait(result,"part $options")}
    private fun join(exporter:VideoExporter,options:Map<String,Any?>):Map<String,Any> {val result=ResultPromise();exporter.join(options,result);return wait(result,"join")}
    private fun copyOf(uri:Uri):File {val copy=File(context.cacheDir,"exported-test.mp4");context.contentResolver.openInputStream(uri)!!.use{input->copy.outputStream().use{input.copyTo(it)}};return copy}
    @Test fun filmOfClipsAndStillsHasEffectTitlesMusicAndSound(){
        val clips=(1..3).map{clip(it)};val still=photo()
        val sound=AudioTools.analyze(files.privateFile(clips[0]));assertEquals(true,sound["hasAudio"]);assertTrue((sound["rmsDb"] as Double)>-35)
        val title=Bitmap.createBitmap(360,640,Bitmap.Config.ARGB_8888);android.graphics.Canvas(title).drawRect(20f,560f,160f,600f,android.graphics.Paint().apply{color=Color.YELLOW})
        val png=java.io.ByteArrayOutputStream();title.compress(Bitmap.CompressFormat.PNG,100,png)
        val overlay=files.writeImage(android.util.Base64.encodeToString(png.toByteArray(),android.util.Base64.NO_WRAP),"overlay")["uri"] as String
        val exporter=VideoExporter(context,files)
        try{
            val look=mapOf("uWarmth" to .8,"uGrain" to .3,"uHalation" to .5,"uChroma" to .5,"uDust" to 1,"uScratches" to 1,"uGate" to 1,"uWeave" to 1)
            val parts=clips.mapIndexed{i,uri->part(exporter,mapOf("uri" to uri,"overlayUri" to overlay,"fps" to if(i==1)18 else 30,"audioMode" to "vintage","sound" to mapOf("lowpass" to .6,"hiss" to .003,"motor" to .01),"uniforms" to look))}.toMutableList()
            parts.add(part(exporter,mapOf("uri" to still,"kind" to "image","durationMs" to 900,"uniforms" to mapOf("uMove" to 1,"uLength" to .9,"uLeave" to 1))))
            assertTrue("still ${parts[3]["durationMs"]}",(parts[3]["durationMs"] as Number).toLong() in 750..1050);assertEquals("every part needs a sound track",true,parts[3]["hasAudio"])
            val value=join(exporter,mapOf("parts" to parts.map{it["uri"]},"musicUri" to clips[1],"musicVolume" to .5,"volume" to 1))
            assertEquals(true,value["success"]);assertEquals(true,value["hasAudio"])
            val expected=parts.sumOf{(it["durationMs"] as Number).toLong()};val duration=(value["durationMs"] as Number).toLong();assertTrue("duration $duration of $expected",duration in expected-250..expected+350)
            assertEquals(720,(value["width"] as Number).toInt());assertEquals(1280,(value["height"] as Number).toInt())
            val uri=Uri.parse(value["outputUri"] as String);created.add(uri);val copy=copyOf(uri)
            val after=AudioTools.analyze(copy);assertEquals(true,after["hasAudio"]);assertTrue((after["rmsDb"] as Double)>-35);assertEquals(48000,after["sampleRate"])
            val reader=android.media.MediaMetadataRetriever()
            try{reader.setDataSource(copy.path);val frame=reader.getFrameAtTime(250000,android.media.MediaMetadataRetriever.OPTION_CLOSEST_SYNC)!!
                val center=frame.getPixel(frame.width/2,frame.height/2);assertTrue("warmth must change gray source",Color.red(center)>Color.blue(center)+4)
                val corner=frame.getPixel(4,4);assertTrue("projector gate must cover the corner, got ${Integer.toHexString(corner)}",Color.red(corner)+Color.green(corner)<70)
                val mark=frame.getPixel(frame.width/4,frame.height*580/640);assertTrue("title must be inside the picture, upright: ${Integer.toHexString(mark)}",Color.red(mark)>120&&Color.green(mark)>110&&Color.blue(mark)<110)
                File(context.getExternalFilesDir(null),"film-frame.png").outputStream().use{frame.compress(Bitmap.CompressFormat.PNG,100,it)};frame.recycle()
                // The glued photo must really decode after the clips: 98 grey-blue source, no film look.
                val last=reader.getFrameAtTime((expected-600)*1000,android.media.MediaMetadataRetriever.OPTION_CLOSEST)!!;val p=last.getPixel(last.width/2,last.height/2)
                assertTrue("photo after glue ${Integer.toHexString(p)}",Color.blue(p) in 95..145&&Color.red(p) in 95..165);last.recycle()
            }finally{reader.release()}
            assertTrue(files.library().any{it["uri"]==uri.toString()});files.deleteSaved(uri.toString());created.remove(uri)
        }finally{exporter.close();clips.forEach{files.deleteSource(it)};files.deleteSource(still)}
    }
    @Test fun neutralFilmKeepsColoursExactly(){
        val file=File(File(files.root,"photos").apply{mkdirs()},"flat.jpg");val bitmap=Bitmap.createBitmap(720,1280,Bitmap.Config.ARGB_8888);bitmap.eraseColor(Color.rgb(180,90,60));file.outputStream().use{bitmap.compress(Bitmap.CompressFormat.JPEG,100,it)}
        val exporter=VideoExporter(context,files)
        try{val made=part(exporter,mapOf("uri" to Uri.fromFile(file).toString(),"kind" to "image","durationMs" to 500));val reader=android.media.MediaMetadataRetriever()
            try{reader.setDataSource(files.privateFile(made["uri"] as String).path);val frame=reader.getFrameAtTime(200000)!!;val p=frame.getPixel(360,640)
                assertTrue("colour ${Integer.toHexString(p)}",kotlin.math.abs(Color.red(p)-180)<14&&kotlin.math.abs(Color.green(p)-90)<14&&kotlin.math.abs(Color.blue(p)-60)<14)}finally{reader.release()}
        }finally{exporter.close();file.delete()}
    }
    /** Real recordings are uneven: rare frames, sound shorter or longer than the picture. */
    @Test fun unevenRecordingsAreGluedQuicklyAndInOrder(){
        val clips=listOf(clip(4),clip(5));val exporter=VideoExporter(context,files)
        try{val parts=clips.map{part(exporter,mapOf("uri" to it,"fps" to 18))};val began=System.nanoTime()
            val value=join(exporter,mapOf("parts" to listOf(parts[0],parts[1],parts[0]).map{it["uri"]},"private" to true));val seconds=(System.nanoTime()-began)/1e9
            android.util.Log.i("RetroExport","glued in $seconds s");assertTrue("gluing took $seconds s",seconds<25)
            val expected=(parts[0]["durationMs"] as Number).toLong()*2+(parts[1]["durationMs"] as Number).toLong();val made=files.privateFile(value["outputUri"] as String)
            assertTrue("duration ${value["durationMs"]} of $expected",(value["durationMs"] as Number).toLong() in expected-700..expected+200)
            // First clip is red, second is blue: every picture must stand in its own place after the glue.
            val reader=android.media.MediaMetadataRetriever();try{reader.setDataSource(made.path);val first=(parts[0]["durationMs"] as Number).toLong();val second=(parts[1]["durationMs"] as Number).toLong()
                for((at,red) in listOf(first/2 to true,first+second/2 to false,first+second+first/2 to true)){val frame=reader.getFrameAtTime(at*1000,android.media.MediaMetadataRetriever.OPTION_CLOSEST)!!;val p=frame.getPixel(frame.width/2,frame.height/2)
                    assertTrue("at $at: ${Integer.toHexString(p)}",if(red)Color.red(p)>Color.blue(p)+60 else Color.blue(p)>Color.red(p)+60)}}finally{reader.release()}
            made.delete()
        }finally{exporter.close();clips.forEach{files.deleteSource(it)}}
    }
    @Test fun peopleAreCutOutOfThePhoto(){
        val file=File(File(files.root,"photos").apply{mkdirs()},"person.jpg");instrumentation.context.assets.open("person.jpg").use{input->file.outputStream().use{input.copyTo(it)}}
        val made=PersonMask(context,files).create(Uri.fromFile(file).toString());val share=made["coverage"] as Double;assertTrue("coverage $share",share in .35..0.7)
        val mask=android.graphics.BitmapFactory.decodeFile(files.privateFile(made["uri"] as String).path)
        fun alpha(x:Double,y:Double)=Color.alpha(mask.getPixel((mask.width*x).toInt(),(mask.height*y).toInt()))
        assertTrue("face ${alpha(.44,.27)}",alpha(.44,.27)>230);assertTrue("wall ${alpha(.2,.08)}",alpha(.2,.08)<25);assertTrue("rocket ${alpha(.83,.3)}",alpha(.83,.3)<25)
        files.deleteSource(made["uri"] as String);files.deleteSource(Uri.fromFile(file).toString())
    }
    @Test fun voiceOverIsHeardAndNeverOutlivesTheFilm(){
        val source=clip(1);val still=photo();val exporter=VideoExporter(context,files)
        try{val quiet=part(exporter,mapOf("uri" to still,"kind" to "image","durationMs" to 400));val value=join(exporter,mapOf("parts" to listOf(quiet["uri"]),"voiceUri" to source,"private" to true))
            val made=files.privateFile(value["outputUri"] as String);assertTrue((value["durationMs"] as Number).toLong() in 300..620);assertTrue((AudioTools.analyze(made)["rmsDb"] as Double)>-35);made.delete()
        }finally{exporter.close();files.deleteSource(source);files.deleteSource(still)}
    }
    @Test fun updaterRefusesForeignLinksAndFiles(){
        val installer=AppInstaller(context,files);val sum="a".repeat(64)
        for(url in listOf("https://example.com/a.apk","http://github.com/eai-apps/YAi-Retro-Camera/releases/download/x/a.apk","https://github.com/eai-apps/YAi-Retro-Camera/releases/download/../../x/a.apk"))
            try{installer.download(url,sum,5_000_000);fail("must refuse $url")}catch(_:IllegalArgumentException){}
        val fake=File(File(files.root,"update").apply{mkdirs()},"$sum.apk").apply{writeText("not an app")}
        try{installer.install(fake.name);fail("must refuse a broken file")}catch(_:IllegalStateException){}
        try{installer.install("../chunks/x.apk");fail("must refuse a path")}catch(_:IllegalArgumentException){}
        installer.clean();assertFalse(fake.exists())
    }
    @Test fun partsAreCachedTrimmedAndSpedUp(){
        val source=clip(1);val full=(files.inspect(files.privateFile(source))["durationMs"] as Number).toLong();val exporter=VideoExporter(context,files)
        try{
            val whole=part(exporter,mapOf("uri" to source,"key" to "cachekey1"));val before=System.nanoTime();val again=part(exporter,mapOf("uri" to source,"key" to "cachekey1"))
            assertEquals(whole["uri"],again["uri"]);assertTrue("second time must cost nothing",System.nanoTime()-before<1_500_000_000L)
            val fast=part(exporter,mapOf("uri" to source,"speed" to 2));assertTrue("speed ${fast["durationMs"]} of $full",(fast["durationMs"] as Number).toLong() in full/2-130..full/2+130)
            val cut=part(exporter,mapOf("uri" to source,"trimStartMs" to 100,"trimEndMs" to 350));assertTrue("trim ${cut["durationMs"]}",(cut["durationMs"] as Number).toLong() in 170..350)
            files.trimParts(0);assertFalse(File(Uri.parse(whole["uri"] as String).path!!).exists())
        }finally{exporter.close();files.deleteSource(source)}
    }
    @Test fun livingPhotoGoesToTheGalleryAndComesBack(){
        val source=clip(1);val still=photo();val motion=MotionPhotos(files);val copy=File(context.cacheDir,"living.jpg")
        try{val saved=Uri.parse(motion.write(still,source)["uri"] as String);created.add(saved);copyOf(saved).copyTo(copy,true)
            val picture=android.graphics.BitmapFactory.decodeFile(copy.path);assertEquals(240,picture.width)
            val back=motion.extract(copy.path)!!;assertEquals(files.privateFile(source).length(),(back["sizeBytes"] as Number).toLong())
            val frames=motion.frames(back["uri"] as String,listOf(0.0,200.0));assertEquals(2,frames.size);frames.forEach{assertTrue((it["width"] as Int)>0);files.deleteSource(it["uri"] as String)}
            files.deleteSource(back["uri"] as String);assertNull(motion.extract(File(context.cacheDir,"plain.jpg").also{files.privateFile(still).copyTo(it,true)}.path))
        }finally{copy.delete();files.deleteSource(source);files.deleteSource(still)}
    }
    @Test fun fullHdExportKeeps1080By1920AndAudio(){
        val source=clip(1);val exporter=VideoExporter(context,files)
        try{val made=part(exporter,mapOf("uri" to source,"quality" to "1080"));val value=join(exporter,mapOf("parts" to listOf(made["uri"])))
            val output=Uri.parse(value["outputUri"] as String);created.add(output)
            assertEquals(true,value["success"]);assertEquals(1080,value["width"]);assertEquals(1920,value["height"]);assertEquals(true,value["hasAudio"])
            files.deleteSaved(output.toString());created.remove(output)
        }finally{exporter.close();files.deleteSource(source)}
    }
    private class ResultPromise:Promise {
        val done=CountDownLatch(1);var value:Any?=null;var error:Throwable?=null;var reason=""
        override fun resolve(value:Any?){this.value=value;done.countDown()}
        override fun reject(code:String,message:String?,cause:Throwable?){reason="$code $message";error=cause?:IllegalStateException("$code: $message");done.countDown()}
    }
}
