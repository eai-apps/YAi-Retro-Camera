package expo.modules.retroexport

import android.content.Context
import android.graphics.SurfaceTexture
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.opengl.GLES11Ext
import android.opengl.GLES20
import android.os.Handler
import android.os.HandlerThread
import android.os.SystemClock
import android.view.Surface
import androidx.media3.common.VideoFrameProcessingException
import androidx.media3.common.util.GlProgram
import androidx.media3.common.util.GlUtil
import androidx.media3.common.util.Size
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.BaseGlShaderProgram
import androidx.media3.effect.GlEffect
import androidx.media3.effect.GlShaderProgram
import java.io.File
import java.util.concurrent.Semaphore
import java.util.concurrent.TimeUnit

/**
 * Puts a second recording into every frame of the first one.
 * Media3 1.5 has its own compositor, but it throws on its inner thread when one recording ends before the other, and the whole app dies with it.
 * Here Media3 sees one ordinary video, and the second file is read by this effect.
 */
@androidx.annotation.OptIn(UnstableApi::class)
internal class PairEffect(private val second: File, private val width: Int, private val height: Int, private val big: FloatArray, private val small: FloatArray, private val onFrame: () -> Unit) : GlEffect {
    override fun toGlShaderProgram(context: Context, useHdr: Boolean): GlShaderProgram = Table(useHdr)

