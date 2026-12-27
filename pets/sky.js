// smxrt Sky: the live weather, time of day and season as the page background.
// Chosen with Backdrop > Sky in Studio (the dashboard's, and the phone's own); until then
// this file is never loaded. smxrt-core.js loads it the first time a dashboard asks.
//
// The weather half is a rewrite for one canvas, in plain JavaScript, of
// https://github.com/michaldyr/ha-weather-dynamic-background-card (v1.6.0, commit 5ed7e4c)
// and keeps its sky gradients, weather palettes, cloud decks (noise textures built at
// runtime), rain, hail, snow, fog, lightning, stars, moon with its phase, frost, constants,
// timings and automatic quality limiter. Left out: rain on the glass, aurora, rainbow, smog
// and the warning glow (they need sensors most homes lack). The seasons are ours: leaves in
// autumn, blossom petals in spring, fireflies on summer nights and glitter in winter.
// What was taken and what was changed: THIRD_PARTY/ha-weather-dynamic-background-card.md.
//
// MIT License
//
// Copyright (c) 2026 michaldyr
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in all
// copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
// SOFTWARE.
//
// Preview a state without waiting for it: ?sky=rainy&sun=-20&season=autumn&temp=-5&wind=40
// (sun is degrees above the horizon, season is winter, spring, summer or autumn).
// Preview the stars for any place and moment: ?lat=48&lon=11&time=2026-12-01T22:00 (time is an ISO date and time, add Z or an offset
// such as +01:00, otherwise it is this browser's local time; with a time the sun's height is worked out too).

