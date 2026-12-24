package expo.modules.retroexport

import android.content.Context
import android.opengl.GLES20
import androidx.media3.common.VideoFrameProcessingException
import androidx.media3.common.util.GlProgram
import androidx.media3.common.util.GlUtil
import androidx.media3.common.util.Size
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.BaseGlShaderProgram
import androidx.media3.effect.GlEffect
import androidx.media3.effect.GlShaderProgram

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
class FilmGlEffect(private val look: FilmLook) : GlEffect {
    override fun toGlShaderProgram(context: Context, useHdr: Boolean): GlShaderProgram = FilmShaderProgram(useHdr, look)
}

@androidx.annotation.OptIn(UnstableApi::class)
private class FilmShaderProgram(useHdr: Boolean, private val look: FilmLook) : BaseGlShaderProgram(useHdr, 1) {
    private val program = GlProgram(FilmShaderSource.VERTEX, look.fragment)
    private var size = floatArrayOf(1f, 1f)
    init {
        require(!useHdr) { "Для HDR сначала требуется преобразование в SDR" }
        program.setBufferAttribute("aFramePosition", GlUtil.getNormalizedCoordinateBounds(), GlUtil.HOMOGENEOUS_COORDINATE_VECTOR_SIZE)
    }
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
        } catch (e: GlUtil.GlException) { throw VideoFrameProcessingException(e, presentationTimeUs) }
    }
    override fun release() {
        super.release()
        try { program.delete() } catch (e: GlUtil.GlException) { throw VideoFrameProcessingException(e) }
    }
}
