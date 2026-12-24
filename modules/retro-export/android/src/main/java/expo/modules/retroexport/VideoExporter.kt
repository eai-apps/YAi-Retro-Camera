package expo.modules.retroexport

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.media3.common.Effect
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.ChannelMixingAudioProcessor
import androidx.media3.common.audio.ChannelMixingMatrix
import androidx.media3.common.audio.SonicAudioProcessor
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.BitmapOverlay
import androidx.media3.effect.DefaultVideoFrameProcessor
import androidx.media3.effect.OverlayEffect
import androidx.media3.effect.OverlaySettings
import androidx.media3.effect.Presentation
import androidx.media3.effect.SpeedChangeEffect
import androidx.media3.transformer.*
import expo.modules.kotlin.Promise
import java.io.File
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.roundToInt

/**
 * Makes films in two steps.
 * [render] develops one clip or photo into a finished part and keeps it, so nothing is ever processed twice.
 * [join] glues parts without touching the picture; only sound is mixed again.
 */
@androidx.annotation.OptIn(UnstableApi::class)
class VideoExporter(private val context: Context, private val files: MediaFiles) {
    private val main = Handler(Looper.getMainLooper())
    private val io = Executors.newSingleThreadExecutor()
    private val busy = AtomicBoolean(false)
    private var transformer: Transformer? = null
    private var pending: Promise? = null
    private var output: File? = null
    private var overlay: Bitmap? = null
    @Volatile private var destroyed = false
    @Volatile private var lastFrame = 0L
    private var guard: Runnable? = null
    private fun alive() { lastFrame = android.os.SystemClock.elapsedRealtime() }

    private fun number(map: Map<*, *>, key: String, default: Double) = (map[key] as? Number)?.toDouble()?.takeIf { it.isFinite() } ?: default
    private fun text(map: Map<*, *>, key: String) = (map[key] as? String)?.takeIf { it.isNotBlank() }

    private fun size(options: Map<*, *>): Pair<Int, Int> {
        val edge = when (options["quality"]) { "4k" -> 3840; "720" -> 1280; else -> 1920 }
        val ratio = when (options["aspect"]) { "1:1" -> 1.0; "16:9" -> 16.0 / 9; "3:4" -> 3.0 / 4; "4:3" -> 4.0 / 3; else -> 9.0 / 16 }
        return (if (ratio >= 1) edge else (edge * ratio / 2).roundToInt() * 2) to (if (ratio >= 1) (edge / ratio / 2).roundToInt() * 2 else edge)
    }
    private fun stereo(volume: Float) = ChannelMixingAudioProcessor().apply {
        putChannelMixingMatrix(ChannelMixingMatrix(1, 2, floatArrayOf(volume, volume)))
        putChannelMixingMatrix(ChannelMixingMatrix.create(2, 2).scaleBy(volume))
    }

    fun render(options: Map<String, Any?>, promise: Promise) = begin(promise) {
        val key = text(options, "key") ?: error("Нет ключа куска")
        require(key.matches(Regex("[a-z0-9]{6,64}"))) { "Некорректный ключ" }
        val target = File(File(files.root, "parts").apply { mkdirs() }, "$key.mp4")
        if (target.isFile && target.length() > 0) {
            val ready = runCatching { files.inspect(target) }.getOrNull()
            if (ready != null) { target.setLastModified(System.currentTimeMillis()); finish(promise, ready); return@begin }
            target.delete()
        }
        val source = files.privateFile(text(options, "uri") ?: error("Неверный кусок"))
        val image = options["kind"] == "image"
        val (w, h) = size(options)
        val fps = number(options, "fps", 30.0).toFloat().coerceIn(8f, 60f)
        val speed = number(options, "speed", 1.0).toFloat().coerceIn(0.25f, 4f)
        val audio = text(options, "audioMode") ?: "live"
        require(audio in listOf("live", "vintage", "mute"))
        val look = FilmLook(options["uniforms"] as? Map<*, *> ?: emptyMap<String, Any>(), text(options, "fragmentShader") ?: FilmShaderSource.FRAGMENT)
        overlay = text(options, "overlayUri")?.let { BitmapFactory.decodeFile(files.privateFile(it).path) ?: error("Не удалось прочитать титры") }

        val compose = { -> composePart(options, source, image, w, h, fps, speed, audio, look, overlay) }
        val temp = File(target.parentFile, "$key.tmp")
        run(compose, temp, promise, number(options, "bitrate", 0.0).toInt().takeIf { it in 1_000_000..80_000_000 } ?: if (maxOf(w, h) >= 3840) 45_000_000 else if (maxOf(w, h) >= 1920) 20_000_000 else 9_000_000) {
            check(temp.renameTo(target)) { "Не удалось сохранить кусок" }
            val info = files.inspect(target)
            if (info["width"] != w || info["height"] != h) { target.delete(); error("Кодек изменил разрешение: ожидалось $w × $h, получено ${info["width"]} × ${info["height"]}. Исходники сохранены.") }
            info
        }
    }

