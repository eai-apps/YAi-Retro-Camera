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
import androidx.media3.effect.OverlayEffect
import androidx.media3.effect.OverlaySettings
import androidx.media3.effect.Presentation
import androidx.media3.transformer.*
import expo.modules.kotlin.Promise
import java.io.File
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.roundToInt

/** Joins clips into one film. Every clip keeps its own camera, frame rate, stamp and sound. */
@androidx.annotation.OptIn(UnstableApi::class)
class VideoExporter(private val context: Context, private val files: MediaFiles) {
    private class Clip(val file: File, val info: Map<String, Any>, val look: FilmLook, val fps: Float, val sound: Map<*, *>, val overlay: Bitmap?)
    private val main = Handler(Looper.getMainLooper())
    private val io = Executors.newSingleThreadExecutor()
    private val busy = AtomicBoolean(false)
    private var transformer: Transformer? = null
    private var pending: Promise? = null
    private var output: File? = null
    private var overlays: List<Bitmap> = emptyList()
    @Volatile private var destroyed = false

    fun export(options: Map<String, Any?>, promise: Promise) {
        if (!busy.compareAndSet(false, true)) { promise.reject("BUSY", "Сохранение уже выполняется", null); return }
        io.execute {
            try {
                val fragment = (options["fragmentShader"] as? String)?.takeIf { it.isNotBlank() } ?: FilmShaderSource.FRAGMENT
                val clips = (options["clips"] as? List<*>)?.map { raw ->
                    val clip = raw as? Map<*, *> ?: error("Неверный кусок")
                    val file = files.privateFile(clip["uri"] as? String ?: error("Неверный кусок"))
                    val overlay = (clip["overlayUri"] as? String)?.takeIf { it.isNotBlank() }?.let {
                        BitmapFactory.decodeFile(files.privateFile(it).path) ?: error("Не удалось прочитать титры")
                    }
                    Clip(file, files.inspect(file), FilmLook(clip["uniforms"] as? Map<*, *> ?: emptyMap<String, Any>(), fragment),
                        ((clip["fps"] as? Number)?.toFloat() ?: 30f).coerceIn(8f, 60f), clip["sound"] as? Map<*, *> ?: emptyMap<String, Any>(), overlay)
                } ?: error("Нет кусков")
                require(clips.isNotEmpty()) { "Нет кусков" }
                main.post { start(clips, options, promise) }
            } catch (e: Exception) { busy.set(false); promise.reject("EXPORT", e.message, e) }
        }
    }

