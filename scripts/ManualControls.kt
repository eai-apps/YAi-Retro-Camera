package com.mrousavy.camera.core

import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraMetadata
import android.hardware.camera2.CaptureRequest
import androidx.annotation.OptIn
import androidx.camera.camera2.interop.Camera2CameraControl
import androidx.camera.camera2.interop.Camera2CameraInfo
import androidx.camera.camera2.interop.CaptureRequestOptions
import androidx.camera.camera2.interop.ExperimentalCamera2Interop
import androidx.camera.core.Camera
import java.lang.ref.WeakReference

/** YAi Retro Camera: ISO, shutter time, white balance and focus by hand. Added by scripts/patch-vision-camera.cjs, called by the retro-export module. */
@OptIn(ExperimentalCamera2Interop::class)
object ManualControls {
    private var camera = WeakReference<Camera>(null)
    private var wish: Map<String, Any?> = emptyMap()

    /** Every new session forgets its options, so they are given again. */
    @JvmStatic fun onBound(value: Camera) {
        camera = WeakReference(value)
        if (wish.isNotEmpty()) try { send() } catch (e: Exception) { android.util.Log.w("ManualControls", e) }
    }
    @JvmStatic fun limits(): Map<String, Any> {
        val info = Camera2CameraInfo.from((camera.get() ?: return emptyMap()).cameraInfo)
        val abilities = info.getCameraCharacteristic(CameraCharacteristics.REQUEST_AVAILABLE_CAPABILITIES) ?: intArrayOf()
        val iso = info.getCameraCharacteristic(CameraCharacteristics.SENSOR_INFO_SENSITIVITY_RANGE)
        val time = info.getCameraCharacteristic(CameraCharacteristics.SENSOR_INFO_EXPOSURE_TIME_RANGE)
        val near = info.getCameraCharacteristic(CameraCharacteristics.LENS_INFO_MINIMUM_FOCUS_DISTANCE) ?: 0f
        val balance = info.getCameraCharacteristic(CameraCharacteristics.CONTROL_AWB_AVAILABLE_MODES) ?: intArrayOf()
        val sensor = CameraMetadata.REQUEST_AVAILABLE_CAPABILITIES_MANUAL_SENSOR in abilities && iso != null && time != null
        return mapOf("sensor" to sensor, "minIso" to (iso?.lower ?: 0), "maxIso" to (iso?.upper ?: 0), "minNs" to (time?.lower ?: 0L).toDouble(), "maxNs" to (time?.upper ?: 0L).toDouble(),
            "near" to near.toDouble(), "balance" to balance.toList())
    }
    /** iso + ns: exposure by hand; balance: CONTROL_AWB_MODE; focus: dioptres, 0 = infinity. A missing value stays automatic. */
    @JvmStatic fun apply(values: Map<String, Any?>) { wish = values; if (camera.get() != null) send() }
    private fun number(key: String) = (wish[key] as? Number)?.toDouble()?.takeIf { it.isFinite() && it >= 0 }
    private fun send() {
        val target = camera.get() ?: return
        val options = CaptureRequestOptions.Builder(); val limits = limits()
        val iso = number("iso"); val ns = number("ns")
        if (iso != null && ns != null && limits["sensor"] == true) {
            val time = ns.toLong().coerceIn((limits["minNs"] as Double).toLong(), (limits["maxNs"] as Double).toLong())
            options.setCaptureRequestOption(CaptureRequest.CONTROL_AE_MODE, CameraMetadata.CONTROL_AE_MODE_OFF)
            options.setCaptureRequestOption(CaptureRequest.SENSOR_SENSITIVITY, iso.toInt().coerceIn(limits["minIso"] as Int, limits["maxIso"] as Int))
            options.setCaptureRequestOption(CaptureRequest.SENSOR_EXPOSURE_TIME, time)
            options.setCaptureRequestOption(CaptureRequest.SENSOR_FRAME_DURATION, maxOf(time, 33_333_333L))
        }
        number("balance")?.toInt()?.takeIf { it > 1 && it in (limits["balance"] as List<*>) }?.let { options.setCaptureRequestOption(CaptureRequest.CONTROL_AWB_MODE, it) }
        number("focus")?.takeIf { (limits["near"] as Double) > 0 }?.let {
            options.setCaptureRequestOption(CaptureRequest.CONTROL_AF_MODE, CameraMetadata.CONTROL_AF_MODE_OFF)
            options.setCaptureRequestOption(CaptureRequest.LENS_FOCUS_DISTANCE, it.toFloat().coerceIn(0f, (limits["near"] as Double).toFloat()))
        }
        Camera2CameraControl.from(target.cameraControl).setCaptureRequestOptions(options.build())
    }
}
