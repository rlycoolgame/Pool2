// Procedural texture baker. Nothing is loaded from disk: every surface texture in the
// game is rendered on the GPU at start-up into two texture arrays (albedo+roughness,
// normal+height+cavity) plus a few helper noise textures.
import { COMMON, NOISE } from './chunks.js';

export const BAKE_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

export const BAKE_FRAG = /* glsl */ `
varying vec2 vUv;
${COMMON}
${NOISE}
uniform int uLayer;
uniform int uOut;        // 0: albedo + roughness, 1: normal + height + cavity
uniform float uTexel;
uniform float uBump;     // physical height range / world size of the texture

// ---- helpers ----
// Distance (in tile units) to the nearest tile edge. f is the tile-space coordinate, so the
// fractional part has to be taken first: 1.0 - f goes negative for every tile but the first.
float tileEdge(vec2 f, out vec2 id) { id = floor(f); vec2 g = fract(f); vec2 e = min(g, 1.0 - g); return min(e.x, e.y); }

// ---- surface library: albedo (linear), height 0..1, roughness multiplier, cavity ----
void surf(vec2 uv, out vec3 alb, out float h, out float rough, out float cav) {
  alb = vec3(1.0); h = 0.5; rough = 1.0; cav = 1.0;
  vec2 id;
  if (uLayer == 0) {            // plain: plastics, painted metal
    float n = fbm(uv * 24.0, 24.0, 3);
    alb = vec3(0.975 + 0.025 * n);
    h = 0.5 + 0.5 * n;
    rough = 0.9 + 0.1 * fbm(uv * 6.0 + 3.1, 6.0, 3);
  } else if (uLayer == 1) {     // deck tile: 30 cm anti-slip ceramic
    float e = tileEdge(uv * 2.0, id);
    float r = h21(id + 7.0);
    float grout = smoothstep(0.012, 0.03, e);
    float sp = fbm(uv * 64.0, 64.0, 3);
    vec3 tileC = mix(vec3(0.80, 0.775, 0.72), vec3(0.86, 0.84, 0.79), r) * (0.96 + 0.06 * sp);
    alb = mix(vec3(0.40, 0.39, 0.37), tileC, grout);
    h = grout * (0.92 + 0.08 * sp);
    rough = mix(1.0, 0.52 + 0.10 * sp, grout);
    cav = mix(0.72, 1.0, smoothstep(0.0, 0.05, e));
  } else if (uLayer == 2) {     // mosaic: 5 cm tiles, white / blue accent
    float e = tileEdge(uv * 8.0, id);
    float r = h21(id + 3.0);
    float grout = smoothstep(0.035, 0.11, e);
    vec3 c = vec3(0.86, 0.87, 0.88);
    if (r > 0.72) c = vec3(0.30, 0.56, 0.86);
    if (r > 0.92) c = vec3(0.04, 0.17, 0.52);
    c *= 0.94 + 0.08 * h21(id + 11.0);
    alb = mix(vec3(0.62, 0.63, 0.64), c, grout);
    h = grout;
    rough = mix(1.0, 0.42, grout);
    cav = mix(0.75, 1.0, smoothstep(0.0, 0.14, e));
  } else if (uLayer == 3) {     // pool mosaic: 5 cm tiles in aqua tones
    float e = tileEdge(uv * 16.0, id);
    float r = h21(id + 1.0);
    float grout = smoothstep(0.04, 0.13, e);
    vec3 c = vec3(0.90, 0.93, 0.94);
    if (r > 0.45) c = vec3(0.66, 0.87, 0.93);
    if (r > 0.80) c = vec3(0.36, 0.72, 0.87);
    c *= 0.95 + 0.07 * h21(id + 5.0);
    alb = mix(vec3(0.84, 0.87, 0.88), c, grout);
    h = grout;
    rough = mix(1.0, 0.4, grout);
    cav = mix(0.78, 1.0, smoothstep(0.0, 0.16, e));
  } else if (uLayer == 4) {     // white glazed tile: 10 cm
    float e = tileEdge(uv * 4.0, id);
    float grout = smoothstep(0.018, 0.05, e);
    float r = h21(id + 2.0);
    alb = mix(vec3(0.55, 0.56, 0.57), vec3(0.88, 0.89, 0.90) * (0.96 + 0.05 * r), grout);
    h = grout;
    rough = mix(1.0, 0.38, grout);
    cav = mix(0.75, 1.0, smoothstep(0.0, 0.07, e));
  } else if (uLayer == 5) {     // cast concrete
    float n = fbm(uv * 6.0, 6.0, 5);
    float n2 = fbm(uv * 24.0 + 5.0, 24.0, 4);
    vec2 w = worley(uv * 48.0, 48.0);
    float pore = (1.0 - smoothstep(0.02, 0.10, w.x)) * step(0.62, h21(floor(uv * 48.0)));
    float line = 1.0 - smoothstep(0.0, 0.004, abs(fract(uv.y * 4.0) - 0.5) - 0.494);
    alb = vec3(0.66, 0.655, 0.64) * (0.86 + 0.22 * n) * (0.96 + 0.08 * n2) * (1.0 - 0.35 * pore) * (1.0 - 0.10 * line);
    h = 0.5 + 0.3 * n + 0.15 * n2 - 0.5 * pore - 0.2 * line;
    rough = 0.88 + 0.12 * n2;
    cav = 1.0 - 0.4 * pore;
  } else if (uLayer == 6) {     // brushed stainless steel
    float s = gnoise(vec2(uv.x * 6.0, uv.y * 220.0), vec2(6.0, 220.0));
    float s2 = gnoise(vec2(uv.x * 14.0, uv.y * 420.0), vec2(14.0, 420.0));
    float n = fbm(uv * 5.0, 5.0, 3);
    alb = vec3(0.94 + 0.06 * s);
    h = 0.5 + 0.25 * s + 0.2 * s2;
    rough = 0.72 + 0.2 * s + 0.08 * n;
  } else if (uLayer == 7) {     // moulded plastic (orange peel)
    float n = fbm(uv * 40.0, 40.0, 3);
    float n2 = fbm(uv * 8.0 + 1.7, 8.0, 3);
    alb = vec3(0.98 + 0.02 * n2);
    h = 0.5 + 0.5 * n;
    rough = 0.86 + 0.14 * n2;
  } else if (uLayer == 8) {     // woven fabric
    vec2 p = uv * 22.0;
    float warp = 0.5 + 0.5 * sin(p.x * 6.2831853);
    float weft = 0.5 + 0.5 * sin(p.y * 6.2831853);
    float over = step(0.5, fract((floor(p.x) + floor(p.y)) * 0.5));
    float thread = mix(warp * (0.6 + 0.4 * weft), weft * (0.6 + 0.4 * warp), over);
    float n = fbm(uv * 30.0, 30.0, 2);
    alb = vec3(0.80 + 0.20 * thread) * (0.96 + 0.06 * n);
    h = thread;
    rough = 1.0;
    cav = 0.78 + 0.22 * thread;
  } else if (uLayer == 9) {     // timber boards
    float pl = uv.y * 4.0;
    float pid = floor(pl);
    float pf = fract(pl);
    float gap = smoothstep(0.0, 0.03, min(pf, 1.0 - pf));
    float off = h21(vec2(pid, 3.0));
    float g1 = gnoise(vec2((uv.x + off) * 4.0, uv.y * 60.0 + pid * 9.0), vec2(4.0, 60.0));
    float g2 = gnoise(vec2((uv.x + off) * 10.0, uv.y * 150.0), vec2(10.0, 150.0));
    float ring = 0.5 + 0.5 * sin((uv.x * 3.0 + off * 5.0 + g1 * 0.35) * 6.2831853 * 2.0);
    vec3 wood = mix(vec3(0.52, 0.33, 0.17), vec3(0.72, 0.50, 0.28), ring * 0.6 + 0.25 * g2);
    wood *= 0.85 + 0.3 * h21(vec2(pid, 9.0));
    alb = mix(vec3(0.10, 0.07, 0.05), wood, gap);
    h = gap * (0.7 + 0.3 * (0.5 + 0.5 * g2));
    rough = mix(1.0, 0.72 + 0.2 * g2, gap);
    cav = mix(0.6, 1.0, gap);
  } else if (uLayer == 10) {    // slotted plastic grating
    float fx = fract(uv.x * 4.0);
    float bar = smoothstep(0.18, 0.26, fx) * (1.0 - smoothstep(0.74, 0.82, fx));
    float cy = abs(fract(uv.y * 2.0) - 0.5);
    float crossB = 1.0 - smoothstep(0.03, 0.05, cy);
    float solid = max(bar, crossB);
    float n = fbm(uv * 30.0, 30.0, 2);
    alb = mix(vec3(0.045, 0.05, 0.055), vec3(0.93 + 0.07 * n), solid);
    h = solid;
    rough = mix(1.0, 0.55, solid);
    cav = mix(0.35, 1.0, solid);
  } else if (uLayer == 11) {    // dimpled rubber mat
    vec2 p = uv * 8.0;
    vec2 f = fract(p) - 0.5;
    float d = length(f);
    float bump = 1.0 - smoothstep(0.20, 0.36, d);
    float n = fbm(uv * 40.0, 40.0, 2);
    alb = vec3(0.92 + 0.08 * bump);
    h = bump * 0.9 + 0.1 * n;
    rough = 0.95;
    cav = 0.8 + 0.2 * bump;
  } else if (uLayer == 12) {    // perforated acoustic ceiling panel
    float e = tileEdge(uv * 2.0, id);
    float panel = smoothstep(0.006, 0.02, e);
    vec2 p = fract(uv * 32.0) - 0.5;
    float hole = 1.0 - smoothstep(0.18, 0.26, length(p));
    float n = fbm(uv * 20.0, 20.0, 3);
    alb = mix(vec3(0.45, 0.46, 0.47), vec3(0.90, 0.91, 0.92) * (0.97 + 0.04 * n), panel) * (1.0 - 0.75 * hole);
    h = panel * (1.0 - 0.6 * hole);
    rough = 0.95;
    cav = (1.0 - 0.5 * hole) * mix(0.7, 1.0, panel);
  } else if (uLayer == 13) {    // painted plaster / blockwork
    float n = fbm(uv * 10.0, 10.0, 4);
    float n2 = fbm(uv * 70.0, 70.0, 2);
    float e = tileEdge(uv * vec2(4.0, 8.0), id);
    float joint = 1.0 - smoothstep(0.0, 0.02, e);
    alb = vec3(0.95 + 0.05 * n) * (1.0 - 0.07 * joint);
    h = 0.5 + 0.3 * n2 + 0.2 * n - 0.3 * joint;
    rough = 0.9 + 0.1 * n;
    cav = 1.0 - 0.2 * joint;
  } else if (uLayer == 14) {    // foliage
    float n = fbm(uv * 12.0, 12.0, 3);
    float vein = 1.0 - smoothstep(0.0, 0.03, abs(fract(uv.x * 6.0 + n * 0.2) - 0.5));
    alb = vec3(0.90 + 0.10 * n) * (1.0 - 0.15 * vein);
    h = 0.5 + 0.3 * n - 0.3 * vein;
    rough = 0.8 + 0.2 * n;
  } else {                      // skin
    float n = fbm(uv * 30.0, 30.0, 3);
    alb = vec3(0.97 + 0.03 * n);
    h = 0.5 + 0.3 * n;
    rough = 0.92 + 0.08 * n;
  }
}

void main() {
  vec2 uv = vUv;
  vec3 alb; float h, rough, cav;
  surf(uv, alb, h, rough, cav);
  if (uOut == 0) {
    gl_FragColor = vec4(sqrt(clamp(alb, 0.0, 1.0)), clamp(rough, 0.0, 1.0));
  } else {
    float e = uTexel;
    vec3 a2; float hx0, hx1, hy0, hy1, r2, c2;
    surf(uv - vec2(e, 0.0), a2, hx0, r2, c2);
    surf(uv + vec2(e, 0.0), a2, hx1, r2, c2);
    surf(uv - vec2(0.0, e), a2, hy0, r2, c2);
    surf(uv + vec2(0.0, e), a2, hy1, r2, c2);
    vec2 d = vec2(hx0 - hx1, hy0 - hy1) / (2.0 * e) * uBump;
    d = clamp(d, -1.0, 1.0);
    gl_FragColor = vec4(d * 0.5 + 0.5, h, cav);
  }
}
`;

