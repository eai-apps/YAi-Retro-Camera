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
float curve(float x) {
    x = clamp(x, 0.0, 1.0) * 4.0;
    if (x < 1.0) return mix(uLut0, uLut1, x);
    if (x < 2.0) return mix(uLut1, uLut2, x - 1.0);
    if (x < 3.0) return mix(uLut2, uLut3, x - 2.0);
    return mix(uLut3, uLut4, x - 3.0);
}
float smoothCurve(float x) {
    // Three samples round the corners of the five-point curve.
    return curve(x) * 0.5 + (curve(x - 0.06) + curve(x + 0.06)) * 0.25;
}
vec3 film(vec2 uv, vec2 size) {
    float s = min(size.x, size.y) / 1080.0;
    vec2 ref = uv * size / s;               // picture measured on a 1080-pixel short side
    vec2 refSize = size / s;
    float tick = floor(uTime * uGrainSpeed);
    float slow = floor(uTime * 3.0);
    vec2 wrapT = vec2(fract(tick * 0.6180) * 311.0, fract(tick * 0.7548) * 173.0);
    vec2 p = uv;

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
    if (uPixel > 0.01) {
        vec2 cell = vec2(uPixel) * s / size;
        p = (floor(p / cell) + 0.5) * cell;
    }

    // --- optics
    vec2 px = s / size;
    vec3 col = tex(p);
    vec2 e = px * mix(1.3, 5.0, uSoft);
    vec3 near4 = (tex(p + vec2(e.x, e.y * 0.4)) + tex(p + vec2(-e.x * 0.4, e.y))
                + tex(p + vec2(-e.x, -e.y * 0.4)) + tex(p + vec2(e.x * 0.4, -e.y))) * 0.25;
    vec3 raw = col;
    col = mix(col, near4, min(1.0, uSoft * 1.2));
    col += (raw - near4) * uSharpen;
    if (uAberration > 0.001) {
        vec2 d = c * r2 * uAberration * 0.022;
        col.r = mix(col.r, tex(p + d).r, 0.85);
        col.b = mix(col.b, tex(p - d).b, 0.85);
    }
    if (uChroma > 0.001) {
        // Tape keeps brightness sharp and smears colour to the right.
        vec3 smear = vec3(0.0);
        for (int i = 0; i < 5; i++) {
            smear += tex(p - vec2((float(i) * 5.0 - 3.0) * px.x * (0.4 + uChroma * 1.6), 0.0));
        }
        smear /= 5.0;
        float y = luma(col);
        col = vec3(y) + mix(col - vec3(y), smear - vec3(luma(smear)), uChroma);
    }
    if (uHalation + uBloom > 0.001) {
        float spin = hash12(ref + wrapT) * 6.2831;
        vec3 glow = vec3(0.0);
        float total = 0.0;
        for (int i = 0; i < 12; i++) {
            float n = float(i) + 0.5;
            float a = n * 2.39996 + spin;
            float r = sqrt(n / 12.0);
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

    // --- light: on-camera flash falls off towards the edges
    float edge = length((uv - 0.5) * vec2(1.0, size.y / size.x) / max(1.0, size.y / size.x) * 2.0);
    float around = length((uv - 0.5) * 1.42);
    col *= 1.0 + uFlash * (0.42 * smoothstep(0.95, 0.0, edge) - 0.34 * smoothstep(0.45, 1.1, around));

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
    float warmPart = clamp((col.r - col.b) * 2.2, 0.0, 1.0);
    col = mix(col, mix(col, vec3(luma(col)) * vec3(1.13, 0.99, 0.86), 0.45), uSkin * warmPart);
    col = mix(col, vec3(dot(col, vec3(0.36, 0.5, 0.14))), uMono);
    col = vec3(smoothCurve(col.r), smoothCurve(col.g), smoothCurve(col.b));
    l = clamp(luma(col), 0.0, 1.0);
    col += vec3(uShR, uShG, uShB) * (1.0 - l) * (1.0 - l);
    col += vec3(uHiR, uHiG, uHiB) * l * l;

    // --- surface: grain, dust, scratches, leaks
    if (uGrain > 0.001) {
        vec2 g = ref / uGrainScale + wrapT;
        float n = (vnoise(g) + vnoise(g * 2.03 + 17.0) * 0.7 + vnoise(g * 0.47 + 41.0) * 0.5) / 2.2 - 0.5;
        vec3 n3 = vec3(n);
        n3 += uGrainColor * (vec3(vnoise(g + 71.0), vnoise(g + 131.0), vnoise(g + 197.0)) - 0.5) * 0.6;
        float where = 0.35 + 0.65 * (1.0 - abs(l * 2.0 - 0.9)) ;
        col += n3 * uGrain * 0.62 * max(where, 0.25);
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
        float drift = uTime * 0.23;
        float side = step(0.5, hash12(vec2(floor(uTime / 7.0), 3.0)));
        float x = mix(uv.x, 1.0 - uv.x, side);
        float body = exp(-x * (3.6 + 2.0 * vnoise(vec2(drift, 1.0)))) * (0.35 + 0.9 * vnoise(vec2(uv.y * 2.2 + drift, drift)));
        float core = exp(-x * 13.0) * (0.3 + vnoise(vec2(uv.y * 3.0 - drift, 4.0)));
        vec3 light = vec3(1.0, 0.33, 0.07) * body + vec3(1.0, 0.8, 0.42) * core;
        col = 1.0 - (1.0 - clamp(col, 0.0, 1.0)) * (1.0 - clamp(light * uLeak, 0.0, 1.0));
    }

    // --- tape and tube
    col *= 1.0 - uScanlines * 0.2 * (0.5 + 0.5 * cos(ref.y * 1.3963));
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
    return clamp(col, 0.0, 1.0);
}
