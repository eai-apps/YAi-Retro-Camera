package expo.modules.retroexport

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import org.tensorflow.lite.Interpreter
import java.nio.ByteBuffer
import java.nio.ByteOrder

/** Tells what is on a picture. MobileNet runs on the phone itself, nothing is sent anywhere. Model: see assets/LICENSES.md. */
internal class SceneGuess(private val context: Context, private val files: MediaFiles) {
    private val side = 224
    fun look(uri: String): Map<String, Any> {
        val path = files.privateFile(uri).path
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }; BitmapFactory.decodeFile(path, bounds)
        require(bounds.outWidth > 0) { "Не удалось прочитать снимок" }
        var sample = 1; while (minOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= side) sample *= 2
        val whole = BitmapFactory.decodeFile(path, BitmapFactory.Options().apply { inSampleSize = sample }) ?: error("Не удалось открыть снимок")
        val edge = minOf(whole.width, whole.height)
        val square = Bitmap.createBitmap(whole, (whole.width - edge) / 2, (whole.height - edge) / 2, edge, edge)
        val small = Bitmap.createScaledBitmap(square, side, side, true)
        val pixels = IntArray(side * side); small.getPixels(pixels, 0, side, 0, 0, side, side)
        for (b in setOf(whole, square, small)) b.recycle()
        val input = ByteBuffer.allocateDirect(side * side * 12).order(ByteOrder.nativeOrder())
        var light = 0.0; var warm = 0.0; var green = 0.0; var blue = 0.0
        for (p in pixels) {
            val r = (p shr 16 and 255) / 255f; val g = (p shr 8 and 255) / 255f; val b = (p and 255) / 255f
            input.putFloat(r * 2 - 1); input.putFloat(g * 2 - 1); input.putFloat(b * 2 - 1)
            light += r * .3 + g * .59 + b * .11; warm += r - b; if (g > r * 1.06 && g > b * 1.08) green++; if (b > r * 1.12 && b > g * 1.02) blue++
        }
        input.rewind()
        val bytes = context.assets.open("scene.tflite").use { it.readBytes() }
        val model = ByteBuffer.allocateDirect(bytes.size).order(ByteOrder.nativeOrder()).put(bytes).apply { rewind() }
        val output = Array(1) { FloatArray(1001) }
        Interpreter(model, Interpreter.Options().setNumThreads(4)).use { it.run(input, output) }
        val best = output[0].withIndex().sortedByDescending { it.value }.take(5)
        val n = pixels.size.toDouble()
        return mapOf("classes" to best.map { it.index }, "scores" to best.map { it.value.toDouble() }, "light" to light / n, "warm" to warm / n, "green" to green / n, "blue" to blue / n)
    }
}
