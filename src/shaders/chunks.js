// Shared GLSL building blocks ("the shader pack").
// Every material in the game is assembled from these chunks so that lighting,
// shadows, reflections, water media and fog behave identically everywhere.

export const COMMON = /* glsl */ `
#define PI 3.14159265359
#define saturate(x) clamp(x, 0.0, 1.0)

float pow2(float x) { return x * x; }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
// interleaved gradient noise: a cheap, well distributed screen-space dither
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
`;

// Periodic noise used by the texture baker (tileable).
export const NOISE = /* glsl */ `
float h21(vec2 p) { return hash12(p); }
vec2 h22(vec2 p) { return hash22(p); }
// value noise with integer period 'per' (per axis)
float vnoise(vec2 p, vec2 per) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = h21(mod(i, per));
  float b = h21(mod(i + vec2(1.0, 0.0), per));
  float c = h21(mod(i + vec2(0.0, 1.0), per));
  float d = h21(mod(i + vec2(1.0, 1.0), per));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float vnoise(vec2 p, float per) { return vnoise(p, vec2(per)); }
// gradient noise with integer period 'per', range roughly [-1, 1]
float gnoise(vec2 p, vec2 per) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 ga = h22(mod(i, per)) * 2.0 - 1.0;
  vec2 gb = h22(mod(i + vec2(1.0, 0.0), per)) * 2.0 - 1.0;
  vec2 gc = h22(mod(i + vec2(0.0, 1.0), per)) * 2.0 - 1.0;
  vec2 gd = h22(mod(i + vec2(1.0, 1.0), per)) * 2.0 - 1.0;
  float a = dot(ga, f);
  float b = dot(gb, f - vec2(1.0, 0.0));
  float c = dot(gc, f - vec2(0.0, 1.0));
  float d = dot(gd, f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 1.5;
}
float gnoise(vec2 p, float per) { return gnoise(p, vec2(per)); }
float fbm(vec2 p, float per, int oct) {
  float s = 0.0, a = 0.5, n = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= oct) break;
    s += a * gnoise(p, per);
    n += a;
    p *= 2.0; per *= 2.0; a *= 0.5;
  }
  return s / n;
}
// tileable cellular (Worley) noise: returns (F1, F2)
vec2 worley(vec2 p, vec2 per) {
  vec2 i = floor(p), f = fract(p);
  float f1 = 9.0, f2 = 9.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 o = h22(mod(i + g, per));
    float d = length(g + o - f);
    if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) { f2 = d; }
  }
  return vec2(f1, f2);
}
vec2 worley(vec2 p, float per) { return worley(p, vec2(per)); }
`;

export const WAVES = /* glsl */ `
uniform float uTime;
uniform vec4 uWaves[4];   // dir.x, dir.z, k, amplitude
uniform vec2 uWaveOp[4];  // omega, phase
float waveHeight(vec2 p) {
  float h = 0.0;
  for (int i = 0; i < 4; i++) {
    h += uWaves[i].w * sin(uWaves[i].z * dot(uWaves[i].xy, p) - uWaveOp[i].x * uTime + uWaveOp[i].y);
  }
  return h;
}
vec2 waveGrad(vec2 p) {
  vec2 g = vec2(0.0);
  for (int i = 0; i < 4; i++) {
    float c = uWaves[i].w * uWaves[i].z * cos(uWaves[i].z * dot(uWaves[i].xy, p) - uWaveOp[i].x * uTime + uWaveOp[i].y);
    g += uWaves[i].xy * c;
  }
  return g;
}
`;

