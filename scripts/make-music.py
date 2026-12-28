#!/usr/bin/env python3
"""Loopable tunes and background sounds for films, synthesized from scratch: no samples, no third-party rights.
python3 scripts/make-music.py  ->  assets/music/*.m4a (needs numpy and ffmpeg)"""
import pathlib, subprocess, numpy as np
SR = 44100
OUT = pathlib.Path(__file__).resolve().parent.parent / 'assets/music'
rng = np.random.default_rng(7)
hz = lambda n: 440 * 2 ** ((n - 69) / 12)

class Tape:
    """Circular stereo buffer: tails wrap round, so the loop has no seam."""
    def __init__(s, bpm, beats): s.beat = 60 / bpm; s.n = int(beats * s.beat * SR); s.b = np.zeros((s.n, 2))
    def put(s, at, wave, gain=1., pan=0.):
        i = (int(at * s.beat * SR) + np.arange(len(wave))) % s.n
        s.b[:, 0] += np.bincount(i, wave * gain * np.cos((pan + 1) * np.pi / 4), s.n); s.b[:, 1] += np.bincount(i, wave * gain * np.sin((pan + 1) * np.pi / 4), s.n)
def t(d): return np.arange(int(d * SR)) / SR
def env(x, a, r): return np.minimum(1, x / max(a, 1e-4)) * np.minimum(1, (x[-1] - x) / max(r, 1e-4) + 1e-9)
def low(w, k):
    f = np.fft.rfftfreq(len(w), 1 / SR); return np.fft.irfft(np.fft.rfft(w) / np.sqrt(1 + (f / k) ** 4), len(w))
def high(w, k):
    f = np.fft.rfftfreq(len(w), 1 / SR); return np.fft.irfft(np.fft.rfft(w) * (f / k) ** 2 / np.sqrt(1 + (f / k) ** 4), len(w))
def piano(n, d=1.6, v=1.):
    x = t(d + .6); f = hz(n); w = np.zeros_like(x)
    for h, g in enumerate([1, .5, .28, .16, .1, .06], 1):
        w += g * np.sin(2 * np.pi * f * h * (1 + .0004 * h * h) * x) * np.exp(-x * (1.3 + h * .9) * (f / 260) ** .5)
    return w * env(x, .004, .25) * v + low(rng.normal(size=len(x)), 1800) * np.exp(-x * 90) * .05
def pluck(n, d=1.8, bright=.5):
    p = int(SR / hz(n)); N = int(d * SR); ex = low(rng.uniform(-1, 1, p), 2500 + 6000 * bright); out = np.zeros(N); out[:p] = ex
    for k in range(p, N, p):
        e = min(N, k + p); prev = out[k - p:k - p + (e - k)]; out[k:e] = .497 * (prev + np.concatenate(([out[k - p - 1] if k > p else 0], prev[:-1])))
    tune = hz(n) * (p + .5) / SR  # the averaging filter adds half a sample; stretch to the exact pitch
    return np.interp(np.arange(N) * tune, np.arange(N), out, right=0) * env(t(d)[:N], .001, .3)
def rhodes(n, d):
    x = t(d + .4); f = hz(n); return (np.sin(2 * np.pi * f * x + 1.3 * np.exp(-x * 4) * np.sin(2 * np.pi * f * x)) + .12 * np.sin(2 * np.pi * f * 7 * x) * np.exp(-x * 14)) * np.exp(-x * .9) * env(x, .008, .35) * (1 + .13 * np.sin(2 * np.pi * 4.6 * x))
def saw(n, d, cut=1800, a=.01, r=.1, spread=.006):
    x = t(d); f = hz(n); return low(sum(((x * f * (1 + s * spread) + s * .37) % 1) * 2 - 1 for s in (-1, 0, 1)) / 3, cut) * env(x, a, r)