    private inner class Table(useHdr: Boolean) : BaseGlShaderProgram(useHdr, 1) {
        private val program = GlProgram(FilmShaderSource.VERTEX, FRAGMENT)
        private var input = 1f
        private var other: SecondFilm? = null
        private var began = Long.MIN_VALUE
        init { program.setBufferAttribute("aFramePosition", GlUtil.getNormalizedCoordinateBounds(), GlUtil.HOMOGENEOUS_COORDINATE_VECTOR_SIZE) }
        override fun configure(inputWidth: Int, inputHeight: Int): Size { input = inputWidth.toFloat() / inputHeight; return Size(width, height) }
        override fun drawFrame(inputTexId: Int, presentationTimeUs: Long) {
            try {
                val film = other ?: SecondFilm(second).also { other = it }
                if (began == Long.MIN_VALUE) began = presentationTimeUs
                film.show(presentationTimeUs - began)
                val short = minOf(width, height).toFloat()
                program.use()
                program.setSamplerTexIdUniform("uTexSampler", inputTexId, 0); program.setSamplerTexIdUniform("uSecond", film.texture, 1)
                program.setFloatsUniform("uCanvas", floatArrayOf(width.toFloat(), height.toFloat()))
                program.setFloatsUniform("uBig", big.copyOf(4)); program.setFloatsUniform("uSmall", small.copyOf(4))
                program.setFloatsUniform("uBigCrop", crop(input, big)); program.setFloatsUniform("uSmallCrop", crop(film.ratio, small))
                program.setFloatsUniform("uTurn", film.turn())
                program.setFloatUniform("uRadius", if (small[5] > .5f) minOf(small[2] * width, small[3] * height) / 2 else small[4] * short)
                program.setFloatUniform("uRim", if (small[4] > 0) short * .006f else 0f)
                program.bindAttributesAndUniforms(); GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4); GlUtil.checkGlError()
                onFrame()
            } catch (e: Exception) { throw VideoFrameProcessingException(e, presentationTimeUs) }
        }
        /** Part of a picture that fills its place without stretching. */
        private fun crop(own: Float, place: FloatArray): FloatArray { val room = place[2] * width / (place[3] * height); return if (own > room) floatArrayOf(room / own, 1f) else floatArrayOf(1f, own / room) }
        override fun release() {
            super.release(); other?.close(); other = null
            try { program.delete() } catch (e: GlUtil.GlException) { throw VideoFrameProcessingException(e) }
        }
    }

    /** Reads the second file frame by frame on the thread that draws. */
    private class SecondFilm(file: File) {
        private val thread = HandlerThread("retro-second").apply { start() }
        private val reader = MediaExtractor()
        private val frames = Semaphore(0)
        private val info = MediaCodec.BufferInfo()
        private val matrix = FloatArray(16)
        private val ids = IntArray(1)
        private var decoder: MediaCodec? = null
        private var stream: SurfaceTexture? = null
        private var surface: Surface? = null
        private var rotation = 0
        private var fed = false; private var over = false; private var shown = false; private var last = false
        private var next = -1; private var first = Long.MIN_VALUE
        val texture: Int get() = ids[0]
        var ratio = 1f; private set

        init {
            try {
                reader.setDataSource(file.path)
                val track = (0 until reader.trackCount).firstOrNull { reader.getTrackFormat(it).getString(MediaFormat.KEY_MIME)!!.startsWith("video/") } ?: error("В куске нет изображения")
                val format = reader.getTrackFormat(track); reader.selectTrack(track)
                val w = format.getInteger(MediaFormat.KEY_WIDTH); val h = format.getInteger(MediaFormat.KEY_HEIGHT)
                rotation = if (format.containsKey(MediaFormat.KEY_ROTATION)) format.getInteger(MediaFormat.KEY_ROTATION) else 0
                ratio = if (rotation % 180 == 0) w.toFloat() / h else h.toFloat() / w
                // The turn is made in the shader, so that every phone does it the same way.
                format.setInteger(MediaFormat.KEY_ROTATION, 0)
                GLES20.glGenTextures(1, ids, 0); GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, texture)
                for ((name, value) in listOf(GLES20.GL_TEXTURE_MIN_FILTER to GLES20.GL_LINEAR, GLES20.GL_TEXTURE_MAG_FILTER to GLES20.GL_LINEAR, GLES20.GL_TEXTURE_WRAP_S to GLES20.GL_CLAMP_TO_EDGE, GLES20.GL_TEXTURE_WRAP_T to GLES20.GL_CLAMP_TO_EDGE))
                    GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, name, value)
                stream = SurfaceTexture(texture).apply { setDefaultBufferSize(w, h); setOnFrameAvailableListener({ frames.release() }, Handler(thread.looper)) }
                surface = Surface(stream)
                decoder = MediaCodec.createDecoderByType(format.getString(MediaFormat.KEY_MIME)!!).also { it.configure(format, surface, null, 0); it.start() }
            } catch (e: Exception) { close(); throw e }
        }
        /** Leaves in the texture the frame that belongs to this moment. After the end the last frame stays. */
        fun show(us: Long) {
            while (!over) {
                if (next < 0 && !fetch()) return
                val at = info.presentationTimeUs; if (first == Long.MIN_VALUE) first = at
                if (shown && at - first > us) return
                decoder!!.releaseOutputBuffer(next, true); next = -1
                check(frames.tryAcquire(STALL_MS, TimeUnit.MILLISECONDS)) { "Кадр потерялся" }
                GLES20.glActiveTexture(GLES20.GL_TEXTURE1)
                stream!!.updateTexImage(); stream!!.getTransformMatrix(matrix); shown = true; over = last
            }
        }
        private fun fetch(): Boolean {
            val codec = decoder!!; val since = SystemClock.elapsedRealtime()
            while (true) {
                while (!fed) {
                    val slot = codec.dequeueInputBuffer(0); if (slot < 0) break
                    val size = reader.readSampleData(codec.getInputBuffer(slot)!!, 0)
                    if (size < 0) { codec.queueInputBuffer(slot, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM); fed = true } else { codec.queueInputBuffer(slot, 0, size, reader.sampleTime, 0); reader.advance() }
                }
                val slot = codec.dequeueOutputBuffer(info, 8_000)
                if (slot >= 0) {
                    if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0 && info.size <= 0) { codec.releaseOutputBuffer(slot, false); over = true; check(shown) { "В куске не нашлось кадров" }; return false }
                    last = info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0; next = slot; return true
                }
                check(SystemClock.elapsedRealtime() - since < STALL_MS) { "Декодер телефона молчит" }
            }
        }
        /** Upright point counted from the top left corner -> point of the texture, as a 3x3 matrix by columns. */
        fun turn(): FloatArray {
            val x = floatArrayOf(1f, 0f, 0f); val y = floatArrayOf(0f, 1f, 0f)
            fun minus(a: FloatArray) = floatArrayOf(-a[0], -a[1], 1 - a[2])
            val (sx, sy) = when (rotation) { 90 -> y to minus(x); 180 -> minus(x) to minus(y); 270 -> minus(y) to x; else -> x to y }
            // SurfaceTexture counts from the bottom and may crop the padding of the codec.
            val up = minus(sy)
            fun row(i: Int) = FloatArray(3) { k -> matrix[i] * sx[k] + matrix[4 + i] * up[k] + if (k == 2) matrix[12 + i] else 0f }
            val u = row(0); val v = row(1)
            return floatArrayOf(u[0], v[0], 0f, u[1], v[1], 0f, u[2], v[2], 1f)
        }
        fun close() {
            decoder?.let { runCatching { it.stop() }; it.release() }; decoder = null
            surface?.release(); stream?.release(); reader.release(); thread.quitSafely()
            if (ids[0] != 0) { GLES20.glDeleteTextures(1, ids, 0); ids[0] = 0 }
        }
    }

    private companion object {
        const val STALL_MS = 12_000L
        /** Places are counted from the lower left corner, like the texture of the first film. */
        const val FRAGMENT = """#extension GL_OES_EGL_image_external : require
precision highp float;
uniform sampler2D uTexSampler; uniform samplerExternalOES uSecond;
uniform vec2 uCanvas; uniform vec4 uBig; uniform vec4 uSmall; uniform vec2 uBigCrop; uniform vec2 uSmallCrop; uniform mat3 uTurn; uniform float uRadius; uniform float uRim;
varying vec2 vTexSamplingCoord;
void main() {
  vec2 p = vTexSamplingCoord;
  vec2 a = (p - uBig.xy) / uBig.zw;
  vec3 col = texture2D(uTexSampler, clamp((a - 0.5) * uBigCrop + 0.5, 0.0, 1.0)).rgb;
  vec2 b = (p - uSmall.xy) / uSmall.zw;
  vec2 s = clamp((b - 0.5) * uSmallCrop + 0.5, 0.0, 1.0);
  vec3 two = texture2D(uSecond, (uTurn * vec3(s.x, 1.0 - s.y, 1.0)).xy).rgb;
  vec2 size = uSmall.zw * uCanvas;
  vec2 q = abs((b - 0.5) * size) - size * 0.5 + uRadius;
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uRadius;
  if (uRim > 0.0) two = mix(two, vec3(1.0), smoothstep(-uRim - 1.0, -uRim, d));
  gl_FragColor = vec4(mix(col, two, uRadius > 0.0 ? 1.0 - smoothstep(-1.0, 0.0, d) : step(d, 0.0)), 1.0);
}"""
    }
}
