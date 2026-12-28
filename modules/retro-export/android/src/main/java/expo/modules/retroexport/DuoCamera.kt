package expo.modules.retroexport

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.SurfaceTexture
import android.hardware.camera2.CameraCaptureSession
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraDevice
import android.hardware.camera2.CameraManager
import android.hardware.camera2.CaptureRequest
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.MediaMuxer
import android.media.MediaRecorder
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.EGLContext
import android.opengl.EGLDisplay
import android.opengl.EGLExt
import android.opengl.EGLSurface
import android.opengl.GLES11Ext
import android.opengl.GLES20
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import android.util.Log
import android.util.Size
import android.view.Surface
import android.view.TextureView
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.math.abs
import kotlin.math.max

/** How two pictures share one frame. Both the live camera and the film of two clips use the same places. */
internal object DuoPlaces {
    /** left, bottom, width, height in 0..1 from the lower left corner, then corner radius as a part of the short side of the frame, then 1 for a circle. */
    fun of(layout: String, corner: Int, width: Int, height: Int): Pair<FloatArray, FloatArray> {
        val whole = floatArrayOf(0f, 0f, 1f, 1f, 0f, 0f)
        return when (layout) {
            "rows" -> floatArrayOf(0f, .5f, 1f, .5f, 0f, 0f) to floatArrayOf(0f, 0f, 1f, .5f, 0f, 0f)
            "sides" -> floatArrayOf(0f, 0f, .5f, 1f, 0f, 0f) to floatArrayOf(.5f, 0f, .5f, 1f, 0f, 0f)
            else -> {
                val round = layout == "round"; val short = minOf(width, height).toFloat()
                val w = short * (if (round) .36f else .32f) / width; val h = short * (if (round) .36f else .32f * 4 / 3) / height
                val gapX = short * .045f / width; val gapY = short * .045f / height
                // 0..3 are the corners, 100 and more is a place chosen by the finger: see duoSpot in src/engine/duo.ts.
                val u = if (corner < 100) (corner % 2).toFloat() else ((corner - 100) % 101) / 100f
                val v = if (corner < 100) (if (corner < 2) 0f else 1f) else ((corner - 100) / 101) / 100f
                val left = gapX + (1 - 2 * gapX - w) * u
                // Corners 0 and 1 are at the top, 2 and 3 at the bottom. Room is left for the date line below.
                val top = 1 - gapY - h; val low = gapY + .1f
                val bottom = top + (low - top) * v
                whole to floatArrayOf(left, bottom, w, h, if (round) 1f else .03f, if (round) 1f else 0f)
            }
        }
    }
}

/**
 * Both cameras of the phone in one picture: seen live, recorded into one file, swapped on the fly.
 * Not every phone may open two cameras at once; then [onProblem] says "one" and the app films by turns.
 */
@SuppressLint("ViewConstructor")
class DuoCameraView(context: Context, @Suppress("UNUSED_PARAMETER") appContext: AppContext) : TextureView(context), TextureView.SurfaceTextureListener {
    val onReady by EventDispatcher()
    val onProblem by EventDispatcher()
    private val main = Handler(Looper.getMainLooper())
    private var engine: DuoEngine? = null
    var layout = "pip"; set(v) { field = v; engine?.layout = v }
    var corner = 1; set(v) { field = v; engine?.corner = v }
    var swapped = false; set(v) { field = v; engine?.swapped = v }
    var ratio = 9f / 16f
    var active = true; set(v) { if (field == v) return; field = v; if (v) open() else shut() }
    init { surfaceTextureListener = this; isOpaque = true; current = this }