export const SHADOW = /* glsl */ `
uniform highp sampler2DShadow uShadowStatic;
uniform highp sampler2DShadow uShadowDynamic;
uniform mat4 uShadowMatStatic;
uniform mat4 uShadowMatDynamic;
uniform vec4 uShadowInfo;  // x: 1/static size, y: 1/dynamic size, z: static on, w: dynamic on
uniform vec4 uShadowBias;  // x: static bias, y: dynamic bias, z: softness in texels

const vec2 POISSON[16] = vec2[16](
  vec2(-0.94201624, -0.39906216), vec2(0.94558609, -0.76890725), vec2(-0.094184101, -0.92938870), vec2(0.34495938, 0.29387760),
  vec2(-0.91588581, 0.45771432), vec2(-0.81544232, -0.87912464), vec2(-0.38277543, 0.27676845), vec2(0.97484398, 0.75648379),
  vec2(0.44323325, -0.97511554), vec2(0.53742981, -0.47373420), vec2(-0.26496911, -0.41893023), vec2(0.79197514, 0.19090188),
  vec2(-0.24188840, 0.99706507), vec2(-0.81409955, 0.91437590), vec2(0.19984126, 0.78641367), vec2(0.14383161, -0.14100790)
);

float shadowPCF(highp sampler2DShadow map, vec3 c, float texel, float bias, float soft) {
#if PCF_TAPS <= 1
  return texture(map, vec3(c.xy, c.z - bias));
#elif PCF_TAPS <= 4
  float s = 0.0;
  float r = texel * soft * 0.75;
  s += texture(map, vec3(c.xy + vec2(-r, -r * 0.4), c.z - bias));
  s += texture(map, vec3(c.xy + vec2(r * 0.4, -r), c.z - bias));
  s += texture(map, vec3(c.xy + vec2(r, r * 0.4), c.z - bias));
  s += texture(map, vec3(c.xy + vec2(-r * 0.4, r), c.z - bias));
  return s * 0.25;
#else
  float ang = ign(gl_FragCoord.xy) * 6.2831853;
  vec2 rc = vec2(cos(ang), sin(ang));
  mat2 rot = mat2(rc.x, rc.y, -rc.y, rc.x);
  float s = 0.0;
  for (int i = 0; i < PCF_TAPS; i++) {
    s += texture(map, vec3(c.xy + rot * POISSON[i] * (texel * soft), c.z - bias));
  }
  return s / float(PCF_TAPS);
#endif
}

// Static (sun through windows) shadow. Soft, filtered.
float sunShadow(vec3 P, vec3 N) {
  if (uShadowInfo.z < 0.5) return 1.0;
  vec3 c = (uShadowMatStatic * vec4(P + N * 0.04, 1.0)).xyz;
  if (c.x <= 0.0 || c.x >= 1.0 || c.y <= 0.0 || c.y >= 1.0 || c.z >= 1.0) return 1.0;
  return shadowPCF(uShadowStatic, c, uShadowInfo.x, uShadowBias.x, uShadowBias.z);
}
// One hardware-filtered tap: used for bounce light and volumetrics.
float sunShadow1(vec3 P) {
  if (uShadowInfo.z < 0.5) return 1.0;
  vec3 c = (uShadowMatStatic * vec4(P, 1.0)).xyz;
  if (c.x <= 0.0 || c.x >= 1.0 || c.y <= 0.0 || c.y >= 1.0 || c.z >= 1.0) return 1.0;
  return texture(uShadowStatic, vec3(c.xy, c.z - uShadowBias.x));
}
// Dynamic casters (the swimmer, floating toys): a small map that follows the player.
float sunShadowDyn(vec3 P) {
#ifdef DYN_SHADOW
  if (uShadowInfo.w < 0.5) return 1.0;
  vec3 c = (uShadowMatDynamic * vec4(P, 1.0)).xyz;
  if (c.x <= 0.0 || c.x >= 1.0 || c.y <= 0.0 || c.y >= 1.0 || c.z <= 0.0 || c.z >= 1.0) return 1.0;
  return shadowPCF(uShadowDynamic, c, uShadowInfo.y, uShadowBias.y, 1.6);
#else
  return 1.0;
#endif
}
`;

export const ENV = /* glsl */ `
uniform samplerCube uEnvMap;
uniform vec3 uEnvBoxMin;
uniform vec3 uEnvBoxMax;
uniform vec3 uEnvPos;
uniform vec4 uEnvInfo;     // x: enabled, y: max lod
// Parallax corrected (box projected) lookup into the hall's cube map.
vec3 envSpecular(vec3 P, vec3 R, float rough) {
  if (uEnvInfo.x < 0.5) {
    vec3 amb = mix(vec3(0.42, 0.40, 0.36), vec3(0.78, 0.92, 1.08), R.y * 0.5 + 0.5);
    return amb * 0.55;
  }
  vec3 Rs = R + (step(0.0, R) * 2.0 - 1.0) * 1e-4;
  vec3 inv = 1.0 / Rs;
  vec3 tm = max((uEnvBoxMax - P) * inv, (uEnvBoxMin - P) * inv);
  float t = max(min(min(tm.x, tm.y), tm.z), 0.0);
  vec3 d = P + R * t - uEnvPos;
  vec3 env = textureLod(uEnvMap, d, rough * uEnvInfo.y).rgb;
  // Never let a bad texel in the captured cube leak into the scene.
  return (env == env) ? max(env, 0.0) : vec3(0.0);
}
`;

