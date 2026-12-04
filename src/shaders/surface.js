// The "shader pack": one physically based surface shader used by every solid object in
// the game. All surface types (tiles, concrete, metal, plastic, fabric...) come from a
// baked texture array, so the whole static world renders with a single program.
import * as THREE from '../../vendor/three.min.js';
import { DECK_Y } from '../core/config.js';
import { U } from '../core/uniforms.js';
import { COMMON, NOISE, WAVES, SHADOW, ENV, LIGHT, MEDIA, CAUSTICS, UNDERWATER_LIGHT, POOL, LAYERS } from './chunks.js';

const VERT = /* glsl */ `
attribute vec4 aColor;   // rgb: albedo tint, a: baked ambient occlusion
attribute vec4 aMat;     // x: roughness scale, y: metalness, z: texture layer, w: emissive
varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec4 vColor;
varying vec4 vMat;
varying vec3 vLocal;
${COMMON}
${WAVES}
uniform float uCamUnder;
uniform float uReflPass;
#ifdef WOBBLE
uniform sampler2D uWaterN;
#endif
#ifdef SPRINGBOARD
uniform float uBend;
uniform float uBoardLen;
#endif

void main() {
  vec3 pos = position;
  vec3 nrm = normal;
  vLocal = pos;
#ifdef SPRINGBOARD
  float bs = clamp(-pos.x / uBoardLen, 0.0, 1.0);
  pos.y -= uBend * bs * bs * (3.0 - bs) * 0.5;
#endif
#ifdef USE_INSTANCING
  mat4 mm = modelMatrix * instanceMatrix;
#else
  mat4 mm = modelMatrix;
#endif
  vec4 wp = mm * vec4(pos, 1.0);
  vec3 wn = normalize(mat3(mm) * nrm);
#ifdef PENNANT
  float sway = uv.y;
  float ph = uTime * 2.6 + wp.x * 1.7 + wp.z * 2.3;
  wp.x += sin(ph) * 0.05 * sway;
  wp.z += cos(ph * 0.8) * 0.07 * sway;
  wp.y += sin(ph * 1.3) * 0.012 * sway;
#endif
#ifdef LANE_ROPE
  wp.y += waveHeight(wp.xz) * 0.85;
#endif
  vWorldPos = wp.xyz;
  vNormal = wn;
  vColor = aColor;
  vMat = aMat;
#if defined(DYNAMIC) || defined(WOBBLE)
  // Below the surface, objects are seen through the refracting water: lift them to their
  // virtual image position and wobble them with the waves at the entry point.
  if (wp.y < 0.0 && uCamUnder < 0.5 && uReflPass < 0.5) {
    float depth = -wp.y;
    wp.y = -depth / 1.333;
    float t = cameraPosition.y / max(cameraPosition.y - wp.y, 1e-3);
    vec3 S = cameraPosition + (wp.xyz - cameraPosition) * t;
    vec2 g = waveGrad(S.xz);
#ifdef WOBBLE
    g += (texture(uWaterN, S.xz * 0.55 + uTime * 0.025).xy * 2.0 - 1.0) * 0.09;
#endif
    wp.xz += g * (depth * 0.6);
  }
#endif
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FRAG = /* glsl */ `
varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec4 vColor;
varying vec4 vMat;
varying vec3 vLocal;
${COMMON}
${WAVES}
${SHADOW}
${ENV}
${LIGHT}
${MEDIA}
${CAUSTICS}
${LAYERS}
uniform sampler2DArray uAlbedoArr;
uniform sampler2DArray uNormalArr;
uniform sampler2D uNoiseTex;
uniform sampler2D uWaterN;
uniform sampler2D uPuddleMap;
uniform vec4 uHallRect;
uniform sampler2D uReflTex;
uniform mat4 uReflMat;
uniform float uReflOn;
uniform float uReflPass;
uniform float uWet;
uniform vec4 uRopeRect;   // minX, maxX, 0, 0 (lane rope colour bands)
#ifdef POOL_INTERIOR
${UNDERWATER_LIGHT}
${POOL}
#endif
#define DECK_Y ${DECK_Y.toFixed(3)}
#define EMISSIVE_SCALE 9.0

