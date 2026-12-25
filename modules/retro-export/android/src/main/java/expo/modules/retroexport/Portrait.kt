package expo.modules.retroexport

import android.content.Context
import android.opengl.GLES20
import org.tensorflow.lite.Interpreter
import java.nio.ByteBuffer
import java.nio.ByteOrder

/** Finds people on a small square picture. Used by photos and, frame after frame, by the cinema effect. */
internal class PersonFinder(context: Context) : AutoCloseable {
    private val model = context.assets.open("person.tflite").use { it.readBytes() }.let { ByteBuffer.allocateDirect(it.size).order(ByteOrder.nativeOrder()).put(it).apply { rewind() } }
    private val brain = Interpreter(model, Interpreter.Options().setNumThreads(4))
    private val input = ByteBuffer.allocateDirect(SIDE * SIDE * 12).order(ByteOrder.nativeOrder())
    private val output = ByteBuffer.allocateDirect(SIDE * SIDE * 4).order(ByteOrder.nativeOrder())
    val people = FloatArray(SIDE * SIDE)
    /** "colour" gives 0xRRGGBB of the pixel with this number, rows from the top. */
    inline fun look(colour: (Int) -> Int): FloatArray {
        input.rewind()
        for (i in 0 until SIDE * SIDE) { val p = colour(i); input.putFloat((p shr 16 and 255) / 255f); input.putFloat((p shr 8 and 255) / 255f); input.putFloat((p and 255) / 255f) }
        input.rewind(); output.rewind()
        brain.run(input, output)
        output.rewind(); output.asFloatBuffer().get(people)
        return people
    }
    override fun close() = brain.close()
    companion object { const val SIDE = 256 }
}

/**
 * Cinema effect: the person stays sharp, everything behind melts like behind a large lens.
 * Works on the GPU between the framed picture and the film, so grain and scratches lie on both alike.
 * One object serves one clip; all calls come from the thread that owns the GPU context.
 */
internal class Portrait(context: Context, private val width: Int, private val height: Int, private val strength: Float) {
    private val finder = PersonFinder(context)
    private val side = PersonFinder.SIDE
    private val smallW = (width / 3).coerceAtLeast(2); private val smallH = (height / 3).coerceAtLeast(2)
    private val textures = IntArray(5); private val frames = IntArray(4); private val programs = mutableListOf<Int>()
    private val corners = ByteBuffer.allocateDirect(32).order(ByteOrder.nativeOrder()).also { it.asFloatBuffer().put(floatArrayOf(-1f, -1f, 1f, -1f, -1f, 1f, 1f, 1f)) }
    private val seen = ByteBuffer.allocateDirect(side * side * 4).order(ByteOrder.nativeOrder())
    private val mask = ByteBuffer.allocateDirect(side * side).order(ByteOrder.nativeOrder())
    private val calm = FloatArray(side * side)
    private var count = 0
    private var presence = 0f
    /** Part of the last picture taken by people, 0..1; tests look at it. */
    var coverage = 0f; private set
    private val copy: Int; private val spread: Int; private val melt: Int; private val lay: Int

