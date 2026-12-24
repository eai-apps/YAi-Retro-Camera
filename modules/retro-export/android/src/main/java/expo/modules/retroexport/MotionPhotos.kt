package expo.modules.retroexport

import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.net.Uri
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.RandomAccessFile
import java.util.UUID

/** Google "Motion Photo": an ordinary JPEG with a short MP4 behind it and a note in XMP. */
class MotionPhotos(private val files: MediaFiles) {
    fun write(jpegUri: String, videoUri: String): Map<String, Any> {
        val jpeg = files.privateFile(jpegUri).readBytes()
        val video = files.privateFile(videoUri)
        require(jpeg.size > 4 && jpeg[0] == 0xFF.toByte() && jpeg[1] == 0xD8.toByte()) { "Ожидался снимок JPEG" }
        val length = video.length()
        val xmp = """<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:GCamera="http://ns.google.com/photos/1.0/camera/" xmlns:Container="http://ns.google.com/photos/1.0/container/" xmlns:Item="http://ns.google.com/photos/1.0/container/item/" GCamera:MotionPhoto="1" GCamera:MotionPhotoVersion="1" GCamera:MotionPhotoPresentationTimestampUs="0" GCamera:MicroVideo="1" GCamera:MicroVideoVersion="1" GCamera:MicroVideoOffset="$length" GCamera:MicroVideoPresentationTimestampUs="0"><Container:Directory><rdf:Seq><rdf:li rdf:parseType="Resource"><Container:Item Item:Mime="image/jpeg" Item:Semantic="Primary" Item:Length="0" Item:Padding="0"/></rdf:li><rdf:li rdf:parseType="Resource"><Container:Item Item:Mime="video/mp4" Item:Semantic="MotionPhoto" Item:Length="$length" Item:Padding="0"/></rdf:li></rdf:Seq></Container:Directory></rdf:Description></rdf:RDF></x:xmpmeta>"""
        val body = "http://ns.adobe.com/xap/1.0/\u0000".toByteArray(Charsets.US_ASCII) + xmp.toByteArray(Charsets.UTF_8)
        val temp = File(files.context.cacheDir, "${UUID.randomUUID()}.jpg")
        try {
            temp.outputStream().use { out ->
                out.write(jpeg, 0, 2)
                out.write(byteArrayOf(0xFF.toByte(), 0xE1.toByte(), ((body.size + 2) shr 8).toByte(), (body.size + 2).toByte()))
                out.write(body); out.write(jpeg, 2, jpeg.size - 2)
                video.inputStream().use { it.copyTo(out) }
            }
            return mapOf("uri" to files.save(temp, false, "MP").toString(), "sizeBytes" to temp.length())
        } finally { temp.delete() }
    }

    /** The clip hidden in a motion photo, or null for an ordinary picture. Must run before the photo is imported. */
    fun extract(uri: String): Map<String, Any>? {
        val parsed = Uri.parse(uri)
        val copy = File(files.context.cacheDir, "${UUID.randomUUID()}.bin")
        try {
            val input = (if (parsed.scheme == "file" || parsed.scheme == null) File(parsed.path ?: uri).canonicalFile.also {
                require(it.path.startsWith(files.context.cacheDir.canonicalPath + File.separator)) { "Ожидался выбранный файл" } }.inputStream()
                else files.context.contentResolver.openInputStream(parsed)) ?: return null
            input.use { reader -> copy.outputStream().use { reader.copyTo(it) } }
            if (copy.length() !in 5_000..200_000_000) return null
            val start = RandomAccessFile(copy, "r").use { movieStart(it) } ?: return null
            val target = File(File(files.root, "chunks").apply { mkdirs() }, "${UUID.randomUUID()}.mp4")
            copy.inputStream().use { reader -> var left = start; while (left > 0) left -= reader.skip(left).also { if (it <= 0) return null }; target.outputStream().use { reader.copyTo(it) } }
            return try { files.inspect(target) } catch (_: Exception) { target.delete(); null }
        } finally { copy.delete() }
    }
    /** Finds the box "....ftyp" that starts the movie behind the picture. */
    private fun movieStart(file: RandomAccessFile): Long? {
        val mark = "ftyp".toByteArray(Charsets.US_ASCII); val block = ByteArray(1 shl 16); var base = 0L; var kept = 0
        while (true) {
            file.seek(base + kept); val read = file.read(block, kept, block.size - kept); if (read <= 0) return null
            val end = kept + read
            for (i in 4..end - 4) if (block[i] == mark[0] && block[i + 1] == mark[1] && block[i + 2] == mark[2] && block[i + 3] == mark[3]) {
                val size = ((block[i - 4].toInt() and 255) shl 24) or ((block[i - 3].toInt() and 255) shl 16) or ((block[i - 2].toInt() and 255) shl 8) or (block[i - 1].toInt() and 255)
                if (base + i > 1024 && size in 12..256) return base + i - 4
            }
            val tail = minOf(8, end); block.copyInto(block, 0, end - tail, end); base += end - tail; kept = tail
        }
    }

    /** Full-size stills of a clip. */
    fun frames(uri: String, timesMs: List<Double>): List<Map<String, Any>> {
        require(timesMs.size in 1..24) { "Слишком много кадров" }
        val reader = MediaMetadataRetriever()
        try {
            reader.setDataSource(files.privateFile(uri).path)
            return timesMs.map { ms ->
                val frame = reader.getFrameAtTime((ms * 1000).toLong().coerceAtLeast(0), MediaMetadataRetriever.OPTION_CLOSEST) ?: error("Не удалось взять кадр")
                val file = File(File(files.root, "photos").apply { mkdirs() }, "${UUID.randomUUID()}.jpg")
                val bytes = ByteArrayOutputStream(); check(frame.compress(Bitmap.CompressFormat.JPEG, 96, bytes)); file.writeBytes(bytes.toByteArray())
                mapOf<String, Any>("uri" to Uri.fromFile(file).toString(), "width" to frame.width, "height" to frame.height, "sizeBytes" to file.length()).also { frame.recycle() }
            }
        } finally { reader.release() }
    }
}
