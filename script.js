"use strict";

const canvas = document.getElementById("space");
const ctx = canvas.getContext("2d");
const prefersReduced = matchMedia("(prefers-reduced-motion: reduce)");

let W = window.innerWidth;
let H = window.innerHeight;
let FOV = 800;
let DPR = 1;

const deg = Math.PI / 180;
const TAU = Math.PI * 2;

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function normalize(v) {
  const l = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / l, y: v.y / l, z: v.z / l };
}

function dot(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function hexToRgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

// Deterministic PRNG for consistent high-craft procedural textures & stars
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Seamless horizontally wrapping 2D value noise
function createNoise(seed, gridW = 32, gridH = 16) {
  const rng = mulberry32(seed);
  const grid = new Float32Array(gridW * gridH);
  for (let i = 0; i < grid.length; i++) grid[i] = rng();
  const sample = (x, y, freqX, freqY) => {
    const gx = ((x * freqX) % gridW + gridW) % gridW;
    const gy = clamp(y * freqY, 0, gridH - 1.001);
    const x0 = Math.floor(gx);
    const x1 = (x0 + 1) % gridW;
    const y0 = Math.floor(gy);
    const y1 = Math.min(y0 + 1, gridH - 1);
    const tx = gx - x0;
    const ty = gy - y0;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const v00 = grid[y0 * gridW + x0];
    const v10 = grid[y0 * gridW + x1];
    const v01 = grid[y1 * gridW + x0];
    const v11 = grid[y1 * gridW + x1];
    return lerp(lerp(v00, v10, sx), lerp(v01, v11, sx), sy);
  };
  return (u, v, octaves = 4, baseFreqX = 8, baseFreqY = 4) => {
    let sum = 0;
    let amp = 0.5;
    let norm = 0;
    let fx = baseFreqX;
    let fy = baseFreqY;
    for (let i = 0; i < octaves; i++) {
      sum += amp * sample(u, v, fx, fy);
      norm += amp;
      amp *= 0.5;
      fx *= 2;
      fy *= 2;
    }
    return sum / norm;
  };
}

// ================== Resize & Deep-Space Backdrop ==================
const backdrop = document.createElement("canvas");

function buildBackdrop() {
  backdrop.width = Math.max(1, Math.floor(W * DPR));
  backdrop.height = Math.max(1, Math.floor(H * DPR));
  const b = backdrop.getContext("2d");
  b.setTransform(DPR, 0, 0, DPR, 0, 0);
  const R = Math.max(W, H);

  // Rich obsidian-indigo void for dramatic planet contrast
  b.fillStyle = "#020308";
  b.fillRect(0, 0, W, H);

  const washes = [
    [W * 0.5, H * 0.48, R * 0.65, "18, 28, 56", 0.24],
    [W * 0.16, H * 0.22, R * 0.48, "42, 26, 72", 0.18],
    [W * 0.84, H * 0.78, R * 0.5, "14, 38, 60", 0.2],
  ];
  for (const [x, y, r, rgb, a] of washes) {
    const g = b.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${rgb},${a})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    b.fillStyle = g;
    b.fillRect(0, 0, W, H);
  }

  // Soft edge vignette
  const v = b.createRadialGradient(W / 2, H / 2, R * 0.26, W / 2, H / 2, R * 0.84);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, "rgba(0,0,0,0.58)");
  b.fillStyle = v;
  b.fillRect(0, 0, W, H);
}

function defaultDistForViewport() {
  // Ensures outer planets & Saturn's rings frame cleanly at both ~1000x700 and ~480x700
  const aspect = W / Math.max(1, H);
  if (aspect < 0.85) return 1880;
  if (aspect < 1.15) return 1580;
  return 1340;
}

function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth;
  H = window.innerHeight;
  canvas.width = Math.max(1, Math.floor(W * DPR));
  canvas.height = Math.max(1, Math.floor(H * DPR));
  canvas.style.width = W + "px";
  canvas.style.height = H + "px";
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  // Keep vertical and horizontal scale balanced for narrow Compare panes
  FOV = Math.min(W * 1.18, H * 1.08) * 1.05;
  buildBackdrop();
  if (!selected && !userZoomed) {
    cam.tDist = defaultDistForViewport();
  }
}

window.addEventListener("resize", resize);

// ================== Data ==================
const SUN = {
  name: "Sun",
  type: "G-Type Star",
  radius: 40,
  color: "#f6be58",
  desc: "The star anchoring our solar system, holding 99.86% of its mass.",
  stats: {
    Diameter: "1.39M km",
    Age: "4.6B yrs",
    Surface: "5,500 °C",
    Core: "15M °C",
    Class: "G2V Star",
    "To Earth": "8m 20s",
  },
  fact: "About 1.3 million Earths could fit inside the Sun.",
  pos: { x: 0, y: 0, z: 0 },
  tones: ["#fffbe0", "#ffbf42", "#e85d14"],
};

const PLANETS = [
  {
    name: "Mercury",
    type: "Terrestrial",
    radius: 5.2,
    dist: 76,
    period: 0.24,
    incl: 7,
    color: "#a7a4a0",
    spinRate: 0.08,
    oblate: 1,
    tones: ["#dad7d2", "#8e8b87", "#3f3d3b"],
    desc: "Smallest planet and the fastest world orbiting close to the Sun.",
    stats: { Diameter: "4,879 km", "From Sun": "57.9M km", Day: "59 d", Year: "88 d", Moons: "0", Temp: "167 °C" },
    fact: "With almost no atmosphere, temperatures swing from −173 °C to 427 °C.",
  },
  {
    name: "Venus",
    type: "Terrestrial",
    radius: 9,
    dist: 110,
    period: 0.62,
    incl: 3.4,
    color: "#e3c08d",
    atmo: "rgba(255, 214, 152, 0.34)",
    spinRate: -0.05,
    oblate: 1,
    tones: ["#fff0cf", "#d6a469", "#78502a"],
    desc: "Earth’s near-twin, wrapped in thick golden clouds of carbon dioxide.",
    stats: { Diameter: "12,104 km", "From Sun": "108.2M km", Day: "243 d", Year: "225 d", Moons: "0", Temp: "464 °C" },
    fact: "Venus spins backwards, and one day lasts longer than its year.",
  },
  {
    name: "Earth",
    type: "Terrestrial",
    radius: 9.8,
    dist: 152,
    period: 1,
    incl: 0,
    color: "#4a96f8",
    atmo: "rgba(92, 176, 255, 0.62)",
    spinRate: 0.38,
    oblate: 0.99,
    tones: ["#9ed8ff", "#2570d8", "#0c285e"],
    desc: "Our pale blue home — the only known world harboring life.",
    stats: { Diameter: "12,756 km", "From Sun": "149.6M km", Day: "24.0 h", Year: "365.2 d", Moons: "1", Temp: "15 °C" },
    fact: "About 71% of Earth’s surface is covered by liquid oceans.",
  },
  {
    name: "Mars",
    type: "Terrestrial",
    radius: 7.4,
    dist: 196,
    period: 1.88,
    incl: 1.85,
    color: "#d96545",
    atmo: "rgba(244, 146, 108, 0.28)",
    spinRate: 0.34,
    oblate: 0.99,
    tones: ["#ffae87", "#c9532c", "#5e1f0e"],
    desc: "The Red Planet: rusty deserts, giant volcanoes, and icy polar caps.",
    stats: { Diameter: "6,792 km", "From Sun": "227.9M km", Day: "24.6 h", Year: "687 d", Moons: "2", Temp: "−65 °C" },
    fact: "Olympus Mons rises ~22 km — nearly three times taller than Everest.",
  },
  {
    name: "Jupiter",
    type: "Gas Giant",
    radius: 23,
    dist: 300,
    period: 11.86,
    incl: 1.3,
    color: "#d8ae82",
    atmo: "rgba(232, 198, 158, 0.2)",
    spinRate: 0.56,
    oblate: 0.935,
    tones: ["#f8e5c8", "#c89668", "#6d482b"],
    desc: "Largest planet: a swirling gas giant with storms wider than Earth.",
    stats: { Diameter: "142,984 km", "From Sun": "778.5M km", Day: "9.9 h", Year: "11.9 y", Moons: "95", Temp: "−110 °C" },
    fact: "The Great Red Spot is an anticyclonic storm raging for over 350 years.",
  },
  {
    name: "Saturn",
    type: "Gas Giant",
    radius: 19,
    dist: 388,
    period: 29.45,
    incl: 2.5,
    color: "#e6cf9b",
    atmo: "rgba(240, 220, 174, 0.18)",
    rings: true,
    ringTilt: 26.7 * deg,
    ringYaw: 0.28,
    ringOuter: 2.38,
    ringInner: 1.24,
    spinRate: 0.48,
    oblate: 0.905,
    tones: ["#fff2d0", "#d4b47a", "#755b30"],
    desc: "Crowned by an expansive ice-and-rock ring system with crisp divisions.",
    stats: { Diameter: "120,536 km", "From Sun": "1.43B km", Day: "10.7 h", Year: "29.4 y", Moons: "146", Temp: "−140 °C" },
    fact: "Saturn’s average density is lower than liquid water.",
  },
  {
    name: "Uranus",
    type: "Ice Giant",
    radius: 13.5,
    dist: 465,
    period: 84,
    incl: 0.8,
    color: "#8cdbe3",
    atmo: "rgba(156, 236, 245, 0.36)",
    rings: true,
    ringThin: true,
    ringTilt: 82 * deg,
    ringYaw: -0.45,
    ringOuter: 1.85,
    ringInner: 1.48,
    spinRate: -0.26,
    oblate: 0.977,
    tones: ["#defeff", "#78d2dc", "#237887"],
    desc: "An aquamarine ice giant rolling sideways along its distant orbit.",
    stats: { Diameter: "51,118 km", "From Sun": "2.87B km", Day: "17.2 h", Year: "84.0 y", Moons: "28", Temp: "−195 °C" },
    fact: "Tilted 98°, each pole gets 42 years of sunlight then 42 years of night.",
  },
  {
    name: "Neptune",
    type: "Ice Giant",
    radius: 13,
    dist: 530,
    period: 164.8,
    incl: 1.8,
    color: "#5278ff",
    atmo: "rgba(96, 146, 255, 0.45)",
    spinRate: 0.3,
    oblate: 0.983,
    tones: ["#a9c4ff", "#3e65eb", "#142478"],
    desc: "Outermost major planet: deep cobalt, frigid, and swept by supersonic winds.",
    stats: { Diameter: "49,528 km", "From Sun": "4.50B km", Day: "16.1 h", Year: "164.8 y", Moons: "16", Temp: "−200 °C" },
    fact: "Winds on Neptune roar past 2,100 km/h — faster than sound on Earth.",
  },
];