def bass(n, d): x = t(d); f = hz(n); return low(np.sign(np.sin(2 * np.pi * f * x)) * .5 + np.sin(2 * np.pi * f * x), 420) * env(x, .005, .06)
def kick(): x = t(.32); return np.sin(2 * np.pi * (48 * x + 9 * (1 - np.exp(-x * 32)))) * np.exp(-x * 11)
def snare(s=1.): x = t(.24); return (high(rng.normal(size=len(x)), 1400) * np.exp(-x * 19) * .5 + np.sin(2 * np.pi * 190 * x) * np.exp(-x * 28) * .6) * s
def hat(o=False): d = .22 if o else .06; x = t(d); return high(rng.normal(size=len(x)), 7000) * np.exp(-x * (12 if o else 60)) * .4
def box(n): x = t(2.6); f = hz(n); return (np.sin(2 * np.pi * f * x) + .4 * np.sin(2 * np.pi * f * 3.01 * x) * np.exp(-x * 5) + .2 * np.sin(2 * np.pi * f * 5.4 * x) * np.exp(-x * 12)) * np.exp(-x * 2.2) * env(x, .002, .2)
def room(b, wet, sec=1.1):
    n = int(sec * SR); ir = rng.normal(size=(n, 2)) * np.exp(-np.arange(n) / SR * 5.5 / sec)[:, None]; ir /= np.sqrt((ir ** 2).sum(0))
    f = np.fft.rfft(b, axis=0) * np.fft.rfft(np.vstack([ir, np.zeros((len(b) - n, 2))]), axis=0); return b + wet * np.fft.irfft(f, len(b), axis=0)

# The pianist of a silent film: a slightly out-of-tune saloon piano.
def tonk(n, d, v): return piano(n - .06, d, v) * .62 + piano(n + .11, d, v) * .38
C, F, G7, D7, Am, E7, Dm = (48, 55, 64, 67, 72), (41, 48, 65, 69, 72), (43, 50, 65, 67, 71), (50, 45, 66, 69, 72), (45, 52, 64, 69, 72), (40, 47, 62, 68, 71), (50, 45, 65, 69, 74)
def stride(m, i, chord, gain=1.):
    """Left hand: bass on the beat, chord between the beats."""
    low_note, fifth = chord[0], chord[1]
    m.put(i, tonk(low_note - (0 if i % 2 == 0 else 0), .28, .9) if i % 2 == 0 else tonk(fifth - (12 if fifth > low_note + 4 else 0), .28, .8), .5 * gain, -.25)
    for k in chord[2:]: m.put(i + .5 + rng.uniform(-.008, .008), tonk(k, .12, .5), .17 * gain, -.1)
def cinema():
    """«The Entertainer», Scott Joplin, 1902: public domain. Played here by this script, note by note."""
    head = [(76, 1), (84, 2), (76, 1), (84, 2), (76, 1), (84, 1)]
    a = head + [(84, 5), (84, 1), (86, 1), (87, 1), (88, 1), (84, 1), (86, 1), (88, 2), (83, 1), (86, 2), (84, 6), (74, 1), (75, 1)]
    b = head + [(84, 1), (81, 1), (79, 1), (78, 1), (81, 1), (84, 1), (88, 2), (86, 1), (84, 1), (81, 1), (86, 5), (86, 6), (74, 1), (75, 1)]
    a2 = head + [(84, 5), (84, 1), (86, 1), (87, 1), (88, 1), (84, 1), (86, 1), (88, 2), (83, 1), (86, 2), (84, 5), (None, 1), (84, 1), (86, 1)]
    run = [(88, 1), (84, 1), (86, 1), (88, 2), (84, 1), (86, 1), (84, 1)]
    c = run + run + [(88, 1), (84, 1), (86, 1), (88, 2), (83, 1), (86, 2), (84, 6), (74, 1), (75, 1)]
    bars_a = [(C, C), (F, C), (C, G7), (C, C)]
    chords = bars_a + [(C, C), (D7, D7), (D7, D7), (G7, G7)] + bars_a + [(C, C), (F, F), (C, G7), (C, G7)]
    m = Tape(92, 64)
    for turn in range(2):
        start = turn * 32
        for i, pair in enumerate(chords):
            for beat, chord in enumerate(pair): stride(m, start + i * 2 + beat, chord)
        at = 0
        for n, length in a + b + a2 + c:
            if n is not None:
                dur = max(.16, length * .25 * m.beat * .9)
                m.put(start + at / 4 + rng.uniform(-.006, .006), tonk(n - 12, dur, .8), .5, .28)
                if turn and length > 1: m.put(start + at / 4, tonk(n, dur, .5), .16, .4)
            at += 1 if n is None else length
        m.put(start - .5, tonk(62, .15, .6), .4, .28); m.put(start - .25, tonk(63, .15, .6), .4, .28)
    return low2(room(m.b, .14, .7), 6000)