export const LIGHT = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbSky;
uniform vec3 uAmbGround;
uniform vec3 uAmbWindow;
uniform vec3 uWinDir;

struct Surf {
  vec3 P; vec3 N; vec3 V;
  vec3 albedo; float rough; float metal; float ao; vec3 emissive;
  vec3 envOverride; float envMix; float f0;
};

vec3 ambientIrradiance(vec3 n) {
  vec3 a = mix(uAmbGround, uAmbSky, n.y * 0.5 + 0.5);
  a += uAmbWindow * max(0.0, dot(n, uWinDir));
  return a;
}
float D_GGX(float NoH, float a) {
  float a2 = a * a;
  float d = NoH * NoH * (a2 - 1.0) + 1.0;
  return a2 / (PI * d * d + 1e-7);
}
float V_Smith(float NoV, float NoL, float a) {
  return 0.5 / max(mix(2.0 * NoL * NoV, NoL + NoV, a), 1e-4);
}
vec3 envBRDFApprox(vec3 f0, float rough, float NoV) {
  const vec4 c0 = vec4(-1.0, -0.0275, -0.572, 0.022);
  const vec4 c1 = vec4(1.0, 0.0425, 1.04, -0.04);
  vec4 r = rough * c0 + c1;
  float a004 = min(r.x * r.x, exp2(-9.28 * NoV)) * r.x + r.y;
  vec2 AB = vec2(-1.04, 1.04) * a004 + r.zw;
  return f0 * AB.x + AB.y;
}

// Physically based direct + image based lighting.
vec3 shadeSurface(Surf s) {
  float NoV = max(dot(s.N, s.V), 1e-3);
  vec3 f0 = mix(vec3(s.f0), s.albedo, s.metal);
  vec3 diffC = s.albedo * (1.0 - s.metal);
  float a = max(s.rough * s.rough, 0.002);

  float NoL = dot(s.N, uSunDir);
  vec3 direct = vec3(0.0);
  if (NoL > 0.0) {
    float sh = min(sunShadow(s.P, s.N), sunShadowDyn(s.P));
    if (sh > 0.0) {
      vec3 H = normalize(s.V + uSunDir);
      float NoH = max(dot(s.N, H), 0.0), VoH = max(dot(s.V, H), 0.0);
      vec3 F = f0 + (1.0 - f0) * pow(saturate(1.0 - VoH), 5.0);
      float spec = min(D_GGX(NoH, a) * V_Smith(NoV, NoL, a), 48.0);
      direct = (diffC * (1.0 / PI) + F * spec) * uSunColor * (NoL * sh);
    }
  }

  vec3 irr = ambientIrradiance(s.N);
#ifdef BOUNCE
  // one-bounce sun light: how sunlit is the area in front of this surface?
  float lit = sunShadow1(s.P + s.N * 1.6 + vec3(0.0, -0.8, 0.0));
  irr += uSunColor * (0.055 * lit) * (0.65 - 0.35 * s.N.y) * vec3(1.0, 0.94, 0.84);
#endif
  vec3 amb = irr * diffC * s.ao;

  vec3 R = reflect(-s.V, s.N);
  vec3 env = envSpecular(s.P, R, s.rough);
  env = mix(env, s.envOverride, s.envMix);
  float so = saturate(pow(max(NoV + s.ao, 1e-4), exp2(-16.0 * s.rough - 1.0)) - 1.0 + s.ao);
  vec3 spec = env * envBRDFApprox(f0, s.rough, NoV) * so;

  return direct + amb + spec + s.emissive;
}
`;

// Water absorption / scattering and the humid-air haze of the hall.
export const MEDIA = /* glsl */ `
uniform float uCamUnder;
uniform vec3 uAbsorb;
uniform vec3 uScatterCol;
uniform float uHaze;
uniform vec3 uHazeCol;

vec3 applyMedia(vec3 col, vec3 P, vec3 camPos) {
  vec3 d = P - camPos;
  float dist = length(d);
  if (uCamUnder > 0.5) {
    vec3 T = exp(-uAbsorb * dist);
    return col * T + uScatterCol * (1.0 - T);
  }
  if (P.y < 0.0) {
    float tSurf = dist * (camPos.y / max(camPos.y - P.y, 1e-3));
    float uw = max(dist - tSurf, 0.0);
    vec3 T = exp(-uAbsorb * uw);
    col = col * T + uScatterCol * (1.0 - T);
    dist = tSurf;
  }
  float hz = 1.0 - exp(-dist * uHaze);
  return mix(col, uHazeCol, hz);
}
`;

export const CAUSTICS = /* glsl */ `
uniform sampler2D uCaustics;
uniform vec4 uCausticInfo;   // x: texture enabled
uniform vec3 uSunDirW;       // refracted sun direction under water (points down)

