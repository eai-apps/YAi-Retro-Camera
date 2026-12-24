package expo.modules.retroexport

import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMuxer
import java.io.File
import java.nio.ByteBuffer

/** Puts finished parts one after another without touching a single picture, and lays the mixed sound beside them. */
object FilmGlue {
    private class Track(file: File, kind: String) {
        val reader = MediaExtractor().apply { setDataSource(file.path) }
        private val index = (0 until reader.trackCount).firstOrNull { reader.getTrackFormat(it).getString(MediaFormat.KEY_MIME)!!.startsWith(kind) } ?: error("В куске нет дорожки $kind")
        val format: MediaFormat = reader.getTrackFormat(index)
        /** Whole length of the part, the longest of its tracks: the sound was laid out by the same measure. */
        val length = (0 until reader.trackCount).maxOf { val f = reader.getTrackFormat(it); if (f.containsKey(MediaFormat.KEY_DURATION)) f.getLong(MediaFormat.KEY_DURATION) else 0L }
        init { reader.selectTrack(index) }
        val time get() = reader.sampleTime
    }
    fun join(parts: List<File>, sound: File, target: File) {
        val muxer = MediaMuxer(target.path, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
        val voice = Track(sound, "audio/")
        var started = false
        try {
            var picture = Track(parts[0], "video/")
            val videoTrack = muxer.addTrack(picture.format); val audioTrack = muxer.addTrack(voice.format)
            // Phones encode upright films lying on their side and only note the turn.
            if (picture.format.containsKey(MediaFormat.KEY_ROTATION)) muxer.setOrientationHint(picture.format.getInteger(MediaFormat.KEY_ROTATION))
            muxer.start(); started = true
            var buffer = ByteBuffer.allocateDirect(1 shl 21); val info = MediaCodec.BufferInfo()
            fun copy(from: Track, track: Int, offset: Long) {
                val size = if (android.os.Build.VERSION.SDK_INT >= 28) from.reader.sampleSize.toInt() else buffer.capacity()
                if (size > buffer.capacity()) buffer = ByteBuffer.allocateDirect(size + (1 shl 18))
                buffer.clear()
                info.set(0, from.reader.readSampleData(buffer, 0), from.time + offset, if (from.reader.sampleFlags and MediaExtractor.SAMPLE_FLAG_SYNC != 0) MediaCodec.BUFFER_FLAG_KEY_FRAME else 0)
                if (info.size > 0) muxer.writeSampleData(track, buffer, info)
                from.reader.advance()
            }
            var offset = 0L
            for (i in parts.indices) {
                if (i > 0) picture = Track(parts[i], "video/")
                try {
                    while (picture.time >= 0) {
                        val at = picture.time + offset
                        while (voice.time in 0..at) copy(voice, audioTrack, 0)
                        copy(picture, videoTrack, offset)
                    }
                    offset += picture.length
                } finally { picture.reader.release() }
            }
            while (voice.time in 0..offset) copy(voice, audioTrack, 0)
            muxer.stop(); started = false
        } finally {
            voice.reader.release()
            // Stopping a half-written film throws; the file is thrown away by the caller anyway.
            if (started) try { muxer.stop() } catch (_: Exception) {}
            muxer.release()
        }
    }
}
