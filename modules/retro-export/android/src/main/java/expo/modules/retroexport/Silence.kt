package expo.modules.retroexport

import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.MediaMuxer
import java.io.File

/** Quiet sound track for photos and mute clips: only parts with equal tracks can be glued without encoding. */
internal object Silence {
    fun write(target: File, lengthUs: Long) {
        val rate = 48000
        val format = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, rate, 2).apply { setInteger(MediaFormat.KEY_BIT_RATE, 192000); setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC) }
        val codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC); val muxer = MediaMuxer(target.path, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4); var started = false
        try {
            codec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE); codec.start()
            val info = MediaCodec.BufferInfo(); val total = lengthUs * rate / 1_000_000; var sent = 0L; var fed = false; var track = -1; var idle = 0
            while (true) {
                if (!fed) {
                    val slot = codec.dequeueInputBuffer(5_000)
                    if (slot >= 0) {
                        val buffer = codec.getInputBuffer(slot)!!; buffer.clear(); val count = minOf(total - sent, (buffer.capacity() / 4).toLong(), 4096L).toInt()
                        buffer.put(ByteArray(count * 4)); fed = sent + count >= total
                        codec.queueInputBuffer(slot, 0, count * 4, sent * 1_000_000 / rate, if (fed) MediaCodec.BUFFER_FLAG_END_OF_STREAM else 0); sent += count
                    }
                }
                val slot = codec.dequeueOutputBuffer(info, 5_000)
                if (slot == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) { track = muxer.addTrack(codec.outputFormat); muxer.start(); started = true; continue }
                if (slot < 0) { check(++idle < 1500) { "Звуковой кодек молчит" }; continue }
                idle = 0
                if (info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG == 0 && info.size > 0) muxer.writeSampleData(track, codec.getOutputBuffer(slot)!!, info)
                codec.releaseOutputBuffer(slot, false)
                if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) break
            }
            muxer.stop(); started = false
        } finally { runCatching { codec.stop() }; codec.release(); if (started) runCatching { muxer.stop() }; runCatching { muxer.release() } }
    }
}