float causticPattern(vec2 p) {
  if (uCausticInfo.x > 0.5) {
    float a = texture(uCaustics, p * 0.17 + uTime * vec2(0.013, 0.008)).r;
    float b = texture(uCaustics, p * 0.29 - uTime * vec2(0.010, 0.014) + 0.37).r;
    return min(a, b) * 2.4 + a * 0.4;
  }
  // cheap analytic fallback
  vec2 q = p * 2.3;
  float c = sin(q.x + sin(q.y * 1.3 + uTime * 0.9)) * sin(q.y + sin(q.x * 1.1 - uTime * 0.7));
  return pow(saturate(0.5 + 0.5 * c), 3.0) * 0.55;
}
// Caustic intensity for a point below the surface, projected along the sun's path.
float causticAt(vec3 P) {
  vec2 s = P.xz + uSunDirW.xz * (P.y / uSunDirW.y);
  float depth = max(-P.y, 0.0);
  return causticPattern(s) * smoothstep(0.0, 0.35, depth);
}
`;

// Irradiance reaching a surface that is under water (sun through the surface + ambient).
export const UNDERWATER_LIGHT = /* glsl */ `
vec3 underwaterIrradiance(vec3 P, vec3 n) {
  float depth = max(-P.y, 0.0);
  float NoL = max(dot(n, -uSunDirW), 0.0);
  vec3 S = P + uSunDirW * (P.y / uSunDirW.y);       // where the sun ray entered the surface
  float sh = min(sunShadow(S, vec3(0.0, 1.0, 0.0)), sunShadowDyn(S));
  float ca = causticAt(P);
  vec3 sun = uSunColor * (NoL * sh * (0.22 + 2.6 * ca));
  vec3 amb = (uAmbSky * (0.62 + 0.38 * n.y) + uAmbWindow * 0.35) * 1.25;
  vec3 att = exp(-uAbsorb * (depth * 0.42));
  return sun * att + amb * att;
}
`;

// Pool shell appearance: mosaic tiles + painted markings (lane lines, numbers, pads).
export const POOL = /* glsl */ `
uniform sampler2D uFloorMask;
uniform sampler2D uWallMask;
uniform sampler2D uSideMask;
uniform vec4 uPoolRect;    // minX, minZ, 1/sizeX, 1/sizeZ
uniform vec4 uPoolDepth;   // depth at minX, depth at maxX, wall height used by the mask, unused

vec3 poolAlbedo(vec3 H, vec3 n) {
  vec3 an = abs(n);
  vec2 uv = an.y > 0.5 ? H.xz : (an.x > 0.5 ? H.zy : H.xy);
  vec4 t = texture(uAlbedoArr, vec3(uv * 1.25, 3.0));
  vec3 alb = t.rgb * t.rgb;
  vec2 fuv = (H.xz - uPoolRect.xy) * uPoolRect.zw;
  if (an.y > 0.5) {
    alb *= texture(uFloorMask, fuv).rgb;
  } else {
    float v = clamp(-H.y / uPoolDepth.z, 0.0, 1.0);
    if (an.x > 0.5) alb *= texture(uWallMask, vec2(fuv.y, v)).rgb;
    else alb *= texture(uSideMask, vec2(fuv.x, v)).rgb;
  }
  return alb;
}
`;

export const LAYERS = /* glsl */ `
// material layers in the baked texture arrays
#define L_PLAIN 0.0
#define L_DECK 1.0
#define L_MOSAIC 2.0
#define L_POOL 3.0
#define L_WHITE 4.0
#define L_CONCRETE 5.0
#define L_METAL 6.0
#define L_PLASTIC 7.0
#define L_FABRIC 8.0
#define L_WOOD 9.0
#define L_GRATE 10.0
#define L_RUBBER 11.0
#define L_CEILING 12.0
#define L_PLASTER 13.0
#define L_LEAF 14.0
#define L_SKIN 15.0
// world size (metres) of one texture repeat for each layer
const float LAYER_SCALE[16] = float[16](0.5, 0.6, 0.4, 0.8, 0.4, 2.4, 0.5, 0.35, 0.22, 1.0, 0.3, 0.16, 1.2, 2.0, 0.5, 0.5);
`;
