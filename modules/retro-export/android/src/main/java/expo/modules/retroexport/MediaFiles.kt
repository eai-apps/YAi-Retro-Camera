package expo.modules.retroexport

import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import androidx.core.content.FileProvider
import androidx.exifinterface.media.ExifInterface
import java.io.File
import java.io.FileOutputStream
import java.util.UUID
import kotlin.math.max
import kotlin.math.min

class MediaFiles(val context:Context) {
    val root=File(context.filesDir,"retro_sessions").apply {mkdirs()}
    fun privateFile(uri:String,requireExists:Boolean=true):File {val p=Uri.parse(uri);require(p.scheme=="file"){"Ожидался файл приложения"};val file=File(p.path?:error("Пустой путь")).canonicalFile
        require(listOf("chunks","photos","prints","overlays","parts","music").any{file.path.startsWith(File(root,it).canonicalPath+File.separator)}&&(!requireExists||file.isFile)){"Исходник не найден"};return file}
    fun commit(uri:String,kind:String):Map<String,Any> {
        if(kind=="audio")return importAudio(uri)
        require(kind in listOf("video","photo"))
        val parsed=Uri.parse(uri);val source=if(parsed.scheme=="file"||parsed.scheme==null)File(parsed.path?:uri).canonicalFile else null
        if(source!=null)require(source.path.startsWith(context.cacheDir.canonicalPath+File.separator)){"Импортировать можно только выбранный системным окном файл"}
        else require(parsed.scheme=="content"){"Некорректный источник"}
        val file=File(File(root,if(kind=="video")"chunks" else "photos").apply{mkdirs()},"${UUID.randomUUID()}.${if(kind=="video")"mp4" else "jpg"}")
        try {
            val input=source?.inputStream()?:context.contentResolver.openInputStream(parsed)?:error("Не удалось открыть выбранный файл")
            input.use {reader->FileOutputStream(file).use{out->reader.copyTo(out);out.fd.sync()}}
            val info=if(kind=="video")inspect(file) else {normalize(file);val opts=android.graphics.BitmapFactory.Options().apply{inJustDecodeBounds=true};android.graphics.BitmapFactory.decodeFile(file.path,opts);require(opts.outWidth>0&&opts.outHeight>0){"Не удалось прочитать фото"};mapOf("uri" to Uri.fromFile(file).toString(),"width" to opts.outWidth,"height" to opts.outHeight,"sizeBytes" to file.length())}
            if(source!=null)source.delete()
            return info
        }catch(e:Exception){file.delete();throw e}
    }
    /** Copies a tune: chosen by the person or packed with the app. */
    private fun importAudio(uri:String):Map<String,Any> {
        val parsed=Uri.parse(uri);val file=File(File(root,"music").apply{mkdirs()},"${UUID.nameUUIDFromBytes(uri.toByteArray())}.m4a")
        val input=if(parsed.scheme=="content")context.contentResolver.openInputStream(parsed) else {val source=File(parsed.path?:uri).canonicalFile
            require(source.path.startsWith(context.cacheDir.canonicalPath+File.separator)||source.path.startsWith(context.filesDir.canonicalPath+File.separator)){"Некорректный источник"};source.inputStream()}
        try{(input?:error("Не удалось открыть музыку")).use{reader->file.outputStream().use{reader.copyTo(it)}}
            val meta=MediaMetadataRetriever();val duration=try{meta.setDataSource(file.path);meta.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull()?:0}finally{meta.release()}
            require(duration>200){"Этот файл не похож на музыку"};return mapOf("uri" to Uri.fromFile(file).toString(),"durationMs" to duration,"sizeBytes" to file.length())
        }catch(e:Exception){file.delete();throw e}
    }
    /** A clip or photo gets its own file, so deleting one user of it never hurts the other. */
    fun duplicate(uri:String,kind:String):Map<String,Any> {
        require(kind in listOf("video","photo"));val source=privateFile(uri)
        val file=File(File(root,if(kind=="video")"chunks" else "photos").apply{mkdirs()},"${UUID.randomUUID()}.${if(kind=="video")"mp4" else "jpg"}")
        source.copyTo(file);if(kind=="video")return inspect(file)
        val opts=BitmapFactory.Options().apply{inJustDecodeBounds=true};BitmapFactory.decodeFile(file.path,opts)
        return mapOf("uri" to Uri.fromFile(file).toString(),"width" to opts.outWidth,"height" to opts.outHeight,"sizeBytes" to file.length())
    }
    /** Finished parts are only a cache: the oldest go first when they take too much room. */
    fun trimParts(limitBytes:Long){val all=File(root,"parts").listFiles()?.sortedByDescending{it.lastModified()}?:return;var sum=0L
        for(f in all){sum+=f.length();if(sum>limitBytes||f.name.endsWith(".tmp")&&System.currentTimeMillis()-f.lastModified()>600_000)f.delete()}}
    /** Stores a photo upright and at most 4096 px long, so every platform draws the same pixels. */
    private fun normalize(file:File){
        val bounds=BitmapFactory.Options().apply{inJustDecodeBounds=true};BitmapFactory.decodeFile(file.path,bounds);require(bounds.outWidth>0){"Не удалось прочитать фото"}
        val orientation=ExifInterface(file).getAttributeInt(ExifInterface.TAG_ORIENTATION,ExifInterface.ORIENTATION_NORMAL)
        val longest=max(bounds.outWidth,bounds.outHeight)
        if(orientation<=1&&longest<=4096&&bounds.outMimeType=="image/jpeg")return
        var sample=1;while(longest/(sample*2)>=4096)sample*=2
        val source=BitmapFactory.decodeFile(file.path,BitmapFactory.Options().apply{inSampleSize=sample})?:error("Не удалось открыть фото")
        val matrix=Matrix();when(orientation){2->matrix.setScale(-1f,1f);3->matrix.setRotate(180f);4->matrix.setScale(1f,-1f);5->{matrix.setRotate(90f);matrix.postScale(-1f,1f)};6->matrix.setRotate(90f);7->{matrix.setRotate(270f);matrix.postScale(-1f,1f)};8->matrix.setRotate(270f)}
        val scale=min(1f,4096f/max(source.width,source.height));matrix.postScale(scale,scale)
        val upright=Bitmap.createBitmap(source,0,0,source.width,source.height,matrix,true)
        val temp=File(file.parentFile,file.name+".tmp")
        FileOutputStream(temp).use{check(upright.compress(Bitmap.CompressFormat.JPEG,97,it));it.fd.sync()}
        if(upright!==source)upright.recycle();source.recycle();check(temp.renameTo(file)){"Не удалось сохранить фото"}
    }
    /** Writes a picture made by the app: a print for the lab, a title overlay or a finished photo for the gallery. */
    fun writeImage(base64:String,kind:String):Map<String,Any> {
        require(kind in listOf("print","overlay","gallery"))
        val bytes=Base64.decode(base64,Base64.DEFAULT);require(bytes.size>100){"Пустое изображение"}
        if(kind=="gallery"){val temp=File(context.cacheDir,"${UUID.randomUUID()}.jpg")
            try{temp.writeBytes(bytes);return mapOf("uri" to save(temp,false).toString(),"sizeBytes" to bytes.size)}finally{temp.delete()}}
        val folder=File(root,if(kind=="print")"prints" else "overlays").apply{mkdirs()}
        val file=File(folder,"${UUID.randomUUID()}.${if(kind=="print")"jpg" else "png"}")
        try{FileOutputStream(file).use{it.write(bytes);it.fd.sync()}}catch(e:Exception){file.delete();throw e}
        return mapOf("uri" to Uri.fromFile(file).toString(),"sizeBytes" to bytes.size)
    }
    fun clearOverlays(){File(root,"overlays").listFiles()?.forEach{it.delete()}}
    private val friends=mapOf("instagram" to listOf("com.instagram.android"),"telegram" to listOf("org.telegram.messenger","org.telegram.messenger.web","org.thunderdog.challegram"),"whatsapp" to listOf("com.whatsapp","com.whatsapp.w4b"),"youtube" to listOf("com.google.android.youtube"),"tiktok" to listOf("com.zhiliaoapp.musically","com.ss.android.ugc.trill"),"viber" to listOf("com.viber.voip"),"vk" to listOf("com.vkontakte.android"))
    /** Which of the well-known apps are on this phone. */
    fun apps():List<String> =friends.filterValues{list->list.any{context.packageManager.getLaunchIntentForPackage(it)!=null}}.keys.toList()
    fun share(uris:List<String>,app:String="") {
        require(uris.isNotEmpty()){"Нечем поделиться"}
        val list=ArrayList(uris.map{resolveForOthers(it)});val video=uris.any{mimeOf(it)=="video/mp4"}
        val intent=Intent(if(list.size==1)Intent.ACTION_SEND else Intent.ACTION_SEND_MULTIPLE).apply{type=if(video)"video/mp4" else "image/jpeg"
            if(list.size==1)putExtra(Intent.EXTRA_STREAM,list[0])else putParcelableArrayListExtra(Intent.EXTRA_STREAM,list)
            clipData=android.content.ClipData.newRawUri("",list[0]).apply{list.drop(1).forEach{addItem(android.content.ClipData.Item(it))}};addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)}
        val direct=friends[app]?.firstOrNull{context.packageManager.getLaunchIntentForPackage(it)!=null}
        if(direct!=null)try{context.startActivity(Intent(intent).setPackage(direct).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));return}catch(_:android.content.ActivityNotFoundException){}
        context.startActivity(Intent.createChooser(intent,null).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION))
    }
    private val thinkers=mapOf("chatgpt" to "com.openai.chatgpt","gemini" to "com.google.android.apps.bard")
    /** Photo and words go to an AI app of the person. The words are copied as well: an app may take the picture and drop the text. */
    fun sendToAi(uri:String,text:String,app:String):String {
        (context.getSystemService(Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager).setPrimaryClip(android.content.ClipData.newPlainText("prompt",text))
        val name=thinkers[app]?:return "missing";val home=context.packageManager.getLaunchIntentForPackage(name)?:return "missing";val photo=resolveForOthers(uri)
        val intent=Intent(Intent.ACTION_SEND).apply{type="image/jpeg";putExtra(Intent.EXTRA_STREAM,photo);putExtra(Intent.EXTRA_TEXT,text);clipData=android.content.ClipData.newRawUri("",photo)
            setPackage(name);addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)}
        try{context.startActivity(intent);return "sent"}catch(_:android.content.ActivityNotFoundException){}catch(_:SecurityException){}
        context.startActivity(home.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));return "opened"
    }
    private fun resolveForOthers(uri:String):Uri {val parsed=Uri.parse(uri);return if(parsed.scheme=="file")FileProvider.getUriForFile(context,context.packageName+".retro.files",privateFile(uri)) else {
        require(parsed.scheme=="content"&&parsed.authority=="media"){"Некорректная ссылка"};parsed}}
    private fun mimeOf(uri:String)=if(uri.endsWith(".jpg",true)||uri.contains("/images/"))"image/jpeg" else "video/mp4"
    fun inspectAny(file:File):Map<String,Any> {if(file.extension!="jpg")return inspect(file)
        val opts=BitmapFactory.Options().apply{inJustDecodeBounds=true};BitmapFactory.decodeFile(file.path,opts);require(opts.outWidth>0){"Снимок повреждён"}
        return mapOf("uri" to Uri.fromFile(file).toString(),"durationMs" to 0,"sizeBytes" to file.length(),"width" to opts.outWidth,"height" to opts.outHeight)}
    fun inspect(file:File):Map<String,Any> {
        require(file.isFile&&file.length()>0){"Файл пуст или отсутствует"};val meta=MediaMetadataRetriever()
        try {meta.setDataSource(file.path);val duration=meta.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull()?:0
            var w=meta.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull()?:0;var h=meta.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull()?:0
            val rotation=meta.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull()?:0;if(rotation%180!=0){val t=w;w=h;h=t}
            require(duration>0&&w>0&&h>0){"Видео не завершено или повреждено"}
            val thumb=File(file.parentFile,"${file.nameWithoutExtension}.jpg")
            if(!thumb.exists())try {meta.getScaledFrameAtTime(0,MediaMetadataRetriever.OPTION_CLOSEST_SYNC,480,480)?.let{b->val small=if(b.width>480||b.height>480)Bitmap.createScaledBitmap(b,(b.width*480f/kotlin.math.max(b.width,b.height)).toInt().coerceAtLeast(1),(b.height*480f/kotlin.math.max(b.width,b.height)).toInt().coerceAtLeast(1),true)else b;thumb.outputStream().use{small.compress(Bitmap.CompressFormat.JPEG,80,it)};if(small!==b)small.recycle();b.recycle()}}catch(_:Exception){}
            return mapOf("uri" to Uri.fromFile(file).toString(),"durationMs" to duration,"sizeBytes" to file.length(),"width" to w,"height" to h,"hasAudio" to (meta.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO)=="yes"),"thumbnailUri" to if(thumb.exists())Uri.fromFile(thumb).toString() else "")
        }finally{meta.release()}
    }
    fun deleteSource(uri:String) {val f=privateFile(uri,false);if(f.exists())check(f.delete()){ "Не удалось удалить исходник" };File(f.parentFile,"${f.nameWithoutExtension}.jpg").delete()}
    fun save(source:File,isVideo:Boolean,mark:String=""):Uri {
        val resolver=context.contentResolver;val folder=(if(isVideo)Environment.DIRECTORY_MOVIES else Environment.DIRECTORY_PICTURES)+"/YAi Retro Camera"
        val name="YAi_Retro_${System.currentTimeMillis()}_${UUID.randomUUID().toString().take(5)}$mark.${if(isVideo)"mp4" else "jpg"}"
        val values=ContentValues().apply{put(MediaStore.MediaColumns.DISPLAY_NAME,name);put(MediaStore.MediaColumns.MIME_TYPE,if(isVideo)"video/mp4" else "image/jpeg")
            put(MediaStore.MediaColumns.RELATIVE_PATH,folder);put(MediaStore.MediaColumns.IS_PENDING,1)}
        val collection=if(isVideo)MediaStore.Video.Media.EXTERNAL_CONTENT_URI else MediaStore.Images.Media.EXTERNAL_CONTENT_URI
        val uri=resolver.insert(collection,values)?:error("Не удалось создать файл в галерее")
        try {resolver.openOutputStream(uri,"w")?.use{out->source.inputStream().use{it.copyTo(out)}}?:error("Не удалось записать файл")
            resolver.openFileDescriptor(uri,"r")?.use{check(it.statSize==source.length()){ "Записан не весь файл" }}?:error("Не удалось проверить файл")
            values.clear();values.put(MediaStore.MediaColumns.IS_PENDING,0);check(resolver.update(uri,values,null,null)==1);return uri
        }catch(e:Exception){resolver.delete(uri,null,null);throw e}
    }
    fun library():List<Map<String,Any>> {
        val results=mutableListOf<Map<String,Any>>()
        for((collection,type) in listOf(MediaStore.Video.Media.EXTERNAL_CONTENT_URI to "video",MediaStore.Images.Media.EXTERNAL_CONTENT_URI to "photo")){
            val pathColumn=MediaStore.MediaColumns.RELATIVE_PATH
            val columns=arrayOf("_id","_display_name","date_added","_size",pathColumn)
            context.contentResolver.query(collection,columns,"$pathColumn LIKE ?",arrayOf("%/YAi Retro Camera/%"),"date_added DESC")?.use{c->
                while(c.moveToNext()){val name=c.getString(1)?:continue;if(!name.startsWith("YAi_Retro_"))continue
                    results.add(mapOf("uri" to Uri.withAppendedPath(collection,c.getLong(0).toString()).toString(),"name" to name,"type" to type,"createdAt" to c.getLong(2)*1000,"sizeBytes" to c.getLong(3)))}}
        };return results.sortedByDescending{it["createdAt"] as Long}
    }
    fun deleteSaved(uri:String) {require(library().any{it["uri"]==uri}){"Удалять можно только работы YAi Retro Camera"};check(context.contentResolver.delete(Uri.parse(uri),null,null)>0){"Галерея не разрешила удаление"}}
    fun open(uri:String) {
        val target=resolveForOthers(uri);val mime=mimeOf(uri)
        context.startActivity(Intent(Intent.ACTION_VIEW).apply{setDataAndType(target,mime);addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)})
    }
}
