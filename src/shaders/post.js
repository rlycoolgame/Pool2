// Post-processing shaders: SSAO, volumetric sun shafts, bloom, tone mapping, FXAA.
import { COMMON, WAVES, CAUSTICS } from './chunks.js';

export const FS_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

// ------------------------------------------------------------------ bloom
export const BLOOM_PREFILTER_FRAG = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform vec2 uThreshold;   // threshold, knee
${COMMON}
// A NaN or negative texel in the HDR scene would otherwise be smeared over the whole
// frame by the bloom chain, so every tap is sanitised here.
vec3 tap(vec2 uv) {
  vec3 v = texture(tSrc, uv).rgb;
  return (v == v) ? clamp(v, 0.0, 48.0) : vec3(0.0);
}
void main() {
  vec3 a = tap(vUv + uTexel * vec2(-1.0, -1.0));
  vec3 b = tap(vUv + uTexel * vec2(1.0, -1.0));
  vec3 c = tap(vUv + uTexel * vec2(-1.0, 1.0));
  vec3 d = tap(vUv + uTexel * vec2(1.0, 1.0));
  float wa = 1.0 / (1.0 + luma(a)), wb = 1.0 / (1.0 + luma(b)), wc = 1.0 / (1.0 + luma(c)), wd = 1.0 / (1.0 + luma(d));
  vec3 col = (a * wa + b * wb + c * wc + d * wd) / (wa + wb + wc + wd);
  float br = max(col.r, max(col.g, col.b));
  float soft = clamp(br - uThreshold.x + uThreshold.y, 0.0, 2.0 * uThreshold.y);
  soft = soft * soft / (4.0 * uThreshold.y + 1e-4);
  float contrib = max(soft, br - uThreshold.x) / max(br, 1e-4);
  gl_FragColor = vec4(col * contrib, 1.0);
}
`;

export const BLOOM_DOWN_FRAG = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tSrc;
uniform vec2 uTexel;
void main() {
  vec2 t = uTexel;
  vec3 e = texture(tSrc, vUv).rgb;
  vec3 a = texture(tSrc, vUv + t * vec2(-2.0, -2.0)).rgb;
  vec3 b = texture(tSrc, vUv + t * vec2(0.0, -2.0)).rgb;
  vec3 c = texture(tSrc, vUv + t * vec2(2.0, -2.0)).rgb;
  vec3 d = texture(tSrc, vUv + t * vec2(-2.0, 0.0)).rgb;
  vec3 f = texture(tSrc, vUv + t * vec2(2.0, 0.0)).rgb;
  vec3 g = texture(tSrc, vUv + t * vec2(-2.0, 2.0)).rgb;
  vec3 h = texture(tSrc, vUv + t * vec2(0.0, 2.0)).rgb;
  vec3 i = texture(tSrc, vUv + t * vec2(2.0, 2.0)).rgb;
  vec3 j = texture(tSrc, vUv + t * vec2(-1.0, -1.0)).rgb;
  vec3 k = texture(tSrc, vUv + t * vec2(1.0, -1.0)).rgb;
  vec3 l = texture(tSrc, vUv + t * vec2(-1.0, 1.0)).rgb;
  vec3 m = texture(tSrc, vUv + t * vec2(1.0, 1.0)).rgb;
  gl_FragColor = vec4(e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125, 1.0);
}
`;

