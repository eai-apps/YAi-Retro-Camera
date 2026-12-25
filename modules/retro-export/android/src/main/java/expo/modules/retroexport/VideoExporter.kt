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
    private var digits: Bitmap? = null
    private val fast = FastFilm()
    /** Which engine made the last part; tests look at it. */
    @Volatile internal var road = ""
    @Volatile internal var why = ""
    /** Returned by a finished step that has started another one instead of ending the work. */
    private object Later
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

        val ticks = options["ticks"] as? Map<*, *>
        digits = ticks?.let { text(it, "atlasUri") }?.let { BitmapFactory.decodeFile(files.privateFile(it).path) ?: error("Не удалось прочитать часы") }
        val title = { overlay?.let { RunningTitle(it, digits, ticks) } }

        val temp = File(target.parentFile, "$key.tmp")
        val bitrate = number(options, "bitrate", 0.0).toInt().takeIf { it in 1_000_000..80_000_000 } ?: if (maxOf(w, h) >= 3840) 45_000_000 else if (maxOf(w, h) >= 1920) 20_000_000 else 9_000_000
        val keep = { ->
            check(temp.renameTo(target)) { "Не удалось сохранить кусок" }
            val info = files.inspect(target)
            if (info["width"] != w || info["height"] != h) { target.delete(); error("Кодек изменил разрешение: ожидалось $w × $h, получено ${info["width"]} × ${info["height"]}. Исходники сохранены.") }
            info
        }
        // The long road through Media3: slower, but it digests everything.
        val long = { reason: Throwable? ->
            road = "long"; why = reason?.stackTraceToString()?.take(700) ?: ""
            if (reason != null) android.util.Log.w("RetroExport", "long road for ${key.take(8)}: ${reason.message}")
            run({ composePart(options, source, image, w, h, fps, speed, audio, look, title()) }, temp, promise, bitrate, 1, keep)
            Later
        }
        if (options["engine"] == "long") { long(null); return@begin }

        val began = android.os.SystemClock.elapsedRealtime()
        val length = number(options, "durationMs", 2000.0).toLong().coerceIn(40, 60_000)
        val start = if (image) 0L else number(options, "trimStartMs", 0.0).toLong().coerceAtLeast(0); val end = if (image) 0L else number(options, "trimEndMs", 0.0).toLong().let { if (it > start + 100) it else 0L }
        val silent = File(target.parentFile, "$key.pic"); val sound = File(target.parentFile, "$key.snd")
        val running = title()
        val picture = fast.start(FastFilm.Request(source, image, w, h, fps, speed, start * 1000, end * 1000, length * 1000, bitrate, look, running, silent))
        /** Waits for the picture, then puts both tracks into one file. */
        val marry = { makeSound: Boolean ->
            val problem = try { picture.get(); null } catch (e: java.util.concurrent.ExecutionException) { e.cause ?: e }
            try {
                if (problem is FastFilm.Stopped) throw problem
                if (problem != null) { sound.delete(); long(problem) } else {
                    if (makeSound) Silence.write(sound, AudioTools.length(silent) * 1000 + 30_000)
                    FilmGlue.join(listOf(silent), sound, temp)
                    road = "short"; why = ""
                    android.util.Log.i("RetroExport", "short road: ${key.take(8)} in ${android.os.SystemClock.elapsedRealtime() - began} ms")
                    keep()
                }
            } finally { silent.delete(); sound.delete(); running?.recycle() }
        }
        if (image || audio == "mute" || !AudioTools.hasSound(source)) { val made = marry(true); if (made !== Later) finish(promise, made); return@begin }
        // Sound is prepared at the same time as the picture: they use different parts of the phone.
        run({ Composition.Builder(EditedMediaItemSequence(listOf(composeSound(options, source, start, end, fps, speed, audio)))).build() }, sound, promise, 0, 1) { marry(false) }
    }
    private fun processors(options: Map<String, Any?>, fps: Float, speed: Float, audio: String): List<AudioProcessor> {
        val list = mutableListOf<AudioProcessor>(stereo(1f), SonicAudioProcessor().apply { setOutputSampleRateHz(48000); if (speed != 1f) setSpeed(speed) })
        if (audio == "vintage") list.add(CharacterAudioProcessor(options["sound"] as? Map<*, *> ?: emptyMap<String, Any>(), fps))
        return list
    }
    private fun cut(media: MediaItem.Builder, start: Long, end: Long) = media.apply {
        if (start > 0 || end > 0) setClippingConfiguration(MediaItem.ClippingConfiguration.Builder().setStartPositionMs(start).apply { if (end > 0) setEndPositionMs(end) }.build())
    }
    private fun composeSound(options: Map<String, Any?>, source: File, start: Long, end: Long, fps: Float, speed: Float, audio: String) =
        EditedMediaItem.Builder(cut(MediaItem.Builder().setUri(Uri.fromFile(source)), start, end).build()).setRemoveVideo(true).setEffects(Effects(processors(options, fps, speed, audio), emptyList())).build()

    /** Built anew for every attempt: effects and sound processors keep state and cannot be started twice. */
    private fun composePart(options: Map<String, Any?>, source: File, image: Boolean, w: Int, h: Int, fps: Float, speed: Float, audio: String, look: FilmLook, title: RunningTitle?): Composition {
        val video = mutableListOf<Effect>()
        if (speed != 1f && !image) video.add(SpeedChangeEffect(speed))
        video.add(Presentation.createForWidthAndHeight(w, h, Presentation.LAYOUT_SCALE_TO_FIT_WITH_CROP))
        title?.let {
            val placed = OverlaySettings.Builder().setScale(w.toFloat() / it.picture.width, h.toFloat() / it.picture.height).build()
            // Below the film effect: the date is exposed on the film and gets its grain and weave.
            video.add(OverlayEffect(listOf<androidx.media3.effect.TextureOverlay>(RunningOverlay(it, speed, placed))))
        }
        video.add(FilmGlEffect(look, fps) { alive() })

        val media = MediaItem.Builder().setUri(Uri.fromFile(source))
        val length = number(options, "durationMs", 2000.0).toLong().coerceIn(40, 60_000)
        if (image) media.setImageDurationMs(length)
        else {
            val start = number(options, "trimStartMs", 0.0).toLong().coerceAtLeast(0)
            val end = number(options, "trimEndMs", 0.0).toLong()
            cut(media, start, if (end > start + 100) end else 0L)
        }
        val item = EditedMediaItem.Builder(media.build()).setRemoveAudio(audio == "mute" || image).setEffects(Effects(processors(options, fps, speed, audio), video))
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
        check(glue || options["onlyGlue"] != true) { "Записи сделаны по-разному" }
        val temp = File(context.cacheDir, "retro_film_${UUID.randomUUID()}.mp4")
        // Only the sound goes through the library: gluing both tracks there could wait for itself for ever (seen on Android 10).
        val sound = File(context.cacheDir, "retro_sound_${UUID.randomUUID()}.m4a")
        val private = options["private"] == true
        run({ composeFilm(options, parts, total, !glue) }, if (glue) sound else temp, promise, 0, 1) {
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
    /** Two clips in one frame: one over the other or side by side. For phones that cannot open both cameras at once, and for reactions. */
    fun pair(options: Map<String, Any?>, promise: Promise) = begin(promise) {
        val first = files.privateFile(text(options, "first") ?: error("Неверный кусок")); val second = files.privateFile(text(options, "second") ?: error("Неверный кусок"))
        val (w, h) = size(options); val layout = text(options, "layout") ?: "pip"
        val (big, small) = DuoPlaces.of(layout, number(options, "corner", 1.0).toInt(), w, h)
        val length = minOf(files.inspect(first)["durationMs"] as Long, files.inspect(second)["durationMs"] as Long)
        val target = File(File(files.root, "chunks").apply { mkdirs() }, "${UUID.randomUUID()}.mp4"); val temp = File(context.cacheDir, "pair_${UUID.randomUUID()}.mp4")
        run({ composePair(listOf(first to big, second to small), w, h, length, text(options, "sound") ?: "both") }, temp, promise, if (maxOf(w, h) >= 1920) 20_000_000 else 9_000_000) {
            check(temp.renameTo(target)) { "Не удалось сохранить кусок" }; files.inspect(target)
        }
    }
    private fun composePair(clips: List<Pair<File, FloatArray>>, w: Int, h: Int, length: Long, sound: String): Composition {
        fun even(v: Float) = (v / 2).roundToInt() * 2
        val sequences = clips.mapIndexed { i, (file, place) ->
            val volume = if (sound == "both") .8f else if (sound == "first" && i == 0 || sound == "second" && i == 1) 1f else 0f
            val effects = mutableListOf<Effect>(Presentation.createForWidthAndHeight(even(place[2] * w), even(place[3] * h), Presentation.LAYOUT_SCALE_TO_FIT_WITH_CROP))
            if (place[4] > 0) effects.add(RoundedEffect(if (place[5] > .5f) .5f else place[4] * minOf(w, h) / minOf(place[2] * w, place[3] * h), minOf(w, h) * .006f / minOf(place[2] * w, place[3] * h)))
            EditedMediaItemSequence(listOf(EditedMediaItem.Builder(cut(MediaItem.Builder().setUri(Uri.fromFile(file)), 0, length).build()).setRemoveAudio(!AudioTools.hasSound(file))
                .setEffects(Effects(listOf<AudioProcessor>(stereo(volume), SonicAudioProcessor().apply { setOutputSampleRateHz(48000) }), effects)).build()))
        }
        // The compositor draws the first sequence on top, so the small picture goes first.
        return Composition.Builder(sequences.reversed()).setHdrMode(Composition.HDR_MODE_TONE_MAP_HDR_TO_SDR_USING_OPEN_GL).experimentalSetForceAudioTrack(true)
            .setVideoCompositorSettings(object : androidx.media3.effect.VideoCompositorSettings {
                override fun getOutputSize(inputSizes: List<androidx.media3.common.util.Size>) = androidx.media3.common.util.Size(w, h)
                override fun getOverlaySettings(inputId: Int, presentationTimeUs: Long): OverlaySettings {
                    val place = clips[clips.size - 1 - inputId].second
                    // Centre of the piece in the coordinates of the frame, -1..1.
                    return OverlaySettings.Builder().setBackgroundFrameAnchor((place[0] + place[2] / 2) * 2 - 1, (place[1] + place[3] / 2) * 2 - 1).build()
                }
            }).build()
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
                        io.execute { try { val made = done(); if (made !== Later) finish(promise, made) } catch (e: Exception) { release(); promise.reject("SAVE", e.message, e) } finally { target.delete() } }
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
        fast.progress.let { if (it >= 0) return it }
        val holder = ProgressHolder()
        return if (transformer?.getProgress(holder) == Transformer.PROGRESS_STATE_AVAILABLE) holder.progress else -1
    }
    /** Main thread only. */
    fun cancel() {
        fast.cancel()
        val promise = pending ?: return
        val file = output ?: return
        fail(file, promise, IllegalStateException("Сборка остановлена. Все куски на месте."))
    }
    private fun release() { overlay = null; digits = null; busy.set(false) }
    private fun fail(file: File, promise: Promise, e: Exception) {
        unwatch(); transformer?.cancel(); transformer = null; pending = null; output = null
        file.delete(); release()
        val reason = generateSequence<Throwable>(e) { it.cause }.mapNotNull { it.message }.distinct().joinToString(": ")
        promise.reject("EXPORT", (e as? ExportException)?.let { "${it.errorCodeName}: $reason" } ?: reason, e)
    }
    fun close() {
        destroyed = true
        fast.close()
        main.post {
            unwatch(); transformer?.cancel(); transformer = null; output?.delete()
            pending?.reject("CLOSED", "Обработка прервана; исходники сохранены", null)
            output = null; pending = null; io.shutdown()
        }
    }
}