    init {
        GLES20.glGenTextures(5, textures, 0); GLES20.glGenFramebuffers(4, frames, 0)
        val saved = Saved()
        try {
            for ((i, size) in listOf(side to side, smallW to smallH, smallW to smallH, width to height).withIndex()) {
                bind(textures[i]); GLES20.glTexImage2D(GLES20.GL_TEXTURE_2D, 0, GLES20.GL_RGBA, size.first, size.second, 0, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, null)
                GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, frames[i])
                GLES20.glFramebufferTexture2D(GLES20.GL_FRAMEBUFFER, GLES20.GL_COLOR_ATTACHMENT0, GLES20.GL_TEXTURE_2D, textures[i], 0)
                check(GLES20.glCheckFramebufferStatus(GLES20.GL_FRAMEBUFFER) == GLES20.GL_FRAMEBUFFER_COMPLETE) { "Не хватило видеопамяти" }
            }
            bind(textures[MASK])
            GLES20.glPixelStorei(GLES20.GL_UNPACK_ALIGNMENT, 1)
            GLES20.glTexImage2D(GLES20.GL_TEXTURE_2D, 0, GLES20.GL_LUMINANCE, side, side, 0, GLES20.GL_LUMINANCE, GLES20.GL_UNSIGNED_BYTE, mask)
        } finally { saved.restore() }
        copy = program(COPY); spread = program(SPREAD); melt = program(MELT); lay = program(LAY)
    }
    private class Saved {
        private val frame = IntArray(1); private val view = IntArray(4)
        init { GLES20.glGetIntegerv(GLES20.GL_FRAMEBUFFER_BINDING, frame, 0); GLES20.glGetIntegerv(GLES20.GL_VIEWPORT, view, 0) }
        fun restore() { GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, frame[0]); GLES20.glViewport(view[0], view[1], view[2], view[3]) }
    }
    private fun bind(texture: Int) {
        GLES20.glActiveTexture(GLES20.GL_TEXTURE0); GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texture)
        for ((name, value) in listOf(GLES20.GL_TEXTURE_MIN_FILTER to GLES20.GL_LINEAR, GLES20.GL_TEXTURE_MAG_FILTER to GLES20.GL_LINEAR, GLES20.GL_TEXTURE_WRAP_S to GLES20.GL_CLAMP_TO_EDGE, GLES20.GL_TEXTURE_WRAP_T to GLES20.GL_CLAMP_TO_EDGE))
            GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, name, value)
    }
    private fun program(fragment: String): Int {
        fun shader(kind: Int, text: String): Int {
            val id = GLES20.glCreateShader(kind); val ok = IntArray(1)
            GLES20.glShaderSource(id, text); GLES20.glCompileShader(id); GLES20.glGetShaderiv(id, GLES20.GL_COMPILE_STATUS, ok, 0)
            check(ok[0] != 0) { "Киноэффект не собран: ${GLES20.glGetShaderInfoLog(id)}" }
            return id
        }
        val v = shader(GLES20.GL_VERTEX_SHADER, VERTEX); val f = shader(GLES20.GL_FRAGMENT_SHADER, HEAD + fragment); val id = GLES20.glCreateProgram(); val ok = IntArray(1)
        GLES20.glAttachShader(id, v); GLES20.glAttachShader(id, f); GLES20.glBindAttribLocation(id, 0, "aPlace"); GLES20.glLinkProgram(id); GLES20.glGetProgramiv(id, GLES20.GL_LINK_STATUS, ok, 0)
        GLES20.glDeleteShader(v); GLES20.glDeleteShader(f); check(ok[0] != 0) { "Киноэффект не собран: ${GLES20.glGetProgramInfoLog(id)}" }
        programs.add(id); return id
    }
    private fun draw(program: Int, target: Int, w: Int, h: Int, vararg sources: Pair<String, Int>, more: (Int) -> Unit = {}) {
        GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, frames[target]); GLES20.glViewport(0, 0, w, h); GLES20.glUseProgram(program)
        sources.forEachIndexed { i, (name, texture) -> GLES20.glActiveTexture(GLES20.GL_TEXTURE0 + i); GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texture); GLES20.glUniform1i(GLES20.glGetUniformLocation(program, name), i) }
        more(program)
        GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
    }
    /** Returns the texture with the melted background; its lower row is the lower row of the picture, as in the source. */
    fun develop(source: Int): Int {
        val saved = Saved()
        GLES20.glDisable(GLES20.GL_BLEND); GLES20.glDisable(GLES20.GL_DEPTH_TEST); GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, 0)
        GLES20.glEnableVertexAttribArray(0); corners.position(0); GLES20.glVertexAttribPointer(0, 2, GLES20.GL_FLOAT, false, 8, corners)
        try {
            // People move little between two frames: every second look is enough, the mask flows from one to the next.
            if (count++ % 2 == 0) find(source)
            val power = strength * presence
            draw(spread, SMALL, smallW, smallH, "uPicture" to source, "uMask" to textures[MASK]) { GLES20.glUniform2f(GLES20.glGetUniformLocation(it, "uStep"), 1f / width, 1f / height) }
            draw(melt, BLURRED, smallW, smallH, "uPicture" to textures[SMALL]) {
                val reach = minOf(smallW, smallH) * 0.030f * (0.35f + 0.65f * strength)
                GLES20.glUniform2f(GLES20.glGetUniformLocation(it, "uReach"), reach / smallW, reach / smallH)
            }
            draw(lay, RESULT, width, height, "uPicture" to source, "uMask" to textures[MASK], "uSoft" to textures[BLURRED]) { GLES20.glUniform1f(GLES20.glGetUniformLocation(it, "uPower"), minOf(1f, power * 1.6f)) }
            val problem = GLES20.glGetError(); check(problem == GLES20.GL_NO_ERROR) { "Ошибка видеочипа $problem" }
        } finally { saved.restore(); GLES20.glActiveTexture(GLES20.GL_TEXTURE0) }
        return textures[RESULT]
    }
    private fun find(source: Int) {
        draw(copy, TINY, side, side, "uPicture" to source)
        seen.rewind(); GLES20.glReadPixels(0, 0, side, side, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, seen)
        // The GPU counts rows from the bottom, the finder from the top.
        val people = finder.look { i -> val at = ((side - 1 - i / side) * side + i % side) * 4; (seen.get(at).toInt() and 255 shl 16) or (seen.get(at + 1).toInt() and 255 shl 8) or (seen.get(at + 2).toInt() and 255) }
        val first = count <= 1; var sum = 0f
        for (y in 0 until side) for (x in 0 until side) {
            val a = people[(side - 1 - y) * side + x]; val i = y * side + x
            calm[i] = if (first) a else calm[i] * .38f + a * .62f
            sum += calm[i]; mask.put(i, (calm[i].coerceIn(0f, 1f) * 255).toInt().toByte())
        }
        coverage = sum / (side * side)
        // Nobody in the picture: it stays sharp instead of melting as a whole. The change is gradual.
        val here = ((coverage - .008f) / .02f).coerceIn(0f, 1f)
        presence = if (first) here else presence * .8f + here * .2f
        GLES20.glActiveTexture(GLES20.GL_TEXTURE0); GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, textures[MASK]); GLES20.glPixelStorei(GLES20.GL_UNPACK_ALIGNMENT, 1)
        mask.rewind(); GLES20.glTexSubImage2D(GLES20.GL_TEXTURE_2D, 0, 0, 0, side, side, GLES20.GL_LUMINANCE, GLES20.GL_UNSIGNED_BYTE, mask)
    }
    fun release() {
        runCatching { finder.close() }
        GLES20.glDeleteTextures(5, textures, 0); GLES20.glDeleteFramebuffers(4, frames, 0); programs.forEach { GLES20.glDeleteProgram(it) }
    }
    private companion object {
        const val TINY = 0; const val SMALL = 1; const val BLURRED = 2; const val RESULT = 3; const val MASK = 4
        const val VERTEX = "attribute vec2 aPlace; varying vec2 vAt; void main() { gl_Position = vec4(aPlace, 0.0, 1.0); vAt = aPlace * 0.5 + 0.5; }"
        const val HEAD = "precision highp float; varying vec2 vAt; uniform sampler2D uPicture; uniform sampler2D uMask; float person(vec2 p) { return smoothstep(0.32, 0.68, texture2D(uMask, p).r); }\n"
        // Four taps: a tiny picture made from single points would flicker.
        const val COPY = "void main() { vec2 e = vec2(0.25 / 256.0); gl_FragColor = (texture2D(uPicture, vAt + e) + texture2D(uPicture, vAt - e) + texture2D(uPicture, vAt + vec2(e.x, -e.y)) + texture2D(uPicture, vAt + vec2(-e.x, e.y))) * 0.25; }"
        // Only the background is spread, so no colour of the person leaks around the head. Lamps weigh more and turn into discs of light.
        const val SPREAD = """uniform vec2 uStep; void main() { vec3 c = (texture2D(uPicture, vAt + uStep).rgb + texture2D(uPicture, vAt - uStep).rgb + texture2D(uPicture, vAt + vec2(uStep.x, -uStep.y)).rgb + texture2D(uPicture, vAt + vec2(-uStep.x, uStep.y)).rgb) * 0.25;
            float l = max(c.r, max(c.g, c.b)); float back = (1.0 - smoothstep(0.12, 0.5, texture2D(uMask, vAt).r)) * (0.22 + 0.78 * smoothstep(0.75, 1.0, l)); gl_FragColor = vec4(c * back, back); }"""
        const val MELT = """uniform vec2 uReach; void main() { vec4 all4 = vec4(0.0); for (int i = 0; i < 40; i++) { float n = float(i) + 0.5; float a = n * 2.39996; all4 += texture2D(uPicture, vAt + vec2(cos(a), sin(a)) * sqrt(n / 40.0) * uReach); } gl_FragColor = all4 / 40.0; }"""
        const val LAY = """uniform sampler2D uSoft; uniform float uPower; void main() { vec3 sharp = texture2D(uPicture, vAt).rgb; vec4 soft4 = texture2D(uSoft, vAt); vec3 far = mix(sharp, soft4.rgb / max(soft4.a, 0.004), smoothstep(0.004, 0.03, soft4.a));
            gl_FragColor = vec4(mix(sharp, far, (1.0 - person(vAt)) * uPower), 1.0); }"""
    }
}
