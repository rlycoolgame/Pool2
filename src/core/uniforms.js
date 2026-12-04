import * as THREE from '../../vendor/three.min.js';
import { HALL, SUN_DIR, WAVES, WATER_Y, DECK_Y } from './config.js';

// Shared uniform objects. Every material references these very objects, so updating a
// value here (or swapping a render target) updates every shader in the scene at once.
export const U = {
  uTime: { value: 0 },

  // waves (see config.WAVES)
  uWaves: { value: WAVES.map((w) => new THREE.Vector4(w.dx, w.dz, w.k, w.amp)) },
  uWaveOp: { value: WAVES.map((w) => new THREE.Vector2(w.omega, w.phase)) },

  // sun + ambient
  uSunDir: { value: new THREE.Vector3(SUN_DIR[0], SUN_DIR[1], SUN_DIR[2]) },
  uSunDirW: { value: new THREE.Vector3() }, // refracted sun direction under water (points down)
  uSunColor: { value: new THREE.Vector3(7.0, 6.3, 5.4) },
  uAmbSky: { value: new THREE.Vector3(0.78, 0.92, 1.08) },
  uAmbGround: { value: new THREE.Vector3(0.42, 0.40, 0.36) },
  uAmbWindow: { value: new THREE.Vector3(0.55, 0.62, 0.72) },
  uWinDir: { value: new THREE.Vector3(0, 0.25, 0.97).normalize() },

  // shadows
  uShadowStatic: { value: null },
  uShadowDynamic: { value: null },
  uShadowMatStatic: { value: new THREE.Matrix4() },
  uShadowMatDynamic: { value: new THREE.Matrix4() },
  uShadowInfo: { value: new THREE.Vector4(1 / 2048, 1 / 1024, 0, 0) },
  uShadowBias: { value: new THREE.Vector4(0.0008, 0.0015, 2.0, 0) },

  // environment cube map (box projected)
  uEnvMap: { value: null },
  uEnvBoxMin: { value: new THREE.Vector3(HALL.minX, DECK_Y, HALL.minZ) },
  uEnvBoxMax: { value: new THREE.Vector3(HALL.maxX, HALL.ridgeH, HALL.maxZ) },
  uEnvPos: { value: new THREE.Vector3(0, 2.4, 0) },
  uEnvInfo: { value: new THREE.Vector4(0, 5, 0, 0) },

  // baked material texture arrays
  uAlbedoArr: { value: null },
  uNormalArr: { value: null },
  uNoiseTex: { value: null },
  uWaterN: { value: null },
  uPuddleMap: { value: null },
  uHallRect: { value: new THREE.Vector4(HALL.minX, HALL.minZ, 1 / (HALL.maxX - HALL.minX), 1 / (HALL.maxZ - HALL.minZ)) },

  // planar reflection (also reused by the deck puddles)
  uReflTex: { value: null },
  uReflMat: { value: new THREE.Matrix4() },
  uReflOn: { value: 0 },
  uReflPass: { value: 0 },

  // water media
  uCamUnder: { value: 0 },
  uAbsorb: { value: new THREE.Vector3(0.30, 0.062, 0.036) },
  uScatterCol: { value: new THREE.Vector3(0.035, 0.30, 0.38) },
  uHaze: { value: 0.0042 },
  uHazeCol: { value: new THREE.Vector3(0.62, 0.72, 0.80) },

  // caustics
  uCaustics: { value: null },
  uCausticInfo: { value: new THREE.Vector4(0, 1, 0, 0) },

  // swimmer (for contact foam / ripples in the water shader)
  uPlayerPos: { value: new THREE.Vector4(0, -100, 0, 0.3) }, // xyz, radius
  uPlayerFx: { value: new THREE.Vector4(0, 0, 0, 0) },      // x: surface foam, y: speed, z: submerged

  uResolution: { value: new THREE.Vector2(1, 1) },

  // per-material parameters (defaults; individual materials override these)
  uWet: { value: 0 },
  uRopeRect: { value: new THREE.Vector4(0, 0, 0, 0) },
};

// Refracted sun direction below the surface (n = 1.333), pointing downwards.
(function computeSunW() {
  const n = 1.333;
  const L = SUN_DIR;
  const sx = L[0] / n, sz = L[2] / n;
  const sy = -Math.sqrt(Math.max(0, 1 - (1 - L[1] * L[1]) / (n * n)));
  U.uSunDirW.value.set(sx, sy, sz).normalize();
})();

export const WATER_LEVEL = WATER_Y;

export function sharedUniforms(extra) {
  return Object.assign({}, U, extra || {});
}
