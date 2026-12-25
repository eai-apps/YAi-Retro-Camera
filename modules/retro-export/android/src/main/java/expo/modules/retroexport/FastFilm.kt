package expo.modules.retroexport

import android.graphics.BitmapFactory
import android.graphics.SurfaceTexture
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMuxer
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.EGLContext
import android.opengl.EGLDisplay
import android.opengl.EGLExt
import android.opengl.EGLSurface
import android.opengl.GLES11Ext
import android.opengl.GLES20
import android.opengl.GLUtils
import android.os.Handler
import android.os.HandlerThread
import android.os.SystemClock
import android.view.Surface
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.Callable
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.Future
import java.util.concurrent.Semaphore
import java.util.concurrent.TimeUnit
import kotlin.math.floor
import kotlin.math.max

/**
 * The short road of a clip: phone's decoder -> two GPU passes -> phone's encoder, with nothing in between.
 * The first pass turns, crops and lays the titles, the second is the film. The GPU context and compiled films
 * live between clips. Whatever this road cannot do (HDR sources, a stubborn codec) throws, and the caller takes the long one.
 */
internal class FastFilm(private val context: android.content.Context) {
    class Request(
        val source: File, val image: Boolean, val width: Int, val height: Int, val fps: Float, val speed: Float, val startUs: Long, val endUs: Long, val lengthUs: Long,
        val bitrate: Int, val look: FilmLook, val title: RunningTitle?, val target: File, /** Cinema effect, 0..1. */ val depth: Float = 0f,
    )
    class Stopped : IllegalStateException("Сборка остановлена. Все куски на месте.")
    private val worker = Executors.newSingleThreadExecutor { Thread(it, "retro-film") }
    private var bench: Bench? = null
    @Volatile private var ticket = 0
    @Volatile var progress = -1; private set

    fun start(request: Request): Future<Unit> {
        val mine = ++ticket
        progress = 0
        return worker.submit(Callable {
            val alive = { if (mine != ticket) throw Stopped() }
            try {
                alive()
                val table = bench ?: Bench().also { bench = it }
                Job(context, table, request, alive) { if (mine == ticket) progress = it }.run()
            } catch (e: Throwable) {
                request.target.delete()
                // A broken context must not spoil the next clip.
                if (e !is Stopped) { runCatching { bench?.release() }; bench = null }
                throw e
            } finally { if (mine == ticket) progress = -1 }
        })
    }
    fun cancel() { ticket++; progress = -1 }
    fun close() { ticket++; worker.execute { runCatching { bench?.release() }; bench = null }; worker.shutdown() }