export const BLOOM_UP_FRAG = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uWeight;
void main() {
  vec2 t = uTexel;
  vec3 s = texture(tSrc, vUv).rgb * 4.0;
  s += (texture(tSrc, vUv + t * vec2(-1.0, 0.0)).rgb + texture(tSrc, vUv + t * vec2(1.0, 0.0)).rgb
      + texture(tSrc, vUv + t * vec2(0.0, -1.0)).rgb + texture(tSrc, vUv + t * vec2(0.0, 1.0)).rgb) * 2.0;
  s += texture(tSrc, vUv + t * vec2(-1.0, -1.0)).rgb + texture(tSrc, vUv + t * vec2(1.0, -1.0)).rgb
     + texture(tSrc, vUv + t * vec2(-1.0, 1.0)).rgb + texture(tSrc, vUv + t * vec2(1.0, 1.0)).rgb;
  gl_FragColor = vec4(s * (uWeight / 16.0), 1.0);
}
`;

// ------------------------------------------------------------------ SSAO
export const SSAO_FRAG = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tDepth;
uniform mat4 uProjInv;
uniform vec2 uTexel;
uniform vec4 uAO;        // radius (m), intensity, far, unused
${COMMON}
vec3 viewPos(vec2 uv) {
  float d = texture(tDepth, uv).r;
  vec4 v = uProjInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  return v.xyz / v.w;
}
void main() {
  float d = texture(tDepth, vUv).r;
  if (d >= 0.99995) { gl_FragColor = vec4(1.0, 1.0, 0.0, 1.0); return; }
  vec3 P = viewPos(vUv);
  vec3 Pr = viewPos(vUv + vec2(uTexel.x, 0.0)), Pl = viewPos(vUv - vec2(uTexel.x, 0.0));
  vec3 Pu = viewPos(vUv + vec2(0.0, uTexel.y)), Pd = viewPos(vUv - vec2(0.0, uTexel.y));
  vec3 dx = abs(Pr.z - P.z) < abs(P.z - Pl.z) ? Pr - P : P - Pl;
  vec3 dy = abs(Pu.z - P.z) < abs(P.z - Pd.z) ? Pu - P : P - Pd;
  vec3 N = normalize(cross(dx, dy));
  float radius = uAO.x * clamp(-P.z * 0.35, 0.35, 1.6);
  vec2 rUv = radius / (-P.z) * vec2(uProjInv[0][0], uProjInv[1][1]) * 0.5;
  rUv = min(rUv, vec2(0.12));
  float ang = ign(gl_FragCoord.xy) * 6.2831853;
  float occ = 0.0;
  for (int i = 0; i < AO_SAMPLES; i++) {
    float r = (float(i) + 0.5) / float(AO_SAMPLES);
    float a = ang + float(i) * 2.399963;
    vec3 S = viewPos(vUv + vec2(cos(a), sin(a)) * (r * rUv));
    vec3 v = S - P;
    float d2 = dot(v, v);
    float nv = dot(v, N) - 0.015 - 0.002 * (-P.z);
    occ += max(nv, 0.0) / (d2 + 0.02) * saturate(1.0 - d2 / (radius * radius));
  }
  float ao = max(0.0, 1.0 - occ * (uAO.y / float(AO_SAMPLES)));
  gl_FragColor = vec4(ao, clamp(-P.z / uAO.z, 0.0, 1.0), 0.0, 1.0);
}
`;

