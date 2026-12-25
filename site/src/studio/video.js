// Films in the browser: the phone's or computer's own decoder and encoder through Mediabunny, no server.
import { ALL_FORMATS, AudioBufferSink, AudioBufferSource, BlobSource, BufferTarget, CanvasSource, Input, Mp4OutputFormat, Output, VideoSampleSink, WebMOutputFormat, getFirstEncodableAudioCodec, getFirstEncodableVideoCodec, QUALITY_HIGH } from 'mediabunny';
import { canvas } from './picture.js';
const RATE = 48000;
export const possible = () => 'VideoEncoder' in window && 'VideoDecoder' in window;
export async function open(file) {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS }), track = await input.getPrimaryVideoTrack(); if (!track || !await track.canDecode()) throw Error('video');
  return { input, track, sound: await input.getPrimaryAudioTrack(), length: await track.computeDuration() };
}
async function soundOf(clip) {
  if (!clip.sound || !await clip.sound.canDecode()) return null;
  const bits = []; let end = 0; for await (const { buffer, timestamp } of new AudioBufferSink(clip.sound).buffers()) { bits.push([buffer, timestamp]); end = Math.max(end, timestamp + buffer.duration); }
  if (!bits.length) return null; const rate = bits[0][0].sampleRate, all = new AudioBuffer({ length: Math.ceil(end * rate) + 1, sampleRate: rate, numberOfChannels: Math.min(2, bits[0][0].numberOfChannels) });
  for (const [b, t] of bits) for (let c = 0; c < all.numberOfChannels; c++) { const at = Math.round(t * rate), data = b.getChannelData(c); all.copyToChannel(at < 0 ? data.subarray(-at) : data, c, Math.max(0, at)); }
  return all;
}
/**
 * parts: { source(t) for a still or clip for a recording, edit, from, to, speed, sound: 'own'|'old'|'none', seconds for a still }
 * Every part keeps the frame rate of its camera, so an old phone still stutters inside a common film.
 */
export async function make(parts, room, { most = 1280, music, volume = .7, cut = 'none', report = () => 0, stopped = () => false }) {
  const first = parts[0], source0 = first.clip ? { width: first.clip.track.displayWidth, height: first.clip.track.displayHeight } : first.source(0);
  const size = room.size(source0, first.edit, most), sheet = room.render(first.clip ? canvas(source0.width, source0.height) : source0, first.edit, { size }), W = sheet.width, H = sheet.height, stage = canvas(W, H), g = stage.getContext('2d'), page = canvas(8, 8);
  let format = new Mp4OutputFormat({ fastStart: 'in-memory' }), codec = await getFirstEncodableVideoCodec(['avc'], { width: W, height: H }), voice = await getFirstEncodableAudioCodec(['aac'], { numberOfChannels: 2, sampleRate: RATE });
  if (!codec || !voice) { format = new WebMOutputFormat(); codec = await getFirstEncodableVideoCodec(['vp9', 'vp8', 'av1'], { width: W, height: H }); voice = await getFirstEncodableAudioCodec(['opus'], { numberOfChannels: 2, sampleRate: RATE }); }
  if (!codec) throw Error('codec');
  const output = new Output({ format, target: new BufferTarget() }), picture = new CanvasSource(stage, { codec, bitrate: QUALITY_HIGH, keyFrameInterval: 2 });
  const lengths = parts.map(p => p.clip ? (p.to - p.from) / p.speed : p.seconds), total = lengths.reduce((a, b) => a + b, 0), wantSound = !!music || parts.some(p => p.clip?.sound && p.sound !== 'none');
  output.addVideoTrack(picture); let sound; if (voice && wantSound) { sound = new AudioBufferSource({ codec: voice, bitrate: 160000 }); output.addAudioTrack(sound); }
  await output.start();
  if (sound) {
    const mix = new OfflineAudioContext(2, Math.ceil(total * RATE), RATE); let t = 0;
    for (const [i, p] of parts.entries()) {
      const own = p.clip && p.sound !== 'none' ? await soundOf(p.clip) : null;
      if (own) {
        const s = mix.createBufferSource(), v = mix.createGain(); s.buffer = own; s.playbackRate.value = p.speed; v.gain.value = music ? .8 : 1;
        if (p.sound === 'old') { const lo = mix.createBiquadFilter(), hi = mix.createBiquadFilter(), press = mix.createDynamicsCompressor(); lo.type = 'lowpass'; lo.frequency.value = 3600; hi.type = 'highpass'; hi.frequency.value = 260; s.connect(hi).connect(lo).connect(press).connect(v);
          const n = mix.createBuffer(1, RATE * 2, RATE), d = n.getChannelData(0); for (let k = 0; k < d.length; k++) d[k] = (Math.random() * 2 - 1) * .018; const hiss = mix.createBufferSource(); hiss.buffer = n; hiss.loop = true; hiss.connect(mix.destination); hiss.start(t); hiss.stop(t + lengths[i]); }
        else s.connect(v);
        v.connect(mix.destination); s.start(t, p.from, p.to - p.from);
      }
      t += lengths[i];
    }
    if (music) { const s = mix.createBufferSource(), v = mix.createGain(); s.buffer = music; s.loop = true; v.gain.setValueAtTime(volume, 0); v.gain.setValueAtTime(volume, Math.max(0, total - 1.4)); v.gain.linearRampToValueAtTime(0, total); s.connect(v).connect(mix.destination); s.start(0); }
    await sound.add(await mix.startRendering()); sound.close();
  }
  let began = 0; const shape = room.size(source0, first.edit, most);
  for (const [i, p] of parts.entries()) {
    const camera = room.camera(p.edit.look), fps = Math.min(30, camera.fps || 30), count = Math.max(1, Math.round(lengths[i] * fps)), sink = p.clip && new VideoSampleSink(p.clip.track), times = Array.from({ length: count }, (_, n) => n / fps);
    const samples = sink ? sink.samplesAtTimestamps(times.map(t => p.from + t * p.speed))[Symbol.asyncIterator]() : null, frame = p.clip && canvas(p.clip.track.displayWidth, p.clip.track.displayHeight);
    for (const t of times) {
      if (stopped()) { await output.cancel(); return null; }
      let source; if (samples) { const { value } = await samples.next(); if (value) { value.draw(frame.getContext('2d'), 0, 0, frame.width, frame.height); value.close(); } source = frame; } else source = p.source(t);
      const cutTo = parts.length > 1 && p.edit.ratio === 'own' ? { ...p.edit, ratio: shape[0] / shape[1] } : p.edit, own = room.size(source, cutTo, most), made = room.render(source, cutTo, { size: own, time: t, shown: began + t, into: page, at: p.at });
      // Pieces of another shape are laid whole on black.
      const k = Math.min(W / made.width, H / made.height); g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.drawImage(made, (W - made.width * k) / 2, (H - made.height * k) / 2, made.width * k, made.height * k);
      if (parts.length > 1 && cut !== 'none') { const near = Math.min(i ? t : 9, i < parts.length - 1 ? lengths[i] - t : 9); if (near < .3) { g.globalAlpha = 1 - near / .3; g.fillStyle = cut === 'burn' ? '#ffd9a0' : '#000'; g.fillRect(0, 0, W, H); g.globalAlpha = 1; } }
      await picture.add(began + t, 1 / fps); report((began + t) / total);
    }
    began += lengths[i];
  }
  picture.close(); await output.finalize();
  return new Blob([output.target.buffer], { type: format instanceof Mp4OutputFormat ? 'video/mp4' : 'video/webm' });
}
