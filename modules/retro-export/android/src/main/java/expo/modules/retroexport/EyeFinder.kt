package expo.modules.retroexport

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.PointF
import android.media.FaceDetector
import java.io.File
import kotlin.math.max
import kotlin.math.min

/** Pupils of people who look into the camera. The face search is a part of Android itself and works without a network. */
internal object EyeFinder {
    private const val SIDE = 1024
    private const val MOST = 8

    fun look(file: File): Map<String, Any> {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(file.path, bounds)
        require(bounds.outWidth > 0) { "Не удалось прочитать снимок" }
        val longest = max(bounds.outWidth, bounds.outHeight)
        var sample = 1; while (longest / (sample * 2) >= SIDE) sample *= 2
        val picture = BitmapFactory.decodeFile(file.path, BitmapFactory.Options().apply { inSampleSize = sample }) ?: error("Не удалось открыть снимок")
        val scale = min(1f, SIDE.toFloat() / max(picture.width, picture.height))
        // The search accepts only this format and an even width.
        val w = ((picture.width * scale).toInt() / 2 * 2).coerceAtLeast(2); val h = (picture.height * scale).toInt().coerceAtLeast(2)
        val small = Bitmap.createScaledBitmap(picture, w, h, true)
        val plain = small.copy(Bitmap.Config.RGB_565, false)
        val eyes = mutableListOf<Map<String, Double>>()
        try {
            val faces = arrayOfNulls<FaceDetector.Face>(MOST)
            val count = FaceDetector(w, h, MOST).findFaces(plain, faces)
            for (face in faces.take(count).filterNotNull()) {
                val gap = face.eyesDistance()
                if (face.confidence() < .4f || gap < 8f) continue
                val middle = PointF(); face.getMidPoint(middle)
                for (side in floatArrayOf(-.5f, .5f)) {
                    val (x, y) = pupil(small, middle.x + side * gap, middle.y, gap)
                    // Drawn a little inside the iris: about a sixth of the distance between the eyes across.
                    eyes += mapOf("x" to x.toDouble() / w, "y" to y.toDouble() / h, "r" to gap * .085 / min(w, h))
                }
            }
        } finally { plain.recycle(); if (small !== picture) small.recycle(); picture.recycle() }
        return mapOf("width" to bounds.outWidth, "height" to bounds.outHeight, "eyes" to eyes)
    }

    /** The darkest round place near the guess, with a slight pull towards the guess. */
    private fun pupil(bitmap: Bitmap, gx: Float, gy: Float, gap: Float): Pair<Float, Float> {
        val r = max(1, (gap * .07f).toInt()); val reach = max(2, (gap * .17f).toInt())
        var best = Double.MAX_VALUE; var x = gx; var y = gy
        for (dy in -reach..reach) for (dx in -reach..reach) {
            val cx = (gx + dx).toInt(); val cy = (gy + dy).toInt(); var sum = 0.0; var n = 0
            for (v in -r..r) for (u in -r..r) if (u * u + v * v <= r * r) {
                val px = cx + u; val py = cy + v
                if (px in 0 until bitmap.width && py in 0 until bitmap.height) { val c = bitmap.getPixel(px, py); sum += Color.red(c) * .3 + Color.green(c) * .59 + Color.blue(c) * .11; n++ }
            }
            if (n < r * r) continue
            // Lashes and brows lie above the pupil, so going up costs more.
            val away = (dx * dx + dy * dy).toDouble() / (reach * reach) * 26 + if (dy < 0) -dy * 10.0 / reach else 0.0
            val cost = sum / n + away
            if (cost < best) { best = cost; x = cx + .5f; y = cy + .5f }
        }
        return x to y
    }
}