void main() {
  if (uReflPass > 0.5 && vWorldPos.y < 0.0) discard;
  vec3 P = vWorldPos;
  vec3 Ng = normalize(vNormal);
  if (!gl_FrontFacing) Ng = -Ng;
  vec3 N = Ng;
  vec3 V = normalize(cameraPosition - P);

  float layer = floor(vMat.z * 255.0 + 0.5);
  float rough = vMat.x;
  float metal = vMat.y;
  vec3 albedo = vColor.rgb;
  float ao = vColor.a;
  vec3 emissive = vec3(0.0);

  vec3 an = abs(Ng);
  vec2 uv; vec3 T; vec3 B;
  if (an.y >= an.x && an.y >= an.z) { uv = P.xz; T = vec3(1.0, 0.0, 0.0); B = vec3(0.0, 0.0, 1.0); }
  else if (an.x >= an.z) { uv = P.zy; T = vec3(0.0, 0.0, 1.0); B = vec3(0.0, 1.0, 0.0); }
  else { uv = P.xy; T = vec3(1.0, 0.0, 0.0); B = vec3(0.0, 1.0, 0.0); }

#ifdef POOL_INTERIOR
  albedo *= poolAlbedo(P, Ng);
  rough = 0.45;
#else
  int li = int(layer);
  float sc = LAYER_SCALE[li];
  vec4 at = texture(uAlbedoArr, vec3(uv * (1.0 / sc), layer));
  vec4 nt = texture(uNormalArr, vec3(uv * (1.0 / sc), layer));
  albedo *= at.rgb * at.rgb;
  rough = clamp(rough * at.a, 0.03, 1.0);
  vec2 nxy = nt.xy * 2.0 - 1.0;
  N = normalize(N + T * nxy.x + B * nxy.y);
  ao *= nt.a;
  emissive = albedo * (vMat.w * EMISSIVE_SCALE);
#endif

#ifdef LANE_ROPE
  {
    float dEnd = min(P.x - uRopeRect.x, uRopeRect.y - P.x);
    float fidx = floor(P.x / 0.11 + 0.5);
    float fr = fract(P.x / 0.11 + 0.5);
    float band = floor(P.x / 0.55);
    vec3 red = vec3(0.62, 0.035, 0.03), blue = vec3(0.03, 0.13, 0.50), white = vec3(0.86, 0.87, 0.88), yel = vec3(0.9, 0.62, 0.04);
    vec3 c = mod(band, 2.0) < 1.0 ? blue : white;
    if (dEnd < 5.0) c = mod(band, 2.0) < 1.0 ? red : white;
    if (abs(dEnd - 15.0) < 0.28) c = red;
    if (uRopeRect.z > 0.5) c = mod(band, 2.0) < 1.0 ? yel : blue;
    c *= 0.86 + 0.14 * hash12(vec2(fidx, 3.0));
    float gap = smoothstep(0.0, 0.07, fr) * (1.0 - smoothstep(0.93, 1.0, fr));
    albedo = mix(vec3(0.05, 0.05, 0.055), c, gap);
    rough = mix(0.6, 0.32, gap);
    emissive = vec3(0.0);
  }
#endif

#ifdef SKIN
  rough = mix(rough, 0.2, uWet);
#endif

  Surf s;
  s.P = P; s.N = N; s.V = V;
  s.albedo = albedo; s.rough = rough; s.metal = metal; s.ao = ao; s.emissive = emissive;
  s.envOverride = vec3(0.0); s.envMix = 0.0; s.f0 = 0.04;

#ifndef POOL_INTERIOR
  // ---- wet deck and puddles ----
  bool isFloor = (layer > 0.5 && layer < 2.5) || abs(layer - 4.0) < 0.5;
  if (isFloor && Ng.y > 0.9 && abs(P.y - DECK_Y) < 0.03) {
    vec2 huv = (P.xz - uHallRect.xy) * uHallRect.zw;
    float pm = texture(uPuddleMap, huv).r;
    vec3 nz = texture(uNoiseTex, P.xz * 0.31).rgb;
    float nz2 = texture(uNoiseTex, P.xz * 1.9).g;
    float f = pm + (nz.r - 0.5) * 0.40 + (nz2 - 0.5) * 0.10;
    float puddle = smoothstep(0.50, 0.525, f);
    float dampA = smoothstep(0.30, 0.50, f);
    albedo *= mix(1.0, 0.72, dampA);
    rough = mix(rough, 0.17, dampA * 0.85);
    if (puddle > 0.0) {
      vec2 rn = (texture(uWaterN, P.xz * 1.1 + uTime * 0.021).xy + texture(uWaterN, P.xz * 2.7 - uTime * 0.033).xy - 1.0) * 0.011;
      vec3 Nw = normalize(vec3(rn.x, 1.0, rn.y));
      s.N = normalize(mix(s.N, Nw, puddle));
      s.albedo *= mix(1.0, 0.60, puddle);
      s.rough = mix(s.rough, 0.02, puddle);
      s.f0 = mix(0.04, 0.02, puddle);
      if (uReflOn > 0.5 && uReflPass < 0.5) {
        vec4 rc = uReflMat * vec4(P.x, 0.0, P.z, 1.0);
        vec2 ruv = rc.xy / rc.w + s.N.xz * 0.06;
        s.envOverride = texture(uReflTex, ruv).rgb;
        s.envMix = puddle;
      }
    }
  }
  // ---- contact occlusion where things meet the floor / walls ----
  float gy = P.y - DECK_Y;
  if (gy < 1.3 && !(Ng.y > 0.9 && isFloor)) {
    s.ao *= mix(0.58, 1.0, smoothstep(0.0, 0.5, gy));
  }
#ifdef STATIC_AO
  vec2 dw = min(P.xz - uHallRect.xy, (1.0 / uHallRect.zw) - P.xz);
  float dc = min(dw.x, dw.y);
  s.ao *= mix(0.68, 1.0, smoothstep(0.0, 1.8, dc));
#endif
#endif

#ifdef POOL_INTERIOR
  vec3 col = s.albedo * (1.0 / PI) * underwaterIrradiance(P, Ng);
#else
  vec3 col = shadeSurface(s);
  if (P.y < 0.0) {
    // dancing caustic light on anything that is under water
    col += s.albedo * uSunColor * (0.10 * causticAt(P));
  }
#endif
  col = applyMedia(col, P, cameraPosition);
  gl_FragColor = vec4(col, 1.0);
}
`;

export const DEPTH_VERT = /* glsl */ `
void main() {
#ifdef USE_INSTANCING
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
#else
  vec4 wp = modelMatrix * vec4(position, 1.0);
#endif
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;
export const DEPTH_FRAG = /* glsl */ `
void main() { gl_FragColor = vec4(1.0); }
`;

// Variant flags are set by the renderer when the quality preset changes.
export function surfaceDefines(opts, quality) {
  const d = { PCF_TAPS: quality.pcfTaps };
  if (quality.shadowDynamic > 0) d.DYN_SHADOW = 1;
  if (quality.pcfTaps >= 4) d.BOUNCE = 1;
  Object.keys(opts.defines || {}).forEach((k) => { d[k] = opts.defines[k]; });
  return d;
}

export function makeSurfaceMaterial(opts = {}, quality) {
  const mat = new THREE.ShaderMaterial({
    uniforms: Object.assign({}, U, opts.uniforms || {}),
    vertexShader: VERT,
    fragmentShader: FRAG,
    defines: surfaceDefines(opts, quality),
    side: opts.side !== undefined ? opts.side : THREE.FrontSide,
  });
  mat.userData.surfaceOpts = opts;
  mat.name = opts.name || 'surface';
  return mat;
}

// ---------------------------------------------------------------------------------------
// Glowing frosted windows: you never see outside, only light.
const WINDOW_VERT = /* glsl */ `
attribute vec4 aColor;
varying vec3 vWorldPos;
varying vec2 vUv;
varying vec4 vColor;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vUv = uv;
  vColor = aColor;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;
const WINDOW_FRAG = /* glsl */ `
varying vec3 vWorldPos;
varying vec2 vUv;
varying vec4 vColor;
${COMMON}
${WAVES}
uniform sampler2D uNoiseTex;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uCamUnder;
void main() {
  vec3 V = normalize(cameraPosition - vWorldPos);
  // soft frosted variation: mostly flat glow with a gentle vertical gradient
  float n = texture(uNoiseTex, vWorldPos.xz * 0.035 + vWorldPos.y * 0.045).r;
  float n2 = texture(uNoiseTex, vec2(vWorldPos.x + vWorldPos.z, vWorldPos.y) * 0.21).b;
  float h = vColor.a;                      // 0 at the sill, 1 at the head
  float g = mix(0.62, 1.12, h) * (0.90 + 0.20 * n) * (0.97 + 0.06 * n2);
  // forward scattering: brighter when looking towards the sun through the glass
  float fwd = pow(saturate(dot(-V, uSunDir) * 0.5 + 0.5), 6.0);
  vec3 col = vColor.rgb * g * (1.0 + 1.6 * fwd);
  // darker towards the frame edges (the glazing gasket)
  vec2 e = min(vUv, 1.0 - vUv);
  float edge = smoothstep(0.0, 0.012, min(e.x, e.y));
  col *= mix(0.55, 1.0, edge);
  gl_FragColor = vec4(col, 1.0);
}
`;

export function makeWindowMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: Object.assign({}, U),
    vertexShader: WINDOW_VERT,
    fragmentShader: WINDOW_FRAG,
    side: THREE.FrontSide,
  });
}

// ---------------------------------------------------------------------------------------
// Decals: printed signs, numbers, LED boards (atlas) and soft contact shadows.
const DECAL_VERT = /* glsl */ `
attribute vec4 aColor;   // rgb tint, a: emissive strength (>= 1) or shadow strength (< 0)
varying vec2 vUv;
varying vec4 vColor;
varying vec3 vWorldPos;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vUv = uv;
  vColor = aColor;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;
const DECAL_FRAG = /* glsl */ `
varying vec2 vUv;
varying vec4 vColor;
varying vec3 vWorldPos;
${COMMON}
${WAVES}
${SHADOW}
#ifndef CONTACT_SHADOW
uniform sampler2D uAtlas;
#endif
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbSky;
uniform vec3 uAmbGround;
uniform float uReflPass;
void main() {
  if (uReflPass > 0.5 && vWorldPos.y < 0.0) discard;
  if (vColor.a < 0.0) {
    // soft contact shadow: multiply the floor by a rounded falloff
    vec2 q = (vUv - 0.5) * 2.0;
    float d = length(q);
    float s = (1.0 - smoothstep(0.15, 1.0, d)) * (-vColor.a);
    gl_FragColor = vec4(vec3(1.0 - s), 1.0);
    return;
  }
#ifndef CONTACT_SHADOW
  // The atlas sampler is only declared for the decal variant: a sampler that is declared but
  // never given a texture keeps whatever unit it was last set to, and the draw is rejected.
  vec4 t = texture(uAtlas, vUv);
  float a = t.a * min(vColor.a, 1.0);
  if (a < 0.004) discard;
  vec3 col = t.rgb * t.rgb * vColor.rgb;
  if (vColor.a > 1.0) {
    col *= vColor.a;                         // emissive (LED boards, back-lit signs)
  } else {
    float NoL = max(dot(vec3(0.0, 1.0, 0.0), uSunDir), 0.0);
    col *= uAmbSky * 0.9 + uSunColor * (NoL * sunShadow1(vWorldPos)) * (1.0 / PI);
  }
  gl_FragColor = vec4(col, a);
#endif
}
`;

export function makeDecalMaterial(atlas) {
  return new THREE.ShaderMaterial({
    uniforms: Object.assign({}, U, { uAtlas: { value: atlas } }),
    vertexShader: DECAL_VERT,
    fragmentShader: DECAL_FRAG,
    defines: { PCF_TAPS: 1 },
    transparent: true,
    depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
  });
}

export function makeContactShadowMaterial() {
  const mat = new THREE.ShaderMaterial({
    uniforms: Object.assign({}, U),
    vertexShader: DECAL_VERT,
    fragmentShader: DECAL_FRAG,
    defines: { PCF_TAPS: 1, CONTACT_SHADOW: 1 },
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.ZeroFactor,
    blendDst: THREE.SrcColorFactor,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
  });
  return mat;
}

export function makeDepthMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: DEPTH_VERT,
    fragmentShader: DEPTH_FRAG,
    side: THREE.DoubleSide,
    colorWrite: false,
    polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 3.0,
  });
}