export const AO_BLUR_FRAG = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tSrc;
uniform vec2 uTexel;
void main() {
  vec2 c = texture(tSrc, vUv).rg;
  float sum = 0.0, w = 0.0;
  for (int y = -2; y <= 1; y++) for (int x = -2; x <= 1; x++) {
    vec2 s = texture(tSrc, vUv + (vec2(float(x), float(y)) + 0.5) * uTexel).rg;
    float wt = 1.0 / (1.0 + 900.0 * abs(s.g - c.g));
    sum += s.r * wt; w += wt;
  }
  gl_FragColor = vec4(sum / w, c.g, 0.0, 1.0);
}
`;

// ------------------------------------------------------------------ volumetric sun shafts
export const VOL_FRAG = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tDepth;
uniform mat4 uInvViewProj;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform highp sampler2DShadow uShadowStatic;
uniform mat4 uShadowMatStatic;
uniform vec4 uShadowBias;
uniform float uCamUnder;
uniform vec4 uVol;       // density, max distance, extinction, frame jitter
uniform vec4 uPools[3];  // minX, minZ, maxX, maxZ
uniform sampler2D uNoiseTex;
${COMMON}
${WAVES}
${CAUSTICS}
void main() {
  float d = texture(tDepth, vUv).r;
  vec4 wp = uInvViewProj * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  vec3 ray = wp.xyz / wp.w - uCamPos;
  float dist = length(ray);
  vec3 dir = ray / max(dist, 1e-4);
  float tMax = min(dist, uVol.y);
  if (uCamUnder < 0.5) {
    // the water surface is not in the depth buffer: stop the march where the ray enters a pool
    if (dir.y < -1e-4) {
      float tw = -uCamPos.y / dir.y;
      vec2 h = uCamPos.xz + dir.xz * tw;
      for (int i = 0; i < 3; i++) {
        if (h.x > uPools[i].x && h.x < uPools[i].z && h.y > uPools[i].y && h.y < uPools[i].w) tMax = min(tMax, tw);
      }
    }
  } else if (dir.y > 1e-4) {
    tMax = min(tMax, -uCamPos.y / dir.y);
  }
  float stepLen = tMax / float(VOL_STEPS);
  float jitter = fract(ign(gl_FragCoord.xy) + uVol.w);
  float cosT = dot(dir, uSunDir);
  float g = 0.62;
  float phase = (1.0 - g * g) / (12.566 * pow(max(1.0 + g * g - 2.0 * g * cosT, 1e-4), 1.5));
  phase = phase * 0.85 + 0.15 / 12.566;
  vec3 acc = vec3(0.0);
  for (int i = 0; i < VOL_STEPS; i++) {
    float t = (float(i) + jitter) * stepLen;
    vec3 p = uCamPos + dir * t;
    vec3 c = (uShadowMatStatic * vec4(p, 1.0)).xyz;
    float sh = 1.0;
    if (c.x > 0.0 && c.x < 1.0 && c.y > 0.0 && c.y < 1.0 && c.z < 1.0) sh = texture(uShadowStatic, vec3(c.xy, c.z - uShadowBias.x));
    float dens = 1.0;
#if VOL_STEPS >= 12
    dens = 0.6 + 0.8 * texture(uNoiseTex, p.xz * 0.045 + vec2(p.y * 0.06, uTime * 0.012)).r;
#endif
    if (uCamUnder > 0.5) {
      sh *= 0.35 + 1.5 * causticPattern(p.xz + p.y * 0.3);
      acc += sh * dens * exp(-t * uVol.z * 3.0);
    } else {
      acc += sh * dens * exp(-t * uVol.z);
    }
  }
  vec3 col = acc * stepLen * uSunColor * phase * uVol.x;
  if (uCamUnder > 0.5) col *= vec3(0.35, 0.95, 1.0);
  gl_FragColor = vec4(col, 1.0);
}
`;