    /** Built anew for every attempt: effects and sound processors keep state and cannot be started twice. */
    private fun composePart(options: Map<String, Any?>, source: File, image: Boolean, w: Int, h: Int, fps: Float, speed: Float, audio: String, look: FilmLook, overlay: Bitmap?): Composition {
        val processors = mutableListOf<AudioProcessor>(stereo(1f), SonicAudioProcessor().apply { setOutputSampleRateHz(48000); if (speed != 1f) setSpeed(speed) })
        if (audio == "vintage") processors.add(CharacterAudioProcessor(options["sound"] as? Map<*, *> ?: emptyMap<String, Any>(), fps))
        val video = mutableListOf<Effect>()
        if (speed != 1f && !image) video.add(SpeedChangeEffect(speed))
        video.add(Presentation.createForWidthAndHeight(w, h, Presentation.LAYOUT_SCALE_TO_FIT_WITH_CROP))
        overlay?.let {
            val placed = OverlaySettings.Builder().setScale(w.toFloat() / it.width, h.toFloat() / it.height).build()
            // Below the film effect: the date is exposed on the film and gets its grain and weave.
            video.add(OverlayEffect(listOf<androidx.media3.effect.TextureOverlay>(BitmapOverlay.createStaticBitmapOverlay(it, placed))))
        }
        video.add(FilmGlEffect(look, fps) { alive() })

        val media = MediaItem.Builder().setUri(Uri.fromFile(source))
        val length = number(options, "durationMs", 2000.0).toLong().coerceIn(40, 60_000)
        if (image) media.setImageDurationMs(length)
        else {
            val start = number(options, "trimStartMs", 0.0).toLong().coerceAtLeast(0)
            val end = number(options, "trimEndMs", 0.0).toLong()
            if (start > 0 || end > 0) media.setClippingConfiguration(MediaItem.ClippingConfiguration.Builder().setStartPositionMs(start).apply { if (end > start + 100) setEndPositionMs(end) }.build())
        }
        val item = EditedMediaItem.Builder(media.build()).setRemoveAudio(audio == "mute" || image).setEffects(Effects(processors, video))
        if (image) item.setDurationUs(length * 1000).setFrameRate(30)
        // Every part gets a sound track, silent if needed: only equal parts can be glued without encoding.
        return Composition.Builder(EditedMediaItemSequence(listOf(item.build()))).setHdrMode(Composition.HDR_MODE_TONE_MAP_HDR_TO_SDR_USING_OPEN_GL)
            .experimentalSetForceAudioTrack(true).build()
    }