    override fun onSurfaceTextureAvailable(surface: SurfaceTexture, width: Int, height: Int) { open() }
    override fun onSurfaceTextureSizeChanged(surface: SurfaceTexture, width: Int, height: Int) { engine?.resized() }
    override fun onSurfaceTextureUpdated(surface: SurfaceTexture) {}
    override fun onSurfaceTextureDestroyed(surface: SurfaceTexture): Boolean { shut(); if (current === this) current = null; return true }
    private fun open() {
        val surface = surfaceTexture ?: return
        if (!active || engine != null || width == 0) return
        val w: Int; val h: Int
        if (ratio <= 1) { w = 1080; h = (1080 / ratio / 2).toInt() * 2 } else { h = 1080; w = (1080 * ratio / 2).toInt() * 2 }
        engine = DuoEngine(context.applicationContext, surface, w, h, { main.post { onReady(mapOf()) } }) { kind, words ->
            main.post { shut(); onProblem(mapOf("kind" to kind, "message" to words)) }
        }.also { it.layout = layout; it.corner = corner; it.swapped = swapped; it.start() }
    }
    private fun shut() { engine?.close(); engine = null }
    internal fun engine() = engine ?: error("Две камеры ещё не готовы")
    companion object { @Volatile internal var current: DuoCameraView? = null }
}

internal class DuoEngine(private val context: Context, private val screen: SurfaceTexture, private val width: Int, private val height: Int, private val ready: () -> Unit, private val problem: (String, String) -> Unit) {
    @Volatile var layout = "pip"; @Volatile var corner = 1; @Volatile var swapped = false
    private val thread = HandlerThread("retro-duo").apply { start() }
    private val hand = Handler(thread.looper)
    private val manager = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
    private inner class Eye(val front: Boolean) {
        var device: CameraDevice? = null; var session: CameraCaptureSession? = null; var texture = 0
        lateinit var surface: SurfaceTexture; var size = Size(1280, 720); val matrix = FloatArray(16); @Volatile var fresh = false; var seen = false
        var tries = 0; var turned = true
    }
    private val back = Eye(false); private val face = Eye(true)
    private var display: EGLDisplay = EGL14.EGL_NO_DISPLAY; private var gl: EGLContext = EGL14.EGL_NO_CONTEXT; private lateinit var config: EGLConfig
    private var window: EGLSurface = EGL14.EGL_NO_SURFACE; private var program = 0
    private val corners = ByteBuffer.allocateDirect(32).order(ByteOrder.nativeOrder()).also { it.asFloatBuffer().put(floatArrayOf(0f, 0f, 1f, 0f, 0f, 1f, 1f, 1f)) }
    @Volatile private var closed = false
    private var told = false
    private var lastDraw = 0L
    @Volatile private var tape: Tape? = null
    private var wanted: ((Bitmap) -> Unit)? = null

    fun start() = hand.post { guard { setup(); open(back) } }
    fun resized() = Unit
    private fun guard(work: () -> Unit) { try { if (!closed) work() } catch (e: Throwable) { Log.w("RetroExport", "duo", e); if (!closed) problem("error", e.message ?: "Камера не ответила") } }