export const VOL_BLUR_FRAG = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tSrc;
uniform vec2 uTexel;
void main() {
  vec3 s = texture(tSrc, vUv).rgb * 0.227027;
  s += (texture(tSrc, vUv + uTexel * 1.384615).rgb + texture(tSrc, vUv - uTexel * 1.384615).rgb) * 0.316216;
  s += (texture(tSrc, vUv + uTexel * 3.230769).rgb + texture(tSrc, vUv - uTexel * 3.230769).rgb) * 0.070270;
  gl_FragColor = vec4(s, 1.0);
}
`;

// ------------------------------------------------------------------ final composite
export const COMPOSITE_FRAG = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tScene;
uniform sampler2D tBloom;
uniform sampler2D tAO;
uniform sampler2D tVol;
uniform sampler2D uNoiseTex;
uniform vec4 uParams;      // exposure, bloom strength, ao strength, vol strength
uniform vec4 uFx;          // underwater, time, vignette, chromatic aberration
uniform vec4 uFx2;         // waterline wipe (0..1), saturation, contrast, dither
uniform vec3 uHazeCol;
${COMMON}
vec3 aces(vec3 x) {
  return saturate((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14));
}
// One bad HDR texel must never reach the screen, so sanitise every scene tap.
vec3 safe(vec3 v) { return (v == v) ? max(v, 0.0) : vec3(0.0); }
void main() {
  vec2 uv = vUv;
  vec2 c = uv - 0.5;
  if (uFx.x > 0.5) {
    uv += (texture(uNoiseTex, uv * 2.2 + uFx.y * vec2(0.05, 0.035)).rg - 0.5) * 0.007;
  }
  vec3 col;
#ifdef USE_CA
  vec2 o = c * uFx.w;
  col.r = safe(texture(tScene, uv + o).rgb).r;
  col.g = safe(texture(tScene, uv).rgb).g;
  col.b = safe(texture(tScene, uv - o).rgb).b;
#else
  col = safe(texture(tScene, uv).rgb);
#endif
#ifdef USE_AO
  float ao = texture(tAO, uv).r;
  col *= mix(1.0, ao, uParams.z * (1.0 - saturate(luma(col) * 0.28)));
#endif
#ifdef USE_VOL
  col += safe(texture(tVol, uv).rgb) * uParams.w;
#endif
#ifdef USE_BLOOM
  col += safe(texture(tBloom, uv).rgb) * uParams.y;
#endif
  col *= uParams.x;
  if (uFx.x > 0.5) {
    // under water: cool the image and close the vignette in
    col *= vec3(0.80, 0.98, 1.06);
  }
  col = aces(col);
  // grade
  float l = luma(col);
  col = mix(vec3(l), col, uFx2.y);
  col = (col - 0.5) * uFx2.z + 0.5;
  col = mix(col, col * col * (3.0 - 2.0 * col), 0.25);
  float vig = 1.0 - uFx.z * dot(c, c) * 1.6;
  col *= saturate(vig);
  // water line wipe when the camera crosses the surface
  float wipe = uFx2.x;
  if (wipe > 0.001) {
    float edge = abs(c.y + 0.25 - wipe * 1.5) ;
    col = mix(col, vec3(0.75, 0.9, 0.95), (1.0 - smoothstep(0.0, 0.06, edge)) * 0.6 * sin(wipe * 3.14159));
  }
  col = pow(max(col, 0.0), vec3(1.0 / 2.2));
  col += (ign(gl_FragCoord.xy) - 0.5) * uFx2.w;
  gl_FragColor = vec4(col, 1.0);
}
`;

export const FXAA_FRAG = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tSrc;
uniform vec2 uTexel;
void main() {
  vec3 rgbNW = texture(tSrc, vUv + vec2(-1.0, -1.0) * uTexel).rgb;
  vec3 rgbNE = texture(tSrc, vUv + vec2(1.0, -1.0) * uTexel).rgb;
  vec3 rgbSW = texture(tSrc, vUv + vec2(-1.0, 1.0) * uTexel).rgb;
  vec3 rgbSE = texture(tSrc, vUv + vec2(1.0, 1.0) * uTexel).rgb;
  vec3 rgbM = texture(tSrc, vUv).rgb;
  vec3 lw = vec3(0.299, 0.587, 0.114);
  float lNW = dot(rgbNW, lw), lNE = dot(rgbNE, lw), lSW = dot(rgbSW, lw), lSE = dot(rgbSE, lw), lM = dot(rgbM, lw);
  float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
  float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
  vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
  float dirReduce = max((lNW + lNE + lSW + lSE) * 0.03125, 0.0078125);
  float rcp = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
  dir = clamp(dir * rcp, vec2(-8.0), vec2(8.0)) * uTexel;
  vec3 rgbA = 0.5 * (texture(tSrc, vUv + dir * (1.0 / 3.0 - 0.5)).rgb + texture(tSrc, vUv + dir * (2.0 / 3.0 - 0.5)).rgb);
  vec3 rgbB = rgbA * 0.5 + 0.25 * (texture(tSrc, vUv + dir * -0.5).rgb + texture(tSrc, vUv + dir * 0.5).rgb);
  float lB = dot(rgbB, lw);
  gl_FragColor = vec4((lB < lMin || lB > lMax) ? rgbA : rgbB, 1.0);
}
`;

export const COPY_FRAG = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tSrc;
void main() { gl_FragColor = texture(tSrc, vUv); }
`;
