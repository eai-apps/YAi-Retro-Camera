package expo.modules.retroexport

import android.content.Context
import android.opengl.GLES20
import androidx.media3.common.GlObjectsProvider
import androidx.media3.common.GlTextureInfo
import androidx.media3.common.VideoFrameProcessingException
import androidx.media3.common.util.GlProgram
import androidx.media3.common.util.GlUtil
import androidx.media3.common.util.Size
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.BaseGlShaderProgram
import androidx.media3.effect.GlEffect
import androidx.media3.effect.GlShaderProgram
import kotlin.math.floor

/** Look of one clip. The shader text may come from JS, so new looks arrive with over-the-air updates. */
class FilmLook(uniforms: Map<*, *>, val fragment: String) {
    val values = FloatArray(FilmShaderSource.names.size) { i ->
        val value = (uniforms[FilmShaderSource.names[i]] as? Number)?.toFloat() ?: FilmShaderSource.defaults[i]
        require(value.isFinite()) { "Некорректный эффект: ${FilmShaderSource.names[i]}" }
        value
    }
    /** Uniforms unknown to this build but used by a newer shader. */
    val extra = uniforms.entries.mapNotNull { (k, v) ->
        val name = k as? String ?: return@mapNotNull null
        val number = (v as? Number)?.toFloat() ?: return@mapNotNull null
        if (name in FilmShaderSource.names || !number.isFinite()) null else name to number
    }
}

@androidx.annotation.OptIn(UnstableApi::class)
class FilmGlEffect(private val look: FilmLook, private val fps: Float, private val onFrame: () -> Unit = {}) : GlEffect {
    override fun toGlShaderProgram(context: Context, useHdr: Boolean): GlShaderProgram = FilmShaderProgram(useHdr, look, fps, onFrame)
}

@androidx.annotation.OptIn(UnstableApi::class)
private class FilmShaderProgram(useHdr: Boolean, private val look: FilmLook, private val fps: Float, private val onFrame: () -> Unit) : BaseGlShaderProgram(useHdr, 1) {
    private val program = GlProgram(FilmShaderSource.VERTEX, look.fragment)
    private var size = floatArrayOf(1f, 1f)
    init {
        require(!useHdr) { "Для HDR сначала требуется преобразование в SDR" }
        program.setBufferAttribute("aFramePosition", GlUtil.getNormalizedCoordinateBounds(), GlUtil.HOMOGENEOUS_COORDINATE_VECTOR_SIZE)
    }
    /**
     * Exposes exactly [fps] frames per second. Media3's own frame dropper turns 30 fps into 15 instead of 18
     * and leaves 30 instead of 24, and keeps an extra full-size texture.
     */
    private var exposed = Long.MIN_VALUE
    override fun queueInputFrame(glObjectsProvider: GlObjectsProvider, inputTexture: GlTextureInfo, presentationTimeUs: Long) {
        onFrame()
        val step = floor(presentationTimeUs * fps / 1_000_000.0 + 0.02).toLong()
        if (fps < 29f && step == exposed) {
            getInputListener().onInputFrameProcessed(inputTexture)
            getInputListener().onReadyToAcceptInputFrame()
            return
        }
        exposed = step
        super.queueInputFrame(glObjectsProvider, inputTexture, presentationTimeUs)
    }
    override fun signalEndOfCurrentInputStream() { exposed = Long.MIN_VALUE; super.signalEndOfCurrentInputStream() }
    override fun flush() { exposed = Long.MIN_VALUE; super.flush() }
    override fun configure(inputWidth: Int, inputHeight: Int): Size {
        size = floatArrayOf(inputWidth.toFloat(), inputHeight.toFloat())
        return Size(inputWidth, inputHeight)
    }
    override fun drawFrame(inputTexId: Int, presentationTimeUs: Long) {
        try {
            program.use()
            program.setSamplerTexIdUniform("uTexSampler", inputTexId, 0)
            program.setFloatsUniformIfPresent("uCanvas", size)
            program.setFloatsUniformIfPresent("uTime", floatArrayOf(((presentationTimeUs / 1000L) % 600_000L) / 1000f))
            FilmShaderSource.names.forEachIndexed { i, name -> program.setFloatsUniformIfPresent(name, floatArrayOf(look.values[i])) }
            look.extra.forEach { (name, value) -> program.setFloatsUniformIfPresent(name, floatArrayOf(value)) }
            program.bindAttributesAndUniforms()
            GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
            GlUtil.checkGlError()
            onFrame()
        } catch (e: GlUtil.GlException) { throw VideoFrameProcessingException(e, presentationTimeUs) }
    }
    override fun release() {
        super.release()
        try { program.delete() } catch (e: GlUtil.GlException) { throw VideoFrameProcessingException(e) }
    }
}

/** Rounds the corners of a small picture and gives it a thin white rim. Sizes are parts of the short side. */
@androidx.annotation.OptIn(UnstableApi::class)
internal class RoundedEffect(private val radius: Float, private val rim: Float) : GlEffect {
    override fun toGlShaderProgram(context: Context, useHdr: Boolean): GlShaderProgram = object : BaseGlShaderProgram(useHdr, 1) {
        private val program = GlProgram(FilmShaderSource.VERTEX, FRAGMENT)
        private var size = floatArrayOf(1f, 1f)
        init { program.setBufferAttribute("aFramePosition", GlUtil.getNormalizedCoordinateBounds(), GlUtil.HOMOGENEOUS_COORDINATE_VECTOR_SIZE) }
        override fun configure(inputWidth: Int, inputHeight: Int): Size { size = floatArrayOf(inputWidth.toFloat(), inputHeight.toFloat()); return Size(inputWidth, inputHeight) }
        override fun drawFrame(inputTexId: Int, presentationTimeUs: Long) {
            try {
                val short = minOf(size[0], size[1])
                program.use(); program.setSamplerTexIdUniform("uTexSampler", inputTexId, 0); program.setFloatsUniform("uSize", size)
                program.setFloatUniform("uRadius", radius * short); program.setFloatUniform("uRim", rim * short)
                program.bindAttributesAndUniforms(); GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4); GlUtil.checkGlError()
            } catch (e: GlUtil.GlException) { throw VideoFrameProcessingException(e, presentationTimeUs) }
        }
        override fun release() { super.release(); try { program.delete() } catch (e: GlUtil.GlException) { throw VideoFrameProcessingException(e) } }
    }
    private companion object {
        const val FRAGMENT = """precision highp float;
uniform sampler2D uTexSampler; uniform vec2 uSize; uniform float uRadius; uniform float uRim; varying vec2 vTexSamplingCoord;
void main() {
  vec4 c = texture2D(uTexSampler, vTexSamplingCoord);
  vec2 q = abs((vTexSamplingCoord - 0.5) * uSize) - uSize * 0.5 + uRadius;
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uRadius;
  gl_FragColor = vec4(mix(c.rgb, vec3(1.0), smoothstep(-uRim - 1.0, -uRim, d)), 1.0 - smoothstep(-1.0, 0.0, d));
}"""
    }
}
