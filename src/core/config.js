// Global scene constants shared by the renderer, the world builder and the game.
// Units are metres, +Y is up, +X is east, +Z is south.

export const WATER_Y = 0.0;
export const DECK_Y = 0.06; // freeboard: the deck sits 6 cm above the water line

export const HALL = {
  minX: -76, maxX: 70,
  minZ: -26, maxZ: 22,
  wallH: 14.0,     // height of the side walls
  ridgeH: 17.6,    // height of the arched roof at its ridge
  ridgeZ: -2,      // the ridge runs east-west above the main pool
};

// depth0 is the depth at minX, depth1 at maxX (linear slope).
export const POOLS = [
  { id: 'main', name: 'Competition Pool', minX: -25, maxX: 25, minZ: -12.5, maxZ: 12.5, depth0: 2.2, depth1: 3.0, lanes: 10, wallH: 3.2 },
  { id: 'dive', name: 'Diving Well', minX: -62, maxX: -37, minZ: -12.5, maxZ: 12.5, depth0: 5.0, depth1: 5.0, lanes: 0, wallH: 5.0 },
  { id: 'warm', name: 'Warm-up Pool', minX: 36, maxX: 61, minZ: -7.5, maxZ: 7.5, depth0: 1.1, depth1: 1.5, lanes: 5, wallH: 1.6 },
];

// Direction TOWARDS the sun. The sun shines in through the tall south windows.
export const SUN_DIR = (() => {
  const v = [-0.2, 0.52, 0.83];
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
})();

// Calm indoor pool: four gentle swells. `speed` is the phase speed in m/s.
export const WAVES = [
  { dir: [0.80, 0.60], len: 9.0, amp: 0.011, speed: 0.50, phase: 0.0 },
  { dir: [-0.55, 0.83], len: 5.3, amp: 0.007, speed: 0.60, phase: 1.7 },
  { dir: [0.25, -0.97], len: 3.1, amp: 0.0045, speed: 0.70, phase: 4.1 },
  { dir: [-0.93, -0.36], len: 1.9, amp: 0.0028, speed: 0.80, phase: 2.6 },
].map((w) => {
  const k = (Math.PI * 2) / w.len;
  const dl = Math.hypot(w.dir[0], w.dir[1]);
  return { dx: w.dir[0] / dl, dz: w.dir[1] / dl, k, amp: w.amp, omega: k * w.speed, phase: w.phase };
});

// Must match the GLSL waveHeight() in shaders/chunks.js.
export function waveHeight(x, z, t) {
  let h = 0;
  for (let i = 0; i < WAVES.length; i++) {
    const w = WAVES[i];
    h += w.amp * Math.sin(w.k * (w.dx * x + w.dz * z) - w.omega * t + w.phase);
  }
  return h;
}

export function poolDepthAt(pool, x) {
  const t = Math.min(1, Math.max(0, (x - pool.minX) / (pool.maxX - pool.minX)));
  return pool.depth0 + (pool.depth1 - pool.depth0) * t;
}

export function poolAt(x, z, margin = 0) {
  for (let i = 0; i < POOLS.length; i++) {
    const p = POOLS[i];
    if (x > p.minX - margin && x < p.maxX + margin && z > p.minZ - margin && z < p.maxZ + margin) return p;
  }
  return null;
}

export function srgb(hex) {
  // sRGB hex -> linear RGB array
  const c = [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
  return c.map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
}

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const damp = (cur, target, lambda, dt) => lerp(cur, target, 1 - Math.exp(-lambda * dt));
export function angleDelta(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
