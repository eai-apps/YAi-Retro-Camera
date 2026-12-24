package expo.modules.retroexport

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import org.tensorflow.lite.Interpreter
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.UUID
import kotlin.math.max

/** Separates people from the background on the phone itself. Model: see assets/LICENSES.md, made by scripts/make-person-model.py. */
class PersonMask(private val context: Context, private val files: MediaFiles) {
    private val side = 256

    /** PNG whose transparency is the person. "coverage" tells how much of the picture people take, 0..1. */
    fun create(uri: String): Map<String, Any> {
        val path = files.privateFile(uri).path
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(path, bounds)
        require(bounds.outWidth > 0) { "Не удалось прочитать снимок" }
        val longest = max(bounds.outWidth, bounds.outHeight)
        var sample = 1; while (longest / (sample * 2) >= 768) sample *= 2
        val picture = BitmapFactory.decodeFile(path, BitmapFactory.Options().apply { inSampleSize = sample }) ?: error("Не удалось открыть снимок")
        val scale = 768f / max(picture.width, picture.height)
        val w = (picture.width * scale).toInt().coerceAtLeast(2); val h = (picture.height * scale).toInt().coerceAtLeast(2)
        val guide = Bitmap.createScaledBitmap(picture, w, h, true); if (guide !== picture) picture.recycle()
        val rough = resize(predict(guide), side, side, w, h)
        val pixels = IntArray(w * h); guide.getPixels(pixels, 0, w, 0, 0, w, h); guide.recycle()
        val light = FloatArray(w * h) { i -> val p = pixels[i]; ((p shr 16 and 255) * .3f + (p shr 8 and 255) * .59f + (p and 255) * .11f) / 255f }
        val fine = guided(light, rough, w, h, 9, 1e-3f)
        var sum = 0f
        for (i in fine.indices) {
            // The filter leaves a haze; pull it to clean black and white with a soft edge.
            val a = ((fine[i] - .28f) / .44f).coerceIn(0f, 1f); sum += a
            pixels[i] = ((a * 255).toInt() shl 24) or 0xFFFFFF
        }
        val out = Bitmap.createBitmap(pixels, w, h, Bitmap.Config.ARGB_8888)
        val file = File(File(files.root, "prints").apply { mkdirs() }, "${UUID.randomUUID()}.png")
        try { file.outputStream().use { check(out.compress(Bitmap.CompressFormat.PNG, 100, it)) } } finally { out.recycle() }
        return mapOf("uri" to Uri.fromFile(file).toString(), "coverage" to (sum / fine.size).toDouble())
    }

    private fun predict(picture: Bitmap): FloatArray {
        val bytes = context.assets.open("person.tflite").use { it.readBytes() }
        val model = ByteBuffer.allocateDirect(bytes.size).order(ByteOrder.nativeOrder()).put(bytes).apply { rewind() }
        val small = Bitmap.createScaledBitmap(picture, side, side, true)
        val colours = IntArray(side * side); small.getPixels(colours, 0, side, 0, 0, side, side); if (small !== picture) small.recycle()
        val input = ByteBuffer.allocateDirect(side * side * 12).order(ByteOrder.nativeOrder())
        for (p in colours) { input.putFloat((p shr 16 and 255) / 255f); input.putFloat((p shr 8 and 255) / 255f); input.putFloat((p and 255) / 255f) }
        input.rewind()
        val output = ByteBuffer.allocateDirect(side * side * 4).order(ByteOrder.nativeOrder())
        Interpreter(model, Interpreter.Options().setNumThreads(4)).use { it.run(input, output) }
        output.rewind(); return FloatArray(side * side).also { output.asFloatBuffer().get(it) }
    }
    private fun resize(source: FloatArray, sw: Int, sh: Int, w: Int, h: Int) = FloatArray(w * h) { i ->
        val x = ((i % w + .5f) * sw / w - .5f).coerceIn(0f, sw - 1f); val y = ((i / w + .5f) * sh / h - .5f).coerceIn(0f, sh - 1f)
        val x0 = x.toInt(); val y0 = y.toInt(); val x1 = minOf(x0 + 1, sw - 1); val y1 = minOf(y0 + 1, sh - 1); val fx = x - x0; val fy = y - y0
        (source[y0 * sw + x0] * (1 - fx) + source[y0 * sw + x1] * fx) * (1 - fy) + (source[y1 * sw + x0] * (1 - fx) + source[y1 * sw + x1] * fx) * fy
    }
    /** Guided filter (He et al.): the soft mask follows real edges of the photo, so hair does not get a cardboard outline. */
    private fun guided(guide: FloatArray, mask: FloatArray, w: Int, h: Int, r: Int, eps: Float): FloatArray {
        val mi = blur(guide, w, h, r); val mp = blur(mask, w, h, r)
        val ii = blur(FloatArray(guide.size) { guide[it] * guide[it] }, w, h, r); val ip = blur(FloatArray(guide.size) { guide[it] * mask[it] }, w, h, r)
        val a = FloatArray(guide.size) { (ip[it] - mi[it] * mp[it]) / (ii[it] - mi[it] * mi[it] + eps) }
        val ma = blur(a, w, h, r); val mb = blur(FloatArray(guide.size) { mp[it] - a[it] * mi[it] }, w, h, r)
        return FloatArray(guide.size) { ma[it] * guide[it] + mb[it] }
    }
    private fun blur(source: FloatArray, w: Int, h: Int, r: Int): FloatArray {
        val rows = FloatArray(source.size); val out = FloatArray(source.size)
        for (y in 0 until h) { var sum = 0f; var n = 0; for (x in 0 until minOf(r, w)) { sum += source[y * w + x]; n++ }
            for (x in 0 until w) { if (x + r < w) { sum += source[y * w + x + r]; n++ }; if (x - r - 1 >= 0) { sum -= source[y * w + x - r - 1]; n-- }; rows[y * w + x] = sum / n } }
        for (x in 0 until w) { var sum = 0f; var n = 0; for (y in 0 until minOf(r, h)) { sum += rows[y * w + x]; n++ }
            for (y in 0 until h) { if (y + r < h) { sum += rows[(y + r) * w + x]; n++ }; if (y - r - 1 >= 0) { sum -= rows[(y - r - 1) * w + x]; n-- }; out[y * w + x] = sum / n } }
        return out
    }
}
