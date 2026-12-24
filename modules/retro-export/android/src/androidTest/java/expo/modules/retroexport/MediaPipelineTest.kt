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
    @Test fun syntheticVideoExportContainsThreeClipsEffectAndRealAudio(){
        val clips=(1..3).map{i->val source=File(context.cacheDir,"native-$i.mp4");instrumentation.context.assets.open("clip-$i.mp4").use{input->source.outputStream().use{input.copyTo(it)}};files.commit(source.path,"video")["uri"] as String}
        val sound=AudioTools.analyze(files.privateFile(clips[0]));assertEquals(true,sound["hasAudio"]);assertTrue((sound["rmsDb"] as Double)>-35)
        val title=Bitmap.createBitmap(360,640,Bitmap.Config.ARGB_8888);android.graphics.Canvas(title).drawRect(20f,560f,160f,600f,android.graphics.Paint().apply{color=Color.YELLOW})
        val png=java.io.ByteArrayOutputStream();title.compress(Bitmap.CompressFormat.PNG,100,png)
        val overlay=files.writeImage(android.util.Base64.encodeToString(png.toByteArray(),android.util.Base64.NO_WRAP),"overlay")["uri"] as String
        val result=ResultPromise();val exporter=VideoExporter(context,files)
        try{exporter.export(mapOf("clips" to clips.mapIndexed{i,uri->mapOf("uri" to uri,"overlayUri" to overlay,"fps" to if(i==1)18 else 30,"sound" to mapOf("lowpass" to .6,"hiss" to .003,"motor" to .01),
                "uniforms" to mapOf("uWarmth" to .8,"uGrain" to .3,"uHalation" to .5,"uChroma" to .5,"uDust" to 1,"uScratches" to 1,"uGate" to 1,"uWeave" to 1))},"quality" to "720","aspect" to "9:16","audioMode" to "vintage"),result)
            assertTrue("native export timed out",result.done.await(300,TimeUnit.SECONDS));result.error?.let{throw AssertionError("native export failed: ${result.reason}",it)}
            @Suppress("UNCHECKED_CAST") val value=result.value as Map<String,Any>;assertEquals(true,value["success"]);assertEquals(true,value["hasAudio"])
            val duration=(value["durationMs"] as Number).toLong();assertTrue("duration $duration",duration in 1200..1900)
            assertEquals(720,(value["width"] as Number).toInt());assertEquals(1280,(value["height"] as Number).toInt())
            val uri=Uri.parse(value["outputUri"] as String);created.add(uri)
            val copy=File(context.cacheDir,"exported-test.mp4");context.contentResolver.openInputStream(uri)!!.use{input->copy.outputStream().use{input.copyTo(it)}}
            val after=AudioTools.analyze(copy);assertEquals(true,after["hasAudio"]);assertTrue((after["rmsDb"] as Double)>-35);assertEquals(48000,after["sampleRate"])
            val reader=android.media.MediaMetadataRetriever()
            try{reader.setDataSource(copy.path);val frame=reader.getFrameAtTime(250000,android.media.MediaMetadataRetriever.OPTION_CLOSEST_SYNC)!!
                val center=frame.getPixel(frame.width/2,frame.height/2);assertTrue("warmth must change gray source",Color.red(center)>Color.blue(center)+4)
                val corner=frame.getPixel(4,4);assertTrue("projector gate must cover the corner, got ${Integer.toHexString(corner)}",Color.red(corner)+Color.green(corner)<70)
                val mark=frame.getPixel(frame.width/4,frame.height*580/640);assertTrue("title must be inside the picture, upright: ${Integer.toHexString(mark)}",Color.red(mark)>120&&Color.green(mark)>110&&Color.blue(mark)<110)
                File(context.getExternalFilesDir(null),"film-frame.png").outputStream().use{frame.compress(Bitmap.CompressFormat.PNG,100,it)};frame.recycle()
            }finally{reader.release()}
            assertTrue(files.library().any{it["uri"]==uri.toString()});files.deleteSaved(uri.toString());created.remove(uri)
        }finally{exporter.close();clips.forEach{files.deleteSource(it)}}
    }
    @Test fun fullHdExportKeeps1080By1920AndAudio(){
        val source=File(context.cacheDir,"full-hd-source.mp4")
        instrumentation.context.assets.open("clip-1.mp4").use{input->source.outputStream().use{input.copyTo(it)}}
        val clip=files.commit(source.path,"video")["uri"] as String
        val result=ResultPromise();val exporter=VideoExporter(context,files)
        try{
            exporter.export(mapOf("clips" to listOf(mapOf("uri" to clip)),"quality" to "1080","aspect" to "9:16","audioMode" to "live"),result)
            assertTrue("Full HD export timed out",result.done.await(300,TimeUnit.SECONDS));result.error?.let{throw AssertionError("Full HD export failed",it)}
            @Suppress("UNCHECKED_CAST") val value=result.value as Map<String,Any>
            val output=Uri.parse(value["outputUri"] as String);created.add(output)
            assertEquals(true,value["success"]);assertEquals(1080,value["width"]);assertEquals(1920,value["height"]);assertEquals(true,value["hasAudio"])
            files.deleteSaved(output.toString());created.remove(output)
        }finally{exporter.close();files.deleteSource(clip)}
    }
    private class ResultPromise:Promise {
        val done=CountDownLatch(1);var value:Any?=null;var error:Throwable?=null;var reason=""
        override fun resolve(value:Any?){this.value=value;done.countDown()}
        override fun reject(code:String,message:String?,cause:Throwable?){reason="$code $message";error=cause?:IllegalStateException("$code: $message");done.countDown()}
    }
}