// Spread initial angles attractively so Saturn, Jupiter & Earth are heroically visible on load
const INITIAL_ANGLES = [0.7, 2.35, 0.25, 5.2, 5.85, 0.55, 2.65, 4.15];
PLANETS.forEach((p, i) => {
  p.angle = INITIAL_ANGLES[i];
  p.speed = 0.48 / Math.sqrt(p.period);
  p.spin = i * 0.42;
  p.pos = { x: 0, y: 0, z: 0 };
});

const MOON = { angle: 1.1, dist: 19, radius: 2.7, pos: { x: 0, y: 0, z: 0 } };

// ================== Procedural Offscreen Textures ==================
function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function buildSunTexture() {
  const w = 256, h = 128;
  const c = makeCanvas(w, h);
  const g = c.getContext("2d");
  const img = g.createImageData(w, h);
  const d = img.data;
  const n1 = createNoise(101, 48, 24);
  const n2 = createNoise(202, 32, 16);

  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const cell = n1(u, v, 4, 14, 7);
      const fine = n2(u + 0.17, v, 3, 28, 14);
      const spots = Math.max(0, 0.34 - n2(u + 0.5, v + 0.05, 2, 10, 5)) * 2.2;
      const val = clamp(cell * 0.65 + fine * 0.35 - spots * 0.45, 0, 1);

      const idx = (y * w + x) * 4;
      d[idx] = Math.round(lerp(205, 255, Math.min(1, val * 1.25)));
      d[idx + 1] = Math.round(lerp(82, 246, Math.pow(val, 0.92)));
      d[idx + 2] = Math.round(lerp(12, 185, Math.pow(val, 2.3)));
      d[idx + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

function buildMercuryTexture() {
  const w = 256, h = 128;
  const c = makeCanvas(w, h);
  const g = c.getContext("2d");
  const img = g.createImageData(w, h);
  const d = img.data;
  const n = createNoise(303, 32, 16);
  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    for (let x = 0; x < w; x++) {
      const f = n(x / w, v, 4, 10, 5);
      const shade = lerp(82, 198, f);
      const idx = (y * w + x) * 4;
      d[idx] = Math.round(shade * 1.01);
      d[idx + 1] = Math.round(shade * 0.99);
      d[idx + 2] = Math.round(shade * 0.96);
      d[idx + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const rng = mulberry32(309);
  for (let i = 0; i < 42; i++) {
    const cx = rng() * w;
    const cy = 12 + rng() * (h - 24);
    const r = 1.8 + rng() * 6.5;
    g.fillStyle = "rgba(62, 60, 58, 0.42)";
    g.beginPath();
    g.arc(cx, cy, r, 0, TAU);
    g.fill();
    g.strokeStyle = "rgba(222, 219, 212, 0.34)";
    g.lineWidth = 0.9;
    g.beginPath();
    g.arc(cx, cy, r, Math.PI * 0.9, Math.PI * 1.85);
    g.stroke();
  }
  return c;
}

function buildVenusTexture() {
  const w = 256, h = 128;
  const c = makeCanvas(w, h);
  const g = c.getContext("2d");
  const img = g.createImageData(w, h);
  const d = img.data;
  const n = createNoise(404, 32, 16);
  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    const lat = (v - 0.5) * 2;
    const chevron = Math.abs(lat) * 0.22;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const swirl = n(u + chevron, v, 4, 6, 8);
      const band = 0.5 + 0.5 * Math.sin(v * 18 + swirl * 4.5);
      const t = clamp(swirl * 0.62 + band * 0.38, 0, 1);
      const idx = (y * w + x) * 4;
      d[idx] = Math.round(lerp(186, 246, t));
      d[idx + 1] = Math.round(lerp(142, 224, t));
      d[idx + 2] = Math.round(lerp(86, 178, t));
      d[idx + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

function buildEarthTextures() {
  const w = 320, h = 160;
  const surface = makeCanvas(w, h);
  const sg = surface.getContext("2d");
  const sImg = sg.createImageData(w, h);
  const sd = sImg.data;

  const clouds = makeCanvas(w, h);
  const cg = clouds.getContext("2d");
  const cImg = cg.createImageData(w, h);
  const cd = cImg.data;

  const lights = makeCanvas(w, h);
  const lg = lights.getContext("2d");

  const nLand = createNoise(505, 48, 24);
  const nBiome = createNoise(512, 32, 16);
  const nCloud = createNoise(520, 48, 24);
  const rng = mulberry32(555);

  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    const absLat = Math.abs(v - 0.5) * 2; // 0 equator, 1 pole
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const elev = nLand(u, v, 5, 6, 4);
      const moist = nBiome(u + 0.31, v + 0.12, 3, 8, 5);
      const idx = (y * w + x) * 4;

      // Polar ice caps
      const iceThresh = 0.84 - (elev - 0.5) * 0.12;
      if (absLat > iceThresh) {
        sd[idx] = 232; sd[idx + 1] = 240; sd[idx + 2] = 248; sd[idx + 3] = 255;
      } else if (elev > 0.505) {
        // Continents: lush greens, dry deserts near subtropics, high rocky peaks
        const landH = clamp((elev - 0.505) / 0.32, 0, 1);
        const desert = clamp(1 - Math.abs(absLat - 0.31) * 4.8, 0, 1) * clamp(1.15 - moist * 1.4, 0, 1);
        let r = lerp(46, 118, landH);
        let g = lerp(116, 134, landH);
        let b = lerp(52, 74, landH);
        r = lerp(r, 198, desert * 0.78);
        g = lerp(g, 174, desert * 0.72);
        b = lerp(b, 118, desert * 0.68);
        if (landH > 0.68) {
          const pk = (landH - 0.68) / 0.32;
          r = lerp(r, 208, pk * 0.6);
          g = lerp(g, 208, pk * 0.6);
          b = lerp(b, 206, pk * 0.6);
        }
        sd[idx] = Math.round(r);
        sd[idx + 1] = Math.round(g);
        sd[idx + 2] = Math.round(b);
        sd[idx + 3] = 255;

        // Subtle city light dots along habitable coasts & temperate belts
        if (landH < 0.36 && absLat < 0.68 && absLat > 0.08 && rng() < 0.032) {
          lg.fillStyle = `rgba(255, 214, 138, ${0.45 + rng() * 0.5})`;
          lg.fillRect(x, y, 1.3, 1.3);
        }
      } else {
        // Oceans with turquoise coastal shallows
        const depth = clamp((0.505 - elev) / 0.28, 0, 1);
        sd[idx] = Math.round(lerp(42, 10, depth));
        sd[idx + 1] = Math.round(lerp(132, 46, depth));
        sd[idx + 2] = Math.round(lerp(198, 128, depth));
        sd[idx + 3] = 255;
      }

      // Separate wispy cloud layer
      const cl = nCloud(u + 0.08 * Math.sin(v * 9), v, 4, 8, 6);
      const ca = clamp((cl - 0.52) / 0.28, 0, 1);
      cd[idx] = 246;
      cd[idx + 1] = 250;
      cd[idx + 2] = 255;
      cd[idx + 3] = Math.round(ca * 210);
    }
  }
  sg.putImageData(sImg, 0, 0);
  cg.putImageData(cImg, 0, 0);
  return { surface, clouds, lights };
}

function buildMarsTexture() {
  const w = 256, h = 128;
  const c = makeCanvas(w, h);
  const g = c.getContext("2d");
  const img = g.createImageData(w, h);
  const d = img.data;
  const n = createNoise(606, 48, 24);
  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    const absLat = Math.abs(v - 0.5) * 2;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const t = n(u, v, 5, 8, 5);
      const dust = n(u + 0.4, v, 3, 14, 7);
      const idx = (y * w + x) * 4;
      if (absLat > 0.88 - (t - 0.5) * 0.08) {
        d[idx] = 236; d[idx + 1] = 228; d[idx + 2] = 222; d[idx + 3] = 255;
      } else {
        const dark = clamp((0.49 - t) * 2.4, 0, 1);
        d[idx] = Math.round(lerp(208, 118, dark) + (dust - 0.5) * 26);
        d[idx + 1] = Math.round(lerp(106, 52, dark) + (dust - 0.5) * 18);
        d[idx + 2] = Math.round(lerp(66, 36, dark) + (dust - 0.5) * 12);
        d[idx + 3] = 255;
      }
    }
  }
  g.putImageData(img, 0, 0);
  // Subtle Valles Marineris canyon scar
  g.strokeStyle = "rgba(86, 32, 20, 0.48)";
  g.lineWidth = 2.4;
  g.beginPath();
  g.moveTo(w * 0.28, h * 0.54);
  g.bezierCurveTo(w * 0.36, h * 0.52, w * 0.42, h * 0.57, w * 0.49, h * 0.55);
  g.stroke();
  return c;
}

function buildJupiterTexture() {
  const w = 320, h = 160;
  const c = makeCanvas(w, h);
  const g = c.getContext("2d");
  const img = g.createImageData(w, h);
  const d = img.data;
  const n = createNoise(707, 48, 24);

  const palette = [
    [136, 126, 114], // north polar hood
    [186, 154, 122],
    [226, 202, 172],
    [176, 118, 82],
    [238, 222, 198], // equatorial zone
    [194, 124, 84],
    [230, 210, 184],
    [164, 122, 92],
    [214, 190, 158],
    [152, 134, 116], // south polar hood
  ];

  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const turb = (n(u, v, 4, 10, 16) - 0.5) * 0.085;
      const bv = clamp(v + turb, 0, 0.999);
      const pos = bv * (palette.length - 1);
      const i0 = Math.floor(pos);
      const i1 = Math.min(palette.length - 1, i0 + 1);
      const t = pos - i0;
      const fine = (n(u * 1.4, v, 3, 24, 20) - 0.5) * 20;
      const idx = (y * w + x) * 4;
      d[idx] = clamp(Math.round(lerp(palette[i0][0], palette[i1][0], t) + fine), 0, 255);
      d[idx + 1] = clamp(Math.round(lerp(palette[i0][1], palette[i1][1], t) + fine * 0.9), 0, 255);
      d[idx + 2] = clamp(Math.round(lerp(palette[i0][2], palette[i1][2], t) + fine * 0.78), 0, 255);
      d[idx + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);

  // Iconic Great Red Spot with subtle pale collar
  const gx = w * 0.62, gy = h * 0.635;
  const collar = g.createRadialGradient(gx, gy, 3, gx, gy, 24);
  collar.addColorStop(0, "rgba(232, 198, 168, 0.45)");
  collar.addColorStop(1, "rgba(232, 198, 168, 0)");
  g.fillStyle = collar;
  g.beginPath();
  g.ellipse(gx, gy, 26, 13, 0, 0, TAU);
  g.fill();

  const spot = g.createRadialGradient(gx - 2, gy - 1, 1.5, gx, gy, 14);
  spot.addColorStop(0, "#d97852");
  spot.addColorStop(0.55, "#b84e30");
  spot.addColorStop(0.9, "#8c3520");
  spot.addColorStop(1, "rgba(184, 78, 48, 0)");
  g.fillStyle = spot;
  g.beginPath();
  g.ellipse(gx, gy, 18, 9.5, 0, 0, TAU);
  g.fill();

  // Subtle swirling storm ovals
  g.fillStyle = "rgba(244, 232, 214, 0.52)";
  for (const [ox, oy, rx, ry] of [[0.22, 0.71, 6, 3], [0.46, 0.71, 5, 2.6], [0.85, 0.36, 7, 2.8]]) {
    g.beginPath();
    g.ellipse(w * ox, h * oy, rx, ry, 0, 0, TAU);
    g.fill();
  }
  return c;
}

function buildSaturnTexture() {
  const w = 256, h = 128;
  const c = makeCanvas(w, h);
  const g = c.getContext("2d");
  const img = g.createImageData(w, h);
  const d = img.data;
  const n = createNoise(808, 24, 16);
  const palette = [
    [136, 128, 108],
    [192, 174, 136],
    [228, 208, 166],
    [210, 188, 144],
    [240, 224, 186],
    [216, 194, 150],
    [186, 164, 124],
    [144, 132, 108],
  ];
  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const wv = (n(u, v, 2, 6, 10) - 0.5) * 0.025;
      const pos = clamp(v + wv, 0, 0.999) * (palette.length - 1);
      const i0 = Math.floor(pos);
      const i1 = Math.min(palette.length - 1, i0 + 1);
      const t = pos - i0;
      const idx = (y * w + x) * 4;
      d[idx] = Math.round(lerp(palette[i0][0], palette[i1][0], t));
      d[idx + 1] = Math.round(lerp(palette[i0][1], palette[i1][1], t));
      d[idx + 2] = Math.round(lerp(palette[i0][2], palette[i1][2], t));
      d[idx + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

function buildIceGiantTexture(seed, topRgb, midRgb, lowRgb, streaks = false) {
  const w = 256, h = 128;
  const c = makeCanvas(w, h);
  const g = c.getContext("2d");
  const img = g.createImageData(w, h);
  const d = img.data;
  const n = createNoise(seed, 32, 16);
  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    const band = 0.5 + 0.5 * Math.sin(v * Math.PI * 6);
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const turb = n(u, v, 3, 6, 10);
      const mix = clamp(v * 0.65 + band * 0.2 + (turb - 0.5) * 0.25, 0, 1);
      const a = mix < 0.5 ? topRgb : midRgb;
      const b = mix < 0.5 ? midRgb : lowRgb;
      const k = mix < 0.5 ? mix * 2 : (mix - 0.5) * 2;
      const idx = (y * w + x) * 4;
      d[idx] = Math.round(lerp(a[0], b[0], k));
      d[idx + 1] = Math.round(lerp(a[1], b[1], k));
      d[idx + 2] = Math.round(lerp(a[2], b[2], k));
      d[idx + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  if (streaks) {
    // Neptune dark storm + bright wispy methane cirrus streaks
    g.fillStyle = "rgba(16, 36, 118, 0.52)";
    g.beginPath();
    g.ellipse(w * 0.45, h * 0.58, 13, 7, 0, 0, TAU);
    g.fill();
    g.strokeStyle = "rgba(182, 224, 255, 0.42)";
    g.lineWidth = 1.6;
    for (const [sx, sy, len] of [[0.18, 0.34, 34], [0.52, 0.4, 26], [0.7, 0.66, 30]]) {
      g.beginPath();
      g.moveTo(w * sx, h * sy);
      g.lineTo(w * sx + len, h * sy + 1);
      g.stroke();
    }
  }
  return c;
}

function buildMoonTexture() {
  const w = 128, h = 64;
  const c = makeCanvas(w, h);
  const g = c.getContext("2d");
  const img = g.createImageData(w, h);
  const d = img.data;
  const n = createNoise(999, 24, 12);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const f = n(x / w, y / (h - 1), 3, 8, 4);
      const val = lerp(95, 225, f);
      const idx = (y * w + x) * 4;
      d[idx] = val; d[idx + 1] = val; d[idx + 2] = Math.round(val * 0.98); d[idx + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

// High-resolution top-down ring textures with fine ringlets & Cassini division
function buildSaturnRingTexture() {
  const S = 512;
  const c = makeCanvas(S, S);
  const g = c.getContext("2d");
  const cx = S / 2;
  const outer = cx - 4;
  const img = g.createImageData(S, S);
  const d = img.data;
  const rng = mulberry32(1200);

  // Precompute crisp radial ringlet profile (normalized radius 0.52..1.0 corresponds to 1.24..2.38 * Rp)
  const lutLen = 512;
  const lut = new Float32Array(lutLen * 4);
  for (let i = 0; i < lutLen; i++) {
    const r = i / (lutLen - 1); // normalized 0..1 across full texture radius
    const fine = 0.85 + 0.15 * Math.sin(r * 240) + (rng() - 0.5) * 0.08;
    let alpha = 0, rr = 225, gg = 205, bb = 170;

    if (r >= 0.52 && r < 0.61) {
      // Dusky translucent C ring
      alpha = lerp(0.08, 0.28, (r - 0.52) / 0.09) * fine;
      rr = 165; gg = 152; bb = 136;
    } else if (r >= 0.61 && r < 0.78) {
      // Bright dense icy B ring
      const t = (r - 0.61) / 0.17;
      alpha = (0.76 + 0.18 * Math.sin(t * Math.PI)) * fine;
      rr = Math.round(lerp(218, 244, Math.sin(t * Math.PI)));
      gg = Math.round(lerp(196, 226, Math.sin(t * Math.PI)));
      bb = Math.round(lerp(158, 192, Math.sin(t * Math.PI)));
    } else if (r >= 0.78 && r < 0.822) {
      // Crisp Cassini Division gap
      alpha = 0.04;
      rr = 120; gg = 114; bb = 104;
    } else if (r >= 0.822 && r < 0.945) {
      // Medium-bright A ring with subtle Encke gap
      const encke = r > 0.916 && r < 0.925;
      alpha = encke ? 0.06 : 0.58 * fine;
      rr = 208; gg = 192; bb = 164;
    } else if (r > 0.962 && r < 0.974) {
      // Whisper-thin outer F ring
      alpha = 0.22;
      rr = 216; gg = 206; bb = 192;
    }

    lut[i * 4] = rr;
    lut[i * 4 + 1] = gg;
    lut[i * 4 + 2] = bb;
    lut[i * 4 + 3] = clamp(alpha, 0, 0.95);
  }

  for (let y = 0; y < S; y++) {
    const dy = y - cx;
    for (let x = 0; x < S; x++) {
      const dx = x - cx;
      const rn = Math.hypot(dx, dy) / outer;
      if (rn < 0.51 || rn > 0.99) continue;
      const li = Math.min(lutLen - 1, Math.floor(rn * (lutLen - 1)));
      const idx = (y * S + x) * 4;
      d[idx] = lut[li * 4];
      d[idx + 1] = lut[li * 4 + 1];
      d[idx + 2] = lut[li * 4 + 2];
      d[idx + 3] = Math.round(lut[li * 4 + 3] * 255);
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

function buildUranusRingTexture() {
  const S = 256;
  const c = makeCanvas(S, S);
  const g = c.getContext("2d");
  const cx = S / 2;
  const outer = cx - 4;
  for (const [rn, lw, a] of [[0.82, 1.4, 0.18], [0.87, 1, 0.12], [0.92, 2.2, 0.28], [0.96, 1.2, 0.16]]) {
    g.strokeStyle = `rgba(182, 232, 242, ${a})`;
    g.lineWidth = lw;
    g.beginPath();
    g.arc(cx, cx, rn * outer, 0, TAU);
    g.stroke();
  }
  return c;
}

const earthTex = buildEarthTextures();
SUN.tex = buildSunTexture();
PLANETS[0].tex = buildMercuryTexture();
PLANETS[1].tex = buildVenusTexture();
PLANETS[2].tex = earthTex.surface;
PLANETS[2].cloudsTex = earthTex.clouds;
PLANETS[2].lightsTex = earthTex.lights;
PLANETS[3].tex = buildMarsTexture();
PLANETS[4].tex = buildJupiterTexture();
PLANETS[5].tex = buildSaturnTexture();
PLANETS[6].tex = buildIceGiantTexture(901, [166, 238, 242], [116, 212, 224], [86, 188, 206], false);
PLANETS[7].tex = buildIceGiantTexture(902, [58, 102, 238], [38, 76, 212], [22, 46, 152], true);
MOON.tex = buildMoonTexture();

const saturnRingBase = buildSaturnRingTexture();
const saturnRingLit = makeCanvas(saturnRingBase.width, saturnRingBase.height);
const saturnRingCtx = saturnRingLit.getContext("2d");
const uranusRingBase = buildUranusRingTexture();

// ================== Asteroid Belt ==================
const asteroidRng = mulberry32(4242);
const ASTEROIDS = Array.from({ length: 560 }, () => {
  const band = asteroidRng();
  return {
    r: 224 + Math.pow(band, 0.92) * 48,
    a: asteroidRng() * TAU,
    y: (asteroidRng() - 0.5) * 10,
    speed: 0.065 + asteroidRng() * 0.048,
    size: 0.45 + Math.pow(asteroidRng(), 2.2) * 1.45,
    shade: 138 + Math.floor(asteroidRng() * 75),
    alpha: 0.35 + asteroidRng() * 0.5,
  };
});

// ================== Deep Starfield & Milky Way Dust Veil ==================
const skyRng = mulberry32(7777);
const gauss = () => (skyRng() + skyRng() + skyRng() - 1.5) / 1.5;
const STAR_TINTS = ["#ffffff", "#ffffff", "#d2e2ff", "#bcd4ff", "#ffecd2", "#ffd9b5", "#e2d4ff"];

const GAL_N = normalize({ x: 0.36, y: 1, z: 0.52 });
const GAL_U = normalize({ x: GAL_N.y, y: -GAL_N.x, z: 0 });
const GAL_V = {
  x: GAL_N.y * GAL_U.z - GAL_N.z * GAL_U.y,
  y: GAL_N.z * GAL_U.x - GAL_N.x * GAL_U.z,
  z: GAL_N.x * GAL_U.y - GAL_N.y * GAL_U.x,
};

function galaxyDir(theta, spread) {
  return normalize({
    x: GAL_U.x * Math.cos(theta) + GAL_V.x * Math.sin(theta) + GAL_N.x * spread,
    y: GAL_U.y * Math.cos(theta) + GAL_V.y * Math.sin(theta) + GAL_N.y * spread,
    z: GAL_U.z * Math.cos(theta) + GAL_V.z * Math.sin(theta) + GAL_N.z * spread,
  });
}

const STARS = [];
// Ambient sky sphere stars
for (let i = 0; i < 850; i++) {
  const u = skyRng() * 2 - 1;
  const t = skyRng() * TAU;
  const s = Math.sqrt(1 - u * u);
  const b = Math.pow(skyRng(), 2.2);
  STARS.push({
    x: s * Math.cos(t), y: u, z: s * Math.sin(t),
    b,
    size: 0.7 + b * 1.9,
    c: STAR_TINTS[Math.floor(skyRng() * STAR_TINTS.length)],
    tw: skyRng() * TAU,
    hero: b > 0.88,
  });
}
// Dense Milky Way band stars concentrated around the galactic core
for (let i = 0; i < 2400; i++) {
  const core = i < 720;
  const theta = core ? gauss() * 0.62 : skyRng() * TAU;
  const d = galaxyDir(theta, gauss() * (core ? 0.16 : 0.095));
  const b = skyRng() * (core ? 0.85 : 0.62);
  STARS.push({
    ...d,
    b,
    size: 0.55 + Math.pow(b, 2) * 1.25,
    c: STAR_TINTS[Math.floor(skyRng() * STAR_TINTS.length)],
    tw: skyRng() * TAU,
    band: true,
  });
}

// Soft radial dust clouds along the Milky Way plane
const NEBULA = [];
const NEBULA_RGB = ["96,120,178", "134,110,168", "72,126,158", "168,136,112"];
for (let c = 0; c < 11; c++) {
  const center = c === 0 ? 0 : skyRng() * TAU;
  const rgb = c === 0 ? "184,152,128" : NEBULA_RGB[Math.floor(skyRng() * NEBULA_RGB.length)];
  const count = c === 0 ? 22 : 12;
  for (let i = 0; i < count; i++) {
    const d = galaxyDir(center + gauss() * 0.48, gauss() * 0.09);
    NEBULA.push({
      ...d,
      r: 0.065 + skyRng() * 0.095,
      a: (c === 0 ? 0.032 : 0.018) + skyRng() * 0.018,
      rgb,
    });
  }
}

let shooting = null;
let nextShoot = 4;

// ================== Camera ==================
const DEFAULT = { yaw: 0.62, pitch: 0.44, dist: defaultDistForViewport() };
const cam = { ...DEFAULT, tYaw: DEFAULT.yaw, tPitch: DEFAULT.pitch, tDist: DEFAULT.dist };
const target = { x: 0, y: 0, z: 0 };
let viewShift = 0;
let viewShiftY = 0;
let userZoomed = false;

function rotate(x, y, z) {
  const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const x1 = x * cy - z * sy;
  const z1 = x * sy + z * cy;
  return { x: x1, y: y * cp + z1 * sp, z: z1 * cp - y * sp };
}

function project(p) {
  const r = rotate(p.x - target.x, p.y - target.y, p.z - target.z);
  const depth = r.z + cam.dist;
  if (depth < 5) return null;
  const s = FOV / depth;
  return {
    x: W / 2 + viewShift + r.x * s,
    y: H / 2 + viewShiftY - r.y * s,
    s,
    depth,
  };
}

function projectSky(d) {
  const r = rotate(d.x, d.y, d.z);
  if (r.z <= 0.05) return null;
  return {
    x: W / 2 + (r.x / r.z) * FOV * 0.56,
    y: H / 2 - (r.y / r.z) * FOV * 0.56,
    z: r.z,
  };
}

function orbitPoint(dist, angle, incl) {
  const z = dist * Math.sin(angle);
  return {
    x: dist * Math.cos(angle),
    y: z * Math.sin(incl * deg),
    z: z * Math.cos(incl * deg),
  };
}

// Compute local ring-plane unit basis vectors
function ringBasis(p) {
  const st = Math.sin(p.ringTilt), ct = Math.cos(p.ringTilt);
  const sy = Math.sin(p.ringYaw), cy = Math.cos(p.ringYaw);
  // Rotate base (1,0,0) and (0, sinTilt, cosTilt) around Y by ringYaw
  const e1 = { x: cy, y: 0, z: -sy };
  const e2 = { x: sy * ct, y: st, z: cy * ct };
  return { e1, e2 };
}

// ================== State ==================
let timeScale = 1;
let paused = false;
let showOrbits = true;
let showLabels = true;
let selected = null;
let hovered = null;
let screenObjects = [];
let dragging = false;
let moved = false;
let lastX = 0;
let lastY = 0;

resize();

// ================== Drawing Helpers ==================
function fillCircle(x, y, r, style) {
  ctx.fillStyle = style;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

function drawGalaxy(now, dt) {
  const reduced = prefersReduced.matches;

  // Soft Milky Way dust veil with radial gradients
  for (const n of NEBULA) {
    const p = projectSky(n);
    if (!p) continue;
    const r = (n.r * FOV) / p.z;
    if (p.x < -r || p.x > W + r || p.y < -r || p.y > H + r) continue;
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
    g.addColorStop(0, `rgba(${n.rgb},${n.a})`);
    g.addColorStop(0.55, `rgba(${n.rgb},${n.a * 0.42})`);
    g.addColorStop(1, `rgba(${n.rgb},0)`);
    fillCircle(p.x, p.y, r, g);
  }

  // Deep twinkling starfield
  for (const st of STARS) {
    const p = projectSky(st);
    if (!p || p.x < -4 || p.x > W + 4 || p.y < -4 || p.y > H + 4) continue;
    const tw = reduced ? 0.92 : 0.72 + 0.28 * Math.sin(now * 0.0016 + st.tw);
    const alpha = (st.band ? 0.26 + st.b * 0.62 : 0.2 + st.b * 0.72) * tw;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = st.c;

    if (st.hero) {
      // Soft halo + delicate diffraction glint on brightest stars
      const r = st.size * 0.95;
      const halo = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 3.2);
      halo.addColorStop(0, st.c);
      halo.addColorStop(0.35, "rgba(220,235,255,0.28)");
      halo.addColorStop(1, "rgba(220,235,255,0)");
      fillCircle(p.x, p.y, r * 3.2, halo);
      ctx.strokeStyle = st.c;
      ctx.lineWidth = 0.6;
      ctx.globalAlpha = alpha * 0.35;
      ctx.beginPath();
      ctx.moveTo(p.x - r * 3.6, p.y);
      ctx.lineTo(p.x + r * 3.6, p.y);
      ctx.moveTo(p.x, p.y - r * 3.6);
      ctx.lineTo(p.x, p.y + r * 3.6);
      ctx.stroke();
    } else if (st.size > 1.35) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, st.size * 0.55, 0, TAU);
      ctx.fill();
    } else {
      ctx.fillRect(p.x, p.y, st.size, st.size);
    }
  }
  ctx.globalAlpha = 1;

  // Delicate shooting star with smooth linear-gradient tail
  if (reduced) return;
  nextShoot -= dt;
  if (!shooting && nextShoot <= 0) {
    const dir = Math.random() < 0.5 ? 1 : -1;
    const ang = (22 + Math.random() * 20) * deg;
    const speed = 780 + Math.random() * 260;
    shooting = {
      x: Math.random() * W,
      y: Math.random() * H * 0.42,
      vx: Math.cos(ang) * speed * dir,
      vy: Math.sin(ang) * speed,
      life: 0,
      dur: 0.72,
    };
    nextShoot = 5.5 + Math.random() * 7;
  }
  if (shooting) {
    const s = shooting;
    s.life += dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    const fade = Math.max(0, 1 - s.life / s.dur);
    const tx = s.x - s.vx * 0.14;
    const ty = s.y - s.vy * 0.14;
    const grad = ctx.createLinearGradient(s.x, s.y, tx, ty);
    grad.addColorStop(0, `rgba(255,255,255,${fade * 0.9})`);
    grad.addColorStop(0.3, `rgba(195,222,255,${fade * 0.45})`);
    grad.addColorStop(1, "rgba(180,210,255,0)");
    ctx.strokeStyle = grad;
    ctx.lineWidth = 1.5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    if (fade <= 0) shooting = null;
  }
}

function drawOrbit(p) {
  const active = p === selected || p === hovered;
  const segs = 140;
  ctx.beginPath();
  let started = false;
  for (let i = 0; i <= segs; i++) {
    const pt = project(orbitPoint(p.dist, (i / segs) * TAU, p.incl));
    if (!pt) { started = false; continue; }
    started ? ctx.lineTo(pt.x, pt.y) : ctx.moveTo(pt.x, pt.y);
    started = true;
  }
  ctx.strokeStyle = active ? hexToRgba(p.color, 0.58) : "rgba(186, 208, 255, 0.085)";
  ctx.lineWidth = active ? 1.3 : 1;
  ctx.stroke();

  // Subtle trailing orbital wake behind each planet for instant sense of motion
  if (!active && !paused) {
    ctx.beginPath();
    const wakeArc = 0.42;
    let first = true;
    for (let i = 0; i <= 18; i++) {
      const a = p.angle - (1 - i / 18) * wakeArc;
      const pt = project(orbitPoint(p.dist, a, p.incl));
      if (!pt) { first = true; continue; }
      first ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y);
      first = false;
    }
    const pHead = project(p.pos);
    const pTail = project(orbitPoint(p.dist, p.angle - wakeArc, p.incl));
    if (pHead && pTail) {
      const g = ctx.createLinearGradient(pTail.x, pTail.y, pHead.x, pHead.y);
      g.addColorStop(0, "rgba(255,255,255,0)");
      g.addColorStop(1, hexToRgba(p.color, 0.28));
      ctx.strokeStyle = g;
      ctx.lineWidth = 1.25;
      ctx.stroke();
    }
  }
}

function drawReticle(x, y, r, color, strong) {
  ctx.save();
  ctx.strokeStyle = strong ? hexToRgba(color, 0.85) : "rgba(235, 244, 255, 0.46)";
  ctx.lineWidth = strong ? 1.25 : 1;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.stroke();

  if (strong) {
    ctx.lineWidth = 1.1;
    const len = 5;
    ctx.beginPath();
    for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
      const ca = Math.cos(a), sa = Math.sin(a);
      ctx.moveTo(x + ca * (r - 1.5), y + sa * (r - 1.5));
      ctx.lineTo(x + ca * (r + len), y + sa * (r + len));
    }
    ctx.stroke();
  }
  ctx.restore();
}

// Smoothly map a seamless equirectangular canvas onto a circle with longitudinal spherical curvature
function drawTexturedSphere(tex, x, y, rx, ry, spinRad, slicesMax = 30) {
  const tw = tex.width;
  const th = tex.height;
  const shift = ((spinRad / TAU) % 1 + 1) % 1;

  if (rx < 7) {
    // Fast wrapped draw for tiny distant planets
    const sx = shift * tw;
    const half = tw * 0.5;
    const end = sx + half;
    if (end <= tw) {
      ctx.drawImage(tex, sx, 0, half, th, x - rx, y - ry, rx * 2, ry * 2);
    } else {
      const w1 = tw - sx;
      const frac1 = w1 / half;
      ctx.drawImage(tex, sx, 0, w1, th, x - rx, y - ry, rx * 2 * frac1, ry * 2);
      ctx.drawImage(tex, 0, 0, half - w1, th, x - rx + rx * 2 * frac1, y - ry, rx * 2 * (1 - frac1), ry * 2);
    }
    return;
  }

  // Vertical-strip spherical longitude projection for crisp foreshortened rotation
  const slices = clamp(Math.round(rx * 0.72), 14, slicesMax);
  const dxStep = (rx * 2) / slices;
  for (let i = 0; i < slices; i++) {
    const u0 = -1 + (2 * i) / slices;
    const u1 = -1 + (2 * (i + 1)) / slices;
    const a0 = Math.asin(clamp(u0, -1, 1));
    const a1 = Math.asin(clamp(u1, -1, 1));
    const srcU0 = (shift + 0.5 * (a0 / Math.PI + 0.5)) % 1;
    const srcSpan = Math.max(0.002, (a1 - a0) / (2 * Math.PI));
    const sx = srcU0 * tw;
    const sw = srcSpan * tw;
    const dx = x - rx + i * dxStep;
    const dw = dxStep + 0.65; // tiny overlap prevents hairline seams
    if (sx + sw <= tw) {
      ctx.drawImage(tex, sx, 0, sw, th, dx, y - ry, dw, ry * 2);
    } else {
      const w1 = tw - sx;
      const frac1 = w1 / sw;
      ctx.drawImage(tex, sx, 0, w1, th, dx, y - ry, dw * frac1, ry * 2);
      ctx.drawImage(tex, 0, 0, sw - w1, th, dx + dw * frac1, y - ry, dw * (1 - frac1), ry * 2);
    }
  }
}

function drawSun(sp, now) {
  const r = Math.max(SUN.radius * sp.s, 4);
  const reduced = prefersReduced.matches;
  const pulse = reduced ? 1 : 1 + Math.sin(now * 0.0018) * 0.04;
  const spin = reduced ? 0 : now * 0.000045;

  // Multi-layered additive solar corona & soft flare streamers
  ctx.save();
  ctx.globalCompositeOperation = "lighter";

  const outer = ctx.createRadialGradient(sp.x, sp.y, r * 0.4, sp.x, sp.y, r * 5.6 * pulse);
  outer.addColorStop(0, "rgba(255, 214, 118, 0.48)");
  outer.addColorStop(0.22, "rgba(255, 148, 46, 0.24)");
  outer.addColorStop(0.5, "rgba(232, 86, 22, 0.075)");
  outer.addColorStop(1, "rgba(220, 60, 10, 0)");
  fillCircle(sp.x, sp.y, r * 5.6 * pulse, outer);

  // Soft rotating coronal streamers
  const flareRot = reduced ? 0.3 : now * 0.00008;
  ctx.save();
  ctx.translate(sp.x, sp.y);
  ctx.rotate(flareRot);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + Math.sin(i * 2.1) * 0.2;
    const len = r * (2.2 + 0.55 * Math.sin(now * 0.0009 + i * 1.9));
    const width = r * (0.42 + (i % 3) * 0.14);
    ctx.save();
    ctx.rotate(a);
    const fg = ctx.createLinearGradient(r * 0.5, 0, len, 0);
    fg.addColorStop(0, "rgba(255, 198, 96, 0.2)");
    fg.addColorStop(0.45, "rgba(255, 132, 42, 0.075)");
    fg.addColorStop(1, "rgba(255, 92, 22, 0)");
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(r * 0.45, -width * 0.55);
    ctx.quadraticCurveTo(len * 0.55, -width * 0.25, len, 0);
    ctx.quadraticCurveTo(len * 0.55, width * 0.25, r * 0.45, width * 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
  ctx.restore();

  // Animated granulated photosphere disc with realistic limb darkening
  ctx.save();
  ctx.beginPath();
  ctx.arc(sp.x, sp.y, r, 0, TAU);
  ctx.clip();
  drawTexturedSphere(SUN.tex, sp.x, sp.y, r, r, spin * 10, 26);

  // Subtle limb darkening & incandescent hot core
  const limb = ctx.createRadialGradient(sp.x, sp.y, r * 0.08, sp.x, sp.y, r);
  limb.addColorStop(0, "rgba(255, 252, 224, 0.36)");
  limb.addColorStop(0.55, "rgba(255, 196, 72, 0.06)");
  limb.addColorStop(0.86, "rgba(232, 88, 16, 0.38)");
  limb.addColorStop(1, "rgba(182, 42, 6, 0.72)");
  ctx.fillStyle = limb;
  ctx.fillRect(sp.x - r, sp.y - r, r * 2, r * 2);
  ctx.restore();

  // Tight chromosphere halo rim
  ctx.strokeStyle = "rgba(255, 226, 150, 0.48)";
  ctx.lineWidth = Math.max(1, r * 0.045);
  ctx.beginPath();
  ctx.arc(sp.x, sp.y, r * 1.005, 0, TAU);
  ctx.stroke();

  if (SUN === selected || SUN === hovered) {
    drawReticle(sp.x, sp.y, r + 9, SUN.color, SUN === selected);
  }
}

// Prepare Saturn's ring texture with accurate planet umbra shadow cut out
function updateSaturnShadowRing(p) {
  const S = saturnRingBase.width;
  const cx = S / 2;
  const outerPx = cx - 4;
  saturnRingCtx.clearRect(0, 0, S, S);
  saturnRingCtx.drawImage(saturnRingBase, 0, 0);

  // Sun-to-Saturn direction projected into ring plane
  const sp = normalize({ x: p.pos.x - SUN.pos.x, y: p.pos.y - SUN.pos.y, z: p.pos.z - SUN.pos.z });
  const { e1, e2 } = ringBasis(p);
  const sx = dot(sp, e1);
  const sy = dot(sp, e2);
  const shadowAngle = Math.atan2(sy, sx);
  const planetFrac = 1 / p.ringOuter; // planet radius in ring texture space

  saturnRingCtx.save();
  saturnRingCtx.globalCompositeOperation = "source-atop";
  saturnRingCtx.translate(cx, cx);
  saturnRingCtx.rotate(shadowAngle);

  const halfW = planetFrac * outerPx * 1.04;
  const g = saturnRingCtx.createLinearGradient(0, -halfW * 1.18, 0, halfW * 1.18);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(0.14, "rgba(3,5,12,0.82)");
  g.addColorStop(0.86, "rgba(3,5,12,0.82)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  saturnRingCtx.fillStyle = g;
  saturnRingCtx.fillRect(0, -halfW * 1.18, outerPx * 1.05, halfW * 2.36);
  saturnRingCtx.restore();
}

function drawRings(p, pp, half) {
  const { e1, e2 } = ringBasis(p);
  const rOut = p.radius * p.ringOuter;
  const p1 = project({ x: p.pos.x + e1.x * rOut, y: p.pos.y + e1.y * rOut, z: p.pos.z + e1.z * rOut });
  const p2 = project({ x: p.pos.x + e2.x * rOut, y: p.pos.y + e2.y * rOut, z: p.pos.z + e2.z * rOut });
  if (!p1 || !p2) return;

  const d1x = p1.x - pp.x, d1y = p1.y - pp.y;
  const d2x = p2.x - pp.x, d2y = p2.y - pp.y;
  const z1 = p1.depth - pp.depth;
  const z2 = p2.depth - pp.depth;
  const phi = Math.atan2(z2, z1);

  const tex = p.ringThin ? uranusRingBase : saturnRingLit;
  ctx.save();
  ctx.transform(d1x, d1y, d2x, d2y, pp.x, pp.y);

  // Split exact back vs front semicircle along the zero-depth line
  ctx.beginPath();
  ctx.moveTo(0, 0);
  if (half === "back") {
    ctx.arc(0, 0, 1.04, phi - Math.PI / 2, phi + Math.PI / 2);
  } else {
    ctx.arc(0, 0, 1.04, phi + Math.PI / 2, phi + Math.PI * 1.5);
  }
  ctx.closePath();
  ctx.clip();

  ctx.drawImage(tex, -1.016, -1.016, 2.032, 2.032);
  ctx.restore();
}

function drawPlanet(p, pp) {
  const rx = Math.max(p.radius * pp.s, 1.8);
  const ry = rx * (p.oblate || 1);
  const { x, y } = pp;

  // Accurate 3D direction toward the Sun in screen space
  const toSunWorld = normalize({ x: SUN.pos.x - p.pos.x, y: SUN.pos.y - p.pos.y, z: SUN.pos.z - p.pos.z });
  const lCam = rotate(toSunWorld.x, toSunWorld.y, toSunWorld.z);
  const lx = lCam.x;
  const ly = -lCam.y; // screen Y points down
  const lz = -lCam.z; // +1 = sun in front of planet (full), -1 = sun behind (crescent)

  ctx.save();
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  ctx.clip();

  // Base textured planet surface
  drawTexturedSphere(p.tex, x, y, rx, ry, p.spin, 30);

  // Earth drifting translucent clouds
  if (p.cloudsTex) {
    ctx.globalAlpha = 0.85;
    drawTexturedSphere(p.cloudsTex, x, y, rx, ry, p.spin * 1.18 + 0.6, 26);
    ctx.globalAlpha = 1;
  }

  // Earth ocean sun specular glint on sunlit side
  if (p.name === "Earth" && lz > -0.35 && rx > 6) {
    const gx = x + lx * rx * 0.42;
    const gy = y + ly * ry * 0.42;
    const spec = ctx.createRadialGradient(gx, gy, 0, gx, gy, rx * 0.6);
    spec.addColorStop(0, "rgba(215, 240, 255, 0.28)");
    spec.addColorStop(1, "rgba(215, 240, 255, 0)");
    ctx.fillStyle = spec;
    ctx.fillRect(x - rx, y - ry, rx * 2, ry * 2);
  }

  // True 3D directional day/night terminator shadow
  const offsetScale = lerp(0.85, 0.25, clamp((lz + 1) * 0.5, 0, 1));
  const sx = x + lx * rx * offsetScale;
  const sy = y + ly * ry * offsetScale;
  const brightR = rx * lerp(0.18, 0.95, clamp((lz + 1) * 0.5, 0, 1));
  const darkR = rx * lerp(1.05, 1.85, clamp((lz + 1) * 0.5, 0, 1));

  const shade = ctx.createRadialGradient(sx, sy, Math.max(0.5, brightR), sx - lx * rx * 0.35, sy - ly * ry * 0.35, darkR);
  shade.addColorStop(0, "rgba(0,0,0,0)");
  shade.addColorStop(0.5, "rgba(2, 5, 16, 0.36)");
  shade.addColorStop(0.82, "rgba(2, 4, 14, 0.84)");
  shade.addColorStop(1, "rgba(1, 2, 10, 0.95)");
  ctx.fillStyle = shade;
  ctx.fillRect(x - rx, y - ry, rx * 2, ry * 2);

  // Subtle city lights glowing strictly on Earth's dark night hemisphere
  if (p.lightsTex && rx > 8 && lz < 0.72) {
    const sunAngle = Math.atan2(ly, lx);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(sunAngle);
    ctx.beginPath();
    ctx.rect(-rx * 1.1, -ry * 1.1, rx * 1.1, ry * 2.2);
    ctx.clip();
    ctx.rotate(-sunAngle);
    ctx.translate(-x, -y);
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = clamp((0.8 - lz) * 0.75, 0.18, 0.85);
    drawTexturedSphere(p.lightsTex, x, y, rx, ry, p.spin, 24);
    ctx.restore();
  }

  // Soft sunlit inner atmospheric bounce / rim
  if (p.atmo) {
    const rim = ctx.createRadialGradient(x, y, rx * 0.68, x, y, rx * 1.02);
    rim.addColorStop(0, "rgba(0,0,0,0)");
    rim.addColorStop(0.76, "rgba(0,0,0,0)");
    rim.addColorStop(1, p.atmo);
    ctx.fillStyle = rim;
    ctx.fillRect(x - rx, y - ry, rx * 2, ry * 2);
  }
  ctx.restore();

  // Outer Fresnel atmospheric scattering crescent on the sunlit limb
  if (p.atmo && rx > 4) {
    const sunAngle = Math.atan2(ly, lx);
    ctx.save();
    ctx.strokeStyle = p.atmo;
    ctx.lineWidth = Math.max(1, rx * 0.085);
    ctx.beginPath();
    ctx.ellipse(x, y, rx * 1.02, ry * 1.02, 0, sunAngle - 1.35, sunAngle + 1.35);
    ctx.stroke();
    ctx.restore();
  }

  if (p === selected || p === hovered) {
    drawReticle(x, y, rx * (p.rings ? p.ringOuter * 0.94 : 1) + 8, p.color, p === selected);
  }
}

function drawMoon(pp) {
  const r = Math.max(MOON.radius * pp.s, 1.1);
  ctx.save();
  ctx.beginPath();
  ctx.arc(pp.x, pp.y, r, 0, TAU);
  ctx.clip();
  drawTexturedSphere(MOON.tex, pp.x, pp.y, r, r, MOON.angle, 10);

  const toSun = normalize({ x: -MOON.pos.x, y: -MOON.pos.y, z: -MOON.pos.z });
  const lc = rotate(toSun.x, toSun.y, toSun.z);
  const sx = pp.x + lc.x * r * 0.6;
  const sy = pp.y - lc.y * r * 0.6;
  const g = ctx.createRadialGradient(sx, sy, r * 0.1, pp.x - lc.x * r * 0.3, pp.y + lc.y * r * 0.3, r * 1.45);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(0.65, "rgba(4,6,14,0.58)");
  g.addColorStop(1, "rgba(2,3,10,0.92)");
  ctx.fillStyle = g;
  ctx.fillRect(pp.x - r, pp.y - r, r * 2, r * 2);
  ctx.restore();
}

function drawLabel(text, x, y, active, color) {
  ctx.font = `${active ? "600 11.5px" : "500 10.5px"} "Space Grotesk", "Inter", sans-serif`;
  ctx.textAlign = "center";
  if (active) {
    const w = ctx.measureText(text).width + 12;
    ctx.fillStyle = "rgba(8, 11, 20, 0.78)";
    ctx.strokeStyle = hexToRgba(color, 0.55);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - 12.5, w, 17, 9);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#f4f7ff";
    ctx.fillText(text, x, y - 0.5);
  } else {
    ctx.fillStyle = "rgba(218, 228, 252, 0.68)";
    ctx.shadowColor = "rgba(0,0,0,0.8)";
    ctx.shadowBlur = 6;
    ctx.fillText(text, x, y);
    ctx.shadowBlur = 0;
  }
}

// ================== Main Render Loop ==================
let last = performance.now();

function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  const step = paused ? 0 : dt * timeScale;

  // Update orbital & axial motion
  for (const p of PLANETS) {
    p.angle += p.speed * step;
    p.spin += step * (p.spinRate * 2.2);
    p.pos = orbitPoint(p.dist, p.angle, p.incl);
  }
  const earth = PLANETS[2];
  MOON.angle += step * 3.4;
  MOON.pos = {
    x: earth.pos.x + Math.cos(MOON.angle) * MOON.dist,
    y: earth.pos.y + Math.sin(MOON.angle) * 2.8,
    z: earth.pos.z + Math.sin(MOON.angle) * MOON.dist,
  };
  for (const a of ASTEROIDS) a.a += a.speed * step;

  // Frame-rate independent smooth camera damping
  if (!dragging && !selected && !paused && !prefersReduced.matches) {
    cam.tYaw += dt * 0.022;
  }
  const kCam = 1 - Math.exp(-8.5 * dt);
  const kZoom = 1 - Math.exp(-5.8 * dt);
  const kShift = 1 - Math.exp(-6.5 * dt);

  cam.yaw = lerp(cam.yaw, cam.tYaw, kCam);
  cam.pitch = lerp(cam.pitch, cam.tPitch, kCam);
  cam.dist = lerp(cam.dist, cam.tDist, kZoom);

  const focus = selected ? selected.pos : SUN.pos;
  target.x = lerp(target.x, focus.x, kShift);
  target.y = lerp(target.y, focus.y, kShift);
  target.z = lerp(target.z, focus.z, kShift);

  const narrow = W <= 700;
  viewShift = lerp(viewShift, selected && !narrow ? 125 : 0, kShift);
  viewShiftY = lerp(viewShiftY, selected && narrow ? -H * 0.16 : 0, kShift);

  // Paint backdrop + deep starfield + orbits
  ctx.drawImage(backdrop, 0, 0, W, H);
  drawGalaxy(now, dt);
  if (showOrbits) {
    for (const p of PLANETS) drawOrbit(p);
  }

  const sunScreen = project(SUN.pos) || { x: W / 2, y: H / 2, s: 0, depth: 1e9 };

  // Depth-split asteroids behind and in front of the Sun
  const frontAsteroids = [];
  for (const a of ASTEROIDS) {
    const sp = project({ x: a.r * Math.cos(a.a), y: a.y, z: a.r * Math.sin(a.a) });
    if (!sp || sp.x < -4 || sp.x > W + 4 || sp.y < -4 || sp.y > H + 4) continue;
    if (sp.depth < sunScreen.depth) {
      frontAsteroids.push({ sp, a });
      continue;
    }
    const twinkle = 0.8 + 0.2 * Math.sin(now * 0.0022 + a.a * 7);
    ctx.fillStyle = `rgba(${a.shade},${a.shade - 4},${a.shade - 10},${(a.alpha * twinkle).toFixed(2)})`;
    const r = clamp(a.size * sp.s * 0.85, 0.5, 2.1);
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, r, 0, TAU);
    ctx.fill();
  }

  // Update Saturn's planetary ring shadow once per frame
  updateSaturnShadowRing(PLANETS[5]);

  // Sort all bodies far -> near
  const bodies = [{ obj: SUN, sp: sunScreen }];
  for (const p of PLANETS) {
    const sp = project(p.pos);
    if (sp) bodies.push({ obj: p, sp });
  }
  const moonSp = project(MOON.pos);
  if (moonSp) bodies.push({ obj: MOON, sp: moonSp });
  bodies.sort((a, b) => b.sp.depth - a.sp.depth);

  screenObjects = [];
  for (const { obj, sp } of bodies) {
    if (obj === SUN) {
      drawSun(sp, now);
      // Draw front-half asteroids right after Sun
      for (const { sp: asp, a } of frontAsteroids) {
        const twinkle = 0.8 + 0.2 * Math.sin(now * 0.0022 + a.a * 7);
        ctx.fillStyle = `rgba(${a.shade + 12},${a.shade + 6},${a.shade - 4},${(a.alpha * twinkle).toFixed(2)})`;
        const r = clamp(a.size * asp.s * 0.85, 0.5, 2.2);
        ctx.beginPath();
        ctx.arc(asp.x, asp.y, r, 0, TAU);
        ctx.fill();
      }
    } else if (obj === MOON) {
      drawMoon(sp);
      continue;
    } else {
      if (obj.rings) drawRings(obj, sp, "back");
      drawPlanet(obj, sp);
      if (obj.rings) drawRings(obj, sp, "front");
    }
    screenObjects.push({
      obj,
      x: sp.x,
      y: sp.y,
      r: obj.radius * sp.s,
      hitR: obj.rings ? obj.radius * obj.ringOuter * 0.62 * sp.s : obj.radius * sp.s,
      depth: sp.depth,
    });
  }

  // Non-overlapping clean labels (selected/hovered first, then nearest)
  if (showLabels) {
    const isActive = o => o.obj === selected || o.obj === hovered;
    const placed = [];
    const order = [...screenObjects].sort((a, b) => isActive(b) - isActive(a) || a.depth - b.depth);
    for (const o of order) {
      ctx.font = "500 10.5px 'Space Grotesk', sans-serif";
      const ly = o.y - o.r * (o.obj.rings ? 1.48 : 1) - 11;
      const w = ctx.measureText(o.obj.name).width + 12;
      const box = { x1: o.x - w / 2, x2: o.x + w / 2, y1: ly - 12, y2: ly + 4 };
      if (placed.some(b => box.x1 < b.x2 && box.x2 > b.x1 && box.y1 < b.y2 && box.y2 > b.y1)) continue;
      placed.push(box);
      drawLabel(o.obj.name, o.x, ly, isActive(o), o.obj.color);
    }
  }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);

// ================== Pointer & Wheel Interaction ==================
const pointers = new Map();
let pinchDist = 0;

function pick(x, y) {
  for (let i = screenObjects.length - 1; i >= 0; i--) {
    const o = screenObjects[i];
    if (Math.hypot(x - o.x, y - o.y) < Math.max(o.hitR, 8) + 9) return o.obj;
  }
  return null;
}

canvas.addEventListener("pointerdown", e => {
  pointers.set(e.pointerId, e);
  canvas.setPointerCapture(e.pointerId);
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinchDist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  }
  dragging = true;
  moved = false;
  lastX = e.clientX;
  lastY = e.clientY;
  hideHint();
});

canvas.addEventListener("pointermove", e => {
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, e);

  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    if (pinchDist) zoom(pinchDist / d);
    pinchDist = d;
    moved = true;
    return;
  }

  if (dragging) {
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
    cam.tYaw -= dx * 0.0052;
    cam.tPitch = clamp(cam.tPitch + dy * 0.0052, -1.45, 1.45);
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.classList.toggle("dragging", moved);
  } else {
    hovered = pick(e.clientX, e.clientY);
    canvas.classList.toggle("pointer", !!hovered);
  }
});

function endPointer(e) {
  pointers.delete(e.pointerId);
  if (pointers.size > 0) return;
  if (dragging && !moved) {
    const hit = pick(e.clientX, e.clientY);
    if (hit) select(hit);
  }
  dragging = false;
  pinchDist = 0;
  canvas.classList.remove("dragging");
}
canvas.addEventListener("pointerup", endPointer);
canvas.addEventListener("pointercancel", endPointer);

function zoom(factor) {
  userZoomed = true;
  cam.tDist = clamp(cam.tDist * factor, 65, 3200);
}

canvas.addEventListener("wheel", e => {
  e.preventDefault();
  zoom(1 + e.deltaY * 0.00095);
  hideHint();
}, { passive: false });

// ================== Minimal UI Wiring ==================
const info = document.getElementById("info");
const bar = document.getElementById("planetBar");
const tracking = document.getElementById("tracking");
const ALL = [SUN, ...PLANETS];

ALL.forEach(o => {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "chip";
  b.setAttribute("aria-pressed", "false");
  b.innerHTML = `<i style="--dot:${o.color}"></i><span>${o.name}</span>`;
  b.addEventListener("click", () => select(o));
  o.chip = b;
  bar.appendChild(b);
});

function focusDistFor(o) {
  const narrowScale = W <= 700 ? 1.25 : 1;
  if (o === SUN) return 440 * narrowScale;
  if (o.rings && !o.ringThin) return 260 * narrowScale;
  return (o.radius * 9.5 + 88) * narrowScale;
}

function select(o) {
  selected = o;
  userZoomed = false;
  cam.tDist = focusDistFor(o);
  ALL.forEach(p => {
    const active = p === o;
    p.chip.classList.toggle("active", active);
    p.chip.setAttribute("aria-pressed", String(active));
  });
  o.chip.scrollIntoView({ behavior: prefersReduced.matches ? "auto" : "smooth", inline: "center", block: "nearest" });

  info.style.setProperty("--body-accent", o.color);
  document.getElementById("infoDot").style.background = o.color;
  document.getElementById("infoType").textContent = o.type;
  document.getElementById("infoName").textContent = o.name;
  document.getElementById("infoDesc").textContent = o.desc;
  document.getElementById("infoFact").textContent = o.fact;
  document.getElementById("infoStats").innerHTML = Object.entries(o.stats)
    .map(([k, v]) => `<div class="stat"><dt>${k}</dt><dd>${v}</dd></div>`)
    .join("");
  tracking.textContent = o.name;
  info.classList.add("show");
  document.body.classList.add("info-open");
}

function deselect() {
  selected = null;
  userZoomed = false;
  cam.tDist = defaultDistForViewport();
  info.classList.remove("show");
  document.body.classList.remove("info-open");
  tracking.textContent = "3D Model";
  ALL.forEach(p => {
    p.chip.classList.remove("active");
    p.chip.setAttribute("aria-pressed", "false");
  });
}

function stepBody(dir) {
  const idx = selected ? ALL.indexOf(selected) : 0;
  select(ALL[(idx + dir + ALL.length) % ALL.length]);
}

document.getElementById("prevBody").addEventListener("click", () => stepBody(-1));
document.getElementById("nextBody").addEventListener("click", () => stepBody(1));
document.getElementById("closeInfo").addEventListener("click", deselect);

document.addEventListener("keydown", e => {
  if (e.target.matches("input")) return;
  if (e.key === "Escape") deselect();
  else if (e.key === "ArrowRight" && selected) stepBody(1);
  else if (e.key === "ArrowLeft" && selected) stepBody(-1);
  else if (e.key === " ") {
    e.preventDefault();
    togglePause();
  }
});

const speedInput = document.getElementById("speed");
const speedVal = document.getElementById("speedVal");
function updateSpeedFill() {
  const pct = ((+speedInput.value - +speedInput.min) / (+speedInput.max - +speedInput.min)) * 100;
  speedInput.style.setProperty("--fill", pct + "%");
}
updateSpeedFill();
speedInput.addEventListener("input", () => {
  timeScale = +speedInput.value;
  speedVal.textContent = timeScale.toFixed(1) + "×";
  updateSpeedFill();
});

const ICONS = {
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13M16 5.5v13" /></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.5 5.2l11.5 6.8-11.5 6.8z" /></svg>',
};
const pauseBtn = document.getElementById("pauseBtn");
function togglePause() {
  paused = !paused;
  pauseBtn.innerHTML = paused ? ICONS.play : ICONS.pause;
  pauseBtn.title = paused ? "Resume (Space)" : "Pause (Space)";
  pauseBtn.setAttribute("aria-label", paused ? "Resume simulation" : "Pause simulation");
  pauseBtn.classList.toggle("paused", paused);
}
pauseBtn.addEventListener("click", togglePause);

const orbitBtn = document.getElementById("orbitBtn");
orbitBtn.addEventListener("click", () => {
  showOrbits = !showOrbits;
  orbitBtn.classList.toggle("on", showOrbits);
  orbitBtn.setAttribute("aria-pressed", String(showOrbits));
});

const labelBtn = document.getElementById("labelBtn");
labelBtn.addEventListener("click", () => {
  showLabels = !showLabels;
  labelBtn.classList.toggle("on", showLabels);
  labelBtn.setAttribute("aria-pressed", String(showLabels));
});

document.getElementById("resetBtn").addEventListener("click", () => {
  deselect();
  cam.tYaw = DEFAULT.yaw;
  cam.tPitch = DEFAULT.pitch;
  cam.tDist = defaultDistForViewport();
});

const hint = document.getElementById("hint");
if (matchMedia("(pointer: coarse)").matches) {
  hint.textContent = "Drag to orbit · Pinch to zoom · Tap a planet";
}
function hideHint() {
  hint.classList.add("hide");
}
setTimeout(hideHint, 6000);
