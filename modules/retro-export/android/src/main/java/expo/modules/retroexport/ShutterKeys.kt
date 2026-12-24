package expo.modules.retroexport

import android.app.Activity
import android.content.Context
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.view.KeyEvent
import android.view.Window

/**
 * Everything that can press the shutter from outside the screen: volume keys, Bluetooth buttons, headsets,
 * and watches. A watch needs no app of ours: it shows its usual "music" buttons, and they arrive here. Main thread only.
 */
internal class ShutterKeys(private val context: Context, private val send: (String) -> Unit) {
    private class Catcher(val inner: Window.Callback, val take: (KeyEvent) -> Boolean) : Window.Callback by inner {
        override fun dispatchKeyEvent(event: KeyEvent) = take(event) || inner.dispatchKeyEvent(event)
    }
    private var window: Window? = null
    private var catcher: Catcher? = null
    private var session: MediaSession? = null
    private var on = false
    private var last = 0L
    private fun press(key: String) {
        // One press of a watch may come both as a key and as a media command.
        val now = android.os.SystemClock.elapsedRealtime(); if (now - last < 250) return
        last = now; send(key)
    }
    private fun take(event: KeyEvent): Boolean {
        val key = when (event.keyCode) {
            KeyEvent.KEYCODE_VOLUME_UP, KeyEvent.KEYCODE_VOLUME_DOWN, KeyEvent.KEYCODE_CAMERA -> "shutter"
            KeyEvent.KEYCODE_HEADSETHOOK, KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE, KeyEvent.KEYCODE_MEDIA_PLAY, KeyEvent.KEYCODE_MEDIA_PAUSE -> "shutter"
            KeyEvent.KEYCODE_MEDIA_NEXT -> "next"
            KeyEvent.KEYCODE_MEDIA_PREVIOUS -> "turn"
            else -> return false
        }
        if (!on) return false
        if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) press(key)
        return true
    }
    fun listen(wanted: Boolean, activity: Activity?) {
        on = wanted
        val current = activity?.window
        if (current != null && current !== window) { detach(); window = current; catcher = Catcher(current.callback, ::take).also { current.callback = it } }
        if (wanted && session == null) session = MediaSession(context, "YAi Retro Camera").apply {
            setCallback(object : MediaSession.Callback() {
                override fun onPlay() = press("shutter")
                override fun onPause() = press("shutter")
                override fun onSkipToNext() = press("next")
                override fun onSkipToPrevious() = press("turn")
            })
            setMetadata(MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE, "Нажми, чтобы снять").putString(MediaMetadata.METADATA_KEY_ARTIST, "YAi Retro Camera").build())
            setPlaybackState(PlaybackState.Builder().setState(PlaybackState.STATE_PLAYING, 0, 0f)
                .setActions(PlaybackState.ACTION_PLAY or PlaybackState.ACTION_PAUSE or PlaybackState.ACTION_PLAY_PAUSE or PlaybackState.ACTION_SKIP_TO_NEXT or PlaybackState.ACTION_SKIP_TO_PREVIOUS).build())
        }
        session?.isActive = wanted
    }
    private fun detach() { val c = catcher ?: return; if (window?.callback === c) window?.callback = c.inner; catcher = null; window = null }
    fun close() { on = false; detach(); session?.release(); session = null }
}