// ---------------------------------------------------------------- the sky engine: `createSky(canvas, { still })`
// returns { setInput, resize, start, stop }; the code that reads the home and mounts it is at the end.
// ---------------------------------------------------------------- maths
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
/** Star colors by B-V: blue-white, white, yellow-white, yellow, orange. */
const STAR_TINT = ["rgb(188,208,255)", "rgb(232,238,255)", "rgb(255,255,255)", "rgb(255,236,204)", "rgb(255,206,168)"];
const lerp = (a, b, t) => a + (b - a) * t;
/** Smoothstep from `a` to `b`; `a` above `b` reverses it, as the card's `smooth` does. */
const smooth = (a, b, x) => {
    const t = clamp((x - a) / (b - a));
    return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const rgb = (c, alpha = 1) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${alpha})`;
const hex = (s) => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
const hexes = (...s) => s.map(hex);
function seeded(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
// ---------------------------------------------------------------- the card's palettes
/** Clear sky by sun elevation: four stops (top to horizon) at 0, 38, 72 and 100% of the height. */
const CLEAR_KEYS = [
    [-90, hexes("#050b1e", "#0a1430", "#111f42", "#1a2c55")],
    [-18, hexes("#08122b", "#0f1d3e", "#172a52", "#223a68")],
    [-12, hexes("#0d1a3d", "#162852", "#223868", "#334b7e")],
    [-6, hexes("#17285a", "#2c3f78", "#5a5b8c", "#9a7591")],
    [-2, hexes("#26407e", "#4e5e98", "#bb7f8b", "#f2a06f")],
    [2, hexes("#2f58a8", "#5f82c4", "#d1a296", "#f6c08a")],
    [6, hexes("#2f62bd", "#5689d2", "#9db8dc", "#e9d2b4")],
    [12, hexes("#2a63c6", "#4384da", "#72a8e6", "#a9cdf1")],
    [30, hexes("#2560c8", "#3b7edb", "#5f9de8", "#8cc0f2")],
    [90, hexes("#235cc4", "#387ad8", "#5b98e6", "#87bbf0")],
];
function clearStops(elevation) {
    const e = clamp(elevation, -90, 90);
    for (let i = 0; i < CLEAR_KEYS.length - 1; i++) {
        const [e0, s0] = CLEAR_KEYS[i];
        const [e1, s1] = CLEAR_KEYS[i + 1];
        if (e <= e1) {
            const t = smooth(0, 1, (e - e0) / (e1 - e0));
            return s0.map((c, n) => mix(c, s1[n], t));
        }
    }
    return CLEAR_KEYS[CLEAR_KEYS.length - 1][1];
}
// The card gives each weather palette's top colour (day and night); the other stops run to a
// lighter horizon, which is ours.
const WEATHER_PAL = {
    overcast: { day: hexes("#6f7782", "#7d858f", "#98a0a9", "#b3bac1"), night: hexes("#121a28", "#18212f", "#202a39", "#2a3545") },
    rain: { day: hexes("#4b525c", "#5a626c", "#737b85", "#8a929b"), night: hexes("#0d131c", "#121a25", "#18212d", "#202a37") },
    storm: { day: hexes("#232a35", "#2d3541", "#3e4754", "#505a68"), night: hexes("#080b12", "#0c1018", "#10151e", "#161c27") },
    snow: { day: hexes("#6d82a0", "#8296b2", "#a1b1c6", "#bfcbda"), night: hexes("#18223a", "#1f2b45", "#2a3752", "#364460") },
    fog: { day: hexes("#8a96a4", "#96a1ae", "#a8b2bd", "#bcc4cc"), night: hexes("#1b212b", "#212833", "#2a323d", "#353d48") },
};
/** Cover and precipitation per Home Assistant condition (the card's rain strengths: 0.55, 1, 0.85, 0.35). */
const COND = {
    sunny: { cov: 5 },
    "clear-night": { cov: 5 },
    partlycloudy: { cov: 45 },
    cloudy: { cov: 85 },
    fog: { cov: 70, fog: 1, pal: "fog", k: 0.8 },
    rainy: { cov: 90, rain: 0.55, pal: "rain", k: 0.85 },
    pouring: { cov: 100, rain: 1, pal: "rain", k: 0.95 },
    lightning: { cov: 95, storm: 1, pal: "storm", k: 0.9 },
    "lightning-rainy": { cov: 100, rain: 0.85, storm: 1, pal: "storm", k: 0.95 },
    snowy: { cov: 90, snow: 0.8, pal: "snow", k: 0.85 },
    "snowy-rainy": { cov: 90, rain: 0.35, snow: 0.5, pal: "snow", k: 0.8 },
    hail: { cov: 90, hail: 1, rain: 0.2, pal: "rain", k: 0.9 },
    windy: { cov: 35 },
    "windy-variant": { cov: 70 },
    exceptional: { cov: 60, pal: "overcast", k: 0.5 },
};
const DRY_CONDITIONS = new Set(["sunny", "clear-night", "partlycloudy", "cloudy", "windy", "windy-variant"]);
const SEASON_TINT = {
    winter: { color: [176, 200, 236], stops: [0.04, 0.06, 0.1, 0.14] },
    spring: { color: [238, 190, 206], stops: [0, 0.01, 0.05, 0.1] },
    summer: { color: [255, 208, 140], stops: [0, 0.01, 0.04, 0.09] },
    autumn: { color: [238, 148, 86], stops: [0.04, 0.03, 0.09, 0.17] },
};
function computeGoal(input) {
    const info = COND[input.condition] ?? COND.cloudy;
    const e = input.elevation;
    const dayW = smooth(-6, 6, e);
    let cov = info.cov;
    if (DRY_CONDITIONS.has(input.condition) && typeof input.cloud === "number")
        cov = clamp(input.cloud, 0, 100);
    const rain = info.rain ?? 0;
    const snow = info.snow ?? 0;
    const hail = info.hail ?? 0;
    const storm = info.storm ?? 0;
    const precip = Math.max(rain, snow, hail);
    let fog = info.fog ?? 0;
    if (typeof input.visibilityKm === "number")
        fog = Math.max(fog, 1 - smooth(1, 8, input.visibilityKm));
    // Sky: clear gradient for this sun, blended toward the weather palette.
    const clear = clearStops(e);
    const palName = info.pal ?? "overcast";
    const pal = WEATHER_PAL[palName];
    const k = precip > 0 || info.pal ? (info.k ?? 0.85) : smooth(40, 95, cov) * 0.97;
    let stops = clear.map((c, n) => mix(c, mix(pal.night[n], pal.day[n], dayW), k));
    if (fog > 0 && palName !== "fog")
        stops = stops.map((c, n) => mix(c, mix(WEATHER_PAL.fog.night[n], WEATHER_PAL.fog.day[n], dayW), fog * 0.8));
    // Season tint: strongest at the horizon, quieter under cloud.
    const visible = 1 - k * 0.6;
    const night = 1 - dayW * 0.5;
    for (const name of Object.keys(SEASON_TINT)) {
        const w = input.season[name] * visible * night;
        if (w < 0.01)
            continue;
        const tint = SEASON_TINT[name];
        stops = stops.map((c, n) => mix(c, tint.color, tint.stops[n] * w * 2.2));
    }
    const warm = smooth(-4, 2, e) * (1 - smooth(6, 20, e));
    const darkW = clamp(storm + Math.max(rain, hail) * 0.6);
    const greyW = smooth(35, 90, cov) * (1 - darkW);
    const whiteW = Math.max(0, 1 - greyW - darkW);
    const az = input.azimuth;
    const dirX = typeof input.windFrom === "number" ? -Math.sin((input.windFrom * Math.PI) / 180) : 0.6;
    const dry = 1 - clamp(precip * 1.2 + fog * 0.5);
    const tempFrost = typeof input.tempC === "number" ? smooth(1, -6, input.tempC) : 0;
    const goal = {
        cov,
        cloudCount: smooth(5, 45, cov),
        cloudLow: smooth(45, 95, cov),
        rain,
        snow,
        hail,
        storm,
        fog,
        dayW,
        stars: (1 - smooth(-10, -3, e)) * (1 - smooth(30, 85, cov)) * (1 - fog * 0.8),
        moonA: (1 - smooth(-6, 3, e)) * (1 - smooth(35, 97, cov) * 0.92) * (storm > 0.5 ? 0.35 : 1),
        sunA: smooth(-6, 4, e) * (1 - smooth(40, 95, cov) * 0.85) * (1 - fog * 0.5),
        sunX: lerp(0.08, 0.92, clamp((az - 90) / 180)),
        sunY: lerp(0.34, -0.06, smooth(0, 35, e)),
        warm,
        wind: input.windKmh,
        dirX,
        frost: tempFrost,
        winter: input.season.winter,
        spring: input.season.spring,
        summer: input.season.summer,
        autumn: input.season.autumn,
        dry,
        night: 1 - smooth(-8, -2, e),
        pWhite: whiteW * dayW,
        pGrey: greyW * dayW,
        pDark: darkW * dayW,
        pNight: 1 - dayW,
    };
    stops.forEach((c, n) => {
        goal[`c${n}r`] = c[0];
        goal[`c${n}g`] = c[1];
        goal[`c${n}b`] = c[2];
    });
    return goal;
}
// ---------------------------------------------------------------- clouds
const DECK_W = 640;
const DECK_H = 256;
const DECK_PAL = {
    white: [[250, 251, 253], [216, 224, 235], [168, 186, 212]],
    grey: [[184, 189, 197], [143, 149, 158], [108, 116, 127]],
    dark: [[138, 144, 152], [98, 105, 115], [72, 79, 89]],
    night: [[86, 96, 116], [58, 68, 88], [38, 48, 68]],
};
const DECK_ORDER = ["white", "grey", "dark", "night"];
/** A horizontally tileable cloud texture, one canvas per palette (the shape is the same in all four). */
function buildDeck(seed, coverage) {
    const rand = seeded(seed);
    const OCT = 5;
    const lattices = Array.from({ length: OCT }, (_, o) => {
        const cx = 5 << o;
        const cy = (2 << o) + 2;
        const v = new Float32Array(cx * cy);
        for (let i = 0; i < v.length; i++)
            v[i] = rand();
        return { cx, cy, v };
    });
    const height = new Float32Array(DECK_W * DECK_H);
    for (let y = 0; y < DECK_H; y++) {
        for (let x = 0; x < DECK_W; x++) {
            let sum = 0;
            let amp = 0.5;
            let norm = 0;
            for (let o = 0; o < OCT; o++) {
                const { cx, cy, v } = lattices[o];
                const fx = (x / DECK_W) * cx;
                const fy = (y / DECK_H) * (cy - 2);
                const ix = Math.floor(fx);
                const iy = Math.floor(fy);
                const tx = smooth(0, 1, fx - ix);
                const ty = smooth(0, 1, fy - iy);
                const a = v[iy * cx + (ix % cx)];
                const b = v[iy * cx + ((ix + 1) % cx)];
                const c = v[(iy + 1) * cx + (ix % cx)];
                const d = v[(iy + 1) * cx + ((ix + 1) % cx)];
                sum += lerp(lerp(a, b, tx), lerp(c, d, tx), ty) * amp;
                norm += amp;
                amp *= 0.55;
            }
            // Fade out at the top and bottom so the tile has no hard edge.
            const edge = smooth(0, 0.22, y / DECK_H) * smooth(1, 0.78, y / DECK_H);
            height[y * DECK_W + x] = (sum / norm) * edge;
        }
    }
    const threshold = 0.64 - coverage * 0.2;
    const out = {};
    for (const name of DECK_ORDER) {
        const canvas = document.createElement("canvas");
        canvas.width = DECK_W;
        canvas.height = DECK_H;
        const ctx = canvas.getContext("2d");
        if (!ctx)
            continue;
        const image = ctx.createImageData(DECK_W, DECK_H);
        const [light, midC, shade] = DECK_PAL[name];
        for (let y = 0; y < DECK_H; y++) {
            for (let x = 0; x < DECK_W; x++) {
                const i = y * DECK_W + x;
                const d = height[i];
                const alpha = smooth(threshold - 0.02, threshold + 0.12, d);
                if (alpha <= 0)
                    continue;
                // Light from above: where the surface rises toward the sun it is bright.
                const above = height[Math.max(0, y - 2) * DECK_W + x];
                const below = height[Math.min(DECK_H - 1, y + 2) * DECK_W + x];
                const lit = clamp(0.58 + (below - above) * 5, 0, 1);
                const thick = smooth(threshold + 0.06, threshold + 0.25, d);
                let c = lit > 0.5 ? mix(midC, light, (lit - 0.5) * 2) : mix(midC, shade, (0.5 - lit) * 2);
                c = mix(c, shade, thick * 0.35);
                const p = i * 4;
                image.data[p] = c[0];
                image.data[p + 1] = c[1];
                image.data[p + 2] = c[2];
                image.data[p + 3] = alpha * 255;
            }
        }
        ctx.putImageData(image, 0, 0);
        out[name] = canvas;
    }
    return out;
}
function createSky(canvas, options) {
    const ctx = canvas.getContext("2d");
    if (!ctx)
        return { setInput() { }, resize() { }, start() { }, stop() { } };
    const g = ctx;
    let w = 1;
    let h = 1;
    let input = null;
    let goal = null;
    let scene = null;
    let raf = 0;
    let last = 0;
    let running = false;
    let quality = 1;
    let costEma = 0;
    let goodFrames = 0;
    let clock = 0;
    // Clouds are built after the first frame so the sky shows at once.
    let broken = null;
    let dense = null;
    let cloudTimer;
    let driftA = 0;
    let driftB = 400;
    // Pools, positions normalised (0-1) so a resize needs no rebuild.
    const rand = seeded(20261113);
    const star = Array.from({ length: 150 }, () => ({
        x: rand(),
        y: Math.pow(rand(), 1.3) * 0.8,
        size: rand() < 0.88 ? 0.7 + rand() * 0.8 : 1.6 + rand() * 0.9,
        tw: 0.6 + rand() * 2,
        ph: rand() * 6.28,
        b: 0.5 + rand() * 0.5,
    }));
    const drops = Array.from({ length: 190 }, () => {
        const band = rand();
        const r = rand();
        const b = band < 0.5 ? 0 : band < 0.82 ? 1 : 2;
        return {
            x: rand(),
            y: rand(),
            band: b,
            len: b === 0 ? 9 + 7 * r : b === 1 ? 16 + 12 * r : 30 + 26 * r,
            speed: b === 0 ? 620 + 160 * r : b === 1 ? 880 + 220 * r : 1250 + 320 * r,
        };
    });
    const flakes = Array.from({ length: 140 }, () => {
        const bokeh = rand() < 0.1;
        const r = rand();
        const size = bokeh ? 9 + rand() * 10 : 1.4 + r * r * 4.2;
        return {
            x: rand(),
            y: rand(),
            size,
            bokeh,
            speed: bokeh ? 70 + rand() * 45 : 22 + size * 12 + 18 * r,
            sway: bokeh ? 18 + rand() * 20 : 10 + rand() * 22,
            freq: 0.5 + rand() * 1.2,
            ph: rand() * 6.28,
            alpha: bokeh ? 0.22 : 0.55 + rand() * 0.45,
        };
    });
    const hails = Array.from({ length: 90 }, () => ({ x: rand(), y: rand(), speed: 650 + rand() * 300, r: 1.5 + rand() * 1.8 }));
    const leaves = Array.from({ length: 26 }, () => ({
        x: rand(),
        y: rand(),
        size: 6 + rand() * 7,
        speed: 28 + rand() * 30,
        sway: 20 + rand() * 40,
        freq: 0.4 + rand() * 0.9,
        ph: rand() * 6.28,
        rot: rand() * 6.28,
        spin: (rand() - 0.5) * 2.4,
        color: [[214, 96, 38], [232, 150, 40], [190, 56, 34], [224, 180, 56], [150, 90, 40]][Math.floor(rand() * 5)],
    }));
    const petals = Array.from({ length: 34 }, () => ({
        x: rand(),
        y: rand(),
        size: 2.6 + rand() * 3,
        speed: 14 + rand() * 16,
        sway: 20 + rand() * 40,
        freq: 0.5 + rand() * 1,
        ph: rand() * 6.28,
        rot: rand() * 6.28,
        spin: (rand() - 0.5) * 3,
        color: rand() < 0.65 ? [255, 214, 228] : [255, 246, 250],
    }));
    const flies = Array.from({ length: 26 }, () => ({
        x: rand(),
        y: 0.35 + rand() * 0.6,
        ph: rand() * 6.28,
        freq: 0.35 + rand() * 0.8,
        ax: 0.02 + rand() * 0.05,
        ay: 0.015 + rand() * 0.035,
        pulse: 0.6 + rand() * 1.4,
    }));
    const glints = Array.from({ length: 46 }, () => ({
        x: rand(),
        y: rand(),
        speed: 6 + rand() * 10,
        size: 0.9 + rand() * 1.4,
        tw: 0.8 + rand() * 2.2,
        ph: rand() * 6.28,
    }));
    let shooting = null;
    let nextShoot = 6 + rand() * 14;
    let bolt = null;
    let boltAt = -1;
    let boltStrength = 0;
    let nextBolt = 3 + rand() * 5;
    // Sprites.
    const sprite = (size, draw) => {
        const c = document.createElement("canvas");
        c.width = c.height = size;
        const x = c.getContext("2d");
        if (x)
            draw(x, size);
        return c;
    };
    const dot = sprite(32, (c, s) => {
        const gr = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
        gr.addColorStop(0, "rgba(255,255,255,1)");
        gr.addColorStop(0.45, "rgba(255,255,255,0.55)");
        gr.addColorStop(1, "rgba(255,255,255,0)");
        c.fillStyle = gr;
        c.fillRect(0, 0, s, s);
    });
    const glow = sprite(64, (c, s) => {
        const gr = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
        gr.addColorStop(0, "rgba(236,255,150,1)");
        gr.addColorStop(0.25, "rgba(210,255,110,0.55)");
        gr.addColorStop(1, "rgba(190,255,90,0)");
        c.fillStyle = gr;
        c.fillRect(0, 0, s, s);
    });
    let frost = null;
    const buildFrost = () => {
        frost = sprite(1, () => { });
        frost.width = w;
        frost.height = h;
        const c = frost.getContext("2d");
        if (!c)
            return;
        const edge = Math.min(w, h) * 0.2;
        const bands = [
            [0, 0, 0, edge],
            [0, h, 0, h - edge],
            [0, 0, edge, 0],
            [w, 0, w - edge, 0],
        ];
        for (const [x0, y0, x1, y1] of bands) {
            const gr = c.createLinearGradient(x0, y0, x1, y1);
            gr.addColorStop(0, "rgba(235,244,255,0.42)");
            gr.addColorStop(1, "rgba(235,244,255,0)");
            c.fillStyle = gr;
            c.fillRect(0, 0, w, h);
        }
        const r = seeded(99);
        c.strokeStyle = "rgba(240,248,255,0.5)";
        c.lineWidth = 0.8;
        c.beginPath();
        const n = Math.round(1.6 * (w + h));
        for (let i = 0; i < n; i++) {
            // Dense at the edges, sparse toward the middle.
            const side = Math.floor(r() * 4);
            const depth = Math.pow(r(), 2.4) * edge * 1.4;
            const along = r();
            const px = side === 0 ? along * w : side === 1 ? along * w : side === 2 ? depth : w - depth;
            const py = side === 0 ? depth : side === 1 ? h - depth : along * h;
            const s = 2 + r() * 5;
            for (let a = 0; a < 3; a++) {
                const ang = (a * Math.PI) / 3 + r() * 0.4;
                c.moveTo(px - Math.cos(ang) * s, py - Math.sin(ang) * s);
                c.lineTo(px + Math.cos(ang) * s, py + Math.sin(ang) * s);
            }
        }
        c.stroke();
    };
    const resize = () => {
        const rect = canvas.getBoundingClientRect();
        const nw = Math.max(1, Math.round(rect.width || canvas.clientWidth || 1180));
        const nh = Math.max(1, Math.round(rect.height || canvas.clientHeight || 820));
        if (nw === w && nh === h && canvas.width === nw)
            return;
        w = canvas.width = nw;
        h = canvas.height = nh;
        buildFrost();
        if (!running)
            draw();
    };
    // ---- stepping ----
    const approach = (dt, snap) => {
        if (!goal)
            return;
        if (!scene || snap) {
            scene = { ...goal };
            return;
        }
        const f = Math.min(1, dt * 0.7);
        for (const key of Object.keys(goal))
            scene[key] += (goal[key] - scene[key]) * f;
    };
    const makeBolt = () => {
        const pts = [];
        let x = (0.12 + rand() * 0.76) * w;
        let y = -10;
        const bottom = h * (0.3 + rand() * 0.2);
        const branches = [];
        while (y < bottom) {
            pts.push([x, y]);
            y += 14 + rand() * 22;
            x += (rand() - 0.5) * 34;
            if (rand() < 0.14) {
                const br = [[x, y]];
                let bx = x;
                let by = y;
                const n = 4 + Math.floor(rand() * 4);
                const dir = rand() < 0.5 ? -1 : 1;
                for (let i = 0; i < n; i++) {
                    by += 10 + rand() * 14;
                    bx += dir * (4 + rand() * 14);
                    br.push([bx, by]);
                }
                branches.push(br);
            }
        }
        pts.push([x, y]);
        return { pts, branches };
    };
    const step = (dt) => {
        if (!scene)
            return;
        clock += dt;
        const s = scene;
        const dirSign = s.dirX < 0 ? -1 : 1;
        const drift = (3 + s.wind * 0.3) * dirSign;
        driftA += drift * dt;
        driftB += drift * 0.7 * dt;
        if (s.stars > 0.4 && !options.still) {
            nextShoot -= dt;
            if (nextShoot <= 0 && !shooting) {
                const dir = rand() < 0.5 ? -1 : 1;
                const ang = 0.12 + rand() * 0.35;
                const sp = 650 + rand() * 350;
                shooting = { x: (0.2 + rand() * 0.6) * w, y: rand() * h * 0.35, vx: Math.cos(ang) * sp * dir, vy: Math.sin(ang) * sp, len: 70 + rand() * 70, t: 0, dur: 0.7 + rand() * 0.5 };
                nextShoot = 18 + rand() * 30;
            }
        }
        if (shooting) {
            shooting.t += dt;
            shooting.x += shooting.vx * dt;
            shooting.y += shooting.vy * dt;
            if (shooting.t > shooting.dur)
                shooting = null;
        }
        if (s.storm > 0.5 && !options.still) {
            nextBolt -= dt;
            if (nextBolt <= 0) {
                bolt = makeBolt();
                boltAt = clock;
                boltStrength = 0.55 + rand() * 0.35;
                nextBolt = 6 + rand() * 10;
            }
        }
        if (bolt && clock - boltAt > 0.5)
            bolt = null;
    };
    // ---- drawing ----
    const sceneColor = (n) => [scene?.[`c${n}r`] ?? 0, scene?.[`c${n}g`] ?? 0, scene?.[`c${n}b`] ?? 0];
    const drawSky = () => {
        const gr = g.createLinearGradient(0, 0, 0, h);
        [0, 0.38, 0.72, 1].forEach((at, n) => gr.addColorStop(at, rgb(sceneColor(n))));
        g.fillStyle = gr;
        g.fillRect(0, 0, w, h);
    };
    const drawSun = () => {
        const s = scene;
        if (!s || s.sunA < 0.02)
            return;
        const x = s.sunX * w;
        const y = s.sunY * h;
        const radius = Math.max(w, h) * 1.1;
        const core = mix([255, 250, 232], [255, 196, 140], s.warm);
        const gr = g.createRadialGradient(x, y, 0, x, y, radius);
        gr.addColorStop(0, rgb(core, 0.85 * s.sunA));
        gr.addColorStop(0.04, rgb(core, 0.5 * s.sunA));
        gr.addColorStop(0.2, rgb(core, 0.16 * s.sunA));
        gr.addColorStop(1, rgb(core, 0));
        g.fillStyle = gr;
        g.fillRect(0, 0, w, h);
    };
    // The real stars: where each is for the date and the place, worked out when the minute changes (setInput), and put on the canvas
    // when its size changes (projectReal), so a frame only draws.
    let real = null;
    let autoView = null; // the Auto view's last direction, kept across refreshes (see chooseView)
    const refreshReal = () => {
        const r = input && input.real;
        if (!r) {
            real = null;
            return;
        }
        const key = [r.cat.n, input.lat, input.lon, r.az0, r.lines, r.names, Math.floor(input.date.getTime() / 30000)].join("|");
        if (!real || real.key !== key)
            real = { key, pos: starPositions(r.cat, input.date, input.lat, input.lon), moon: moonPosition(input.date, input.lat, input.lon), projKey: "", idx: [], sx: new Float32Array(r.cat.n), sy: new Float32Array(r.cat.n) };
    };
    const projectReal = () => {
        const key = w + "x" + h;
        if (real.projKey === key)
            return;
        real.projKey = key;
        const r = input.real;
        if (r.auto && r.lines)
            autoView = chooseView(r.cat, real.pos, w, h, input.lat, input.date, autoView);
        const view = skyView(w, h, r.auto && r.lines ? autoView.az : r.az0);
        real.view = view;
        real.idx = [[], [], [], [], []];
        real.figs = r.lines ? pickConstellations(r.cat, real.pos, view, w, h) : [];
        // The moon at its real place when that is inside the view and above the horizon (the old fixed spot otherwise).
        const m = real.moon && toScreen(view, real.moon.alt, real.moon.az, w, h);
        real.moonScr = m && m.inside && real.moon.alt > -0.5 ? { x: m.x, y: m.y, a: smooth(-0.5, 3, real.moon.alt) } : null;
        for (let i = 0; i < r.cat.n; i++) {
            if (real.pos.alt[i] < 0.5)
                continue;
            const p = toScreen(view, real.pos.alt[i], real.pos.az[i], w, h);
            if (!p.inside)
                continue;
            real.sx[i] = p.x;
            real.sy[i] = p.y;
            real.idx[r.cat.tint[i]].push(i);
        }
    };
    const drawRealStars = (now, a) => {
        projectReal();
        const cat = input.real.cat;
        const scale = clamp(w / 1180, 0.8, 1.5);
        const faintest = 1.8 + 2.9 * quality;
        // The figures go under the stars: a faint line from near one star to near the next.
        if (real.figs.length) {
            g.strokeStyle = "rgb(196,212,255)";
            g.lineWidth = Math.max(1, scale);
            g.globalAlpha = a * 0.3;
            g.beginPath();
            for (const f of real.figs)
                for (const [x1, y1, x2, y2] of f.segs) {
                    const len = Math.hypot(x2 - x1, y2 - y1) || 1;
                    const gap = Math.min(5, len / 4);
                    g.moveTo(x1 + ((x2 - x1) / len) * gap, y1 + ((y2 - y1) / len) * gap);
                    g.lineTo(x2 - ((x2 - x1) / len) * gap, y2 - ((y2 - y1) / len) * gap);
                }
            g.stroke();
        }
        for (let b = 0; b < 5; b++) {
            g.fillStyle = STAR_TINT[b];
            for (const i of real.idx[b]) {
                const mag = cat.mag[i];
                if (mag > faintest)
                    continue;
                const r = (0.62 + (4.7 - mag) * 0.42) * scale;
                g.globalAlpha = a * clamp(0.6 + (4.6 - mag) * 0.15, 0.6, 1) * smooth(0, 7, real.pos.alt[i]) * (0.72 + 0.28 * Math.sin(now * (0.6 + ((i * 0.618) % 1) * 2) + i * 2.399));
                if (r < 1.1) {
                    g.fillRect(real.sx[i] - r, real.sy[i] - r, r * 2, r * 2);
                }
                else {
                    g.beginPath();
                    g.arc(real.sx[i], real.sy[i], r, 0, 6.2832);
                    g.fill();
                }
            }
        }
        if (input.real.names && real.figs.length) {
            g.font = `500 ${Math.round(11 * Math.max(1, scale))}px system-ui, -apple-system, sans-serif`;
            g.textAlign = "center";
            g.fillStyle = "rgb(214,226,252)";
            g.globalAlpha = a * 0.6;
            for (const f of real.figs)
                g.fillText(f.name, f.x, f.y - 14);
        }
    };
    const drawStars = (now) => {
        const s = scene;
        if (!s || s.stars < 0.02)
            return;
        g.fillStyle = "#fff";
        if (input && input.real) {
            drawRealStars(now, s.stars);
        }
        else if (!(input && input.realPending)) {
            // The old decorative dots: when Real stars is off, or the home has no place yet.
            const area = (w * h) / (1180 * 820);
            const n = Math.min(star.length, Math.round(star.length * Math.max(0.5, area)));
            for (let i = 0; i < n; i++) {
                const p = star[i];
                g.globalAlpha = s.stars * p.b * (0.55 + 0.45 * Math.sin(now * p.tw + p.ph));
                g.beginPath();
                g.arc(p.x * w, p.y * h, p.size, 0, 6.2832);
                g.fill();
            }
        }
        g.globalAlpha = 1;
        if (shooting) {
            const k = shooting.t / shooting.dur;
            const a = Math.sin(k * Math.PI) * s.stars;
            const nx = shooting.vx / Math.hypot(shooting.vx, shooting.vy);
            const ny = shooting.vy / Math.hypot(shooting.vx, shooting.vy);
            const gr = g.createLinearGradient(shooting.x, shooting.y, shooting.x - nx * shooting.len, shooting.y - ny * shooting.len);
            gr.addColorStop(0, `rgba(255,255,255,${0.9 * a})`);
            gr.addColorStop(1, "rgba(255,255,255,0)");
            g.strokeStyle = gr;
            g.lineWidth = 1.6;
            g.beginPath();
            g.moveTo(shooting.x, shooting.y);
            g.lineTo(shooting.x - nx * shooting.len, shooting.y - ny * shooting.len);
            g.stroke();
        }
    };
    const drawMoon = () => {
        const s = scene;
        if (!s || !input || s.moonA < 0.02)
            return;
        const rr = Math.min(w, h) * 0.075;
        let cx = w - Math.max(rr + 24, w * 0.18);
        let cy = rr + Math.max(76, h * 0.09);
        let fade = 1;
        if (real) {
            projectReal();
            if (real.moonScr) {
                cx = real.moonScr.x;
                cy = real.moonScr.y;
                fade = real.moonScr.a;
            }
        }
        const p = input.moonPhase;
        const illum = (1 - Math.cos(2 * Math.PI * p)) / 2;
        const waxing = p < 0.5;
        const litRight = waxing !== input.southern;
        g.save();
        g.translate(cx, cy);
        g.globalAlpha = s.moonA * fade;
        const halo = g.createRadialGradient(0, 0, rr * 0.8, 0, 0, rr * 4);
        halo.addColorStop(0, `rgba(200,215,245,${0.28 * Math.max(illum, 0.15)})`);
        halo.addColorStop(1, "rgba(200,215,245,0)");
        g.fillStyle = halo;
        g.fillRect(-rr * 4, -rr * 4, rr * 8, rr * 8);
        g.fillStyle = "rgba(34,42,62,0.55)";
        g.beginPath();
        g.arc(0, 0, rr, 0, 6.2832);
        g.fill();
        // Lit part: the limb on the lit side, closed by the terminator ellipse. Lit on the right while waxing (north).
        g.scale(litRight ? 1 : -1, 1);
        const rx = Math.abs(1 - 2 * illum) * rr;
        g.beginPath();
        g.arc(0, 0, rr, -Math.PI / 2, Math.PI / 2, false);
        g.ellipse(0, 0, Math.max(rx, 0.01), rr, 0, Math.PI / 2, (3 * Math.PI) / 2, illum < 0.5 ? true : false);
        g.closePath();
        const lit = g.createRadialGradient(-rr * 0.25, -rr * 0.25, rr * 0.1, 0, 0, rr);
        lit.addColorStop(0, "rgba(250,251,255,1)");
        lit.addColorStop(1, "rgba(214,221,236,1)");
        g.fillStyle = lit;
        g.fill();
        g.restore();
        g.globalAlpha = 1;
    };
    const drawDeck = (deck, alpha, drift, tw, y, th) => {
        const s = scene;
        if (!s || alpha < 0.01)
            return;
        const weights = [s.pWhite, s.pGrey, s.pDark, s.pNight];
        let total = 0;
        const x0 = (((drift % tw) + tw) % tw) - tw;
        DECK_ORDER.forEach((name, i) => {
            const wt = weights[i];
            if (wt < 0.01)
                return;
            total += wt;
            const a = alpha * clamp(wt / total);
            g.globalAlpha = a;
            for (let x = x0; x < w; x += tw)
                g.drawImage(deck[name], x, y, tw, th);
        });
        g.globalAlpha = 1;
    };
    const drawClouds = () => {
        const s = scene;
        if (!s || !broken || !dense)
            return;
        // Overcast: a grey wash from the top.
        if (s.cloudLow > 0.02) {
            const gr = g.createLinearGradient(0, 0, 0, h * 0.5);
            const c = mix([150, 156, 166], [70, 76, 88], s.pNight + s.pDark * 0.6);
            gr.addColorStop(0, rgb(c, 0.4 * s.cloudLow));
            gr.addColorStop(1, rgb(c, 0));
            g.fillStyle = gr;
            g.fillRect(0, 0, w, h * 0.5);
        }
        const tw1 = Math.max(1.5 * w, 1100);
        drawDeck(broken, s.cloudCount * (1 - 0.35 * s.cloudLow), driftA, tw1, -h * 0.06, tw1 * (DECK_H / DECK_W));
        const tw2 = Math.max(1.3 * w, 950);
        const th2 = tw2 * (DECK_H / DECK_W);
        drawDeck(dense, s.cloudLow, driftB, tw2, lerp(-th2 * 0.42, -th2 * 0.28, s.cloudLow), th2);
        // Golden-hour warmth on the clouds.
        if (s.warm > 0.05 && s.cloudCount > 0.05) {
            g.save();
            g.globalCompositeOperation = "soft-light";
            const gr = g.createLinearGradient(0, h * 0.2, 0, h);
            gr.addColorStop(0, "rgba(255,168,110,0)");
            gr.addColorStop(1, `rgba(255,168,110,${0.5 * s.warm})`);
            g.fillStyle = gr;
            g.fillRect(0, 0, w, h);
            g.restore();
        }
    };
    const drawFog = () => {
        const s = scene;
        if (!s || s.fog < 0.02)
            return;
        const dayColor = mix([120, 130, 145], [236, 240, 244], s.dayW);
        const a = s.fog * 0.45;
        for (const [fx, fy] of [[0.3, 0.35], [0.75, 0.7]]) {
            const gr = g.createRadialGradient(fx * w, fy * h, 0, fx * w, fy * h, Math.max(w, h) * 0.8);
            gr.addColorStop(0, rgb(dayColor, 0.55 * a));
            gr.addColorStop(1, rgb(dayColor, 0));
            g.fillStyle = gr;
            g.fillRect(0, 0, w, h);
        }
        const banks = broken;
        if (banks) {
            const tw = Math.max(2 * w, 1400);
            const th = h * 0.32;
            const night = s.pNight;
            [0.25, 0.45, 0.62].forEach((y, i) => {
                g.globalAlpha = s.fog * [0.45, 0.6, 0.75][i] * 0.45;
                const x0 = (((driftA * (0.5 + i * 0.3)) % tw) + tw) % tw;
                const tile = banks[night > 0.5 ? "night" : "white"];
                for (let x = -x0; x < w; x += tw)
                    g.drawImage(tile, x, y * h, tw, th);
            });
            g.globalAlpha = 1;
        }
    };
    const drawPrecip = (dt, now) => {
        const s = scene;
        if (!s)
            return;
        const tilt = clamp(s.dirX * (s.wind / 55), -0.5, 0.5);
        const mixQ = quality * Math.max(0.5, (w * h) / (1180 * 820));
        if (s.rain > 0.02) {
            const n = Math.min(drops.length, Math.round(drops.length * s.rain * mixQ));
            const color = mix([176, 194, 222], [222, 232, 246], s.dayW);
            const alphas = [0.16, 0.26, 0.38];
            const widths = [0.7, 1, 1.4];
            for (let band = 0; band < 3; band++) {
                g.strokeStyle = rgb(color, alphas[band]);
                g.lineWidth = widths[band];
                g.beginPath();
                for (let i = 0; i < n; i++) {
                    const d = drops[i];
                    if (d.band !== band)
                        continue;
                    d.y += (d.speed * dt) / h;
                    d.x += (d.speed * dt * tilt) / w;
                    if (d.y > 1.05) {
                        d.y = -d.len / h;
                        d.x = rand() * 1.2 - 0.1;
                    }
                    if (d.x > 1.1)
                        d.x -= 1.2;
                    if (d.x < -0.1)
                        d.x += 1.2;
                    const x = d.x * w;
                    const y = d.y * h;
                    g.moveTo(x, y);
                    g.lineTo(x - d.len * tilt, y - d.len);
                }
                g.stroke();
            }
        }
        if (s.hail > 0.02) {
            const n = Math.min(hails.length, Math.round(hails.length * s.hail * mixQ));
            g.fillStyle = "rgba(240,246,255,0.85)";
            for (let i = 0; i < n; i++) {
                const p = hails[i];
                p.y += (p.speed * dt) / h;
                p.x += (p.speed * dt * tilt * 0.6) / w;
                if (p.y > 1.02) {
                    p.y = -0.02;
                    p.x = rand();
                }
                g.beginPath();
                g.arc(((p.x + 1) % 1) * w, p.y * h, p.r, 0, 6.2832);
                g.fill();
            }
        }
        if (s.snow > 0.02) {
            const n = Math.min(flakes.length, Math.round(flakes.length * s.snow * 1.3 * mixQ));
            const driftX = s.dirX * s.wind * 0.7;
            for (let i = 0; i < n; i++) {
                const f = flakes[i];
                f.y += (f.speed * dt) / h;
                f.x += ((driftX + Math.cos(now * f.freq + f.ph) * f.sway) * dt) / w;
                if (f.y > 1.03) {
                    f.y = -0.03;
                    f.x = rand();
                }
                f.x = (f.x + 1) % 1;
                g.globalAlpha = f.alpha * Math.min(1, s.snow * 1.6);
                const size = f.size * 2.4;
                g.drawImage(dot, f.x * w - size / 2, f.y * h - size / 2, size, size);
            }
            g.globalAlpha = 1;
        }
    };
    // Leaves, petals, fireflies and glitter. Each pool fades in with its season's weight.
    const drawSeason = (dt, now) => {
        const s = scene;
        if (!s)
            return;
        const calm = s.dry * (1 - clamp(s.wind / 70));
        const wind = (s.dirX * s.wind * 0.5 + s.dirX * 14) * 1;
        const q = quality;
        // One season's things drift at a time, the one that is strongest today; the blend only tints the horizon.
        const top = Math.max(s.autumn, s.spring, s.summer, s.winter);
        const lead = (v) => (v >= top ? v : 0);
        if (lead(s.autumn) * calm > 0.03) {
            const n = Math.min(leaves.length, Math.round(leaves.length * q));
            g.globalAlpha = clamp(lead(s.autumn) * calm * 1.1) * 0.92;
            for (let i = 0; i < n; i++) {
                const p = leaves[i];
                p.y += (p.speed * dt) / h;
                p.x += ((wind + Math.sin(now * p.freq + p.ph) * p.sway) * dt) / w;
                p.rot += p.spin * dt;
                if (p.y > 1.04) {
                    p.y = -0.04;
                    p.x = rand();
                }
                p.x = (p.x + 1) % 1;
                g.save();
                g.translate(p.x * w, p.y * h);
                g.rotate(p.rot);
                g.scale(1, 0.55 + 0.45 * Math.abs(Math.cos(now * p.freq * 1.7 + p.ph)));
                g.fillStyle = rgb(p.color);
                g.beginPath();
                g.moveTo(0, -p.size);
                g.quadraticCurveTo(p.size * 0.85, -p.size * 0.1, 0, p.size);
                g.quadraticCurveTo(-p.size * 0.85, -p.size * 0.1, 0, -p.size);
                g.fill();
                g.strokeStyle = "rgba(90,40,10,0.35)";
                g.lineWidth = 0.7;
                g.beginPath();
                g.moveTo(0, -p.size);
                g.lineTo(0, p.size);
                g.stroke();
                g.restore();
            }
            g.globalAlpha = 1;
        }
        if (lead(s.spring) * calm > 0.03) {
            const n = Math.min(petals.length, Math.round(petals.length * q));
            g.globalAlpha = clamp(lead(s.spring) * calm * 1.1) * 0.9;
            for (let i = 0; i < n; i++) {
                const p = petals[i];
                p.y += (p.speed * dt) / h;
                p.x += ((wind * 0.8 + Math.sin(now * p.freq + p.ph) * p.sway) * dt) / w;
                p.rot += p.spin * dt;
                if (p.y > 1.04) {
                    p.y = -0.04;
                    p.x = rand();
                }
                p.x = (p.x + 1) % 1;
                g.save();
                g.translate(p.x * w, p.y * h);
                g.rotate(p.rot);
                g.fillStyle = rgb(p.color);
                g.beginPath();
                g.ellipse(0, 0, p.size, p.size * 0.6, 0, 0, 6.2832);
                g.fill();
                g.restore();
            }
            g.globalAlpha = 1;
        }
        const fly = lead(s.summer) * calm * s.night * (1 - s.fog);
        if (fly > 0.03) {
            const n = Math.min(flies.length, Math.round(flies.length * q));
            for (let i = 0; i < n; i++) {
                const p = flies[i];
                const x = (p.x + Math.sin(now * p.freq + p.ph) * p.ax + Math.sin(now * p.freq * 0.37 + p.ph * 2) * p.ax) * w;
                const y = (p.y + Math.cos(now * p.freq * 0.8 + p.ph) * p.ay) * h;
                const pulse = 0.5 + 0.5 * Math.sin(now * p.pulse + p.ph * 3);
                g.globalAlpha = clamp(fly) * pulse * pulse * 0.9;
                const size = 22;
                g.drawImage(glow, x - size / 2, y - size / 2, size, size);
            }
            g.globalAlpha = 1;
        }
        const glitter = lead(s.winter) * s.dry * (1 - s.snow) * (0.4 + 0.6 * (1 - s.night));
        if (glitter > 0.03) {
            const n = Math.min(glints.length, Math.round(glints.length * q));
            g.fillStyle = "#fff";
            for (let i = 0; i < n; i++) {
                const p = glints[i];
                p.y += (p.speed * dt) / h;
                if (p.y > 1.02) {
                    p.y = -0.02;
                    p.x = rand();
                }
                g.globalAlpha = clamp(glitter) * Math.pow(Math.max(0, Math.sin(now * p.tw + p.ph)), 3) * 0.9;
                g.beginPath();
                g.arc(p.x * w, p.y * h, p.size, 0, 6.2832);
                g.fill();
            }
            g.globalAlpha = 1;
        }
    };
    const drawLightning = () => {
        const s = scene;
        if (!s || !bolt)
            return;
        const t = clock - boltAt;
        const env = t < 0.06 ? 1 : t < 0.12 ? 0.15 : t < 0.2 ? 0.7 : Math.max(0, 1 - (t - 0.2) / 0.25);
        if (env <= 0)
            return;
        g.fillStyle = `rgba(215,225,255,${0.45 * env * boltStrength})`;
        g.fillRect(0, 0, w, h);
        if (t < 0.2) {
            g.save();
            g.strokeStyle = `rgba(240,244,255,${env})`;
            g.shadowColor = "rgba(190,205,255,0.9)";
            g.shadowBlur = 14;
            g.lineJoin = "round";
            g.lineWidth = 2.4;
            g.beginPath();
            bolt.pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
            g.stroke();
            g.lineWidth = 1.2;
            for (const br of bolt.branches) {
                g.beginPath();
                br.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
                g.stroke();
            }
            g.restore();
        }
    };
    const drawFrost = () => {
        const s = scene;
        if (!s || !frost || s.frost < 0.02)
            return;
        g.globalAlpha = s.frost * 0.9;
        g.drawImage(frost, 0, 0, w, h);
        g.globalAlpha = 1;
    };
    let lastDt = 0.033;
    function draw() {
        if (!scene)
            return;
        g.clearRect(0, 0, w, h);
        drawSky();
        drawSun();
        drawStars(clock);
        drawMoon();
        drawClouds();
        drawFog();
        drawSeason(options.still ? 0 : lastDt, clock);
        drawPrecip(options.still ? 0 : lastDt, clock);
        drawLightning();
        drawFrost();
    }
    const frame = (ts) => {
        if (!running)
            return;
        raf = requestAnimationFrame(frame);
        if (ts - last < 33)
            return;
        const dt = Math.min(0.1, (ts - last) / 1000);
        last = ts;
        lastDt = dt;
        const t0 = performance.now();
        approach(dt, false);
        step(dt);
        draw();
        // The card's auto quality: shed particles when a frame costs too much, win them back after a while.
        const cost = performance.now() - t0;
        costEma = costEma ? costEma * 0.9 + cost * 0.1 : cost;
        if (costEma > 11 && quality > 0.35) {
            quality = Math.max(0.35, quality * 0.75);
            goodFrames = 0;
        }
        else if (costEma < 6 && quality < 1 && ++goodFrames > 300) {
            quality = Math.min(1, quality / 0.75);
            goodFrames = 0;
        }
    };
    const buildClouds = () => {
        cloudTimer = setTimeout(() => {
            broken = buildDeck(4100, 0.45);
            dense = buildDeck(4200, 0.62);
            if (!running)
                draw();
        }, 60);
    };
    return {
        setInput(next) {
            const first = !goal;
            input = next;
            refreshReal();
            goal = computeGoal(next);
            if (first || options.still) {
                approach(0, true);
                if (!running)
                    draw();
            }
        },
        resize,
        start() {
            if (running)
                return;
            resize();
            if (!broken && !cloudTimer)
                buildClouds();
            if (options.still) {
                draw();
                return;
            }
            running = true;
            last = performance.now();
            raf = requestAnimationFrame(frame);
        },
        stop() {
            running = false;
            cancelAnimationFrame(raf);
            clearTimeout(cloudTimer);
            cloudTimer = undefined;
        },
    };
}

// ---------------------------------------------------------------- reading the home

const DAY_MS = 86400000;
const SEASONS = ["winter", "spring", "summer", "autumn"];

/** Weights of the four seasons for a date: each peaks mid-season and the neighbours blend between. */
export function seasonWeights(date, southern) {
    const start = Date.UTC(date.getFullYear(), 0, 0);
    let doy = (date.getTime() - date.getTimezoneOffset() * 60000 - start) / DAY_MS;
    if (southern)
        doy += 182.6;
    const centers = { winter: 15, spring: 105, summer: 196, autumn: 288 };
    const raw = {};
    let total = 0;
    for (const [name, c] of Object.entries(centers)) {
        let d = Math.abs((((doy - c) % 365.25) + 365.25) % 365.25);
        d = Math.min(d, 365.25 - d);
        raw[name] = Math.max(0, Math.cos((d / 91.3) * (Math.PI / 2)));
        total += raw[name];
    }
    return { winter: raw.winter / total, spring: raw.spring / total, summer: raw.summer / total, autumn: raw.autumn / total };
}

/** 0 new moon, 0.5 full, back to 1 (synodic month from the card's reference new moon, 2000-01-06 18:14 UTC). */
export function moonPhase(date) {
    const synodic = 29.530588853;
    return ((((date.getTime() - Date.UTC(2000, 0, 6, 18, 14)) / DAY_MS) % synodic) + synodic) % synodic / synodic;
}

export function toKmh(value, unit) {
    switch (String(unit || "km/h").toLowerCase()) {
        case "mph": return value * 1.609;
        case "m/s": return value * 3.6;
        case "kn":
        case "kt": return value * 1.852;
        case "ft/s": return value * 1.097;
        default: return value;
    }
}

const finite = (v) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

/**
 * The sky's input from Home Assistant's states. `debug` holds the preview numbers and words from
 * the address (sky, sun, season, temp, wind, lat, lon; `time` is read by the caller, who passes it as `date`). Returns null when there
 * is nothing to draw from: no weather entity and no preview, so the caller falls back to the room photo.
 */
export function skyInput(hass, wxId, date, debug = {}, dark = false, season = null) {
    const states = (hass && hass.states) || {};
    const wx = wxId ? states[wxId] : undefined;
    if (!wx && !debug.sky)
        return null;
    const a = (wx && wx.attributes) || {};
    const sun = states["sun.sun"];
    let elevation = finite(sun && sun.attributes && sun.attributes.elevation);
    let azimuth = finite(sun && sun.attributes && sun.attributes.azimuth);
    const cfg = (hass && hass.config) || {};
    const lat = debug.lat !== undefined ? debug.lat : finite(cfg.latitude);
    const lon = debug.lon !== undefined ? debug.lon : finite(cfg.longitude);
    // A preview time with a known place: the sun is worked out from them, so the sky is dark at night without a second parameter.
    if (debug.time && lat !== undefined && lon !== undefined) {
        const p = sunPosition(date, lat, lon);
        elevation = p.elevation;
        azimuth = p.azimuth;
    }
    if (elevation === undefined)
        elevation = dark ? -20 : 40;
    if (debug.sun !== undefined)
        elevation = debug.sun;
    const southern = lat < 0;
    let tempC = finite(a.temperature);
    if (tempC !== undefined && String(a.temperature_unit || "").includes("F"))
        tempC = ((tempC - 32) * 5) / 9;
    if (debug.temp !== undefined)
        tempC = debug.temp;
    let visibilityKm = finite(a.visibility);
    if (visibilityKm !== undefined && String(a.visibility_unit || "km").toLowerCase() === "mi")
        visibilityKm *= 1.609;
    let weights = seasonWeights(date, southern);
    const forced = debug.season || season;
    if (SEASONS.includes(forced))
        weights = { winter: 0, spring: 0, summer: 0, autumn: 0, [forced]: 1 };
    const wind = finite(a.wind_speed);
    return {
        elevation,
        azimuth: azimuth === undefined ? 180 : azimuth,
        condition: debug.sky || (wx && wx.state && wx.state !== "unavailable" && wx.state !== "unknown" ? wx.state : elevation < 0 ? "clear-night" : "sunny"),
        cloud: finite(a.cloud_coverage),
        windKmh: debug.wind !== undefined ? debug.wind : wind === undefined ? 6 : toKmh(wind, a.wind_speed_unit),
        windFrom: finite(a.wind_bearing),
        tempC,
        visibilityKm,
        season: weights,
        moonPhase: moonPhase(date),
        southern,
        lat,
        lon,
        date,
    };
}

/** How much to dim (or, behind dark text, lighten) the sky so the tiles stay readable: more when the sun is up. */
export function scrim(elevation, cloud, darkText) {
    const bright = smooth(-4, 25, elevation) * (1 - 0.4 * clamp((cloud === undefined ? 40 : cloud) / 100));
    return darkText ? 0.08 + 0.3 * bright : 0.1 + 0.26 * bright;
}

// ---------------------------------------------------------------- the real sky: where the stars (and the sun) are, from the date and the place
// Plain spherical astronomy, written from the standard formulas (Meeus, Astronomical Algorithms; the Astronomical Almanac). Angles are
// degrees; azimuth runs from north through east.

const RAD = Math.PI / 180;
const norm360 = (a) => ((a % 360) + 360) % 360;
const julian = (date) => date.getTime() / DAY_MS + 2440587.5;

/** Local mean sidereal time in degrees for a date and an east longitude (Meeus 12.4). */
export function siderealDeg(date, lonDeg) {
    const d = julian(date) - 2451545;
    return norm360(280.46061837 + 360.98564736629 * d + 0.000387933 * Math.pow(d / 36525, 2) + lonDeg);
}

/** Height and azimuth of a point (right ascension and declination of the date, degrees) for a local sidereal time and a latitude. */
export function altAz(ra, dec, lst, lat) {
    const H = (lst - ra) * RAD;
    const d = dec * RAD;
    const p = lat * RAD;
    const sinAlt = Math.sin(p) * Math.sin(d) + Math.cos(p) * Math.cos(d) * Math.cos(H);
    const az = Math.atan2(-Math.cos(d) * Math.sin(H), Math.sin(d) * Math.cos(p) - Math.cos(d) * Math.sin(p) * Math.cos(H));
    return { alt: Math.asin(clamp(sinAlt, -1, 1)) / RAD, az: norm360(az / RAD) };
}

/** The rotation that moves J2000 equatorial vectors to the equator of a date (IAU 1976 precession, Meeus 21). */
export function precession(date) {
    const T = (julian(date) - 2451545) / 36525;
    const as = RAD / 3600;
    const zeta = (2306.2181 * T + 0.30188 * T * T + 0.017998 * T * T * T) * as;
    const z = (2306.2181 * T + 1.09468 * T * T + 0.018203 * T * T * T) * as;
    const th = (2004.3109 * T - 0.42665 * T * T - 0.041833 * T * T * T) * as;
    const [cz, sz, cx, sx, ct, st] = [Math.cos(zeta), Math.sin(zeta), Math.cos(z), Math.sin(z), Math.cos(th), Math.sin(th)];
    return [
        cz * ct * cx - sz * sx, -sz * ct * cx - cz * sx, -st * cx,
        cz * ct * sx + sz * cx, -sz * ct * sx + cz * cx, -st * sx,
        cz * st, -sz * st, ct,
    ];
}

/** A J2000 position (degrees) moved to the equator of the date `m` was made for. */
export function precess(ra, dec, m) {
    const a = ra * RAD;
    const d = dec * RAD;
    const x = Math.cos(d) * Math.cos(a);
    const y = Math.cos(d) * Math.sin(a);
    const z = Math.sin(d);
    return {
        ra: norm360(Math.atan2(m[3] * x + m[4] * y + m[5] * z, m[0] * x + m[1] * y + m[2] * z) / RAD),
        dec: Math.asin(clamp(m[6] * x + m[7] * y + m[8] * z, -1, 1)) / RAD,
    };
}

/** The sun's height and azimuth (the Astronomical Almanac's low-precision series, about 0.01 degree). Used for the preview, not live. */
export function sunPosition(date, lat, lon) {
    const n = julian(date) - 2451545;
    const g = (357.528 + 0.9856003 * n) * RAD;
    const lam = (280.46 + 0.9856474 * n + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
    const eps = (23.439 - 0.0000004 * n) * RAD;
    const ra = norm360(Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam)) / RAD);
    const dec = Math.asin(Math.sin(eps) * Math.sin(lam)) / RAD;
    const p = altAz(ra, dec, siderealDeg(date, lon), lat);
    return { elevation: p.alt, azimuth: p.az };
}

/**
 * The moon's height and azimuth for a date and a place, from the Astronomical Almanac's low-precision series (about 0.3 degree in
 * longitude, enough to place a moon drawn 20 times too large). The height is the one seen from the ground (parallax taken off).
 */
export function moonPosition(date, lat, lon) {
    const T = (julian(date) - 2451545) / 36525;
    const s = (a, b) => Math.sin((a + b * T) * RAD);
    const c = (a, b) => Math.cos((a + b * T) * RAD);
    const lam = (218.32 + 481267.881 * T + 6.29 * s(135.0, 477198.87) - 1.27 * s(259.3, -413335.36) + 0.66 * s(235.7, 890534.22) + 0.21 * s(269.9, 954397.74) - 0.19 * s(357.5, 35999.05) - 0.11 * s(186.5, 966404.03)) * RAD;
    const bet = (5.13 * s(93.3, 483202.02) + 0.28 * s(228.2, 960400.89) - 0.28 * s(318.3, 6003.15) - 0.17 * s(217.6, -407332.21)) * RAD;
    const par = 0.9508 + 0.0518 * c(135.0, 477198.87) + 0.0095 * c(259.3, -413335.36) + 0.0078 * c(235.7, 890534.22) + 0.0028 * c(269.9, 954397.74);
    const l = Math.cos(bet) * Math.cos(lam);
    const m = 0.9175 * Math.cos(bet) * Math.sin(lam) - 0.3978 * Math.sin(bet);
    const n = 0.3978 * Math.cos(bet) * Math.sin(lam) + 0.9175 * Math.sin(bet);
    const ra = norm360(Math.atan2(m, l) / RAD);
    const dec = Math.asin(clamp(n, -1, 1)) / RAD;
    const p = altAz(ra, dec, siderealDeg(date, lon), lat);
    return { ra, dec, alt: p.alt - par * Math.cos(p.alt * RAD), az: p.az };
}

/** The star table `smxrt-stars.js` ships, unpacked: J2000 unit vectors, brightness, size, tint bucket and name for each star. */
export function decodeStars(text) {
    const rows = text.split(";").map((r) => r.split(","));
    const n = rows.length;
    const cat = { n, vec: new Float64Array(n * 3), mag: new Float32Array(n), tint: new Uint8Array(n), id: new Array(n), index: {} };
    rows.forEach((r, i) => {
        const a = (Number(r[0]) / 100) * RAD;
        const d = (Number(r[1]) / 100) * RAD;
        cat.vec[i * 3] = Math.cos(d) * Math.cos(a);
        cat.vec[i * 3 + 1] = Math.cos(d) * Math.sin(a);
        cat.vec[i * 3 + 2] = Math.sin(d);
        cat.mag[i] = Number(r[2]) / 10;
        const bv = Number(r[3]) / 10;
        cat.tint[i] = bv < 0.15 ? 0 : bv < 0.55 ? 1 : bv < 0.95 ? 2 : bv < 1.45 ? 3 : 4;
        cat.id[i] = r[4] || "";
        if (r[4])
            cat.index[r[4]] = i;
    });
    return cat;
}

/** Where every star of a catalogue is for a date and a place: arrays of height and azimuth in degrees. */
export function starPositions(cat, date, lat, lon) {
    const m = precession(date);
    const lst = siderealDeg(date, lon);
    const alt = new Float32Array(cat.n);
    const az = new Float32Array(cat.n);
    for (let i = 0; i < cat.n; i++) {
        const x = cat.vec[i * 3], y = cat.vec[i * 3 + 1], z = cat.vec[i * 3 + 2];
        const ra = norm360(Math.atan2(m[3] * x + m[4] * y + m[5] * z, m[0] * x + m[1] * y + m[2] * z) / RAD);
        const dec = Math.asin(clamp(m[6] * x + m[7] * y + m[8] * z, -1, 1)) / RAD;
        const p = altAz(ra, dec, lst, lat);
        alt[i] = p.alt;
        az[i] = p.az;
    }
    return { alt, az };
}

/**
 * The flat view the sky is drawn in: azimuth runs across (shrinking with height, so shapes stay right toward the top) and height
 * runs up from a flat horizon near the bottom. `az0` is the direction in the middle. 150 degrees wide at the horizon, and never more
 * than 85 degrees tall (so a tall phone shows fewer degrees across, not tiny stars).
 */
export function skyView(w, h, az0) {
    const k = Math.max(w / 150, (0.9 * h) / 85);
    return { k, az0, cx: w / 2, hy: h * 0.9 };
}

/** Screen position of a height and azimuth in that view; `inside` is false when it falls outside the canvas. */
export function toScreen(view, alt, az, w, h) {
    let d = norm360(az - view.az0 + 180) - 180;
    const x = view.cx + d * Math.cos(alt * RAD) * view.k;
    const y = view.hy - alt * view.k;
    return { x, y, inside: x > -20 && x < w + 20 && y > -20 && y < h + 20 };
}

/**
 * Well-known constellations as stick figures: pairs of stars named by their Bayer designation in the star table (Alp = alpha,
 * Bet = beta, and so on). The pairs are our own, written from the shapes everyone knows; no other project's line data was used.
 * Enough of them that some figure is up on any clear night, at any home from about 60 degrees north to 60 degrees south.
 */
export const CONSTELLATIONS = [
    { name: "Orion", lines: [["LamOri", "AlpOri"], ["LamOri", "GamOri"], ["AlpOri", "ZetOri"], ["GamOri", "DelOri"], ["DelOri", "EpsOri"], ["EpsOri", "ZetOri"], ["ZetOri", "KapOri"], ["DelOri", "BetOri"]] },
    { name: "Big Dipper", lines: [["AlpUMa", "BetUMa"], ["BetUMa", "GamUMa"], ["GamUMa", "DelUMa"], ["DelUMa", "AlpUMa"], ["DelUMa", "EpsUMa"], ["EpsUMa", "ZetUMa"], ["ZetUMa", "EtaUMa"]] },
    { name: "Cassiopeia", lines: [["BetCas", "AlpCas"], ["AlpCas", "GamCas"], ["GamCas", "DelCas"], ["DelCas", "EpsCas"]] },
    { name: "Scorpius", lines: [["Bet1Sco", "DelSco"], ["DelSco", "PiSco"], ["DelSco", "SigSco"], ["SigSco", "AlpSco"], ["AlpSco", "TauSco"], ["TauSco", "EpsSco"], ["EpsSco", "Mu1Sco"], ["Mu1Sco", "Zet2Sco"], ["Zet2Sco", "EtaSco"], ["EtaSco", "TheSco"], ["TheSco", "Iot1Sco"], ["Iot1Sco", "KapSco"], ["KapSco", "LamSco"], ["LamSco", "UpsSco"]] },
    { name: "Southern Cross", lines: [["GamCru", "Alp1Cru"], ["BetCru", "DelCru"]] },
    { name: "Leo", lines: [["EpsLeo", "MuLeo"], ["MuLeo", "ZetLeo"], ["ZetLeo", "Gam1Leo"], ["Gam1Leo", "EtaLeo"], ["EtaLeo", "AlpLeo"], ["Gam1Leo", "DelLeo"], ["DelLeo", "BetLeo"], ["BetLeo", "TheLeo"], ["TheLeo", "DelLeo"]] },
    { name: "Cygnus", lines: [["AlpCyg", "GamCyg"], ["GamCyg", "Bet1Cyg"], ["DelCyg", "GamCyg"], ["GamCyg", "EpsCyg"]] },
    { name: "Lyra", lines: [["AlpLyr", "Zet1Lyr"], ["Zet1Lyr", "BetLyr"], ["BetLyr", "GamLyr"], ["GamLyr", "Del2Lyr"], ["Del2Lyr", "Zet1Lyr"]] },
    { name: "Great Square", lines: [["AlpPeg", "BetPeg"], ["BetPeg", "GamPeg"], ["GamPeg", "AlpAnd"], ["AlpAnd", "AlpPeg"]] },
    { name: "Andromeda", lines: [["AlpAnd", "DelAnd"], ["DelAnd", "BetAnd"], ["BetAnd", "Gam1And"]] },
    { name: "Taurus", lines: [["AlpTau", "The2Tau"], ["The2Tau", "GamTau"], ["GamTau", "Del1Tau"], ["Del1Tau", "EpsTau"], ["AlpTau", "ZetTau"], ["EpsTau", "BetTau"]] },
    { name: "Gemini", lines: [["AlpGem", "BetGem"], ["AlpGem", "EpsGem"], ["EpsGem", "MuGem"], ["MuGem", "EtaGem"], ["BetGem", "DelGem"], ["DelGem", "ZetGem"], ["ZetGem", "GamGem"]] },
    { name: "Canis Major", lines: [["BetCMa", "AlpCMa"], ["AlpCMa", "DelCMa"], ["DelCMa", "EtaCMa"], ["DelCMa", "EpsCMa"]] },
    { name: "Auriga", lines: [["AlpAur", "BetAur"], ["BetAur", "TheAur"], ["TheAur", "BetTau"], ["BetTau", "IotAur"], ["IotAur", "AlpAur"]] },
    { name: "Aquila", lines: [["BetAql", "AlpAql"], ["AlpAql", "GamAql"], ["AlpAql", "DelAql"], ["DelAql", "LamAql"]] },
    { name: "Bootes", lines: [["AlpBoo", "EpsBoo"], ["EpsBoo", "DelBoo"], ["DelBoo", "BetBoo"], ["BetBoo", "GamBoo"], ["GamBoo", "RhoBoo"], ["RhoBoo", "AlpBoo"]] },
    { name: "Sagittarius", lines: [["DelSgr", "LamSgr"], ["LamSgr", "PhiSgr"], ["PhiSgr", "SigSgr"], ["SigSgr", "TauSgr"], ["TauSgr", "ZetSgr"], ["ZetSgr", "EpsSgr"], ["EpsSgr", "DelSgr"], ["DelSgr", "ZetSgr"], ["Gam2Sgr", "EpsSgr"], ["Gam2Sgr", "DelSgr"]] },
    { name: "Little Dipper", lines: [["AlpUMi", "DelUMi"], ["DelUMi", "EpsUMi"], ["EpsUMi", "ZetUMi"], ["ZetUMi", "BetUMi"], ["BetUMi", "GamUMi"], ["GamUMi", "ZetUMi"]] },
];

/**
 * The constellations worth drawing now. A star counts when it is above 5 degrees and inside the canvas; a figure shows when at least
 * three quarters of its stars count, and only the lines between counted stars are drawn (the missing part is simply not drawn).
 * Best placed first (complete, high and near the middle), at most `max`. Each comes back with its stars' screen positions, ready to
 * draw: { name, segs: [[x1, y1, x2, y2]...], x, y } where (x, y) is where the name goes.
 */
export function pickConstellations(cat, pos, view, w, h, max = 3) {
    const found = [];
    for (const c of CONSTELLATIONS) {
        const ids = [...new Set(c.lines.flat())];
        const at = {};
        let sumAlt = 0;
        let sumOff = 0;
        for (const id of ids) {
            const i = cat.index[id];
            if (i === undefined || pos.alt[i] < 5)
                continue;
            const p = toScreen(view, pos.alt[i], pos.az[i], w, h);
            if (p.x < 24 || p.x > w - 24 || p.y < 12 || p.y > view.hy)
                continue;
            at[id] = p;
            sumAlt += pos.alt[i];
            sumOff += Math.abs(p.x - view.cx);
        }
        const n = Object.keys(at).length;
        if (n < 3 || n < ids.length * 0.75)
            continue;
        const segs = c.lines.filter(([a, b]) => at[a] && at[b]).map(([a, b]) => [at[a].x, at[a].y, at[b].x, at[b].y]);
        if (!segs.length)
            continue;
        const pts = Object.values(at);
        found.push({
            name: c.name,
            score: sumAlt / n - (sumOff / n / view.k) * 0.3 + (30 * n) / ids.length,
            segs,
            x: clamp(pts.reduce((t, p) => t + p.x, 0) / n, 40, w - 40),
            y: Math.min(...pts.map((p) => p.y)),
        });
    }
    return found.sort((a, b) => b.score - a.score).slice(0, max);
}

/**
 * Which way the Auto view faces. Not always the equator side: when that side has no figure, the view turns (in eighths of the
 * compass) to the one that does. A choice is kept for up to three hours while it still has a figure, so the sky does not jump from
 * minute to minute; the equator side wins ties. `prev` is the last answer ({ az, at, lat }) or null; returns the new one.
 */
export function chooseView(cat, pos, w, h, lat, date, prev) {
    const home = lat < 0 ? 0 : 180;
    const t = date.getTime();
    const value = (az) => {
        const f = pickConstellations(cat, pos, skyView(w, h, az), w, h);
        return f.length ? 100 * f.length + f.reduce((s, x) => s + x.score, 0) + (az === home ? 40 : 0) : 0;
    };
    if (prev && prev.lat === lat && t >= prev.at && t - prev.at < 3 * 3600000 && value(prev.az) > 0)
        return prev;
    let az = home;
    let best = 0;
    for (const a of [home, (home + 90) % 360, (home + 270) % 360, (home + 180) % 360, (home + 45) % 360, (home + 315) % 360, (home + 135) % 360, (home + 225) % 360]) {
        const v = value(a);
        if (v > best) {
            best = v;
            az = a;
        }
    }
    return { az, at: t, lat };
}

/** The direction in the middle of the view: the equator side by default, or what the setting names. */
export function viewAzimuth(view, lat) {
    return { north: 0, east: 90, south: 180, west: 270 }[view] ?? (lat < 0 ? 0 : 180);
}

// ---------------------------------------------------------------- the page

const query = typeof location === "undefined" ? new URLSearchParams() : new URLSearchParams(location.search);
const num = (k) => (query.get(k) === null || query.get(k) === "" || !Number.isFinite(Number(query.get(k))) ? undefined : Number(query.get(k)));
const timeParam = query.get("time") ? new Date(query.get("time")) : null;
const DEBUG = { sky: query.get("sky") || "", sun: num("sun"), season: query.get("season") || "", temp: num("temp"), wind: num("wind"), lat: num("lat"), lon: num("lon"), time: timeParam && !isNaN(timeParam) ? timeParam : null };

const CSS =
    // Everything that paints a page color or a room photo behind the dashboard steps aside, in Glass and Minimal alike.
    "html.smxrt-sky{--smxrt-ov-photo:none!important;--smxrt-mobile-hero-img:none!important;--smxrt-mobile-hero-floor:transparent!important;--lovelace-background:transparent!important;--hv-before-fill:transparent;--hv-bg-solid:transparent!important}" + // --hv-bg-solid: the side panel (the 3D house) paints this gray page color
    "html.smxrt-sky,html.smxrt-sky body{background:transparent!important}" +
    "html.smxrt-sky #smxrt-hv-backdrop-layer{display:none!important}" +
    "#smxrt-sky-layer{position:fixed;inset:0;z-index:-1;pointer-events:none;overflow:hidden}" +
    "#smxrt-sky-layer canvas,#smxrt-sky-layer i{position:absolute;inset:0;width:100%;height:100%;display:block}";

let layer = null;
let canvas = null;
let veil = null;
let sky = null;
let styleEl = null;
let timer = 0;
let lastRun = 0;
let lastVeil = "";
let resting = false;
let seasons = "";
let starsOpt = "";
let viewOpt = "";
let linesOpt = "";
let namesOpt = "";
let catalog = null;
let catalogLoading = false;

const html = () => document.documentElement;
const getHass = () => { const ha = document.querySelector("home-assistant"); return ha && ha.hass; };

/** The weather entity smxrt's own weather widget uses (the room's Weather setting), else the first one Home Assistant has. */
function weatherId(hass) {
    const own = window.smxrtSkyWx || (typeof window.smxrtWx === "function" ? window.smxrtWx({}, "entity") : "");
    if (own && hass.states[own])
        return own;
    return Object.keys(hass.states).filter((k) => k.startsWith("weather.")).sort()[0] || "";
}

const darkText = () => {
    const c = html().classList;
    return (c.contains("hv-light") && !c.contains("hv-ink-w")) || c.contains("hg-ink-d");
};

/** The sky's input right now, or null when there is nothing to draw from (the caller keeps the room photo). */
function readInput() {
    const hass = getHass();
    if (!hass)
        return null;
    const dark = typeof (hass.themes && hass.themes.darkMode) === "boolean" ? hass.themes.darkMode : false;
    const input = skyInput(hass, weatherId(hass), DEBUG.time || new Date(), DEBUG, dark);
    // Seasonal effects off: the season weights go to zero, so no leaves, petals, fireflies or glitter.
    if (input && seasons === "off")
        input.season = { winter: 0, spring: 0, summer: 0, autumn: 0 };
    // Real stars need the home's place; until the table has loaded the sky shows none rather than the decorative dots.
    if (input && starsOpt !== "off" && input.lat !== undefined && input.lon !== undefined) {
        if (catalog)
            input.real = { cat: catalog, az0: viewAzimuth(viewOpt, input.lat), auto: !["north", "east", "south", "west"].includes(viewOpt), lines: linesOpt !== "off", names: namesOpt !== "off" };
        else {
            input.realPending = true;
            loadCatalog();
        }
    }
    return input;
}

/** The star table is a separate file, fetched once, under this script's own ?v= stamp so an edited table is not served from the cache. */
function loadCatalog() {
    if (catalogLoading)
        return;
    catalogLoading = true;
    const here = new URL(import.meta.url);
    const there = new URL("smxrt-stars.js", here);
    there.search = here.search;
    import(there.href).then((m) => {
        catalog = decodeStars(m.default);
        if (layer)
            run();
    }, () => { catalogLoading = false; });
}

function mount() {
    if (layer)
        return;
    styleEl = document.createElement("style");
    styleEl.id = "smxrt-sky-style";
    styleEl.textContent = CSS;
    document.head.appendChild(styleEl);
    layer = document.createElement("div");
    layer.id = "smxrt-sky-layer";
    canvas = document.createElement("canvas");
    veil = document.createElement("i");
    layer.append(canvas, veil);
    document.body.appendChild(layer);
    // HA paints the page color inside its own shadow root, out of reach of page CSS.
    const paintOver = (n) => {
        try {
            const r = document.querySelector("home-assistant").shadowRoot.querySelector("home-assistant-main").shadowRoot;
            if (r.getElementById("smxrt-sky-root"))
                return;
            const t = document.createElement("style");
            t.id = "smxrt-sky-root";
            t.textContent = "partial-panel-resolver::before{background-color:var(--hv-before-fill,var(--primary-background-color))!important}";
            r.appendChild(t);
        }
        catch (e) {
            if (n < 20)
                setTimeout(() => paintOver(n + 1), 500);
        }
    };
    paintOver(0);
    sky = createSky(canvas, { still: typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches });
    // One timer does the housekeeping: rest while the tab is hidden or the screensaver covers the page,
    // and re-read the weather and sun every half minute.
    resting = false;
    timer = setInterval(() => {
        const rest = document.hidden || !!(window.smxrtSaver && window.smxrtSaver.on);
        if (rest !== resting) {
            resting = rest;
            if (rest)
                sky.stop();
            else
                sky.start();
        }
        if (!rest && Date.now() - lastRun > 30000)
            run();
    }, 2000);
}

function unmount() {
    if (!layer)
        return;
    clearInterval(timer);
    sky.stop();
    layer.remove();
    styleEl.remove();
    layer = canvas = veil = sky = styleEl = null;
    lastVeil = "";
    if (html().classList.contains("smxrt-sky"))
        html().classList.remove("smxrt-sky");
}

function run() {
    lastRun = Date.now();
    const input = readInput();
    if (!input) {
        unmount();
        return false;
    }
    mount();
    sky.setInput(input);
    const dt = darkText();
    const next = (dt ? "rgba(255,255,255," : "rgba(0,0,0,") + scrim(input.elevation, input.cloud, dt).toFixed(2) + ")";
    if (next !== lastVeil) {
        lastVeil = next;
        veil.style.background = next;
    }
    if (!html().classList.contains("smxrt-sky"))
        html().classList.add("smxrt-sky");
    if (!resting)
        sky.start();
    return true;
}

/**
 * Turn the sky on or off. Returns true while a sky is really showing; false means the caller keeps
 * the room photo (not asked for, no weather entity, or an error).
 */
function set(on, opts) {
    try {
        const before = [seasons, starsOpt, viewOpt, linesOpt, namesOpt].join("|");
        if (opts) {
            seasons = opts.seasons === "off" ? "off" : "";
            starsOpt = opts.stars === "off" ? "off" : "";
            viewOpt = typeof opts.view === "string" ? opts.view : "";
            linesOpt = opts.lines === "off" ? "off" : "";
            namesOpt = opts.names === "off" ? "off" : "";
        }
        if (!on) {
            unmount();
            return false;
        }
        // Calls come with every card render: at most one refresh every five seconds, unless a setting just changed.
        if (layer && Date.now() - lastRun < 5000 && before === [seasons, starsOpt, viewOpt, linesOpt, namesOpt].join("|"))
            return true;
        return run();
    }
    catch (e) {
        try {
            unmount();
        }
        catch (e2) { /* nothing left to undo */ }
        return false;
    }
}

const api = { set, seasonWeights, moonPhase, skyInput, scrim, toKmh, siderealDeg, altAz, precess, precession, sunPosition, moonPosition, CONSTELLATIONS, pickConstellations, chooseView, decodeStars, starPositions, skyView, toScreen, viewAzimuth };
if (typeof window !== "undefined")
    window.smxrtSky = api;
export default api;

// fam.xgold.tech: the engine itself, for pets/backdrop.js.
export { createSky };