// (layer index, physical height range in metres)
export const LAYER_BUMP = [0.0005, 0.003, 0.002, 0.002, 0.002, 0.0016, 0.0002, 0.0004, 0.0009, 0.002, 0.004, 0.0016, 0.003, 0.0008, 0.001, 0.0004];
export const LAYER_WORLD = [0.5, 0.6, 0.4, 0.8, 0.4, 2.4, 0.5, 0.35, 0.22, 1.0, 0.3, 0.16, 1.2, 2.0, 0.5, 0.5];
export const LAYER_COUNT = 16;

export const NOISE_FRAG = /* glsl */ `
varying vec2 vUv;
${COMMON}
${NOISE}
void main() {
  vec2 uv = vUv;
  float r = 0.5 + 0.5 * fbm(uv * 4.0, 4.0, 5);
  vec2 w = worley(uv * 9.0, 9.0);
  float g = 1.0 - clamp(w.x * 1.25, 0.0, 1.0);
  float b = vnoise(uv * 40.0, 40.0) * 0.6 + vnoise(uv * 80.0, 80.0) * 0.4;
  float a = 0.5 + 0.5 * fbm(uv * 8.0 + 9.3, 8.0, 4);
  gl_FragColor = vec4(r, g, b, a);
}
`;

// Tiling ripple normal map for the water surface (RG = slope).
export const WATER_NORMAL_FRAG = /* glsl */ `
varying vec2 vUv;
${COMMON}
${NOISE}
float hgt(vec2 uv) {
  vec2 w = uv + 0.035 * vec2(gnoise(uv * 3.0 + 1.3, 3.0), gnoise(uv * 3.0 + 7.7, 3.0));
  float h = 0.55 * gnoise(w * 4.0, 4.0);
  h += 0.28 * gnoise(w * 8.0 + 2.0, 8.0);
  h += 0.14 * gnoise(w * 16.0 + 5.0, 16.0);
  return h;
}
void main() {
  float e = 1.0 / 256.0;
  float hl = hgt(vUv - vec2(e, 0.0)), hr = hgt(vUv + vec2(e, 0.0));
  float hd = hgt(vUv - vec2(0.0, e)), hu = hgt(vUv + vec2(0.0, e));
  vec2 d = vec2(hl - hr, hd - hu) / (2.0 * e) * 0.035;
  gl_FragColor = vec4(clamp(d * 0.5 + 0.5, 0.0, 1.0), hgt(vUv) * 0.5 + 0.5, 1.0);
}
`;