    private fun start(clips: List<Clip>, options: Map<String, Any?>, promise: Promise) {
        overlays = clips.mapNotNull { it.overlay }
        if (destroyed) { release(); promise.reject("CLOSED", "Приложение закрыто", null); return }
        val out = File(context.cacheDir, "retro_export_${UUID.randomUUID()}.mp4")
        output = out; pending = promise
        try {
            val edge = when (options["quality"]) { "4k" -> 3840; "720" -> 1280; else -> 1920 }
            val first = clips[0].info
            val ratio = when (options["aspect"]) {
                "original" -> (first["width"] as Int).toDouble() / (first["height"] as Int)
                "1:1" -> 1.0; "16:9" -> 16.0 / 9; "3:4" -> 3.0 / 4; "4:3" -> 4.0 / 3; else -> 9.0 / 16
            }
            val w = if (ratio >= 1) edge else (edge * ratio / 2).roundToInt() * 2
            val h = if (ratio >= 1) (edge / ratio / 2).roundToInt() * 2 else edge
            val audio = options["audioMode"] as? String ?: "live"
            require(audio in listOf("live", "vintage", "mute"))
            val anyAudio = clips.any { it.info["hasAudio"] == true }
            val items = clips.map { clip ->
                val processors = mutableListOf<AudioProcessor>()
                if (audio != "mute") {
                    val mixing = ChannelMixingAudioProcessor()
                    mixing.putChannelMixingMatrix(ChannelMixingMatrix(1, 2, floatArrayOf(1f, 1f)))
                    mixing.putChannelMixingMatrix(ChannelMixingMatrix.create(2, 2))
                    processors.add(mixing)
                    processors.add(SonicAudioProcessor().apply { setOutputSampleRateHz(48000) })
                    if (audio == "vintage") processors.add(CharacterAudioProcessor(clip.sound, clip.fps))
                }
                val video = mutableListOf<Effect>()
                video.add(Presentation.createForWidthAndHeight(w, h, Presentation.LAYOUT_SCALE_TO_FIT_WITH_CROP))
                clip.overlay?.let {
                    val placed = OverlaySettings.Builder().setScale(w.toFloat() / it.width, h.toFloat() / it.height).build()
                    // Below the film effect: the date is exposed on the film and gets its grain and weave.
                    video.add(OverlayEffect(listOf<androidx.media3.effect.TextureOverlay>(BitmapOverlay.createStaticBitmapOverlay(it, placed))))
                }
                video.add(FilmGlEffect(clip.look, clip.fps))
                EditedMediaItem.Builder(MediaItem.fromUri(Uri.fromFile(clip.file))).setRemoveAudio(audio == "mute")
                    .setEffects(Effects(processors, video)).build()
            }
            val builder = Composition.Builder(EditedMediaItemSequence(items)).setHdrMode(Composition.HDR_MODE_TONE_MAP_HDR_TO_SDR_USING_OPEN_GL)
            if (audio != "mute" && anyAudio) builder.experimentalSetForceAudioTrack(true)
            val encoders = DefaultEncoderFactory.Builder(context).setEnableFallback(false)
                .setRequestedAudioEncoderSettings(AudioEncoderSettings.Builder().setBitrate(192000).build())
                .setRequestedVideoEncoderSettings(VideoEncoderSettings.Builder().setBitrate(if (edge >= 3840) 45000000 else if (edge >= 1920) 20000000 else 9000000).build()).build()
            transformer = Transformer.Builder(context).setLooper(Looper.getMainLooper()).setEncoderFactory(encoders)
                // A 4K frame on an old phone may take a while; slow is not broken.
                .setMaxDelayBetweenMuxerSamplesMs(120_000)
                .setVideoMimeType(MimeTypes.VIDEO_H264).setAudioMimeType(MimeTypes.AUDIO_AAC).addListener(object : Transformer.Listener {
                    override fun onCompleted(composition: Composition, result: ExportResult) {
                        transformer = null; pending = null; output = null
                        io.execute {
                            try {
                                val info = files.inspect(out)
                                check(info["width"] == w && info["height"] == h) { "Кодек изменил разрешение: ожидалось $w × $h, получено ${info["width"]} × ${info["height"]}. Исходники сохранены." }
                                check(audio == "mute" || !anyAudio || info["hasAudio"] == true) { "После склейки пропала звуковая дорожка. Исходники сохранены." }
                                val saved = files.save(out, true)
                                promise.resolve(mapOf("success" to true, "outputUri" to saved.toString(), "durationMs" to info.getValue("durationMs"),
                                    "width" to w, "height" to h, "hasAudio" to info.getValue("hasAudio"), "fileSizeBytes" to out.length()))
                            } catch (e: Exception) { promise.reject("SAVE", e.message, e) } finally {
                                out.delete(); File(out.parentFile, "${out.nameWithoutExtension}.jpg").delete(); release()
                            }
                        }
                    }
                    override fun onError(composition: Composition, result: ExportResult, exception: ExportException) = fail(out, promise, exception)
                }).build()
            transformer!!.start(builder.build(), out.path)
        } catch (e: Exception) { fail(out, promise, e) }
    }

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
    private fun release() { overlays.forEach { it.recycle() }; overlays = emptyList(); busy.set(false) }
    private fun fail(file: File, promise: Promise, e: Exception) {
        transformer?.cancel(); transformer = null; pending = null; output = null
        file.delete(); release()
        val reason = generateSequence<Throwable>(e) { it.cause }.mapNotNull { it.message }.distinct().joinToString(": ")
        promise.reject("EXPORT", (e as? ExportException)?.let { "${it.errorCodeName}: $reason" } ?: reason, e)
    }
    fun close() {
        destroyed = true
        main.post {
            transformer?.cancel(); transformer = null; output?.delete()
            pending?.reject("CLOSED", "Обработка прервана; исходники сохранены", null)
            output = null; pending = null; io.shutdown()
        }
    }
}
