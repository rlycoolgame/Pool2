// Water: a ray-traced surface. The refracted view ray is intersected analytically with the
// pool shell (walls + sloped floor), the hit point is shaded with the same tile/marking
// textures, caustics and shadow maps as the real geometry, and the result is attenuated by
// Beer-Lambert absorption. Reflections come from a planar mirror pass (or the hall's cube
// map on the lowest preset). Interactive ripples and foam come from a wave-equation
// simulation that runs on the GPU.
import * as THREE from '../../vendor/three.min.js';
import { U } from '../core/uniforms.js';
import { COMMON, WAVES, SHADOW, ENV, LIGHT, MEDIA, CAUSTICS, UNDERWATER_LIGHT, POOL } from './chunks.js';

const VERT = /* glsl */ `
varying vec3 vWorldPos;
${COMMON}
${WAVES}
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  wp.y += waveHeight(wp.xz);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FRAG = /* glsl */ `
varying vec3 vWorldPos;
${COMMON}
${WAVES}
${SHADOW}
${ENV}
${LIGHT}
${MEDIA}
${CAUSTICS}
${UNDERWATER_LIGHT}
uniform sampler2DArray uAlbedoArr;
uniform sampler2DArray uNormalArr;
uniform sampler2D uNoiseTex;
uniform sampler2D uWaterN;
uniform vec3 uPoolMin;      // x: minX, y: minZ, z: floor y at minX
uniform vec3 uPoolMax;      // x: maxX, y: maxZ, z: floor y at maxX
uniform sampler2D uRippleTex;
uniform vec2 uRippleSize;
uniform float uRippleSlope;
uniform sampler2D uReflTex;
uniform mat4 uReflMat;
uniform float uReflOn;
uniform float uReflPass;
uniform vec4 uPlayerPos;
uniform vec4 uPlayerFx;

${POOL}

// Shade the pool shell at the point where a ray travelling through the water hits it.
vec3 shadeHit(vec3 H, vec3 n) {
  return poolAlbedo(H, n) * (1.0 / PI) * underwaterIrradiance(H, n);
}

// Albedo-only variant used for the dispersion taps (lighting is shared with the green ray).
vec3 shadeHitLight(vec3 H, vec3 n, vec3 light) {
  return poolAlbedo(H, n) * (1.0 / PI) * light;
}

vec3 poolHit(vec3 P, vec3 T, out vec3 H, out vec3 n, out float dist) {
  float b = (uPoolMax.z - uPoolMin.z) / (uPoolMax.x - uPoolMin.x);
  float a = uPoolMin.z - b * uPoolMin.x;
  float tf = (a + b * P.x - P.y) / min(T.y - b * T.x, -1e-4);
  float tx = T.x > 0.0 ? (uPoolMax.x - P.x) / max(T.x, 1e-5) : (uPoolMin.x - P.x) / min(T.x, -1e-5);
  float tz = T.z > 0.0 ? (uPoolMax.y - P.z) / max(T.z, 1e-5) : (uPoolMin.y - P.z) / min(T.z, -1e-5);
  float t = max(min(tf, min(tx, tz)), 0.0);
  H = P + T * t;
  n = (t == tf) ? normalize(vec3(b, 1.0, 0.0)) : ((t == tx) ? vec3(-sign(T.x), 0.0, 0.0) : vec3(0.0, 0.0, -sign(T.z)));
  dist = t;
  return vec3(0.0);
}

vec3 waterBody(vec3 P, vec3 T, out float dist) {
  vec3 H, n;
  poolHit(P, T, H, n, dist);
  vec3 light = underwaterIrradiance(H, n);
  vec3 col = shadeHitLight(H, n, light);
#ifdef DISPERSION
  // chromatic dispersion: red and blue bend by slightly different amounts
  vec3 Vd = normalize(cameraPosition - P);
  vec3 Tr = refract(-Vd, vec3(0.0, 1.0, 0.0), 1.0 / 1.329);
  vec3 Tb = refract(-Vd, vec3(0.0, 1.0, 0.0), 1.0 / 1.339);
  vec3 Hr, Hb, nr, nb; float dr, db;
  poolHit(P, Tr, Hr, nr, dr);
  poolHit(P, Tb, Hb, nb, db);
  col.r = mix(col.r, shadeHitLight(Hr, nr, light).r, 0.85);
  col.b = mix(col.b, shadeHitLight(Hb, nb, light).b, 0.85);
#endif
  vec3 trans = exp(-uAbsorb * dist);
  vec3 scat = uScatterCol * (1.0 - trans) * (0.78 + 0.55 * causticPattern(P.xz + T.xz * dist * 0.55));
  return col * trans + scat;
}