    private fun setup() {
        display = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
        check(EGL14.eglInitialize(display, IntArray(2), 0, IntArray(2), 0)) { "Видеочип недоступен" }
        val found = arrayOfNulls<EGLConfig>(1); val count = IntArray(1)
        check(EGL14.eglChooseConfig(display, intArrayOf(EGL14.EGL_RED_SIZE, 8, EGL14.EGL_GREEN_SIZE, 8, EGL14.EGL_BLUE_SIZE, 8, EGL14.EGL_ALPHA_SIZE, 8, EGL14.EGL_RENDERABLE_TYPE, EGL14.EGL_OPENGL_ES2_BIT, EGLExt.EGL_RECORDABLE_ANDROID, 1, EGL14.EGL_NONE), 0, found, 0, 1, count, 0) && count[0] > 0) { "Видеочип не умеет писать видео" }
        config = found[0]!!
        gl = EGL14.eglCreateContext(display, config, EGL14.EGL_NO_CONTEXT, intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 2, EGL14.EGL_NONE), 0)
        check(gl != EGL14.EGL_NO_CONTEXT) { "Видеочип занят" }
        window = surfaceFor(screen); use(window)
        fun shader(kind: Int, text: String): Int { val id = GLES20.glCreateShader(kind); val ok = IntArray(1); GLES20.glShaderSource(id, text); GLES20.glCompileShader(id); GLES20.glGetShaderiv(id, GLES20.GL_COMPILE_STATUS, ok, 0); check(ok[0] != 0) { GLES20.glGetShaderInfoLog(id) }; return id }
        program = GLES20.glCreateProgram(); GLES20.glAttachShader(program, shader(GLES20.GL_VERTEX_SHADER, VERTEX)); GLES20.glAttachShader(program, shader(GLES20.GL_FRAGMENT_SHADER, FRAGMENT))
        GLES20.glBindAttribLocation(program, 0, "aAt"); GLES20.glLinkProgram(program); val ok = IntArray(1); GLES20.glGetProgramiv(program, GLES20.GL_LINK_STATUS, ok, 0); check(ok[0] != 0) { GLES20.glGetProgramInfoLog(program) }
        for (eye in listOf(back, face)) {
            val id = IntArray(1); GLES20.glGenTextures(1, id, 0); eye.texture = id[0]; GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, id[0])
            for ((k, v) in listOf(GLES20.GL_TEXTURE_MIN_FILTER to GLES20.GL_LINEAR, GLES20.GL_TEXTURE_MAG_FILTER to GLES20.GL_LINEAR, GLES20.GL_TEXTURE_WRAP_S to GLES20.GL_CLAMP_TO_EDGE, GLES20.GL_TEXTURE_WRAP_T to GLES20.GL_CLAMP_TO_EDGE)) GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, k, v)
            eye.surface = SurfaceTexture(id[0]); eye.surface.setOnFrameAvailableListener({ eye.fresh = true; hand.post { guard { draw() } } }, hand)
        }
    }
    private fun surfaceFor(target: Any): EGLSurface = EGL14.eglCreateWindowSurface(display, config, target, intArrayOf(EGL14.EGL_NONE), 0).also { check(it != EGL14.EGL_NO_SURFACE) { "Экран не принял картинку" } }
    private fun use(surface: EGLSurface) = check(EGL14.eglMakeCurrent(display, surface, surface, gl)) { "Видеочип потерян" }

    @SuppressLint("MissingPermission")
    private fun open(eye: Eye) {
        check(context.checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) { "Нет доступа к камере телефона" }
        val side = if (eye.front) CameraCharacteristics.LENS_FACING_FRONT else CameraCharacteristics.LENS_FACING_BACK
        val id = manager.cameraIdList.firstOrNull { manager.getCameraCharacteristics(it).get(CameraCharacteristics.LENS_FACING) == side } ?: run { problem("one", "На телефоне одна камера"); return }
        val traits = manager.getCameraCharacteristics(id)
        // Two streams at once are heavy: HD from each camera is what most phones promise.
        val sizes = traits.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP)!!.getOutputSizes(SurfaceTexture::class.java)
        eye.size = sizes.filter { it.width <= 1920 && it.width * 9 == it.height * 16 }.minByOrNull { abs(it.width - 1280) } ?: sizes.filter { it.width <= 1920 }.maxByOrNull { it.width.toLong() * it.height } ?: sizes[0]
        eye.turned = (traits.get(CameraCharacteristics.SENSOR_ORIENTATION) ?: 90) % 180 != 0
        eye.surface.setDefaultBufferSize(eye.size.width, eye.size.height)
        val lost = { code: Int ->
            // The usual viewfinder may still be letting its camera go.
            if (!closed) if (eye.tries++ < (if (eye.front) 3 else 12)) hand.postDelayed({ guard { open(eye) } }, 350)
            else if (eye.front && back.device != null) problem("one", "Этот телефон не открывает две камеры сразу ($code)") else problem("error", "Камера занята ($code)")
        }
        try {
            manager.openCamera(id, object : CameraDevice.StateCallback() {
                override fun onOpened(camera: CameraDevice) { if (closed) { camera.close(); return }; eye.device = camera; guard { film(eye, camera, traits) } }
                override fun onDisconnected(camera: CameraDevice) { camera.close(); if (eye.device === camera) eye.device = null; if (!closed && told) problem("error", "Другая программа забрала камеру") else if (!closed) { if (eye.front || back.seen) problem("one", "Этот телефон не открывает две камеры сразу") else lost(0) } }
                override fun onError(camera: CameraDevice, error: Int) { camera.close(); if (eye.device === camera) eye.device = null; lost(error) }
            }, hand)
        } catch (e: android.hardware.camera2.CameraAccessException) { lost(e.reason) }
    }
    @Suppress("DEPRECATION")
    private fun film(eye: Eye, camera: CameraDevice, traits: CameraCharacteristics) {
        val surface = Surface(eye.surface)
        camera.createCaptureSession(listOf(surface), object : CameraCaptureSession.StateCallback() {
            override fun onConfigured(session: CameraCaptureSession) = guard {
                eye.session = session
                val request = camera.createCaptureRequest(CameraDevice.TEMPLATE_RECORD); request.addTarget(surface)
                val modes = traits.get(CameraCharacteristics.CONTROL_AF_AVAILABLE_MODES) ?: intArrayOf()
                if (CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_VIDEO in modes) request.set(CaptureRequest.CONTROL_AF_MODE, CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_VIDEO)
                traits.get(CameraCharacteristics.CONTROL_AE_AVAILABLE_TARGET_FPS_RANGES)?.filter { it.upper == 30 }?.maxByOrNull { it.lower }?.let { request.set(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE, it) }
                session.setRepeatingRequest(request.build(), null, hand)
                if (!eye.front) open(face)
                // A phone may accept the second camera and never give a picture from it.
                if (eye.front) hand.postDelayed({ if (!closed && !(back.seen && face.seen)) problem("one", "Вторая камера не отдаёт картинку") }, 6000)
            }
            override fun onConfigureFailed(session: CameraCaptureSession) { if (!closed) problem(if (eye.front) "one" else "error", "Камера не приняла настройки") }
        }, hand)
    }

    private fun draw() {
        if (!back.fresh && !face.fresh) return
        use(window)
        for (eye in listOf(back, face)) if (eye.fresh) { eye.fresh = false; eye.surface.updateTexImage(); eye.surface.getTransformMatrix(eye.matrix); eye.seen = true }
        if (!back.seen || !face.seen) return
        val now = System.nanoTime(); if (now - lastDraw < 28_000_000) return; lastDraw = now
        if (!told) { told = true; ready() }
        val size = IntArray(2); EGL14.eglQuerySurface(display, window, EGL14.EGL_WIDTH, size, 0); EGL14.eglQuerySurface(display, window, EGL14.EGL_HEIGHT, size, 1)
        paint(size[0], size[1]); EGL14.eglSwapBuffers(display, window)
        wanted?.let { give -> wanted = null; give(snapshot()) }
        tape?.let { t -> if (t.open) { use(t.surface); paint(width, height); EGLExt.eglPresentationTimeANDROID(display, t.surface, t.stampUs(now) * 1000); t.drain(false); EGL14.eglSwapBuffers(display, t.surface) } }
    }
    private fun paint(w: Int, h: Int) {
        val (big, small) = DuoPlaces.of(layout, corner, width, height)
        val first = if (swapped) face else back; val second = if (swapped) back else face
        GLES20.glViewport(0, 0, w, h); GLES20.glClearColor(0f, 0f, 0f, 1f); GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT); GLES20.glUseProgram(program)
        GLES20.glEnable(GLES20.GL_BLEND); GLES20.glBlendFuncSeparate(GLES20.GL_SRC_ALPHA, GLES20.GL_ONE_MINUS_SRC_ALPHA, GLES20.GL_ONE, GLES20.GL_ONE)
        piece(first, big, w, h); piece(second, small, w, h); GLES20.glDisable(GLES20.GL_BLEND)
    }
    private fun piece(eye: Eye, place: FloatArray, w: Int, h: Int) {
        fun at(name: String) = GLES20.glGetUniformLocation(program, name)
        // Upright size of the picture: the matrix of the camera already turns it for a phone held normally.
        val own = if (eye.turned) eye.size.height.toFloat() / eye.size.width else eye.size.width.toFloat() / eye.size.height
        val room = place[2] * width / (place[3] * height)
        val cw = if (own > room) room / own else 1f; val ch = if (own > room) 1f else own / room
        GLES20.glUniform4f(at("uPlace"), place[0], place[1], place[2], place[3]); GLES20.glUniform4f(at("uCrop"), (1 - cw) / 2, (1 - ch) / 2, cw, ch)
        GLES20.glUniformMatrix4fv(at("uTurn"), 1, false, eye.matrix, 0)
        val short = minOf(w, h); GLES20.glUniform2f(at("uSize"), place[2] * w, place[3] * h)
        GLES20.glUniform1f(at("uRadius"), if (place[5] > .5f) minOf(place[2] * w, place[3] * h) / 2 else place[4] * short); GLES20.glUniform1f(at("uRim"), if (place[4] > 0) short * .006f else 0f)
        GLES20.glActiveTexture(GLES20.GL_TEXTURE0); GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, eye.texture); GLES20.glUniform1i(at("uPicture"), 0)
        GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, 0); GLES20.glEnableVertexAttribArray(0); GLES20.glVertexAttribPointer(0, 2, GLES20.GL_FLOAT, false, 8, corners); GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
    }
    private fun snapshot(): Bitmap {
        val ids = IntArray(2); GLES20.glGenTextures(1, ids, 0); GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, ids[0]); GLES20.glTexImage2D(GLES20.GL_TEXTURE_2D, 0, GLES20.GL_RGBA, width, height, 0, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, null)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
        GLES20.glGenFramebuffers(1, ids, 1); GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, ids[1]); GLES20.glFramebufferTexture2D(GLES20.GL_FRAMEBUFFER, GLES20.GL_COLOR_ATTACHMENT0, GLES20.GL_TEXTURE_2D, ids[0], 0)
        try {
            paint(width, height); val pixels = ByteBuffer.allocateDirect(width * height * 4).order(ByteOrder.nativeOrder()); GLES20.glReadPixels(0, 0, width, height, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, pixels); pixels.rewind()
            val raw = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888); raw.copyPixelsFromBuffer(pixels)
            return Bitmap.createBitmap(raw, 0, 0, width, height, android.graphics.Matrix().apply { setScale(1f, -1f) }, false).also { raw.recycle() }
        } finally { GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0); GLES20.glDeleteFramebuffers(1, ids, 1); GLES20.glDeleteTextures(1, ids, 0) }
    }
    /** One still of both cameras, as a file in the cache of the app. */
    fun photo(): String {
        val gate = CountDownLatch(1); var made: Bitmap? = null
        hand.post { wanted = { made = it; gate.countDown() } }
        check(gate.await(5, TimeUnit.SECONDS)) { "Камера не отдала снимок. Попробуй ещё раз." }
        val file = File(context.cacheDir, "duo-${UUID.randomUUID()}.jpg"); file.outputStream().use { check(made!!.compress(Bitmap.CompressFormat.JPEG, 95, it)) }; made!!.recycle(); return file.path
    }
    fun record(sound: Boolean) {
        check(tape == null) { "Предыдущая запись ещё не завершена" }; check(told) { "Две камеры ещё не готовы" }
        val gate = CountDownLatch(1); var failed: Throwable? = null
        hand.post { try { val t = Tape(File(context.cacheDir, "duo-${UUID.randomUUID()}.mp4"), sound && context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED); t.start(); tape = t } catch (e: Throwable) { failed = e } finally { gate.countDown() } }
        check(gate.await(8, TimeUnit.SECONDS)) { "Кодек телефона не отвечает" }; failed?.let { throw IllegalStateException(it.message, it) }
    }
    fun stop(): String {
        val t = tape ?: error("Нет активной записи"); tape = null
        val gate = CountDownLatch(1); var failed: Throwable? = null
        hand.post { try { t.finish() } catch (e: Throwable) { failed = e } finally { gate.countDown() } }
        check(gate.await(15, TimeUnit.SECONDS)) { "Запись не закончилась" }; failed?.let { t.file.delete(); throw IllegalStateException(it.message, it) }
        return t.file.path
    }
    fun close() {
        if (closed) return
        val t = tape; tape = null; closed = true
        hand.post {
            runCatching { t?.finish() }
            for (eye in listOf(back, face)) { runCatching { eye.session?.close() }; runCatching { eye.device?.close() }; runCatching { eye.surface.release() } }
            if (display != EGL14.EGL_NO_DISPLAY) { EGL14.eglMakeCurrent(display, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT); EGL14.eglDestroySurface(display, window); EGL14.eglDestroyContext(display, gl); EGL14.eglReleaseThread() }
            thread.quitSafely()
        }
    }

    /** Picture and sound of one recording. */
    private inner class Tape(val file: File, private val sound: Boolean) {
        private val picture = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
        private var voice: MediaCodec? = null; private var ear: AudioRecord? = null; private var listener: Thread? = null
        private val muxer = MediaMuxer(file.path, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
        private val lock = Any(); private var pictureTrack = -1; private var voiceTrack = -1; private var running = false
        lateinit var surface: EGLSurface; private lateinit var input: Surface
        @Volatile var open = false; private var zero = 0L; private var frames = 0; private var lastUs = -1L; private var lastSound = -1L
        fun stampUs(now: Long): Long { if (zero == 0L) zero = now; return max((now - zero) / 1000, lastUs + 1000).also { lastUs = it } }
        fun start() {
            val format = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, width, height).apply { setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface); setInteger(MediaFormat.KEY_BIT_RATE, 16_000_000); setInteger(MediaFormat.KEY_FRAME_RATE, 30); setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1) }
            picture.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE); input = picture.createInputSurface(); picture.start(); surface = surfaceFor(input)
            if (sound) runCatching { listen() }.onFailure { Log.w("RetroExport", "duo sound", it); voice = null }
            open = true
        }
        @SuppressLint("MissingPermission")
        private fun listen() {
            val rate = 48000; val room = AudioRecord.getMinBufferSize(rate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT).coerceAtLeast(8192)
            val mic = AudioRecord(MediaRecorder.AudioSource.CAMCORDER, rate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, room * 4); check(mic.state == AudioRecord.STATE_INITIALIZED) { "Микрофон занят" }
            val codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC)
            codec.configure(MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, rate, 1).apply { setInteger(MediaFormat.KEY_BIT_RATE, 160_000); setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC); setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 16384) }, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            codec.start(); mic.startRecording(); ear = mic; voice = codec
            listener = Thread({
                val chunk = ShortArray(1024); val info = MediaCodec.BufferInfo(); var sent = 0L; var first = 0L
                try {
                    while (true) {
                        val going = open || !started; val n = if (going) mic.read(chunk, 0, chunk.size) else 0
                        if (n > 0 && zero != 0L) {
                            if (first == 0L) first = max(0L, (System.nanoTime() - zero) / 1000 - n * 1_000_000L / rate)
                            val slot = codec.dequeueInputBuffer(20_000)
                            if (slot >= 0) { val b = codec.getInputBuffer(slot)!!; b.clear(); b.order(ByteOrder.nativeOrder()).asShortBuffer().put(chunk, 0, n); codec.queueInputBuffer(slot, 0, n * 2, first + sent * 1_000_000 / rate, 0) }
                            sent += n
                        }
                        if (!going) { val slot = codec.dequeueInputBuffer(50_000); if (slot >= 0) codec.queueInputBuffer(slot, 0, 0, first + sent * 1_000_000 / rate, MediaCodec.BUFFER_FLAG_END_OF_STREAM) }
                        if (pull(codec, info, if (going) 0 else 200_000, false)) break
                        if (!going && System.nanoTime() - ended > 3_000_000_000) break
                    }
                } catch (e: Exception) {
                    // A recording without sound is better than no recording.
                    Log.w("RetroExport", "duo sound", e)
                    synchronized(lock) { deaf = true; if (pictureTrack >= 0 && !running) { muxer.start(); running = true } }
                }
                started = true
            }, "retro-duo-sound").also { it.start() }
        }
        @Volatile private var started = false; @Volatile private var ended = 0L; @Volatile private var deaf = false
        /** Moves everything the encoder has into the file; true at the end of the stream. */
        private fun pull(codec: MediaCodec, info: MediaCodec.BufferInfo, wait: Long, isPicture: Boolean): Boolean {
            while (true) {
                val slot = codec.dequeueOutputBuffer(info, wait)
                if (slot == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) synchronized(lock) {
                    if (isPicture) pictureTrack = muxer.addTrack(codec.outputFormat) else voiceTrack = muxer.addTrack(codec.outputFormat)
                    if (pictureTrack >= 0 && (voice == null || deaf || voiceTrack >= 0) && !running) { muxer.start(); running = true }
                } else if (slot < 0) return false else {
                    val data = codec.getOutputBuffer(slot)
                    if (data != null && info.size > 0 && info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG == 0) synchronized(lock) {
                        if (running) {
                            // The file must begin with a whole picture.
                            if (isPicture) { if (frames > 0 || info.flags and MediaCodec.BUFFER_FLAG_KEY_FRAME != 0) { muxer.writeSampleData(pictureTrack, data, info); frames++ } }
                            else if (info.presentationTimeUs > lastSound) { lastSound = info.presentationTimeUs; muxer.writeSampleData(voiceTrack, data, info) }
                        } else if (isPicture) runCatching { picture.setParameters(android.os.Bundle().apply { putInt(MediaCodec.PARAMETER_KEY_REQUEST_SYNC_FRAME, 0) }) }
                    }
                    codec.releaseOutputBuffer(slot, false)
                    if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) return true
                }
            }
        }
        private val shown = MediaCodec.BufferInfo()
        fun drain(last: Boolean) = pull(picture, shown, if (last) 100_000 else 0, true)
        fun finish() {
            open = false; ended = System.nanoTime(); started = true
            listener?.join(4000); runCatching { ear?.stop() }; runCatching { ear?.release() }
            use(window); EGL14.eglDestroySurface(display, surface)
            picture.signalEndOfInputStream(); var tries = 0; while (!drain(true) && tries++ < 60) Unit
            runCatching { picture.stop() }; picture.release(); input.release(); runCatching { voice?.stop() }; voice?.release()
            check(running && frames > 0) { "Запись слишком короткая" }
            muxer.stop(); muxer.release()
        }
    }
    private companion object {
        const val VERTEX = """attribute vec2 aAt; uniform vec4 uPlace; uniform vec4 uCrop; uniform mat4 uTurn; varying vec2 vAt; varying vec2 vTex;
void main() { vAt = aAt; gl_Position = vec4((uPlace.xy + aAt * uPlace.zw) * 2.0 - 1.0, 0.0, 1.0); vTex = (uTurn * vec4(uCrop.xy + aAt * uCrop.zw, 0.0, 1.0)).xy; }"""
        const val FRAGMENT = """#extension GL_OES_EGL_image_external : require
precision highp float; uniform samplerExternalOES uPicture; uniform vec2 uSize; uniform float uRadius; uniform float uRim; varying vec2 vAt; varying vec2 vTex;
void main() { vec4 c = vec4(texture2D(uPicture, vTex).rgb, 1.0);
  if (uRadius > 0.0) { vec2 q = abs((vAt - 0.5) * uSize) - uSize * 0.5 + uRadius; float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uRadius; c.rgb = mix(c.rgb, vec3(1.0), smoothstep(-uRim - 1.0, -uRim, d)); c.a = 1.0 - smoothstep(-1.0, 0.0, d); }
  gl_FragColor = c; }"""
    }
}