    fun join(options: Map<String, Any?>, promise: Promise) = begin(promise) {
        val parts = (options["parts"] as? List<*>)?.map { files.privateFile(it as? String ?: error("Неверный кусок")) } ?: error("Нет кусков")
        require(parts.isNotEmpty()) { "Нет кусков" }
        val infos = parts.map { files.inspect(it) }
        require(infos.all { it["width"] == infos[0]["width"] && it["height"] == infos[0]["height"] }) { "Куски разного размера" }
        val total = infos.sumOf { (it["durationMs"] as Number).toLong() }
        val glue = sameCodec(parts)
        val temp = File(context.cacheDir, "retro_film_${UUID.randomUUID()}.mp4")
        // Only the sound goes through the library: gluing both tracks there could wait for itself for ever (seen on Android 10).
        val sound = File(context.cacheDir, "retro_sound_${UUID.randomUUID()}.m4a")
        val private = options["private"] == true
        run({ composeFilm(options, parts, total, !glue) }, if (glue) sound else temp, promise, 0) {
            if (glue) try { FilmGlue.join(parts, sound, temp) } finally { sound.delete() }
            try {
                val info = files.inspect(temp)
                val saved = if (private) File(File(files.root, "parts"), "film_${UUID.randomUUID()}.mp4").let { check(temp.renameTo(it)); Uri.fromFile(it) } else files.save(temp, true)
                val length = if (private) File(saved.path!!).length() else temp.length()
                File(temp.parentFile, "${temp.nameWithoutExtension}.jpg").delete()
                mapOf("success" to true, "outputUri" to saved.toString(), "durationMs" to info.getValue("durationMs"), "width" to info.getValue("width"), "height" to info.getValue("height"),
                    "hasAudio" to info.getValue("hasAudio"), "fileSizeBytes" to length)
            } finally { temp.delete() }
        }
    }
    private fun composeFilm(options: Map<String, Any?>, parts: List<File>, total: Long, picture: Boolean): Composition {
        val own = number(options, "volume", 1.0).toFloat().coerceIn(0f, 1f)
        val sequences = mutableListOf(EditedMediaItemSequence(parts.map {
            EditedMediaItem.Builder(MediaItem.fromUri(Uri.fromFile(it))).setRemoveVideo(!picture).setEffects(Effects(listOf<AudioProcessor>(stereo(own)), emptyList())).build()
        }))
        text(options, "musicUri")?.let { uri ->
            val processors = listOf<AudioProcessor>(stereo(number(options, "musicVolume", .7).toFloat().coerceIn(0f, 1f)), SonicAudioProcessor().apply { setOutputSampleRateHz(48000) }, FadeAudioProcessor(total))
            sequences.add(EditedMediaItemSequence(listOf(EditedMediaItem.Builder(MediaItem.fromUri(Uri.fromFile(files.privateFile(uri)))).setRemoveVideo(true).setEffects(Effects(processors, emptyList())).build()), true))
        }
        text(options, "voiceUri")?.let { uri ->
            val processors = listOf<AudioProcessor>(stereo(number(options, "voiceVolume", 1.0).toFloat().coerceIn(0f, 1f)), SonicAudioProcessor().apply { setOutputSampleRateHz(48000) })
            val voice = files.privateFile(uri)
            val media = MediaItem.Builder().setUri(Uri.fromFile(voice))
            // Words after the last picture would make a film without a picture.
            if (AudioTools.length(voice) > total) media.setClippingConfiguration(MediaItem.ClippingConfiguration.Builder().setEndPositionMs(total).build())
            sequences.add(EditedMediaItemSequence(listOf(EditedMediaItem.Builder(media.build()).setRemoveVideo(true).setEffects(Effects(processors, emptyList())).build())))
        }
        return Composition.Builder(sequences).build()
    }

    /** Glued pictures share one codec header. If an encoder made different ones, the film is encoded once more, still without effects. */
    private fun sameCodec(parts: List<File>): Boolean {
        val headers = parts.map { file ->
            val reader = android.media.MediaExtractor()
            try {
                reader.setDataSource(file.path)
                val format = (0 until reader.trackCount).map { reader.getTrackFormat(it) }.first { it.getString(android.media.MediaFormat.KEY_MIME)!!.startsWith("video/") }
                (if (format.containsKey(android.media.MediaFormat.KEY_ROTATION)) format.getInteger(android.media.MediaFormat.KEY_ROTATION) else 0).toString() + listOf("csd-0", "csd-1").joinToString { key -> format.getByteBuffer(key)?.duplicate()?.let { b -> ByteArray(b.remaining()).also { b.get(it) }.contentToString() } ?: "" }
            } finally { reader.release() }
        }
        return headers.distinct().size == 1
    }
    private fun begin(promise: Promise, work: () -> Unit) {
        if (!busy.compareAndSet(false, true)) { promise.reject("BUSY", "Сохранение уже выполняется", null); return }
        io.execute { try { check(!destroyed) { "Приложение закрыто" }; work() } catch (e: Exception) { release(); promise.reject("EXPORT", e.message, e) } }
    }
    private fun finish(promise: Promise, value: Any?) { release(); promise.resolve(value) }