void main() {
  vec3 P = vWorldPos;
  vec2 xz = P.xz;
  vec2 grad = waveGrad(xz);
#if WAVE_DETAIL >= 1
  grad += (texture(uWaterN, xz * 0.23 + uTime * vec2(0.010, 0.006)).xy * 2.0 - 1.0) * 0.030;
#endif
#if WAVE_DETAIL >= 2
  grad += (texture(uWaterN, xz * 0.61 + uTime * vec2(-0.017, 0.012)).xy * 2.0 - 1.0) * 0.028;
#endif
#if WAVE_DETAIL >= 3
  grad += (texture(uWaterN, xz * 1.73 + uTime * vec2(0.026, -0.021)).xy * 2.0 - 1.0) * 0.022;
#endif
  float foam = 0.0;
#ifdef RIPPLES
  {
    vec2 ruv = (xz - uPoolMin.xy) / (uPoolMax.xy - uPoolMin.xy);
    vec2 tx = 1.0 / uRippleSize;
    vec4 rc = texture(uRippleTex, ruv);
    float hl = texture(uRippleTex, ruv - vec2(tx.x, 0.0)).r;
    float hr = texture(uRippleTex, ruv + vec2(tx.x, 0.0)).r;
    float hd = texture(uRippleTex, ruv - vec2(0.0, tx.y)).r;
    float hu = texture(uRippleTex, ruv + vec2(0.0, tx.y)).r;
    grad += vec2(hr - hl, hu - hd) * uRippleSlope;
    foam = rc.b;
  }
#endif
  // contact with the swimmer: a ring of foam and radiating ripples
  vec2 dp = xz - uPlayerPos.xz;
  float dpl = length(dp);
  float inPool = step(uPoolMin.x - 0.3, uPlayerPos.x) * step(uPlayerPos.x, uPoolMax.x + 0.3) * step(uPoolMin.y - 0.3, uPlayerPos.z) * step(uPlayerPos.z, uPoolMax.y + 0.3);
  float pf = uPlayerFx.x * inPool;
  float near = 1.0 - smoothstep(uPlayerPos.w + 0.1, uPlayerPos.w + 1.8, dpl);
  grad += (dp / max(dpl, 1e-3)) * (sin(dpl * 11.0 - uTime * 6.5) * 0.07 * near * pf);
  foam += pf * (1.0 - smoothstep(uPlayerPos.w + 0.04, uPlayerPos.w + 0.30, dpl));

  vec3 N = normalize(vec3(-grad.x, 1.0, -grad.y));
  vec3 V = normalize(cameraPosition - P);
  vec3 col;

  if (uCamUnder < 0.5) {
    // ---------------- seen from above ----------------
    float NoV = max(dot(N, V), 0.0);
    vec3 R = reflect(-V, N);
    R.y = abs(R.y) + 0.015;
    vec3 refl;
    if (uReflOn > 0.5) {
      vec4 rc4 = uReflMat * vec4(P.x, 0.0, P.z, 1.0);
      vec2 ruv2 = rc4.xy / rc4.w + N.xz * vec2(0.16, 0.42);
      refl = texture(uReflTex, ruv2).rgb;
    } else {
      refl = envSpecular(P, normalize(R), 0.03);
    }
    vec3 T = refract(-V, N, 1.0 / 1.333);
    float dist;
    vec3 refr = waterBody(P, T, dist);
    float F = 0.02 + 0.98 * pow(saturate(1.0 - NoV), 5.0);
    // sun glitter on the ripples
    vec3 Hh = normalize(V + uSunDir);
    float NoH = max(dot(N, Hh), 0.0);
    float sh = sunShadow1(P);
    float glint = min(D_GGX(NoH, 0.0035) * 0.25, 26.0) * sh;
    col = mix(refr, refl, F) + uSunColor * glint;
    // foam
    if (foam > 0.003) {
      float fn = texture(uNoiseTex, xz * 1.1 + uTime * 0.012).g * 0.6 + texture(uNoiseTex, xz * 3.7 - uTime * 0.02).b * 0.4;
      float fm = smoothstep(0.22, 0.8, foam * (0.5 + fn));
      vec3 foamCol = vec3(0.93) * (ambientIrradiance(vec3(0.0, 1.0, 0.0)) * 0.34 + uSunColor * (max(uSunDir.y, 0.0) * sh) * (1.0 / PI));
      col = mix(col, foamCol, fm * 0.92);
    }
    col = applyMedia(col, vec3(P.x, max(P.y, 0.0), P.z), cameraPosition);
  } else {
    // ---------------- seen from below: Snell's window + total internal reflection ----------------
    vec3 Nd = -N;
    vec3 Rr = reflect(-V, Nd);
    Rr.y = -abs(Rr.y) - 0.015;
    float distR;
    vec3 reflCol = waterBody(P, normalize(Rr), distR);
    vec3 T = refract(-V, Nd, 1.333);
    if (dot(T, T) < 0.5) {
      col = reflCol;
    } else {
      float coso = max(dot(T, N), 0.0);
      float Fr = 0.02 + 0.98 * pow(saturate(1.0 - coso), 5.0);
      vec3 above = envSpecular(P, T, 0.05);
      above += uSunColor * (2.2 * pow(max(dot(T, uSunDir), 0.0), 500.0) * sunShadow1(P));
      col = mix(above, reflCol, Fr);
    }
    col = applyMedia(col, P, cameraPosition);
  }
  gl_FragColor = vec4(col, 1.0);
}
`;

export function makeWaterMaterial(poolUniforms, quality, id) {
  const defines = { PCF_TAPS: quality.pcfTaps, WAVE_DETAIL: quality.waveDetail };
  if (quality.shadowDynamic > 0) defines.DYN_SHADOW = 1;
  if (quality.ripples > 0) defines.RIPPLES = 1;
  if (quality.dispersion) defines.DISPERSION = 1;
  const mat = new THREE.ShaderMaterial({
    uniforms: Object.assign({}, U, poolUniforms),
    vertexShader: VERT,
    fragmentShader: FRAG,
    defines,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  mat.name = 'water-' + (id || 'pool');
  return mat;
}

// ---------------------------------------------------------------------------------------
// Animated caustics, rendered once per frame into a small tiling texture.
export const CAUSTIC_FRAG = /* glsl */ `
varying vec2 vUv;
uniform float uTime;
#define TAU 6.28318530718
#define MAX_ITER 5
void main() {
  vec2 p = mod(vUv * TAU, TAU) - 250.0;
  vec2 i = p;
  float c = 1.0;
  float inten = 0.005;
  for (int n = 0; n < MAX_ITER; n++) {
    float t = uTime * (1.0 - (3.5 / float(n + 1)));
    i = p + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + t) / inten), p.y / (cos(i.y + t) / inten)));
  }
  c /= float(MAX_ITER);
  c = 1.17 - pow(max(c, 0.0), 1.4);
  float v = pow(abs(c), 8.0);
  gl_FragColor = vec4(v, v, v, 1.0);
}
`;

// Interactive ripple + foam simulation (2D wave equation on the GPU).
export const RIPPLE_FRAG = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uPrev;
uniform vec2 uTexel;
uniform vec4 uDrops[8];     // xy: uv centre, z: radius (uv, x axis), w: strength (m)
uniform vec2 uDropInfo[8];  // x: foam amount, y: aspect (sizeX / sizeZ)
uniform float uDamp;
uniform float uFoamDecay;
void main() {
  vec2 e = uTexel;
  vec4 c = texture(uPrev, vUv);
  float h = c.r, v = c.g;
  float lap = 0.20 * (texture(uPrev, vUv + vec2(e.x, 0.0)).r + texture(uPrev, vUv - vec2(e.x, 0.0)).r
                    + texture(uPrev, vUv + vec2(0.0, e.y)).r + texture(uPrev, vUv - vec2(0.0, e.y)).r)
            + 0.05 * (texture(uPrev, vUv + e).r + texture(uPrev, vUv - e).r
                    + texture(uPrev, vUv + vec2(e.x, -e.y)).r + texture(uPrev, vUv + vec2(-e.x, e.y)).r)
            - h;
  v += lap * 1.6;
  v *= uDamp;
  h += v;
  h *= 0.9985;
  float foam = c.b;
  float fAvg = 0.25 * (texture(uPrev, vUv + vec2(e.x, 0.0)).b + texture(uPrev, vUv - vec2(e.x, 0.0)).b
                     + texture(uPrev, vUv + vec2(0.0, e.y)).b + texture(uPrev, vUv - vec2(0.0, e.y)).b);
  foam = mix(foam, fAvg, 0.12) * uFoamDecay;
  for (int i = 0; i < 8; i++) {
    vec2 d = (vUv - uDrops[i].xy) * vec2(uDropInfo[i].y, 1.0);
    float r = uDrops[i].z;
    float g = exp(-dot(d, d) / max(r * r, 1e-8));
    h -= g * uDrops[i].w;
    foam += g * uDropInfo[i].x;
  }
  gl_FragColor = vec4(clamp(h, -0.4, 0.4), clamp(v, -0.4, 0.4), clamp(foam, 0.0, 1.5), 1.0);
}
`;
