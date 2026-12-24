package expo.modules.retroexport

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.Rect
import androidx.media3.common.util.Size
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.BitmapOverlay
import androidx.media3.effect.OverlaySettings
import kotlin.math.floor

/** Date, place and tape counter over a clip. Digits named in [ticks] change while the film runs. */
internal class RunningTitle(still: Bitmap, private val atlas: Bitmap?, ticks: Map<*, *>?) {
    private class Slot(val x: Int, val y: Int, val base: Double, val div: Double, val mod: Double, val sub: Double) { var shown = -1 }
    private fun number(map: Map<*, *>, key: String) = (map[key] as? Number)?.toDouble()?.takeIf { it.isFinite() } ?: error("Некорректные часы")
    private val cellW = ticks?.let { number(it, "cellW").toInt() } ?: 0
    private val cellH = ticks?.let { number(it, "cellH").toInt() } ?: 0
    private val slots = (ticks?.get("slots") as? List<*>).orEmpty().map { it as Map<*, *>; Slot(number(it, "x").toInt(), number(it, "y").toInt(), number(it, "base"), number(it, "div"), number(it, "mod"), number(it, "sub")) }
    val picture: Bitmap = if (slots.isEmpty()) still else still.copy(Bitmap.Config.ARGB_8888, true)
    private val canvas = if (slots.isEmpty()) null else Canvas(picture)
    private val clear = Paint().apply { xfermode = PorterDuffXfermode(PorterDuff.Mode.CLEAR) }
    init { if (slots.isNotEmpty()) require(atlas != null && atlas.width >= cellW * 10 && slots.size <= 24 && cellW > 0 && cellH > 0) { "Некорректные часы" } }

    /** Sets the clock to this second of the source; true when anything changed. */
    fun at(seconds: Double): Boolean {
        var changed = false
        for (s in slots) {
            val digit = (floor(floor((s.base + seconds) / s.div) % s.mod / s.sub) % 10).toInt().coerceIn(0, 9)
            if (digit == s.shown) continue
            val area = Rect(s.x, s.y, s.x + cellW, s.y + cellH)
            canvas!!.drawRect(area, clear); canvas.drawBitmap(atlas!!, Rect(digit * cellW, 0, (digit + 1) * cellW, cellH), area, null)
            s.shown = digit; changed = true
        }
        return changed
    }
    fun recycle() { if (slots.isNotEmpty()) picture.recycle() }
}

/** The same title for the long road through Media3. */
@androidx.annotation.OptIn(UnstableApi::class)
internal class RunningOverlay(private val title: RunningTitle, private val speed: Float, private val settings: OverlaySettings) : BitmapOverlay() {
    override fun getBitmap(presentationTimeUs: Long): Bitmap { title.at(presentationTimeUs / 1e6 * speed); return title.picture }
    override fun getOverlaySettings(presentationTimeUs: Long) = settings
    override fun getTextureSize(presentationTimeUs: Long) = Size(title.picture.width, title.picture.height)
}