def chase():
    """A gallop for a chase, written for this app."""
    m = Tape(152, 32)
    chords = [(Am, Am), (Am, Am), (E7, E7), (E7, E7), (Am, Am), (Dm, Dm), (E7, E7), (Am, E7)] * 1
    for turn in range(2):
        for i, pair in enumerate(chords):
            for beat, chord in enumerate(pair): stride(m, turn * 16 + i * 2 + beat, chord, .9)
    bars = [[69, 72, 76, 72, 69, 72, 76, 72], [81, 80, 81, 76, 72, 76, 69, None], [68, 71, 76, 71, 68, 71, 76, 71], [80, 79, 80, 76, 71, 74, 68, None],
            [69, 72, 76, 81, 84, 81, 76, 72], [74, 77, 81, 86, 81, 77, 74, 77], [76, 80, 83, 88, 86, 83, 80, 76], [81, 76, 72, 69, 68, 71, 74, 76]]
    for turn in range(2):
        for i, bar in enumerate(bars):
            for j, n in enumerate(bar):
                if n is not None: m.put(turn * 16 + i * 2 + j / 4, tonk(n + (12 if turn and i < 4 else 0), .16, .8), .42, .3)
    return low2(room(m.b, .14, .6), 6000)
def low2(b, k): return np.stack([low(b[:, 0], k), low(b[:, 1], k)], 1)
def neon():
    m = Tape(104, 32); ch = [(33, 57, 60, 64), (29, 53, 57, 60), (36, 55, 60, 64), (31, 55, 59, 62)] * 2
    for i, c in enumerate(ch):
        for k in c[1:]: m.put(i * 4, saw(k, 4.05 * m.beat, 1300, .25, .4, .009), .14, (k % 3 - 1) * .5)
        for s in range(16): m.put(i * 4 + s / 4, bass(c[0] + (12 if s % 4 == 2 else 0), m.beat * .22), .3)
        for s in range(16): m.put(i * 4 + s / 4, saw(c[1 + (s * 2 + s // 4) % 3] + 12 + (12 if s % 8 > 4 else 0), .16, 3200, .002, .1), .085, .6 * (-1) ** s)
    for b in range(32):
        m.put(b, kick(), .75) if b % 2 == 0 else m.put(b, room(np.stack([np.pad(snare(), (0, SR // 2))] * 2, 1), .5, .4)[:, 0], .5)
        m.put(b + .5, hat(), .28, .2); m.put(b, hat(), .2, .2)
    for at, n, d in [(0, 76, 1.5), (1.5, 74, .5), (2, 72, 2), (4, 69, 3), (8, 72, 1.5), (9.5, 74, .5), (10, 76, 2), (12, 74, 3), (16, 76, 1.5), (17.5, 79, .5), (18, 81, 2), (20, 76, 3), (24, 79, 1), (25, 76, 1), (26, 74, 2), (28, 71, 3)]: m.put(at, saw(n, d * m.beat, 2600, .03, .15), .15)
    return room(m.b, .16)
def lofi():
    m = Tape(76, 32); ch = [(41, 60, 64, 67, 69), (40, 59, 62, 67, 71), (38, 60, 65, 69, 72), (43, 59, 65, 69, 74)] * 2
    for i, c in enumerate(ch):
        for j, k in enumerate(c[1:]): m.put(i * 4 + j * .03, rhodes(k, 2.6), .17, (j - 1.5) * .25); m.put(i * 4 + 2.5 + j * .02, rhodes(k, 1.), .1, (j - 1.5) * .25)
        for at, d in ((0, .9), (1.5, .4), (2.66, .8)): m.put(i * 4 + at, bass(c[0], d * m.beat), .3)
    for b in range(0, 32, 2):
        m.put(b, kick(), .6); m.put(b + 1.05, snare(.8), .4)
        if b % 4: m.put(b + .66, kick(), .4)
        for h in range(4): m.put(b + h / 2 + (.08 if h % 2 else 0), hat(), .16 + .08 * (h % 2 == 0), .3)
    for at, n in [(1, 76), (1.66, 74), (2, 72), (5, 71), (6, 74), (9, 72), (9.66, 74), (10, 77), (11, 76), (13.5, 74), (17, 79), (17.66, 76), (18, 72), (21, 74), (22, 71), (25, 69), (25.66, 72), (26, 77), (29, 74), (30, 71)]: m.put(at, rhodes(n + 0, .9), .16, .35)
    b = low2(room(m.b, .1), 4200); crackle = np.zeros((m.n, 2)); idx = rng.integers(0, m.n, 260); crackle[idx] = rng.normal(size=(260, 2)) * .22
    return b + low2(crackle, 5000) + low2(rng.normal(size=(m.n, 2)), 2400) * .0035
def road():
    m = Tape(112, 32); ch = [(43, 55, 59, 62, 67), (40, 55, 59, 64, 67), (36, 55, 60, 64, 67), (38, 57, 62, 66, 69)] * 2; pat = [0, 2, 3, 2, 4, 2, 3, 2]
    for i, c in enumerate(ch):
        for s in range(8): m.put(i * 4 + s / 2 + rng.uniform(-.01, .01), pluck(c[pat[s]], 1.6, .6 if s % 4 else 1), .42 if s % 4 == 0 else .28, -.35)
        m.put(i * 4, bass(c[0] - 0, 1.6 * m.beat), .22); m.put(i * 4 + 2, bass(c[0] + 7, 1.6 * m.beat), .16)
    for at, n in [(0, 74), (1, 71), (1.5, 74), (2, 79), (4, 76), (5, 74), (6, 71), (8, 72), (9, 76), (10, 79), (12, 78), (13, 76), (14, 74), (16, 83), (17, 79), (18, 74), (20, 76), (21, 79), (22, 83), (24, 84), (25, 83), (26, 79), (28, 81), (30, 78)]: m.put(at, pluck(n, 1.4, .9), .3, .4)
    for b in range(32): m.put(b + .5, hat(), .15, .1); b % 2 == 0 and m.put(b, kick(), .32)
    return room(m.b, .14)
def disco():
    m = Tape(118, 32); ch = [(33, 57, 60, 64), (38, 57, 62, 65), (31, 55, 59, 62), (36, 55, 60, 64)] * 2
    for i, c in enumerate(ch):
        for s in range(8): m.put(i * 4 + s / 2, bass(c[0] + 12 * (s % 2), m.beat * .4), .32)
        for k in c[1:]:
            m.put(i * 4, saw(k + 12, 3.9 * m.beat, 2600, .18, .3, .01), .075, .4)
            for at in (.5, 1.25, 1.5, 2.5, 3.25): m.put(i * 4 + at, pluck(k + 12, .14, 1), .2, -.5)
    for b in range(32):
        m.put(b, kick(), .72); m.put(b + .5, hat(True), .3, .2); m.put(b + .25, hat(), .14, -.2); m.put(b + .75, hat(), .14, -.2)
        if b % 2: m.put(b, snare(), .4)
    for at, n in [(0, 81), (.75, 79), (1.5, 76), (4, 77), (4.75, 76), (5.5, 74), (8, 79), (8.75, 77), (9.5, 74), (12, 76), (13, 79), (14, 84)]:
        for r in (0, 16): m.put(at + r, saw(n, .32, 3600, .02, .15, .01), .17, .1)
    return room(m.b, .1, .7)
def dream():
    m = Tape(66, 24); ch = [(48, 60, 64, 71), (45, 60, 64, 69), (41, 60, 65, 69), (43, 59, 62, 69), (45, 60, 64, 67), (43, 59, 62, 67)]
    for i, c in enumerate(ch):
        for j, k in enumerate(c): m.put(i * 4 - .5, low(saw(k, 5.2 * m.beat, 700, 1.2, 1.4, .005), 900), .2, (j - 1.5) * .4)
    for at, n in [(0, 79), (1, 84), (2, 83), (4, 76), (5.5, 81), (7, 79), (8, 77), (9, 81), (10, 84), (12, 83), (13, 79), (14, 74), (16, 76), (17, 79), (18, 88), (20, 86), (21, 83), (22, 79)]: m.put(at, box(n), .2, rng.uniform(-.5, .5))
    return room(m.b, .4, 2.4)
def waltz():
    m = Tape(150, 48); ch = [(43, 59, 62, 67), (43, 59, 62, 67), (38, 57, 62, 66), (38, 57, 60, 66), (43, 59, 62, 67), (40, 59, 64, 67), (45, 60, 64, 69), (38, 57, 60, 66)] * 2
    for i, c in enumerate(ch):
        m.put(i * 3, bass(c[0], .9 * m.beat), .3)
        for b in (1, 2):
            for k in c[1:]: m.put(i * 3 + b, piano(k, .28, .55), .16, -.25)
    for at, n in [(0, 79), (2, 78), (3, 79), (5, 83), (6, 86), (8, 84), (9, 81), (11, 78), (12, 79), (14, 83), (15, 88), (17, 86), (18, 84), (20, 81), (21, 78), (24, 83), (26, 84), (27, 86), (30, 81), (32, 83), (33, 84), (36, 79), (38, 81), (39, 83), (42, 84), (44, 81), (45, 78)]: m.put(at, box(n), .22, .3)
    return room(m.b, .3, 1.6)
def party():
    m = Tape(132, 32); ch = [(36, 60, 64, 67), (41, 60, 65, 69), (43, 59, 62, 67), (36, 60, 64, 67)] * 2
    for i, c in enumerate(ch):
        for b in range(4): m.put(i * 4 + b, bass(c[0] + (7 if b % 2 else 0), .5 * m.beat), .34)
        for k in c[1:]:
            for at in (.5, 1.5, 2.5, 3.5): m.put(i * 4 + at, pluck(k + 12, .2, 1), .22, .4)
    for b in range(32): m.put(b, kick(), .6); m.put(b + .5, hat(), .2, .2); b % 2 and m.put(b, snare(), .36)
    for at, n in [(0, 79), (.5, 79), (1, 81), (2, 79), (3, 84), (4, 81), (6, 77), (8, 79), (8.5, 79), (9, 83), (10, 86), (11, 83), (12, 84), (14, 79)]:
        for r in (0, 16): m.put(at + r, piano(n, .4, 1), .3, -.2); m.put(at + r, piano(n + 12, .3, .5), .14, -.2)
    return room(m.b, .14, .7)
def chip():
    m = Tape(140, 32); sq = lambda n, d, w=.5: (lambda x: (np.where((x * hz(n)) % 1 < w, 1., -1.)) * env(x, .002, .03) * np.exp(-x * 3))(t(d))
    for i, c in enumerate([(45, 57, 60, 64), (41, 57, 60, 65), (48, 55, 60, 64), (43, 55, 59, 62)] * 2):
        for s in range(8): m.put(i * 4 + s / 2, sq(c[0], m.beat * .4, .25), .16)
        for s in range(16): m.put(i * 4 + s / 4, sq(c[1 + s % 3] + 12, m.beat * .22), .07, .5)
    for at, n in [(0, 76), (.5, 72), (1, 76), (1.5, 81), (3, 79), (4, 77), (5, 76), (5.5, 74), (6, 72), (8, 79), (9, 76), (10, 84), (11, 83), (12, 79), (13, 74), (14, 79), (15, 71)]:
        for r in (0, 16): m.put(at + r, sq(n, m.beat * .8), .15, -.3)
    for b in range(32): m.put(b, kick(), .4); m.put(b + .5, hat(), .16)
    return room(m.b, .06, .4)
def detective():
    m = Tape(84, 32); walk = [38, 41, 43, 44, 45, 44, 43, 41, 38, 36, 34, 33, 38, 41, 45, 49] * 2
    for i, n in enumerate(walk): m.put(i * 2, bass(n, 1.7 * m.beat), .36); m.put(i * 2 + 1, hat(), .16, .3); i % 2 and m.put(i * 2 + .66, hat(), .1, .3)
    for i, c in enumerate([(62, 65, 69, 76), (62, 65, 70, 76), (61, 64, 70, 73), (62, 65, 69, 74)] * 2):
        for k in c: m.put(i * 4 + 1.5, piano(k, 1.2, .5), .12, -.4)
    for at, n in [(0, 74), (1.5, 77), (2, 81), (5, 80), (6, 77), (8, 74), (11, 73), (12, 76), (14, 69), (16, 81), (17.5, 82), (18, 81), (21, 77), (22, 74), (25, 70), (26, 73), (28, 74)]: m.put(at, low(saw(n, 1.5 * m.beat, 1500, .09, .5, .012), 2200), .2, .15)
    return room(m.b, .34, 2.2)
def summer():
    m = Tape(104, 32); ch = [(41, 60, 65, 69), (36, 60, 64, 67), (43, 59, 62, 67), (45, 60, 64, 69)] * 2
    for i, c in enumerate(ch):
        m.put(i * 4, bass(c[0], 1.4 * m.beat), .32); m.put(i * 4 + 2.5, bass(c[0], .8 * m.beat), .26)
        for at in (0, 1, 1.5, 2.5, 3, 3.5):
            for j, k in enumerate(c[1:]): m.put(i * 4 + at + j * .02, pluck(k, .7, .8), .16, -.4)
    for at, n in [(0, 77), (1, 81), (1.5, 84), (3, 81), (4, 79), (6, 76), (8, 74), (9, 79), (10, 83), (12, 81), (14, 76), (16, 77), (17, 81), (18, 86), (19, 84), (20, 88), (22, 84), (24, 83), (26, 79), (28, 81), (30, 84)]: m.put(at, box(n), .2, .4)
    for b in range(32): m.put(b, kick(), .34); m.put(b + .5, hat(), .14, .3)
    return room(m.b, .22, 1.3)
def noise(n): return rng.standard_normal(n)
def wrap(w, k=SR):
    """The end melts into the beginning, so the sound may repeat for ever."""
    f = np.linspace(0, 1, k)[:, None]; b = w[:-k].copy(); b[:k] = w[:k] * np.sqrt(f) + w[-k:] * np.sqrt(1 - f); return b
def stereo(make): return np.stack([make(), make()], 1)
def projector():
    n = 13 * SR; x = np.arange(n) / SR; w = stereo(lambda: low(high(noise(n), 300), 2600) * (.16 + .5 * np.maximum(0, np.sin(2 * np.pi * 18 * x)) ** 9)); hum = .05 * np.sin(2 * np.pi * 100 * x) + .03 * np.sin(2 * np.pi * 200 * x)
    return wrap(w + hum[:, None])
def vinyl():
    n = 13 * SR; pops = np.zeros(n); pops[rng.integers(0, n, 420)] = rng.uniform(-1, 1, 420) ** 3 * 9; w = low(high(pops, 700), 6000) * 3 + low(noise(n), 900) * .09
    return wrap(np.stack([w, np.roll(w, 30)], 1))
def rain():
    n = 17 * SR; drops = np.zeros(n); at = rng.integers(0, n, 5200); drops[at] = rng.uniform(.1, 1, 5200) ** 4 * 5
    return wrap(stereo(lambda: high(noise(n), 1800) * .16 + low(noise(n), 500) * .22 + low(high(np.roll(drops, int(rng.integers(0, n))), 1500), 5200) * .8))
def sea():
    n = 25 * SR; x = np.arange(n) / SR; swell = (.16 + .84 * (.5 + .5 * np.sin(2 * np.pi * x / 8 - 1.2)) ** 2.4)
    return wrap(stereo(lambda: (low(noise(n), 700) * .9 + high(low(noise(n), 5200), 1300) * .5 * swell) * swell))
OUT.mkdir(parents=True, exist_ok=True)
for name, make in dict(cinema=cinema, chase=chase, neon=neon, lofi=lofi, road=road, disco=disco, dream=dream, waltz=waltz, party=party, chip=chip, detective=detective, summer=summer, projector=projector, vinyl=vinyl, rain=rain, sea=sea).items():
    if (OUT / f'{name}.m4a').exists() and '--all' not in __import__('sys').argv: continue
    b = np.tanh(make() * 1.1); b *= .8 / np.abs(b).max(); b *= min(1, .13 / np.sqrt((b ** 2).mean()))
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'aac', '-b:a', '128k', str(OUT / f'{name}.m4a')], input=(np.clip(b, -1, 1) * 32767).astype('<i2').tobytes(), check=True)
    print(name, round(len(b) / SR, 1), 's rms', round(float(np.sqrt((b ** 2).mean())), 3), 'peak', round(float(np.abs(b).max()), 2))