    /** GPU context that outlives single clips: a film is compiled once per session. */
    private class Bench {
        val display: EGLDisplay = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
        private val config: EGLConfig
        private val context: EGLContext
        private val idle: EGLSurface
        private val programs = object : LinkedHashMap<String, Int>(16, .75f, true) {
            override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, Int>): Boolean = (size > 10).also { if (it) GLES20.glDeleteProgram(eldest.value) }
        }
        val corners: ByteBuffer = ByteBuffer.allocateDirect(32).order(ByteOrder.nativeOrder()).also { it.asFloatBuffer().put(floatArrayOf(-1f, -1f, 1f, -1f, -1f, 1f, 1f, 1f)) }
        init {
            val version = IntArray(2)
            check(display != EGL14.EGL_NO_DISPLAY && EGL14.eglInitialize(display, version, 0, version, 1)) { "Видеочип недоступен" }
            val found = arrayOfNulls<EGLConfig>(1); val count = IntArray(1)
            val wanted = intArrayOf(EGL14.EGL_RED_SIZE, 8, EGL14.EGL_GREEN_SIZE, 8, EGL14.EGL_BLUE_SIZE, 8, EGL14.EGL_ALPHA_SIZE, 8, EGL14.EGL_RENDERABLE_TYPE, EGL14.EGL_OPENGL_ES2_BIT,
                EGL14.EGL_SURFACE_TYPE, EGL14.EGL_WINDOW_BIT or EGL14.EGL_PBUFFER_BIT, EGLExt.EGL_RECORDABLE_ANDROID, 1, EGL14.EGL_NONE)
            check(EGL14.eglChooseConfig(display, wanted, 0, found, 0, 1, count, 0) && count[0] > 0) { "Видеочип не умеет писать видео" }
            config = found[0]!!
            context = EGL14.eglCreateContext(display, config, EGL14.EGL_NO_CONTEXT, intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 2, EGL14.EGL_NONE), 0)
            check(context != EGL14.EGL_NO_CONTEXT) { "Видеочип занят" }
            idle = EGL14.eglCreatePbufferSurface(display, config, intArrayOf(EGL14.EGL_WIDTH, 1, EGL14.EGL_HEIGHT, 1, EGL14.EGL_NONE), 0)
            use(idle)
        }
        fun window(surface: Surface): EGLSurface = EGL14.eglCreateWindowSurface(display, config, surface, intArrayOf(EGL14.EGL_NONE), 0).also { check(it != EGL14.EGL_NO_SURFACE) { "Кодек не принял картинку" } }
        fun use(surface: EGLSurface) = check(EGL14.eglMakeCurrent(display, surface, surface, context)) { "Видеочип потерян" }
        fun rest() { use(idle) }
        fun program(vertex: String, fragment: String): Int = programs.getOrPut(vertex + fragment) {
            fun shader(kind: Int, text: String): Int {
                val id = GLES20.glCreateShader(kind); val ok = IntArray(1)
                GLES20.glShaderSource(id, text); GLES20.glCompileShader(id); GLES20.glGetShaderiv(id, GLES20.GL_COMPILE_STATUS, ok, 0)
                if (ok[0] == 0) { val log = GLES20.glGetShaderInfoLog(id); GLES20.glDeleteShader(id); error("Эффект не собран: $log") }
                return id
            }
            val v = shader(GLES20.GL_VERTEX_SHADER, vertex); val f = shader(GLES20.GL_FRAGMENT_SHADER, fragment)
            val id = GLES20.glCreateProgram(); val ok = IntArray(1)
            GLES20.glAttachShader(id, v); GLES20.glAttachShader(id, f); GLES20.glBindAttribLocation(id, 0, "aFramePosition"); GLES20.glLinkProgram(id)
            GLES20.glGetProgramiv(id, GLES20.GL_LINK_STATUS, ok, 0); GLES20.glDeleteShader(v); GLES20.glDeleteShader(f)
            check(ok[0] != 0) { "Эффект не собран: ${GLES20.glGetProgramInfoLog(id)}" }
            id
        }
        fun release() {
            EGL14.eglMakeCurrent(display, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT)
            EGL14.eglDestroySurface(display, idle); EGL14.eglDestroyContext(display, context); EGL14.eglReleaseThread()
        }
    }

    private class Job(private val context: android.content.Context, private val bench: Bench, private val r: Request, private val alive: () -> Unit, private val report: (Int) -> Unit) {
        // Encoders are at home with pictures lying on their side; the file only notes the turn.
        private val turned = r.height > r.width
        private val codecWidth = max(r.width, r.height).let { if (turned) it else r.width }
        private val codecHeight = if (turned) r.width else r.height
        private val textures = mutableListOf<Int>()
        private var frameBuffer = 0; private var prepared = 0; private var titleTexture = 0
        private var place = 0; private var film = 0
        private var portrait: Portrait? = null; private var picture = 0
        private lateinit var target: EGLSurface
        private var exposed = Long.MIN_VALUE
        private var drawn = 0
        private val thread = HandlerThread("retro-codec").apply { start() }
        private val writer = Writer(r, codecWidth, codecHeight, turned, Handler(thread.looper))

        fun run() {
            var window: EGLSurface? = null
            try {
                writer.start()
                window = bench.window(writer.surface); target = window
                bench.use(target)
                prepare()
                if (r.image) photo() else clip()
                check(drawn > 0) { "В куске не нашлось кадров" }
                writer.finish(if (r.image) r.lengthUs else 0L)
            } finally {
                portrait?.release()
                GLES20.glDeleteTextures(textures.size, textures.toIntArray(), 0)
                if (frameBuffer != 0) GLES20.glDeleteFramebuffers(1, intArrayOf(frameBuffer), 0)
                runCatching { bench.rest() }
                window?.let { EGL14.eglDestroySurface(bench.display, it) }
                writer.close(); thread.quitSafely()
            }
        }
        private fun texture(target: Int): Int {
            val id = IntArray(1); GLES20.glGenTextures(1, id, 0); textures.add(id[0]); GLES20.glBindTexture(target, id[0])
            for ((name, value) in listOf(GLES20.GL_TEXTURE_MIN_FILTER to GLES20.GL_LINEAR, GLES20.GL_TEXTURE_MAG_FILTER to GLES20.GL_LINEAR, GLES20.GL_TEXTURE_WRAP_S to GLES20.GL_CLAMP_TO_EDGE, GLES20.GL_TEXTURE_WRAP_T to GLES20.GL_CLAMP_TO_EDGE))
                GLES20.glTexParameteri(target, name, value)
            return id[0]
        }
        private fun prepare() {
            prepared = texture(GLES20.GL_TEXTURE_2D)
            GLES20.glTexImage2D(GLES20.GL_TEXTURE_2D, 0, GLES20.GL_RGBA, r.width, r.height, 0, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, null)
            val id = IntArray(1); GLES20.glGenFramebuffers(1, id, 0); frameBuffer = id[0]
            GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, frameBuffer)
            GLES20.glFramebufferTexture2D(GLES20.GL_FRAMEBUFFER, GLES20.GL_COLOR_ATTACHMENT0, GLES20.GL_TEXTURE_2D, prepared, 0)
            check(GLES20.glCheckFramebufferStatus(GLES20.GL_FRAMEBUFFER) == GLES20.GL_FRAMEBUFFER_COMPLETE) { "Не хватило видеопамяти" }
            r.title?.let { it.at(0.0); titleTexture = texture(GLES20.GL_TEXTURE_2D); GLUtils.texImage2D(GLES20.GL_TEXTURE_2D, 0, it.picture, 0) }
            place = bench.program(PLACE_VERTEX, placeFragment(!r.image, r.title != null))
            film = bench.program(FILM_VERTEX, r.look.fragment)
            picture = prepared
            if (r.depth > 0f) portrait = Portrait(context, r.width, r.height, r.depth)
            GLES20.glEnableVertexAttribArray(0); bench.corners.position(0)
            GLES20.glVertexAttribPointer(0, 2, GLES20.GL_FLOAT, false, 8, bench.corners)
            GLES20.glDisable(GLES20.GL_BLEND); GLES20.glDisable(GLES20.GL_DEPTH_TEST)
        }
        /** Upright output point -> point of the source picture, as two rows of a 2x3 matrix. */
        private fun map(sourceWidth: Int, sourceHeight: Int, rotation: Int, texture: FloatArray?): FloatArray {
            val upright = rotation % 180 != 0
            val own = (if (upright) sourceHeight else sourceWidth).toFloat() / (if (upright) sourceWidth else sourceHeight); val want = r.width.toFloat() / r.height
            val cw = if (own > want) want / own else 1f; val ch = if (own > want) 1f else own / want
            val x = floatArrayOf(cw, 0f, (1 - cw) / 2); val y = floatArrayOf(0f, ch, (1 - ch) / 2)
            fun minus(a: FloatArray) = floatArrayOf(-a[0], -a[1], 1 - a[2])
            val (sx, sy) = when (rotation) { 90 -> y to minus(x); 180 -> minus(x) to minus(y); 270 -> minus(y) to x; else -> x to y }
            if (texture == null) return sx + sy
            // SurfaceTexture counts from the bottom and may crop the padding of the codec.
            val up = minus(sy)
            fun row(i: Int) = FloatArray(3) { k -> texture[i] * sx[k] + texture[4 + i] * up[k] + if (k == 2) texture[12 + i] else 0f }
            return row(0) + row(1)
        }
        private fun lay(kind: Int, source: Int, m: FloatArray) {
            GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, frameBuffer); GLES20.glViewport(0, 0, r.width, r.height)
            GLES20.glUseProgram(place)
            GLES20.glActiveTexture(GLES20.GL_TEXTURE0); GLES20.glBindTexture(kind, source)
            GLES20.glUniform1i(GLES20.glGetUniformLocation(place, "uSource"), 0)
            GLES20.glUniform3f(GLES20.glGetUniformLocation(place, "uMapX"), m[0], m[1], m[2]); GLES20.glUniform3f(GLES20.glGetUniformLocation(place, "uMapY"), m[3], m[4], m[5])
            if (titleTexture != 0) { GLES20.glActiveTexture(GLES20.GL_TEXTURE1); GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, titleTexture); GLES20.glUniform1i(GLES20.glGetUniformLocation(place, "uTitle"), 1) }
            GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
            portrait?.let { picture = it.develop(prepared) }
        }
        /** True when the clock on the title moved and the picture has to be laid again. */
        private fun tick(us: Long): Boolean {
            val title = r.title ?: return false
            if (!title.at(us / 1e6 * r.speed)) return false
            GLES20.glActiveTexture(GLES20.GL_TEXTURE1); GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, titleTexture)
            GLUtils.texSubImage2D(GLES20.GL_TEXTURE_2D, 0, 0, 0, title.picture)
            return true
        }
        private fun expose(us: Long) {
            GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0); GLES20.glViewport(0, 0, codecWidth, codecHeight)
            GLES20.glUseProgram(film)
            GLES20.glActiveTexture(GLES20.GL_TEXTURE0); GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, picture)
            fun put(name: String, value: Float) { val at = GLES20.glGetUniformLocation(film, name); if (at >= 0) GLES20.glUniform1f(at, value) }
            GLES20.glUniform1i(GLES20.glGetUniformLocation(film, "uTexSampler"), 0)
            GLES20.glUniform2f(GLES20.glGetUniformLocation(film, "uCanvas"), r.width.toFloat(), r.height.toFloat())
            GLES20.glUniform1f(GLES20.glGetUniformLocation(film, "uTurned"), if (turned) 1f else 0f)
            put("uTime", ((us / 1000L) % 600_000L) / 1000f)
            if (drawn == 0) { FilmShaderSource.names.forEachIndexed { i, name -> put(name, r.look.values[i]) }; r.look.extra.forEach { (name, value) -> put(name, value) } }
            GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
            val problem = GLES20.glGetError(); check(problem == GLES20.GL_NO_ERROR) { "Ошибка видеочипа $problem" }
            EGLExt.eglPresentationTimeANDROID(bench.display, target, us * 1000)
            check(EGL14.eglSwapBuffers(bench.display, target)) { "Кодек не принял кадр" }
            writer.sent(); drawn++
        }
        /** Film cameras expose 16-24 times a second; a sped-up clip never needs more than the screen can show. */
        private fun due(us: Long): Boolean {
            val rate = if (r.fps < 29f) r.fps else 60f
            val step = floor(us * rate / 1e6 + .02).toLong()
            if (step == exposed) return false
            exposed = step; return true
        }
        private fun photo() {
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }; BitmapFactory.decodeFile(r.source.path, bounds)
            // Between one and two times the picture on the film: neither blurred nor shimmering.
            val spare = minOf(bounds.outWidth.toFloat() / r.width, bounds.outHeight.toFloat() / r.height)
            var sample = 1; while (spare / sample >= 2f || max(bounds.outWidth, bounds.outHeight) / sample > 4096) sample *= 2
            val bitmap = BitmapFactory.decodeFile(r.source.path, BitmapFactory.Options().apply { inSampleSize = sample }) ?: error("Не удалось прочитать фото")
            val source = texture(GLES20.GL_TEXTURE_2D)
            GLUtils.texImage2D(GLES20.GL_TEXTURE_2D, 0, bitmap, 0)
            val m = map(bitmap.width, bitmap.height, 0, null); bitmap.recycle()
            val count = max(1, (r.lengthUs * 30 / 1_000_000.0).let { Math.round(it).toInt() })
            for (i in 0 until count) {
                alive()
                val us = i * 1_000_000L / 30
                if (!due(us)) continue
                val moved = tick(us)
                if (drawn == 0 || moved) lay(GLES20.GL_TEXTURE_2D, source, m)
                expose(us); report(i * 100 / count)
            }
        }
        private fun clip() {
            val reader = MediaExtractor(); var decoder: MediaCodec? = null; var surface: Surface? = null; var stream: SurfaceTexture? = null
            try {
                reader.setDataSource(r.source.path)
                val track = (0 until reader.trackCount).firstOrNull { reader.getTrackFormat(it).getString(MediaFormat.KEY_MIME)!!.startsWith("video/") } ?: error("В куске нет изображения")
                val format = reader.getTrackFormat(track); reader.selectTrack(track)
                fun number(key: String, fallback: Int) = if (format.containsKey(key)) format.getInteger(key) else fallback
                val transfer = number(MediaFormat.KEY_COLOR_TRANSFER, MediaFormat.COLOR_TRANSFER_SDR_VIDEO)
                check(transfer != MediaFormat.COLOR_TRANSFER_ST2084 && transfer != MediaFormat.COLOR_TRANSFER_HLG) { "Источник HDR" }
                val rotation = number(MediaFormat.KEY_ROTATION, 0); val width = format.getInteger(MediaFormat.KEY_WIDTH); val height = format.getInteger(MediaFormat.KEY_HEIGHT)
                val length = if (format.containsKey(MediaFormat.KEY_DURATION)) format.getLong(MediaFormat.KEY_DURATION) else 0L
                // The turn is made here, so that every phone does it the same way.
                format.setInteger(MediaFormat.KEY_ROTATION, 0)
                val source = texture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES); val frames = Semaphore(0)
                stream = SurfaceTexture(source).apply { setDefaultBufferSize(width, height); setOnFrameAvailableListener({ frames.release() }, Handler(thread.looper)) }
                surface = Surface(stream)
                val mime = format.getString(MediaFormat.KEY_MIME)!!
                decoder = openCodec({ MediaCodec.createDecoderByType(mime) }, format, max(width, height)) { codec, f -> codec.configure(f, surface, null, 0) }
                decoder.start()
                if (r.startUs > 0) reader.seekTo(r.startUs, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
                val end = if (r.endUs > 0) r.endUs else Long.MAX_VALUE / 2; val shown = (if (r.endUs > 0) r.endUs else length) - r.startUs
                val info = MediaCodec.BufferInfo(); val matrix = FloatArray(16); var fed = false; var over = false; var heard = SystemClock.elapsedRealtime()
                while (!over) {
                    alive()
                    while (!fed) {
                        val slot = decoder.dequeueInputBuffer(0); if (slot < 0) break
                        val size = reader.readSampleData(decoder.getInputBuffer(slot)!!, 0)
                        if (size < 0 || reader.sampleTime > end + 500_000) { decoder.queueInputBuffer(slot, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM); fed = true }
                        else { decoder.queueInputBuffer(slot, 0, size, reader.sampleTime, 0); reader.advance() }
                    }
                    val slot = decoder.dequeueOutputBuffer(info, 8_000)
                    if (slot < 0) { check(SystemClock.elapsedRealtime() - heard < STALL_MS) { "Декодер телефона молчит" }; continue }
                    heard = SystemClock.elapsedRealtime()
                    if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) over = true
                    val at = info.presentationTimeUs; val us = ((at - r.startUs) / r.speed).toLong()
                    if (at >= end) { decoder.releaseOutputBuffer(slot, false); break }
                    // Only the closing buffer may be empty; the size of a picture drawn on a surface says nothing.
                    if (over && info.size <= 0 || at < r.startUs || !due(us)) { decoder.releaseOutputBuffer(slot, false); continue }
                    decoder.releaseOutputBuffer(slot, true)
                    check(frames.tryAcquire(STALL_MS, TimeUnit.MILLISECONDS)) { "Кадр потерялся" }
                    stream.updateTexImage(); stream.getTransformMatrix(matrix)
                    tick(us); lay(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, source, map(width, height, rotation, matrix)); expose(us)
                    if (shown > 0) report(((at - r.startUs) * 100 / shown).toInt().coerceIn(0, 100))
                }
            } finally {
                decoder?.let { runCatching { it.stop() }; it.release() }
                surface?.release(); stream?.release(); reader.release()
            }
        }
    }

    /** Encoder and file. Works on its own thread, so the GPU never waits for the disk. */
    private class Writer(private val r: Request, private val width: Int, private val height: Int, turned: Boolean, private val handler: Handler) {
        private val muxer = MediaMuxer(r.target.path, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4).apply { if (turned) setOrientationHint(90) }
        private var codec: MediaCodec? = null
        private var track = -1; private var started = false; private var last = 0L
        private val ended = CountDownLatch(1)
        /** Pictures given to the encoder and not written yet; a small queue keeps the memory of old phones free. */
        private val room = Semaphore(QUEUE)
        @Volatile private var problem: Exception? = null
        lateinit var surface: Surface; private set
        fun start() {
            val format = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, width, height).apply {
                setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface); setInteger(MediaFormat.KEY_BIT_RATE, r.bitrate)
                setInteger(MediaFormat.KEY_FRAME_RATE, 30); setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1); setInteger(MediaFormat.KEY_MAX_B_FRAMES, 0)
                setInteger(MediaFormat.KEY_COLOR_STANDARD, MediaFormat.COLOR_STANDARD_BT709); setInteger(MediaFormat.KEY_COLOR_RANGE, MediaFormat.COLOR_RANGE_LIMITED)
                setInteger(MediaFormat.KEY_COLOR_TRANSFER, MediaFormat.COLOR_TRANSFER_SDR_VIDEO)
            }
            val made = openCodec({ MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC) }, format, max(width, height)) { c, f ->
                c.setCallback(object : MediaCodec.Callback() {
                    override fun onInputBufferAvailable(codec: MediaCodec, index: Int) {}
                    override fun onOutputFormatChanged(codec: MediaCodec, format: MediaFormat) = guard { if (track < 0) { track = muxer.addTrack(format); muxer.start(); started = true } }
                    override fun onOutputBufferAvailable(codec: MediaCodec, index: Int, info: MediaCodec.BufferInfo) = guard {
                        val data = codec.getOutputBuffer(index)!!
                        if (info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG == 0 && info.size > 0) { muxer.writeSampleData(track, data, info); last = info.presentationTimeUs; room.release() }
                        codec.releaseOutputBuffer(index, false)
                        if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) ended.countDown()
                    }
                    override fun onError(codec: MediaCodec, e: MediaCodec.CodecException) = fail(e)
                }, handler)
                c.configure(f, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            }
            codec = made; surface = made.createInputSurface(); made.start()
        }
        private fun guard(work: () -> Unit) { if (problem == null) try { work() } catch (e: Exception) { fail(e) } }
        private fun fail(e: Exception) { problem = e; ended.countDown(); room.release(QUEUE) }
        fun sent() { check(room.tryAcquire(STALL_MS, TimeUnit.MILLISECONDS)) { "Кодировщик телефона молчит" }; problem?.let { throw it } }
        /** [lengthUs] is the exact end of a still; a clip ends with its own last frame. */
        fun finish(lengthUs: Long) {
            codec!!.signalEndOfInputStream()
            check(ended.await(STALL_MS, TimeUnit.MILLISECONDS)) { "Кодировщик телефона не закончил файл" }
            problem?.let { throw it }
            if (lengthUs > last) muxer.writeSampleData(track, ByteBuffer.allocateDirect(1), MediaCodec.BufferInfo().apply { set(0, 0, lengthUs, MediaCodec.BUFFER_FLAG_END_OF_STREAM) })
            muxer.stop(); started = false
        }
        fun close() {
            codec?.let { runCatching { it.stop() }; it.release() }
            if (::surface.isInitialized) surface.release()
            if (started) runCatching { muxer.stop() }
            runCatching { muxer.release() }
        }
    }

    private companion object {
        const val STALL_MS = 15_000L
        const val QUEUE = 12
        /** Full speed first; a codec that refuses the hint is opened plainly. */
        fun openCodec(make: () -> MediaCodec, format: MediaFormat, edge: Int, configure: (MediaCodec, MediaFormat) -> Unit): MediaCodec {
            for (hurry in listOf(true, false)) {
                val codec = make()
                try {
                    configure(codec, MediaFormat(format).apply { if (hurry) { setInteger(MediaFormat.KEY_PRIORITY, 1); setInteger(MediaFormat.KEY_OPERATING_RATE, if (edge > 2000) 120 else 240) } })
                    return codec
                } catch (e: Exception) { codec.release(); if (!hurry) throw e }
            }
            error("Кодек недоступен")
        }
        const val PLACE_VERTEX = """
attribute vec4 aFramePosition;
varying vec2 vAt;
void main() { gl_Position = vec4(aFramePosition.xy, 0.0, 1.0); vAt = vec2(aFramePosition.x * 0.5 + 0.5, 0.5 - aFramePosition.y * 0.5); }
"""
        fun placeFragment(live: Boolean, title: Boolean) = (if (live) "#extension GL_OES_EGL_image_external : require\n" else "") + """
precision highp float;
varying vec2 vAt;
uniform ${if (live) "samplerExternalOES" else "sampler2D"} uSource;
uniform vec3 uMapX;
uniform vec3 uMapY;
${if (title) "uniform sampler2D uTitle;" else ""}
void main() {
    vec3 at = vec3(vAt, 1.0);
    vec3 col = texture2D(uSource, vec2(dot(uMapX, at), dot(uMapY, at))).rgb;
    ${if (title) "vec4 t = texture2D(uTitle, vAt); col = col * (1.0 - t.a) + t.rgb;" else ""}
    gl_FragColor = vec4(col, 1.0);
}
"""
        /** Same picture coordinates as everywhere, only the sheet itself may lie on its side. */
        const val FILM_VERTEX = """
attribute vec4 aFramePosition;
varying vec2 vTexSamplingCoord;
uniform float uTurned;
void main() {
    vec2 p = aFramePosition.xy;
    gl_Position = vec4(uTurned > 0.5 ? vec2(-p.y, p.x) : p, 0.0, 1.0);
    vTexSamplingCoord = p * 0.5 + 0.5;
}
"""
    }
}