    private fun run(compose: () -> Composition, target: File, promise: Promise, bitrate: Int, attempt: Int = 1, done: () -> Any?): Boolean = main.post {
        output = target; pending = promise
        try {
            val video = VideoEncoderSettings.Builder().apply { if (bitrate > 0) setBitrate(bitrate) }.build()
            val encoders = DefaultEncoderFactory.Builder(context).setEnableFallback(false)
                .setRequestedAudioEncoderSettings(AudioEncoderSettings.Builder().setBitrate(192000).build()).setRequestedVideoEncoderSettings(video).build()
            transformer = Transformer.Builder(context).setLooper(Looper.getMainLooper()).setEncoderFactory(encoders)
                // Display values in, display values out: the film effect needs no gamma conversion per sample.
                .setVideoFrameProcessorFactory(DefaultVideoFrameProcessor.Factory.Builder().setSdrWorkingColorSpace(DefaultVideoFrameProcessor.WORKING_COLOR_SPACE_ORIGINAL).build())
                // A 4K frame on an old phone may take a while; slow is not broken.
                .setMaxDelayBetweenMuxerSamplesMs(120_000)
                .setVideoMimeType(MimeTypes.VIDEO_H264).setAudioMimeType(MimeTypes.AUDIO_AAC).addListener(object : Transformer.Listener {
                    override fun onCompleted(composition: Composition, result: ExportResult) {
                        unwatch(); transformer = null; pending = null; output = null
                        io.execute { try { finish(promise, done()) } catch (e: Exception) { release(); promise.reject("SAVE", e.message, e) } finally { target.delete() } }
                    }
                    override fun onError(composition: Composition, result: ExportResult, exception: ExportException) = fail(target, promise, exception)
                }).build()
            alive()
            transformer!!.start(compose(), target.path)
            watch(transformer!!, STALL_MS * attempt) {
                // Rarely the phone's codec simply stops giving frames (seen on Android 10 and 15). Waiting does not help, starting again does.
                android.util.Log.w("RetroExport", "stalled: ${target.name.take(12)}, attempt $attempt")
                transformer?.cancel(); transformer = null; target.delete()
                if (attempt < 3) run(compose, target, promise, bitrate, attempt + 1, done)
                else fail(target, promise, IllegalStateException("Видеокодек телефона не отвечает. Куски на месте, попробуй ещё раз."))
            }
        } catch (e: Exception) { fail(target, promise, e) }
    }

    private fun watch(job: Transformer, limit: Long, stalled: () -> Unit) {
        var seen = -1
        guard = object : Runnable {
            override fun run() {
                if (transformer !== job) return
                // Gluing draws no frames of ours; there the percentage is the sign of life.
                val now = progress(); if (now > seen) { seen = now; alive() }
                if (android.os.SystemClock.elapsedRealtime() - lastFrame > limit) stalled() else main.postDelayed(this, 1000)
            }
        }.also { main.postDelayed(it, 1000) }
    }
    private fun unwatch() { guard?.let { main.removeCallbacks(it) }; guard = null }
    private companion object { const val STALL_MS = 20_000L }

    /** 0..100, or -1 while the length is not known yet. Main thread only. */
    fun progress(): Int {
        val holder = ProgressHolder()
        return if (transformer?.getProgress(holder) == Transformer.PROGRESS_STATE_AVAILABLE) holder.progress else -1
    }
    /** Main thread only. */
    fun cancel() {
        val promise = pending ?: return
        val file = output ?: return
        fail(file, promise, IllegalStateException("Сборка остановлена. Все куски на месте."))
    }
    private fun release() { overlay?.recycle(); overlay = null; busy.set(false) }
    private fun fail(file: File, promise: Promise, e: Exception) {
        unwatch(); transformer?.cancel(); transformer = null; pending = null; output = null
        file.delete(); release()
        val reason = generateSequence<Throwable>(e) { it.cause }.mapNotNull { it.message }.distinct().joinToString(": ")
        promise.reject("EXPORT", (e as? ExportException)?.let { "${it.errorCodeName}: $reason" } ?: reason, e)
    }
    fun close() {
        destroyed = true
        main.post {
            unwatch(); transformer?.cancel(); transformer = null; output?.delete()
            pending?.reject("CLOSED", "Обработка прервана; исходники сохранены", null)
            output = null; pending = null; io.shutdown()
        }
    }
}
