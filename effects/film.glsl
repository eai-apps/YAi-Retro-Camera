// YAi film engine. One source for Android export (GLSL), live preview and photos (SkSL), iOS export (MSL).
// Original procedural work. Everything happens in display-referred RGB inside the visible crop.
// The host provides: vec3 tex(vec2 uv) - picture sample, uv 0..1 inside the crop, clamped.
float hash12(vec2 p) {
    vec3 a = fract(vec3(p.x, p.y, p.x) * 0.1031);
    a += dot(a, a.yzx + 33.33);
    return fract((a.x + a.y) * a.z);
}
float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), f.x),
               mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), f.x), f.y);
}
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
vec3 hash32(vec2 p) {
    vec3 a = fract(vec3(p.x, p.y, p.x) * vec3(0.1031, 0.1030, 0.0973));
    a += dot(a, a.yxz + 33.33);
    return fract((a.xxy + a.yzz) * a.zyx);
}
// Three independent noises for little more than the price of one.
vec3 vnoise3(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash32(i), hash32(i + vec2(1.0, 0.0)), f.x),
               mix(hash32(i + vec2(0.0, 1.0)), hash32(i + vec2(1.0, 1.0)), f.x), f.y);
}
// Tone curve through five points for all channels at once.
vec3 curve(vec3 x) {
    x *= 4.0;
    return uLut0 + (uLut1 - uLut0) * clamp(x, 0.0, 1.0) + (uLut2 - uLut1) * clamp(x - 1.0, 0.0, 1.0)
         + (uLut3 - uLut2) * clamp(x - 2.0, 0.0, 1.0) + (uLut4 - uLut3) * clamp(x - 3.0, 0.0, 1.0);
}
vec3 film(vec2 uv, vec2 size) {
    float s = min(size.x, size.y) / 1080.0;
    vec2 ref = uv * size / s;               // picture measured on a 1080-pixel short side
    vec2 refSize = size / s;
    float tick = floor(uTime * uGrainSpeed);
    float slow = floor(uTime * 3.0);
    vec2 wrapT = vec2(fract(tick * 0.6180) * 311.0, fract(tick * 0.7548) * 173.0);
    vec2 p = uv;
    // A knock on the camera: strong at once, gone in a second. Up to three knocks per clip.
    float jolt = uJolt;
    if (uJoltA > 0.0) jolt += step(uJoltA, uTime) * exp((uJoltA - uTime) * 3.2);
    if (uJoltB > 0.0) jolt += step(uJoltB, uTime) * exp((uJoltB - uTime) * 3.2);
    if (uJoltC > 0.0) jolt += step(uJoltC, uTime) * exp((uJoltC - uTime) * 3.2);
    jolt = min(jolt, 1.0);

    // --- editing: slow camera move over a still, and the first and last moments of a clip
    if (uMove > 0.5) {
        float life = clamp(uTime / max(uLength, 0.1), 0.0, 1.0);
        float side = life - 0.5;
        if (uMove < 1.5) p = 0.5 + (p - 0.5) * (1.0 - 0.13 * life);
        else if (uMove < 2.5) p = 0.5 + (p - 0.5) * (0.87 + 0.13 * life);
        else if (uMove < 3.5) p = 0.5 + (p - 0.5) * 0.88 + vec2(side * 0.11, 0.0);
        else if (uMove < 4.5) p = 0.5 + (p - 0.5) * 0.88 - vec2(side * 0.11, 0.0);
        else p = 0.5 + (p - 0.5) * 0.88 + vec2(0.0, side * 0.11);
    }
    float cut = 0.0;
    float cutKind = 0.0;
    float inside = 1.0;
    if (uEnter > 0.5) { cut = 1.0 - smoothstep(0.0, 0.32, uTime); cutKind = uEnter; }
    if (uLeave > 0.5) {
        float away = smoothstep(uLength - 0.32, uLength - 0.02, uTime);
        if (away > cut) { cut = away; cutKind = uLeave; }
    }
    if (cutKind > 3.5 && cutKind < 4.5) {
        p.y += cut * (uTime < uLength * 0.5 ? 1.15 : -1.15);
        inside = step(0.0, p.y) * step(p.y, 1.0);
    } else if (cutKind > 4.5) {
        p.x += cut * (hash12(vec2(floor(uv.y * 42.0), floor(uTime * 24.0))) - 0.5) * 0.5;
    }

    // --- lens in front of the camera
    float glass = 1.0;
    if (uFish > 0.001) {
        vec2 k = (uv - 0.5) * size / min(size.x, size.y) * 2.0;
        float reach = length(k);
        glass = mix(1.0, 1.0 - smoothstep(0.95, 0.985, reach), uFish);
        p = mix(p, 0.5 + k * (0.5 + 0.46 * reach * reach) * 0.5 * min(size.x, size.y) / size, uFish);
    }
    if (uFold > 0.5) p.x = 0.5 - abs(p.x - 0.5);

    // --- transport: gate weave, lens barrel, tape line errors
    p += uWeave * 0.0045 * (vec2(vnoise(vec2(uTime * 7.0, 3.0)), vnoise(vec2(uTime * 6.0, 9.0))) - 0.5);
    vec2 c = p - 0.5;
    vec2 round2 = c * vec2(size.x / size.y, 1.0);
    float r2 = dot(round2, round2);
    p = 0.5 + c * (1.0 + uDistort * (r2 * 0.9 - 0.22));
    float line = floor(ref.y / 2.25);
    float lineNoise = hash12(vec2(line, tick)) - 0.5;
    float wobble = vnoise(vec2(ref.y * 0.012, uTime * 2.3)) - 0.5;
    float head = smoothstep(0.965, 1.0, uv.y);
    float bandY = fract(uTime * 0.11 + 0.23);
    float band = uTracking * smoothstep(0.045, 0.0, abs(uv.y - bandY)) * step(0.55, vnoise(vec2(slow * 0.31, 5.0)));
    p.x += uJitter * (lineNoise * 0.0022 + wobble * 0.004 + head * (0.05 + lineNoise * 0.05));
    p.x += band * (lineNoise * 0.05 + 0.012);
    if (jolt > 0.004) {
        float tear = vnoise(vec2(uv.y * 9.0, uTime * 11.0)) - 0.5;
        p.y = p.y + jolt * 0.10 * sin(uTime * 21.0);
        p.x += jolt * (tear * 0.13 + lineNoise * 0.03);
        band = max(band, jolt * step(0.62, vnoise(vec2(uv.y * 14.0, floor(uTime * 15.0)))) * 0.8);
    }
    float lost = 0.0;
    if (uSlip > 0.001) {
        // A worn tape loses the frame: now and then the picture jumps, rolls and catches again.
        float beat = floor(uTime / 2.3);
        float since = uTime - beat * 2.3 - hash12(vec2(beat, 41.0)) * 1.2;
        float fall = step(0.0, since) * step(since, 0.55) * step(1.0 - 0.75 * uSlip, hash12(vec2(beat, 17.0)));
        float left = 1.0 - since / 0.55;
        float roll = fall * left * left * (hash12(vec2(beat, 5.0)) > 0.5 ? 0.42 : -0.3);
        p.y += uSlip * 0.0035 * (hash12(vec2(floor(uTime * 25.0), 77.0)) - 0.5) + roll;
        p.x += fall * left * (lineNoise * 0.02 + 0.03 * sin(uv.y * 9.0 + uTime * 30.0));
        lost = fall * smoothstep(0.05, 0.0, min(abs(fract(p.y) - 0.0), abs(1.0 - fract(p.y)))) * step(0.02, abs(roll));
        if (fall > 0.5) p.y = fract(p.y);
        band = max(band, fall * left * 0.5 * step(0.7, vnoise(vec2(uv.y * 20.0, floor(uTime * 20.0)))));
    }

    // --- optics
    vec2 px = s / size;
    vec3 col = tex(p);
    if (uPixel > 0.01) {
        // A small sensor whose picture was enlarged: detail is gone, but the steps are smooth, as phones and players showed it.
        vec2 cell = vec2(uPixel) * px;
        vec2 at = p / cell - 0.5;
        vec2 id = floor(at);
        vec2 f = at - id;
        f = f * f * (3.0 - 2.0 * f);
        col = mix(mix(tex((id + 0.5) * cell), tex((id + vec2(1.5, 0.5)) * cell), f.x),
                  mix(tex((id + vec2(0.5, 1.5)) * cell), tex((id + 1.5) * cell), f.x), f.y);
    }
    vec2 e = px * mix(1.3, 5.0, uSoft) * max(1.0, uPixel);
    vec3 near4 = (tex(p + vec2(e.x, e.y * 0.4)) + tex(p + vec2(-e.x * 0.4, e.y))
                + tex(p + vec2(-e.x, -e.y * 0.4)) + tex(p + vec2(e.x * 0.4, -e.y))) * 0.25;
    vec3 raw = col;
    col = mix(col, near4, min(1.0, uSoft * 1.2));
    col += (raw - near4) * uSharpen;
    if (uField > 0.001) {
        // Old glass is sharp only in the middle; towards the edges points turn into short arcs around the centre.
        vec2 out2 = (uv - 0.5) * size;
        vec2 dir = out2 / max(length(out2), 1.0);
        float far = smoothstep(0.32, 1.02, length((uv - 0.5) * 1.42)) * uField;
        vec3 wide = vec3(0.0);
        for (int i = 0; i < 10; i++) {
            float n = float(i) + 0.5;
            float a = n * 2.39996;
            float r = sqrt(n / 10.0) * 24.0 * far;
            wide += tex(p + (dir * cos(a) * 0.55 + vec2(-dir.y, dir.x) * sin(a) * 1.35) * r * px);
        }
        col = mix(col, wide * 0.1, smoothstep(0.0, 0.12, far));
    }
    if (uBeauty > 0.001) {
        // Smooths skin only: warm tones are averaged with similar neighbours, eyes, hair and edges stay.
        float here = luma(col);
        vec3 even = col;
        float share = 1.0;
        for (int i = 0; i < 10; i++) {
            float n = float(i) + 0.5;
            float a = n * 2.39996;
            vec3 t = tex(p + vec2(cos(a), sin(a)) * sqrt(n / 10.0) * 13.0 * px);
            float d = luma(t) - here;
            float w = exp(-d * d * 260.0);
            even += t * w;
            share += w;
        }
        even /= share;
        float tone = smoothstep(0.03, 0.12, raw.r - raw.b) * smoothstep(0.0, 0.05, raw.r - raw.g + 0.02) * smoothstep(0.16, 0.34, here) * (1.0 - smoothstep(0.32, 0.55, raw.r - raw.b));
        col = mix(col, even * 1.02 + 0.012, uBeauty * tone);
    }
    if (uHdr > 0.001) {
        // Wide light: the neighbourhood of similar brightness says how dark this part of the scene is. Shadows open, the sky keeps its colour.
        float here = luma(col);
        float base = here;
        float share = 1.0;
        for (int i = 0; i < 12; i++) {
            float n = float(i) + 0.5;
            float a = n * 2.39996;
            float t = luma(tex(p + vec2(cos(a), sin(a)) * sqrt(n / 12.0) * 85.0 * px));
            float d = t - here;
            float w = exp(-d * d * 22.0);
            base += t * w;
            share += w;
        }
        base = clamp(base / share, 0.004, 1.0);
        float lifted = base + 0.30 * base * (1.0 - base) * (1.0 - base) * (2.0 - base) - 0.13 * smoothstep(0.62, 1.0, base) * base;
        vec3 wide = col * (lifted / base) + (here - base) * 0.38 + (raw - near4) * 0.35;
        float g = luma(wide);
        col = mix(col, vec3(g) + (wide - vec3(g)) * 1.12, uHdr);
    }
    if (uStreak > 0.001) {
        // Anamorphic glass draws a long blue line through every lamp.
        float ray = 0.0;
        for (int i = 0; i < 16; i++) {
            float at = (float(i) - 7.5) / 7.5;
            float reach = at * abs(at) * 330.0 + (hash12(ref + float(i)) - 0.5) * 26.0;
            float t = luma(tex(p + vec2(reach * px.x, 0.0)));
            ray += smoothstep(0.86, 1.0, t) * (1.0 - abs(at) * 0.8);
        }
        col = 1.0 - (1.0 - clamp(col, 0.0, 1.0)) * (1.0 - clamp(vec3(0.16, 0.42, 1.0) * ray * 0.11 * uStreak, 0.0, 1.0));
    }
    if (uPrism > 0.001) {
        vec2 off = vec2(0.13, 0.05) * uPrism;
        vec3 ghost = 1.0 - (1.0 - tex(p + off) * vec3(1.0, 0.5, 0.42)) * (1.0 - tex(p - off * 0.85) * vec3(0.38, 0.62, 1.0));
        col = mix(col, max(col, ghost), uPrism * 0.85 * smoothstep(0.08, 0.4, length(uv - 0.5)));
    }
    if (uStar > 0.001) {
        vec3 rays = vec3(0.0);
        for (int i = 0; i < 20; i++) {
            float n = float(i);
            float arm = n < 10.0 ? 1.0 : -1.0;
            float step1 = (n < 10.0 ? n : n - 10.0) - 4.5;
            vec3 t = tex(p + vec2(step1, step1 * arm) * 15.0 * px);
            rays += t * smoothstep(0.86, 1.0, luma(t)) * (1.0 - abs(step1) / 5.4);
        }
        col = 1.0 - (1.0 - clamp(col, 0.0, 1.0)) * (1.0 - clamp(rays * 0.3 * uStar, 0.0, 1.0));
    }
    if (uAberration > 0.001) {
        vec2 d = c * r2 * uAberration * 0.022;
        col.r = mix(col.r, tex(p + d).r, 0.85);
        col.b = mix(col.b, tex(p - d).b, 0.85);
    }
    if (uChroma > 0.001) {
        // Tape keeps brightness sharp and smears colour to the right.
        vec3 smear = vec3(0.0);
        for (int i = 0; i < 4; i++) {
            smear += tex(p - vec2((float(i) * 6.5 - 3.0) * px.x * (0.4 + uChroma * 1.6), 0.0));
        }
        smear *= 0.25;
        float y = luma(col);
        col = vec3(y) + mix(col - vec3(y), smear - vec3(luma(smear)), uChroma);
    }
    if (uHalation + uBloom > 0.001) {
        float spin = hash12(ref + wrapT) * 6.2831;
        vec3 glow = vec3(0.0);
        float total = 0.0;
        for (int i = 0; i < 8; i++) {
            float n = float(i) + 0.5;
            float a = n * 2.39996 + spin;
            float r = sqrt(n / 8.0);
            float w = 1.15 - r;
            vec3 t = tex(p + vec2(cos(a), sin(a)) * r * 30.0 * px);
            float lit = smoothstep(0.62, 1.0, luma(t));
            glow += t * lit * w;
            total += w;
        }
        glow /= total;
        float g = luma(glow);
        vec3 red = vec3(g * 0.95, g * 0.27, g * 0.07) * uHalation * (1.0 - 0.75 * smoothstep(0.6, 1.0, luma(col)));
        col = 1.0 - (1.0 - clamp(col, 0.0, 1.0)) * (1.0 - clamp(red, 0.0, 1.0)) * (1.0 - clamp(glow * uBloom * 0.6, 0.0, 1.0));
    }

    if (uBlock > 0.001) {
        // The first video phones: colour lives in large squares, every square is a little wrong, tones are few.
        vec2 grid = vec2(max(uPixel, 1.0) * 8.0) * s / size;
        vec2 id = floor(p / grid);
        vec3 patch3 = tex((id + 0.5) * grid);
        float y = luma(col);
        col = mix(col, vec3(y) + (patch3 - vec3(luma(patch3))), 0.85 * uBlock);
        float beat = floor(uTime * 5.0);
        col += (hash12(id + beat * 3.7) - 0.5) * 0.075 * uBlock;
        float lag = step(1.0 - 0.10 * uBlock, hash12(id * 1.3 + beat));
        col = mix(col, patch3, lag * 0.8);
        float levels = mix(96.0, 18.0, uBlock);
        col = floor(clamp(col, 0.0, 1.0) * levels + 0.5) / levels;
    }

    if (uSun > 0.001) {
        // The sun looks into the lens. It crosses the frame from corner to corner as the hand moves, hides behind leaves and comes back.
        // All of it is light: it adds to the picture before the film, so the film burns, warms and grains it like the rest.
        vec2 asp = vec2(size.x, size.y) / min(size.x, size.y);
        float t = uTime * 0.13;
        float way = 0.5 - 0.5 * cos(t * 3.1416);
        float turn2 = step(0.5, fract(floor(t) * 0.5 + 0.25));
        vec2 from = mix(vec2(-0.06, 0.02), vec2(1.06, -0.02), turn2);
        vec2 sun = mix(from, vec2(1.0 - from.x, 0.82 + 0.1 * sin(t * 2.3)), way);
        sun += vec2(sin(uTime * 1.7) + 0.5 * sin(uTime * 3.9 + 1.0), cos(uTime * 1.3) + 0.5 * sin(uTime * 4.7)) * 0.009;
        float leaves = smoothstep(0.16, 0.62, vnoise(vec2(uTime * 0.9, 5.0)) * 0.75 + vnoise(vec2(uTime * 3.1, 9.0)) * 0.25);
        float power = uSun * (0.62 + 0.75 * leaves);
        vec2 q = (uv - sun) * asp;
        float d = length(q);
        float ang = atan(q.y, q.x);
        // Light scattered inside the glass: shadows go milky first.
        vec3 light = vec3(1.0, 0.76, 0.42) * (0.85 * exp(-d * 1.55) + 0.14);
        light += vec3(1.0, 0.93, 0.78) * 1.9 * exp(-d * d * 26.0);
        float rays = vnoise(vec2(ang * 3.2 + 7.0, uTime * 0.23)) * vnoise(vec2(ang * 8.5 + 31.0, uTime * 0.31 + 4.0));
        light += vec3(1.0, 0.84, 0.58) * rays * 2.4 * exp(-d * 1.9) * smoothstep(0.03, 0.2, d);
        // Reflections between the lenses stand on the line through the middle of the frame and run the other way.
        vec2 axis = vec2(0.5) - sun;
        for (int i = 0; i < 6; i++) {
            float n = float(i);
            float place = 0.55 + n * 0.36 + 0.14 * hash12(vec2(n, 3.0));
            float wide = 0.035 + 0.13 * hash12(vec2(n, 7.0)) * (0.5 + 0.2 * n);
            vec2 g = (uv - (sun + axis * place)) * asp;
            // Rounded hexagon of the diaphragm.
            float a = atan(g.y, g.x) + 0.3;
            float r = length(g) * mix(1.0, cos(mod(a, 1.0472) - 0.5236) / 0.96, 0.7) / wide;
            float body = smoothstep(1.06, 0.82, r);
            float rim = body * smoothstep(0.55, 0.98, r);
            vec3 tone = clamp(vec3(0.62 + 0.5 * sin(n * 2.4 + 0.6), 0.52 + 0.34 * sin(n * 2.4 + 2.5), 0.45 + 0.5 * sin(n * 2.4 + 4.4)), 0.05, 1.0);
            light += tone * (0.17 * body + 0.30 * rim) * (0.6 + 0.6 * hash12(vec2(n, 13.0)));
        }
        light *= power;
        col = 1.0 - (1.0 - clamp(col, 0.0, 1.0)) * exp(-light * 1.35);
        // Against the light everything else becomes a little darker: the camera closes its eye.
        col *= 1.0 - 0.16 * power * smoothstep(0.25, 1.1, d);
    }

    if (uHare > 0.001) {
        // A sunbeam thrown by a mirror or by water. It runs over the whole picture, trembles and breaks into colours at the rim.
        vec2 asp = vec2(size.x, size.y) / min(size.x, size.y);
        float run = uTime * 0.31;
        vec2 hare = vec2(0.5 + 0.48 * sin(run * 1.9 + 0.7), 0.5 + 0.42 * sin(run * 1.27 + 2.1)) + vec2(sin(uTime * 7.1), cos(uTime * 6.3)) * 0.006;
        vec2 h = (uv - hare) * asp;
        h = vec2(h.x * 0.87 - h.y * 0.5, h.x * 0.5 + h.y * 0.87) * vec2(1.0, 1.7);
        float shape = length(h) * (1.0 + 0.5 * (vnoise(h * 7.0 + run * 2.0) - 0.5)) / (0.44 + 0.09 * sin(run * 3.0));
        // Bright threads, as on the bottom of a shallow sea.
        vec2 w = h * 11.0 + vec2(sin(h.y * 9.0 + uTime * 1.3), cos(h.x * 8.0 - uTime * 1.1)) * 0.6;
        float web = 1.0 - abs(2.0 * vnoise(w + run * 3.0) - 1.0);
        web *= 1.0 - abs(2.0 * vnoise(w * 1.7 - run * 4.0 + 13.0) - 1.0);
        vec3 patchy = vec3(smoothstep(1.1, 0.35, shape), smoothstep(1.03, 0.33, shape), smoothstep(0.96, 0.31, shape));
        vec3 light = patchy * vec3(1.0, 0.92, 0.76) * (0.62 + 1.7 * web * web);
        // Faint sparks far from the patch.
        float far = smoothstep(0.80, 1.0, vnoise(uv * asp * 6.0 + vec2(run * 3.1, -run * 2.3))) * smoothstep(2.6, 1.0, shape);
        light += vec3(1.0, 0.9, 0.7) * far * 0.5;
        // Light falls on things, so bright things answer more than dark ones.
        vec3 lit = clamp(col, 0.0, 1.0);
        col = 1.0 - (1.0 - lit) * exp(-light * uHare * (0.50 + 1.5 * lit));
    }
    if (uLeaves > 0.001) {
        // Sun through leaves: soft round spots of light sway on everything, the shade between them is cooler.
        vec2 asp = vec2(size.x, size.y) / min(size.x, size.y);
        vec2 sway = vec2(sin(uTime * 0.7) + 0.4 * sin(uTime * 1.9), cos(uTime * 0.6)) * 0.05;
        vec2 q = uv * asp;
        // Every gap between the leaves throws a small round picture of the sun; they overlap and tremble.
        float spots = 0.0;
        for (int k = 0; k < 2; k++) {
            float n = float(k);
            vec2 g = (q + sway * (1.0 + n)) * (3.1 + 2.3 * n) + n * 7.3;
            vec2 cell = floor(g - 0.5);
            for (int i = 0; i < 4; i++) {
                vec2 id = cell + vec2(mod(float(i), 2.0), floor(float(i) * 0.5));
                vec2 at = id + 0.28 + 0.44 * vec2(hash12(id + n * 31.0), hash12(id.yx + 5.0 + n * 17.0));
                float r = 0.30 + 0.24 * hash12(id + 9.0);
                float on = smoothstep(0.30, 0.55, hash12(id + 21.0) + 0.16 * sin(uTime * (0.8 + hash12(id)) + id.x * 3.0));
                spots += on * smoothstep(1.35, 0.55, length((g - at) * vec2(1.0, 0.82)) / r) * (0.55 + 0.45 * hash12(id + 2.0));
            }
        }
        // Patches of open light and of deep shade.
        spots *= 0.45 + 0.9 * vnoise((q + sway * 0.5) * 1.6 + 40.0);
        float sky2 = max(smoothstep(0.62, 0.92, luma(col)) * 0.75, smoothstep(0.02, 0.16, col.b - col.r) * smoothstep(0.35, 0.6, col.b) * 0.92);
        vec3 fall = mix(vec3(0.60, 0.64, 0.70), vec3(1.34, 1.22, 0.98), 1.0 - exp(-spots * 1.5));
        col *= mix(vec3(1.0), mix(fall, vec3(1.0), sky2), uLeaves);
    }

    // --- light: on-camera flash falls off towards the edges
    float edge = length((uv - 0.5) * vec2(1.0, size.y / size.x) / max(1.0, size.y / size.x) * 2.0);
    float around = length((uv - 0.5) * 1.42);
    col *= 1.0 + uFlash * (0.42 * smoothstep(0.95, 0.0, edge) - 0.34 * smoothstep(0.45, 1.1, around));

    if (uGel > 0.001) {
        // Coloured flash from one side, its opposite colour from the other.
        vec3 wheel = vec3(uHue, uHue + 0.6667, uHue + 0.3333);
        vec3 lamp = clamp(abs(fract(wheel) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
        vec3 other = clamp(abs(fract(wheel + 0.45) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
        vec3 paint = mix(lamp, other, smoothstep(0.25, 0.85, uv.x * 0.75 + uv.y * 0.25));
        col = mix(col, (vec3(luma(col)) * 0.45 + col * 0.55) * (0.32 + paint * 1.05) + paint * 0.05, uGel);
    }
    if (uInfra > 0.001) {
        float leaf = clamp((col.g - max(col.r * 0.94, col.b)) * 7.0, 0.0, 1.0);
        float lum = luma(col);
        col = mix(col, vec3(lum * 1.45 + 0.06, lum * 0.5, lum * 0.78), leaf * uInfra);
    }

    // --- colour: exposure, balance, stock curve, split tone
    col *= exp2(uExposure);
    col *= vec3(1.0 + 0.16 * uWarmth, 1.0 + 0.02 * uWarmth - 0.07 * uTint, 1.0 - 0.2 * uWarmth);
    col = (col - 0.5) * uContrast + 0.5;
    float l = luma(col);
    vec3 grey = vec3(l);
    float sat = uSaturation;
    // Film saturates mid tones and lets highlights and deep shadows go.
    sat *= 1.0 - 0.35 * smoothstep(0.75, 1.0, l) - 0.2 * smoothstep(0.2, 0.0, l);
    col = mix(grey, col, sat);
    if (uDens > 0.001) {
        // Dyes subtract light: rich colours get deeper instead of brighter, grass leans to olive, sky to cyan.
        vec3 c0 = clamp(col, 0.0, 1.0);
        float hi = max(c0.r, max(c0.g, c0.b));
        float lo = min(c0.r, min(c0.g, c0.b));
        float leaf = clamp((c0.g - max(c0.r, c0.b)) * 4.0, 0.0, 1.0);
        float sky = clamp((c0.b - max(c0.r, c0.g)) * 4.0, 0.0, 1.0);
        float fire = clamp((c0.r - max(c0.g, c0.b)) * 2.5, 0.0, 1.0);
        c0 += leaf * vec3(0.055, -0.045, -0.035) + sky * vec3(-0.05, 0.03, -0.05) + fire * vec3(0.0, 0.018, -0.02);
        c0 *= 1.0 - 0.34 * (hi - lo) * (1.0 - 0.4 * hi);
        col = mix(col, c0, uDens);
        l = luma(col);
    }
    float warmPart = clamp((col.r - col.b) * 2.2, 0.0, 1.0);
    col = mix(col, mix(col, vec3(luma(col)) * vec3(1.13, 0.99, 0.86), 0.45), uSkin * warmPart);
    col = mix(col, vec3(dot(col, mix(vec3(0.36, 0.5, 0.14), vec3(0.05, 0.29, 0.66), uOrtho))), uMono);
    col = curve(col) * 0.5 + (curve(col - 0.06) + curve(col + 0.06)) * 0.25;
    l = clamp(luma(col), 0.0, 1.0);
    col += vec3(uShR, uShG, uShB) * (1.0 - l) * (1.0 - l);
    col += vec3(uHiR, uHiG, uHiB) * l * l;

    if (uHand > 0.001) {
        // Water colours laid over a grey print: pale, a little outside the lines.
        vec3 wash = vec3(0.0);
        for (int i = 0; i < 6; i++) {
            float a = float(i) * 1.0472;
            wash += tex(p + vec2(cos(a), sin(a)) * 11.0 * px);
        }
        wash /= 6.0;
        vec3 paint = wash - vec3(luma(wash));
        float strongest = max(abs(paint.r), max(abs(paint.g), abs(paint.b)));
        paint *= min(1.0, 0.17 / max(strongest, 0.001)) * 1.25;
        col += paint * uHand * (0.35 + 0.65 * smoothstep(0.05, 0.5, l)) * vec3(1.05, 0.95, 0.9);
    }
    if (uDyeC + uDyeM + uDyeY > 0.001) {
        // A colour print is three layers of dye. Each fades at its own pace, and unevenly over the sheet.
        vec3 layers = -log(max(clamp(col, 0.0, 1.0), vec3(0.014)));
        float uneven = 1.0 + uAged * 0.55 * (vnoise(uv * 2.6 + vec2(uSeed * 1.7, uSeed * 0.9)) - 0.5);
        layers *= 1.0 - clamp(vec3(uDyeC, uDyeM, uDyeY) * uneven, 0.0, 0.96);
        col = exp(-layers);
    }
    if (uPaper > 0.001) col *= mix(vec3(1.0), vec3(0.965, 0.895, 0.735), uPaper);

    if (uHeat > 0.001) {
        float h = clamp(l, 0.0, 1.0);
        vec3 map = mix(vec3(0.02, 0.0, 0.16), vec3(0.5, 0.0, 0.55), smoothstep(0.0, 0.3, h));
        map = mix(map, vec3(0.95, 0.24, 0.1), smoothstep(0.28, 0.55, h));
        map = mix(map, vec3(1.0, 0.8, 0.12), smoothstep(0.52, 0.8, h));
        map = mix(map, vec3(1.0, 1.0, 0.92), smoothstep(0.8, 1.0, h));
        col = mix(col, map, uHeat);
    }

    // --- surface: grain, dust, scratches, leaks
    if (uGrain > 0.001) {
        // Two layers of crystals turned against each other, so no grid shows; clumps are rarer and stronger than an even noise.
        vec2 g = ref / uGrainScale + wrapT;
        vec2 g2 = vec2(g.x * 1.28 - g.y * 1.53, g.x * 1.53 + g.y * 1.28) + 17.0;
        vec3 fine = (vnoise3(g) + vnoise3(g2) * 0.85) / 1.85 - 0.5;
        fine *= 0.72 + 1.7 * abs(fine);
        vec3 n3 = vec3(fine.x) + uGrainColor * fine.yzx * 0.6;
        // Middle tones carry the grain, paper white stays clean.
        float where = smoothstep(-0.12, 0.3, l) * (1.0 - 0.82 * smoothstep(0.55, 1.0, l));
        col += n3 * uGrain * 0.74 * where;
    }
    if (uDust > 0.001) {
        vec2 cellSize = vec2(190.0);
        vec2 id = floor(ref / cellSize);
        float seed = hash12(id + wrapT.yx);
        vec2 at = (vec2(hash12(id + wrapT + 3.0), hash12(id + wrapT + 11.0)) * 0.7 + 0.15) * cellSize;
        vec2 q = ref - id * cellSize - at;
        float ang = seed * 40.0;
        vec2 hair = vec2(q.x * cos(ang) + q.y * sin(ang), q.y * cos(ang) - q.x * sin(ang));
        hair.y += sin(hair.x * 0.11 + seed * 9.0) * 5.0;
        float speck = smoothstep(2.6 + seed * 2.0, 1.0, length(q * vec2(1.0, 0.7 + seed)));
        float fibre = smoothstep(1.5, 0.4, abs(hair.y)) * smoothstep(26.0, 18.0, abs(hair.x));
        float on = step(1.0 - 0.16 * uDust, hash12(id * 1.7 + wrapT));
        float isHair = step(0.8, seed);
        float mark = on * mix(speck, fibre, isHair);
        col = mix(col, vec3(step(0.45, fract(seed * 7.0))), mark * 0.75);
    }
    if (uScratches > 0.001) {
        for (int i = 0; i < 2; i++) {
            float k = float(i);
            float life = floor(uTime * 1.4 + k * 0.5);
            float x0 = hash12(vec2(life, 7.0 + k * 13.0)) * refSize.x + (vnoise(vec2(ref.y * 0.004, uTime * 3.0 + k)) - 0.5) * 9.0;
            float on = step(1.0 - 0.75 * uScratches, hash12(vec2(life, 29.0 + k)));
            float brk = smoothstep(0.25, 0.55, vnoise(vec2(ref.y * 0.01 + k * 9.0, life)));
            col += on * brk * smoothstep(1.5, 0.2, abs(ref.x - x0)) * 0.3;
        }
    }
    if (uLeak > 0.001) {
        // Light that slipped into the body: it wanders along the edge, swells and fades, and has no border of its own.
        float drift = uTime * 0.23;
        float lap = uTime / 7.0;
        float swell = smoothstep(0.0, 0.25, fract(lap)) * smoothstep(1.0, 0.7, fract(lap));
        float side = step(0.5, hash12(vec2(floor(lap), 3.0)));
        float x = mix(uv.x, 1.0 - uv.x, side) + 0.10 * (vnoise(vec2(uv.y * 1.7 + drift, 8.0 + side)) - 0.5);
        float high2 = hash12(vec2(floor(lap), 6.0)) + 0.25 * sin(drift);
        float along = exp(-(uv.y - high2) * (uv.y - high2) * 3.2);
        float body = exp(-max(x, 0.0) * 3.4) * (0.25 + 0.95 * along);
        float core = exp(-max(x, 0.0) * 9.0) * along;
        vec3 light = (vec3(1.0, 0.30, 0.06) * body + vec3(1.0, 0.70, 0.30) * core * 1.2) * (0.25 + 0.75 * swell);
        col = 1.0 - (1.0 - clamp(col, 0.0, 1.0)) * exp(-light * uLeak * 1.25);
    }

    if (uStarch > 0.001) {
        // Grains of dyed starch, orange, green and violet, as on the first colour plates.
        vec2 seat = floor(ref / 2.7 + vnoise(ref * 0.21) * 1.3);
        float kind = hash12(seat + 3.1);
        vec3 dye = kind < 0.36 ? vec3(1.32, 0.70, 0.52) : kind < 0.70 ? vec3(0.72, 1.22, 0.62) : vec3(0.80, 0.68, 1.42);
        float soot = step(0.93, hash12(seat + 71.0));
        col = mix(col, clamp(col, 0.0, 1.0) * dye * (1.0 - 0.45 * soot) + (dye - 1.0) * 0.045, uStarch);
        float clump = vnoise(ref * 0.09 + 31.0) - 0.5;
        col += clump * 0.07 * uStarch;
    }
    if (uDots > 0.001) {
        // Four-colour print: every ink has its own screen turned by its own angle.
        vec2 k = ref * 1.02;
        vec3 net = 0.5 + 0.25 * vec3(
            cos(k.x * 0.966 + k.y * 0.259) + cos(k.y * 0.966 - k.x * 0.259),
            cos(k.x * 0.259 + k.y * 0.966) + cos(k.y * 0.259 - k.x * 0.966),
            cos(k.x) + cos(k.y));
        vec3 ink = smoothstep(net - 0.24, net + 0.24, clamp(col, 0.0, 1.0) * 1.02);
        col = mix(col, ink * vec3(0.95, 0.94, 0.90) + vec3(0.05, 0.04, 0.05), uDots);
    }
    if (uStain > 0.001) {
        // Emulsion that lay in a cellar: green and magenta islands that change every few frames.
        float old = floor(tick / 3.0);
        vec2 place3 = ref * 0.0042 + vec2(fract(old * 0.618) * 41.0, fract(old * 0.754) * 23.0);
        float isle = smoothstep(0.66, 0.86, vnoise(place3)) * (0.35 + 0.65 * vnoise(ref * 0.045 + old));
        vec3 tint3 = hash12(vec2(old, 33.0)) > 0.38 ? vec3(-0.10, 0.12, -0.02) : vec3(0.13, -0.05, 0.07);
        tint3 = mix(tint3, vec3(0.09), uMono);
        col += tint3 * isle * uStain;
        float ring = smoothstep(0.045, 0.0, abs(vnoise(place3 * 1.7 + 9.0) - 0.70));
        col += vec3(0.10, 0.13, 0.05) * ring * step(0.55, hash12(vec2(old, 71.0))) * uStain;
    }
    if (uBurn > 0.001) {
        // Stray light in the gate: coloured patches bloom from the side for a few frames.
        for (int i = 0; i < 2; i++) {
            float k = float(i);
            float pace = 1.15 + k * 0.85;
            float beat = floor(uTime * pace + k * 0.37);
            float age = fract(uTime * pace + k * 0.37);
            float on = step(1.0 - 0.72 * uBurn, hash12(vec2(beat, 61.0 + k)));
            float env = smoothstep(0.0, 0.07, age) * (1.0 - smoothstep(0.16, 0.62, age)) * (0.72 + 0.28 * hash12(vec2(tick, 5.0 + k)));
            float pick3 = hash12(vec2(beat, 23.0 + k));
            vec2 from = vec2(hash12(vec2(beat, 13.0 + k)) > 0.5 ? 1.04 : -0.04, hash12(vec2(beat, 19.0 + k)));
            vec2 away2 = (uv - from) * vec2(size.x / size.y, 1.0) * 1.5;
            float body = exp(-dot(away2, away2) * (1.5 + 2.4 * hash12(vec2(beat, 47.0)))) * (0.75 + 0.9 * vnoise(uv * 3.4 + beat));
            vec3 tone3 = pick3 < 0.42 ? vec3(1.0, 0.45, 0.10) : pick3 < 0.74 ? vec3(0.30, 0.95, 0.38) : pick3 < 0.9 ? vec3(1.0, 0.82, 0.5) : vec3(0.35, 0.62, 1.0);
            col = 1.0 - (1.0 - clamp(col, 0.0, 1.0)) * (1.0 - clamp(tone3 * body * on * env * uBurn, 0.0, 1.0));
        }
        // Ghosts of the lens wander across when the camera turns to the light.
        float walk = uTime * 0.21;
        vec2 sun = vec2(0.5 + 0.42 * sin(walk * 2.1), 0.22 + 0.16 * sin(walk * 1.3));
        float strength3 = smoothstep(0.55, 0.95, luma(tex(sun))) * uBurn;
        for (int i = 0; i < 3; i++) {
            float k = float(i);
            vec2 spot = mix(sun, vec2(1.0) - sun, 0.32 + k * 0.33);
            float gap = length((uv - spot) * vec2(size.x / size.y, 1.0)) - (0.045 + 0.035 * k);
            vec3 hue3 = i == 0 ? vec3(0.35, 0.8, 0.45) : i == 1 ? vec3(0.95, 0.5, 0.2) : vec3(0.4, 0.5, 0.95);
            col += hue3 * (smoothstep(0.012, -0.03, gap) * 0.13 + smoothstep(0.012, 0.0, abs(gap)) * 0.07) * strength3;
        }
    }
    if (uPlate > 0.001) {
        // Collodion poured by hand: slow waves of density, ragged dark rims, silver bloom and tiny comets.
        vec2 q = ref * 0.001 + vec2(uSeed * 0.37, uSeed * 0.61);
        float wave = vnoise(vec2(q.x * 5.0 + q.y * 1.4, q.y * 1.1)) * 0.65 + vnoise(q * 6.0 + 4.0) * 0.35 - 0.5;
        col *= 1.0 + wave * 0.42 * uPlate;
        vec2 m = min(ref, refSize - ref);
        float rim = min(m.x, m.y) + (vnoise(ref * 0.011 + uSeed) - 0.5) * 70.0 + (vnoise(ref * 0.05) - 0.5) * 16.0;
        float bloomy = smoothstep(150.0, 20.0, rim);
        col = mix(col, vec3(luma(col)) * vec3(0.92, 0.90, 0.86) + vec3(0.12, 0.115, 0.10), bloomy * 0.5 * uPlate);
        col = mix(col, vec3(0.045, 0.038, 0.03), smoothstep(22.0, 6.0, rim) * uPlate);
        vec2 id = floor(ref / 120.0);
        vec2 at = ref - (id + 0.2 + 0.6 * vec2(hash12(id + uSeed), hash12(id + uSeed + 9.0))) * 120.0;
        float tail = smoothstep(3.0, 0.8, abs(at.x + at.y * 0.12)) * smoothstep(26.0, 0.0, at.y) * step(0.0, at.y);
        float comet = max(smoothstep(3.4, 1.2, length(at)), tail * 0.6) * step(0.72, hash12(id + uSeed + 21.0));
        col = mix(col, vec3(0.86, 0.83, 0.76), comet * 0.7 * uPlate);
    }
    if (uAged > 0.001) {
        // Decades in a drawer: the rim yellows first, damp leaves clouds, rust leaves freckles. It lies still, it belongs to the paper.
        vec2 q = ref * 0.0011 + vec2(uSeed * 0.71, uSeed * 0.43);
        float cloud = vnoise(q * 3.1) * 0.62 + vnoise(q * 8.7 + 5.0) * 0.38;
        vec2 m = min(ref, refSize - ref);
        float rim = exp(-min(m.x, m.y) / 95.0) * (0.45 + vnoise(q * 15.0));
        float old = clamp(rim * 0.8 + smoothstep(0.52, 0.82, cloud) * 0.5, 0.0, 1.0) * uAged;
        col = mix(col, col * vec3(0.95, 0.84, 0.64) + vec3(0.05, 0.034, 0.008), old);
        vec2 id = floor(ref / 64.0);
        float pick2 = hash12(id + uSeed * 1.3);
        vec2 at = ref - (id + 0.2 + 0.6 * vec2(hash12(id + uSeed + 2.0), hash12(id + uSeed + 7.0))) * 64.0;
        float freckle = smoothstep(2.0 + 6.0 * fract(pick2 * 13.0), 0.0, length(at) + (vnoise(ref * 0.3) - 0.5) * 3.0) * step(1.0 - 0.22 * uAged, pick2);
        col = mix(col, col * vec3(0.80, 0.60, 0.40), freckle * 0.65);
    }
    if (uWear > 0.001) {
        // Hands and pockets: a fold where the emulsion broke, hair-thin scratches, rubbed corners.
        float hurt = 0.0;
        float shade2 = 0.0;
        for (int i = 0; i < 2; i++) {
            float k = float(i);
            float a = (hash12(vec2(uSeed + 5.0, k * 7.0 + 1.0)) - 0.5) * 1.1 + k * 1.5708;
            float off = (hash12(vec2(uSeed + 9.0, k * 3.0 + 2.0)) - 0.5) * 0.7 * min(refSize.x, refSize.y);
            float on = step(1.0 - uWear * 0.8, hash12(vec2(uSeed + 13.0, k + 3.0)));
            float d = dot(ref - refSize * 0.5, vec2(cos(a), sin(a))) - off + (vnoise(ref * 0.02 + k * 9.0) - 0.5) * 16.0 + (vnoise(ref * 0.16) - 0.5) * 3.0;
            hurt = max(hurt, on * smoothstep(2.3, 0.3, abs(d)) * smoothstep(0.32, 0.6, vnoise(ref * 0.055 + k * 17.0)));
            shade2 += on * (smoothstep(26.0, 0.0, abs(d - 9.0)) - smoothstep(26.0, 0.0, abs(d + 9.0)));
        }
        vec2 t = vec2(ref.x * 0.94 + ref.y * 0.34, ref.y * 0.94 - ref.x * 0.34);
        hurt = max(hurt, smoothstep(0.90, 0.985, vnoise(vec2(t.x * 0.55, t.y * 0.007) + uSeed)) * 0.45);
        vec2 m = min(ref, refSize - ref);
        float corner2 = length(m) + (vnoise(ref * 0.07 + uSeed) - 0.5) * 46.0;
        hurt = max(hurt, smoothstep(40.0, 22.0, corner2));
        hurt = max(hurt, smoothstep(5.0, 1.0, min(m.x, m.y) + (vnoise(ref * 0.045) - 0.42) * 12.0) * 0.8);
        col *= 1.0 + shade2 * 0.055 * uWear;
        col = mix(col, vec3(0.93, 0.895, 0.82), hurt * uWear);
    }
    if (uSilk > 0.001) {
        // Embossed paper of the seventies catches light on its tiny cells.
        vec2 k = ref * 0.62;
        float cells = cos(k.x) + cos(k.x * 0.5 + k.y * 0.866) + cos(k.x * 0.5 - k.y * 0.866);
        col += (cells * 0.0125 + (vnoise(ref * 0.5) - 0.5) * 0.02) * uSilk * (0.4 + clamp(l, 0.0, 1.0));
    }
    // --- tape and tube
    col *= 1.0 - uScanlines * 0.2 * (0.5 + 0.5 * cos(ref.y * 1.3963));
    if (uCrt > 0.001) {
        float dot3 = ref.x / 2.4;
        dot3 = dot3 - floor(dot3 / 3.0) * 3.0;
        vec3 mask = vec3(dot3 < 1.0 ? 1.0 : 0.0, dot3 >= 1.0 && dot3 < 2.0 ? 1.0 : 0.0, dot3 >= 2.0 ? 1.0 : 0.0);
        col *= mix(vec3(1.0), 0.62 + mask * 0.95, uCrt);
    }
    col = mix(col, vec3(0.03), lost);
    float snow = step(0.62, hash12(vec2(floor(ref.x / 7.0), line) + wrapT)) * (band + uJitter * head * 0.8);
    col = mix(col, vec3(0.86), clamp(snow, 0.0, 0.85));

    // --- frame: flicker, falloff, projector gate
    col *= 1.0 + uFlicker * 0.16 * (hash12(vec2(tick, 51.0)) - 0.55);
    col *= 1.0 - uVignette * smoothstep(0.35, 1.25, around) * 0.95;
    float cr = length(max(abs((uv - 0.5) * refSize) - refSize * 0.5 + 420.0, vec2(0.0))) / 420.0;
    col *= 1.0 - uCorner * smoothstep(0.72, 1.12, cr) * 0.92;
    if (uGate > 0.001) {
        float inset = 20.0;
        float radius = 46.0;
        vec2 q = abs((uv - 0.5) * refSize + uWeave * 5.0 * (vec2(hash12(vec2(tick, 1.0)), hash12(vec2(tick, 2.0))) - 0.5)) - refSize * 0.5 + inset + radius;
        float d = length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - radius;
        d += (vnoise(ref * 0.09) - 0.5) * 3.5;
        col = mix(col, vec3(0.012, 0.01, 0.009), uGate * smoothstep(-2.0, 2.0, d));
    }
    if (uEdge > 0.001) {
        // The side of the film: light leaks through the perforation and never burns twice the same.
        float pulse = hash12(vec2(tick, 83.0));
        float calm = vnoise(vec2(uTime * 2.6, 12.0));
        float reach = (30.0 + 34.0 * calm) * (0.7 + 0.6 * vnoise(vec2(ref.y * 0.006, tick * 0.31)));
        float glowL = exp(-ref.x / reach) * (0.25 + 0.75 * pulse * calm);
        float glowR = exp(-(refSize.x - ref.x) / (reach * 0.6)) * (0.10 + 0.45 * hash12(vec2(tick, 84.0)) * calm);
        col = 1.0 - (1.0 - clamp(col, 0.0, 1.0)) * (1.0 - clamp(mix(vec3(1.0, 0.60, 0.24) * glowL + vec3(0.95, 0.85, 0.42) * glowR, vec3(0.7 * glowL + 0.8 * glowR), uMono) * uEdge, 0.0, 1.0));
        vec2 hole = abs(vec2(ref.x + 4.0, ref.y - refSize.y * 0.5 - (hash12(vec2(tick, 8.0)) - 0.5) * 10.0)) - vec2(26.0, 92.0);
        float gap = length(max(hole, vec2(0.0))) + min(max(hole.x, hole.y), 0.0) - 12.0;
        col = mix(col, vec3(1.0, 0.95, 0.84) * (0.82 + 0.18 * pulse), smoothstep(2.5, -1.5, gap) * uEdge * 0.9);
        // Now and then the splice jumps through the gate.
        float splice = step(0.985, hash12(vec2(tick, 97.0)));
        col = mix(col, vec3(0.96, 0.9, 0.72), splice * smoothstep(9.0, 3.0, abs(ref.y - refSize.y * (0.15 + 0.7 * hash12(vec2(tick, 98.0))))) * uEdge * 0.75);
    }
    col *= 1.0 - step(0.0005, uBars) * (1.0 - step(uBars, uv.y) * step(uv.y, 1.0 - uBars));
    col *= glass * inside;
    if (cutKind > 0.5) {
        if (cutKind < 1.5) col *= 1.0 - cut;
        else if (cutKind < 2.5) col = mix(col, vec3(1.0, 0.985, 0.95), cut);
        else if (cutKind < 3.5) {
            float fire = clamp(cut * (1.5 + vnoise(uv * 3.0 + uTime)) - (1.0 - uv.x) * 0.6, 0.0, 1.0);
            col = 1.0 - (1.0 - clamp(col, 0.0, 1.0)) * (1.0 - clamp(vec3(1.35, 0.62, 0.2) * fire, 0.0, 1.0));
        }
    }
    return clamp(col, 0.0, 1.0);
}
