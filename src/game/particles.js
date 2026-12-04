// Spray, droplets and bubbles: one point-sprite system simulated on the CPU.
import * as THREE from '../../vendor/three.min.js';
import { LAYER } from '../core/layers.js';
import { U } from '../core/uniforms.js';

const VERT = /* glsl */ `
attribute vec2 aInfo;   // x: size (m), y: alpha
varying float vAlpha;
uniform float uScale;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = min(aInfo.x * uScale / max(-mv.z, 0.05), 420.0);
  vAlpha = aInfo.y;
}
`;
const FRAG = /* glsl */ `
varying float vAlpha;
uniform vec3 uColor;
uniform float uUnder;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float d = dot(p, p);
  if (d > 1.0) discard;
  // droplets read as bright beads with a soft edge; bubbles as rings when under water
  float bead = (1.0 - d) * (0.55 + 0.45 * (1.0 - smoothstep(0.1, 0.9, d)));
  float ring = mix(bead, smoothstep(0.25, 0.9, d) * (1.0 - smoothstep(0.9, 1.0, d)) * 0.9 + (1.0 - d) * 0.25, uUnder);
  gl_FragColor = vec4(uColor, ring * vAlpha);
}
`;

export class Particles {
  constructor(engine, max) {
    this.engine = engine;
    this.max = max || 900;
    const n = this.max;
    this.pos = new Float32Array(n * 3);
    this.info = new Float32Array(n * 2);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.ttl = new Float32Array(n);
    this.kind = new Uint8Array(n);     // 0 spray, 1 bubble
    this.size = new Float32Array(n);
    this.next = 0;
    this.alive = 0;
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3);
    this.aInfo = new THREE.BufferAttribute(this.info, 2);
    this.aPos.setUsage(THREE.DynamicDrawUsage);
    this.aInfo.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos);
    g.setAttribute('aInfo', this.aInfo);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uScale: { value: 500 },
        uColor: { value: new THREE.Vector3(1.5, 1.55, 1.6) },
        uUnder: { value: 0 },
      },
      vertexShader: VERT, fragmentShader: FRAG,
      transparent: true, depthWrite: false,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.layers.set(LAYER.VIEWONLY);
    this.points.renderOrder = 30;
    this.points.name = 'particles';
    engine.scene.add(this.points);
  }

  spawn(x, y, z, vx, vy, vz, size, ttl, kind) {
    const i = this.next;
    this.next = (this.next + 1) % this.max;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.size[i] = size; this.life[i] = ttl; this.ttl[i] = ttl; this.kind[i] = kind || 0;
  }

  // A splash crown. power 0.2 .. 1.6
  splash(x, y, z, power, dirX, dirZ) {
    const n = Math.round((26 + 150 * power) * this.engine.q.particleScale);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.random();
      const out = (0.6 + 2.6 * r) * (0.5 + power);
      const up = (2.2 + 5.2 * Math.random()) * (0.45 + 0.75 * power) * (1 - 0.45 * r);
      this.spawn(x + Math.cos(a) * 0.15 * r, y + 0.02, z + Math.sin(a) * 0.15 * r,
        Math.cos(a) * out + (dirX || 0) * 1.2, up, Math.sin(a) * out + (dirZ || 0) * 1.2,
        0.035 + Math.random() * 0.07 * (0.6 + power), 0.9 + Math.random() * 0.9, 0);
    }
    // the central jet
    const m = Math.round(22 * power * this.engine.q.particleScale);
    for (let i = 0; i < m; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * 0.35;
      this.spawn(x + Math.cos(a) * r, y + 0.05, z + Math.sin(a) * r, Math.cos(a) * 0.5, (4 + 5 * Math.random()) * (0.5 + power), Math.sin(a) * 0.5,
        0.05 + Math.random() * 0.09, 1.0 + Math.random() * 0.8, 0);
    }
  }

  // Bubbles pulled under with the diver.
  bubbles(x, y, z, n, spread) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * (spread || 0.4);
      this.spawn(x + Math.cos(a) * r, y - Math.random() * 0.5, z + Math.sin(a) * r, Math.cos(a) * 0.2, -0.3 - Math.random() * 0.6, Math.sin(a) * 0.2,
        0.02 + Math.random() * 0.05, 1.2 + Math.random() * 1.6, 1);
    }
  }

  update(dt, waterY) {
    const p = this.pos, v = this.vel, info = this.info;
    const under = this.engine.underwater;
    let alive = 0;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) { info[i * 2 + 1] = 0; continue; }
      this.life[i] -= dt;
      const k = this.kind[i];
      const i3 = i * 3;
      if (k === 0) {
        v[i3 + 1] -= 9.8 * dt;
        const dr = Math.exp(-0.9 * dt);
        v[i3] *= dr; v[i3 + 2] *= dr;
        p[i3] += v[i3] * dt; p[i3 + 1] += v[i3 + 1] * dt; p[i3 + 2] += v[i3 + 2] * dt;
        if (p[i3 + 1] < waterY - 0.03 && v[i3 + 1] < 0) { this.life[i] = 0; info[i * 2 + 1] = 0; continue; }
      } else {
        // bubbles: decelerate, then rise with a wobble
        v[i3 + 1] += (0.9 - v[i3 + 1]) * Math.min(1, dt * 2.5);
        p[i3] += (v[i3] + Math.sin(this.life[i] * 9 + i) * 0.15) * dt;
        p[i3 + 1] += v[i3 + 1] * dt;
        p[i3 + 2] += v[i3 + 2] * dt;
        if (p[i3 + 1] > waterY) { this.life[i] = 0; info[i * 2 + 1] = 0; continue; }
      }
      const t = this.life[i] / this.ttl[i];
      info[i * 2] = this.size[i] * (k === 1 ? 1 + (1 - t) * 0.8 : 1);
      info[i * 2 + 1] = Math.min(1, t * 3) * (k === 1 ? 0.55 : 0.85);
      alive++;
    }
    if (alive || this.alive) { this.aPos.needsUpdate = true; this.aInfo.needsUpdate = true; }
    this.alive = alive;
    this.points.visible = alive > 0;
    const h = this.engine.h;
    this.mat.uniforms.uScale.value = h / (2 * Math.tan(this.engine.camera.fov * Math.PI / 360));
    this.mat.uniforms.uUnder.value = under ? 1 : 0;
    const amb = U.uAmbSky.value, sun = U.uSunColor.value;
    if (under) this.mat.uniforms.uColor.value.set(0.55 + amb.x * 0.3, 0.75 + amb.y * 0.3, 0.85 + amb.z * 0.3);
    else this.mat.uniforms.uColor.value.set(amb.x * 0.9 + sun.x * 0.13, amb.y * 0.9 + sun.y * 0.13, amb.z * 0.9 + sun.z * 0.13);
  }
}
