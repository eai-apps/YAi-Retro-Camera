package expo.modules.retroexport

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.location.Geocoder
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import java.util.Locale
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

/** City for the caption on a recording. Only when the person asked for it, only the rough position. */
internal class PlaceFinder(private val context: Context) {
    @Suppress("DEPRECATION", "MissingPermission")
    fun find(language: String): Map<String, Any> {
        check(context.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED) { "Нет доступа к местоположению" }
        val manager = context.getSystemService(Context.LOCATION_SERVICE) as LocationManager
        val providers = manager.getProviders(true).filter { it != LocationManager.PASSIVE_PROVIDER }
        val known = manager.getProviders(true).mapNotNull { name -> runCatching { manager.getLastKnownLocation(name) }.getOrNull() }.maxByOrNull { it.time }
        val spot = known?.takeIf { System.currentTimeMillis() - it.time < 20 * 60_000 } ?: fresh(manager, providers) ?: known
            ?: error(if (providers.isEmpty()) "Включи местоположение в шторке телефона" else "Телефон не нашёл место. Попробуй у окна или впиши город сам.")
        val city = try {
            if (Geocoder.isPresent()) Geocoder(context, Locale.forLanguageTag(language)).getFromLocation(spot.latitude, spot.longitude, 1)?.firstOrNull()?.let { it.locality ?: it.subAdminArea ?: it.adminArea ?: it.countryName } else null
        } catch (_: java.io.IOException) { null }
        return mapOf("lat" to spot.latitude, "lon" to spot.longitude, "city" to (city ?: ""))
    }
    @Suppress("DEPRECATION", "MissingPermission")
    private fun fresh(manager: LocationManager, providers: List<String>): Location? {
        val found = AtomicReference<Location?>(); val gate = CountDownLatch(1); val main = Handler(Looper.getMainLooper())
        val listener = object : LocationListener {
            override fun onLocationChanged(location: Location) { found.compareAndSet(null, location); gate.countDown() }
            override fun onProviderEnabled(provider: String) {}
            override fun onProviderDisabled(provider: String) {}
            @Deprecated("Android 10 still calls it") override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
        }
        for (name in providers) runCatching { manager.requestLocationUpdates(name, 0L, 0f, listener, main.looper) }
        try { gate.await(12, TimeUnit.SECONDS) } finally { manager.removeUpdates(listener) }
        return found.get()
    }
}
