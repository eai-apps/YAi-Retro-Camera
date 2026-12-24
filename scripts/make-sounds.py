#!/usr/bin/env python3
"""Original synthesised camera sounds (no recordings)."""
import wave
from pathlib import Path
import numpy as np
OUT = Path(__file__).resolve().parent.parent / 'assets/sounds'; R = 32000; rng = np.random.default_rng(5)
def env(n, a, d): t = np.arange(n) / R; return np.minimum(t / a, 1) * np.exp(-t / d)
def band(x, lo, hi):
    f = np.fft.rfft(x); q = np.fft.rfftfreq(len(x), 1 / R); f *= 1 / (1 + (lo / np.maximum(q, 1)) ** 4) / (1 + (q / hi) ** 4); y = np.fft.irfft(f, len(x)); return y / (np.abs(y).max() + 1e-9)
def tick(out, at, gain, lo=900, hi=7000, d=.006, tone=0):
    n = int(R * .09); i = int(at * R); x = band(rng.normal(size=n), lo, hi) * env(n, .0004, d)
    if tone: x += .5 * np.sin(2 * np.pi * tone * np.arange(n) / R) * env(n, .0004, d * 1.6)
    m = min(n, len(out) - i); out[i:i + m] += gain * x[:m]
def save(name, x):
    x = np.tanh(x * 1.2); x = x / np.abs(x).max() * .8
    with wave.open(str(OUT / f'{name}.wav'), 'wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(R); w.writeframes((x * 32767).astype('<i2').tobytes())
z = lambda s: np.zeros(int(R * s))
x = z(.22); tick(x, .002, .7, 500, 4500, .005, 420); tick(x, .034, 1, 1200, 9000, .004); tick(x, .092, .8, 700, 6000, .007, 310); save('shutter', x)
x = z(.7); [tick(x, .02 + i * .027, .5 + .2 * (i % 2), 1500, 8000, .003, 900) for i in range(20)]; n = len(x); x += .14 * band(rng.normal(size=n), 200, 1400) * np.clip(np.sin(np.pi * np.arange(n) / n), 0, 1); tick(x, .6, 1, 400, 3500, .01, 220); save('advance', x)
x = z(.06); tick(x, .001, 1, 1800, 9000, .002, 1500); save('dial', x)
x = z(.5); tick(x, .01, .5, 300, 2500, .02, 140); tick(x, .2, 1, 250, 2200, .02, 110); tick(x, .29, .6, 900, 6000, .006); save('load', x)
x = z(1.5); n = len(x); t = np.arange(n) / R; x += .5 * band(rng.normal(size=n), 250, 2600) * (.55 + .45 * np.sin(2 * np.pi * 31 * t)) * np.minimum(t / .08, 1) * np.minimum((1.5 - t) / .15, 1); x += .22 * np.sin(2 * np.pi * 92 * t) * np.minimum((1.5 - t) / .15, 1); tick(x, 1.38, .9, 400, 3000, .012, 180); save('eject', x)
