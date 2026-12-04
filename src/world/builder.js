// Geometry batcher. The whole static world is modelled procedurally with these few
// primitives and merged into a handful of large vertex buffers (one per zone) so the
// scene stays cheap to draw on a tablet.
import * as THREE from '../../vendor/three.min.js';
import { srgb } from '../core/config.js';

// Material description: texture layer, albedo tint, roughness scale, metalness, emissive.
export function M(layer, hex, rough, metal, emis, ao) {
  return { l: layer, c: srgb(hex), r: rough === undefined ? 1 : rough, m: metal || 0, e: emis || 0, ao: ao === undefined ? 1 : ao };
}

export const L = {
  PLAIN: 0, DECK: 1, MOSAIC: 2, POOL: 3, WHITE: 4, CONCRETE: 5, METAL: 6, PLASTIC: 7,
  FABRIC: 8, WOOD: 9, GRATE: 10, RUBBER: 11, CEILING: 12, PLASTER: 13, LEAF: 14, SKIN: 15,
};

class Grow {
  constructor(Type, n) { this.T = Type; this.a = new Type(n); this.n = 0; }
  need(k) {
    if (this.n + k > this.a.length) {
      const b = new this.T(Math.max(this.a.length * 2, this.n + k));
      b.set(this.a.subarray(0, this.n));
      this.a = b;
    }
  }
  done() { return this.a.subarray(0, this.n); }
}

const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _v3 = new THREE.Vector3();
const _s3 = new THREE.Vector3();

export class Batch {
  constructor(name) {
    this.name = name;
    this.pos = new Grow(Float32Array, 4096);
    this.nrm = new Grow(Float32Array, 4096);
    this.col = new Grow(Uint8Array, 4096);
    this.mat = new Grow(Uint8Array, 4096);
    this.idx = new Grow(Uint32Array, 8192);
    this.n = 0;
    this.stack = [new THREE.Matrix4()];
    this.nstack = [new THREE.Matrix3()];
    this.cur = { c: [1, 1, 1], r: 1, m: 0, l: 0, e: 0, ao: 1 };
    this.contact = null; // optional Batch that receives soft contact-shadow quads
    this.hasUV = false;
    this.uvs = [];
  }

  get M() { return this.stack[this.stack.length - 1]; }

  push(m) {
    const nm = this.M.clone().multiply(m);
    this.stack.push(nm);
    this.nstack.push(new THREE.Matrix3().getNormalMatrix(nm));
    return this;
  }
  pop() { this.stack.pop(); this.nstack.pop(); return this; }

  // Run fn with a local transform: position, euler rotation (XYZ, radians), scale.
  at(x, y, z, rx, ry, rz, fn) {
    _mat4.compose(_v3.set(x, y, z), _quat.setFromEuler(_euler.set(rx || 0, ry || 0, rz || 0)), _s3.set(1, 1, 1));
    this.push(_mat4);
    fn(this);
    this.pop();
    return this;
  }
  atM(m, fn) { this.push(m); fn(this); this.pop(); return this; }

  use(mat) { this.cur = mat; return this; }

  v(x, y, z, nx, ny, nz) {
    const e = this.M.elements, ne = this.nstack[this.nstack.length - 1].elements;
    const p = this.pos, n = this.nrm;
    p.need(3); n.need(3); this.col.need(4); this.mat.need(4);
    p.a[p.n++] = e[0] * x + e[4] * y + e[8] * z + e[12];
    p.a[p.n++] = e[1] * x + e[5] * y + e[9] * z + e[13];
    p.a[p.n++] = e[2] * x + e[6] * y + e[10] * z + e[14];
    const qx = ne[0] * nx + ne[3] * ny + ne[6] * nz, qy = ne[1] * nx + ne[4] * ny + ne[7] * nz, qz = ne[2] * nx + ne[5] * ny + ne[8] * nz;
    const l = Math.hypot(qx, qy, qz) || 1;
    n.a[n.n++] = qx / l; n.a[n.n++] = qy / l; n.a[n.n++] = qz / l;
    const m = this.cur, c = this.col.a, mt = this.mat.a;
    let k = this.col.n;
    c[k++] = Math.min(255, m.c[0] * 255 + 0.5); c[k++] = Math.min(255, m.c[1] * 255 + 0.5); c[k++] = Math.min(255, m.c[2] * 255 + 0.5); c[k++] = Math.min(255, m.ao * 255 + 0.5);
    this.col.n = k;
    k = this.mat.n;
    mt[k++] = Math.min(255, m.r * 255 + 0.5); mt[k++] = Math.min(255, m.m * 255 + 0.5); mt[k++] = m.l; mt[k++] = Math.min(255, m.e * 255 + 0.5);
    this.mat.n = k;
    if (this.hasUV) this.uvs.push(0, 0);
    return this.n++;
  }
  // Vertex with an explicit uv (only for batches created with hasUV = true).
  vuv(x, y, z, nx, ny, nz, u, v) {
    const i = this.v(x, y, z, nx, ny, nz);
    this.uvs[i * 2] = u; this.uvs[i * 2 + 1] = v;
    return i;
  }

  // Triangle with automatic winding (outward = average vertex normal).
  tri(a, b, c) {
    const p = this.pos.a, n = this.nrm.a;
    const ax = p[a * 3], ay = p[a * 3 + 1], az = p[a * 3 + 2];
    const ux = p[b * 3] - ax, uy = p[b * 3 + 1] - ay, uz = p[b * 3 + 2] - az;
    const vx = p[c * 3] - ax, vy = p[c * 3 + 1] - ay, vz = p[c * 3 + 2] - az;
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    const sx = n[a * 3] + n[b * 3] + n[c * 3], sy = n[a * 3 + 1] + n[b * 3 + 1] + n[c * 3 + 1], sz = n[a * 3 + 2] + n[b * 3 + 2] + n[c * 3 + 2];
    const i = this.idx;
    i.need(3);
    if (fx * sx + fy * sy + fz * sz >= 0) { i.a[i.n++] = a; i.a[i.n++] = b; i.a[i.n++] = c; }
    else { i.a[i.n++] = a; i.a[i.n++] = c; i.a[i.n++] = b; }
    return this;
  }
  quadI(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); return this; }

  // ---------------------------------------------------------------- primitives
  // Axis aligned box given by centre and size. opts.no: faces to skip (t,b,n,s,w,e).
  box(cx, cy, cz, sx, sy, sz, mat, opts) {
    const no = (opts && opts.no) || '';
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const face = (nx, ny, nz, ax, ay, az, bx, by, bz) => {
      this.use((opts && opts[faceKey(nx, ny, nz)]) || mat);
      const ox = cx + nx * hx, oy = cy + ny * hy, oz = cz + nz * hz;
      const i0 = this.v(ox - ax - bx, oy - ay - by, oz - az - bz, nx, ny, nz);
      const i1 = this.v(ox + ax - bx, oy + ay - by, oz + az - bz, nx, ny, nz);
      const i2 = this.v(ox + ax + bx, oy + ay + by, oz + az + bz, nx, ny, nz);
      const i3 = this.v(ox - ax + bx, oy - ay + by, oz - az + bz, nx, ny, nz);
      this.quadI(i0, i1, i2, i3);
    };
    if (no.indexOf('e') < 0) face(1, 0, 0, 0, 0, hz, 0, hy, 0);
    if (no.indexOf('w') < 0) face(-1, 0, 0, 0, 0, hz, 0, hy, 0);
    if (no.indexOf('t') < 0) face(0, 1, 0, hx, 0, 0, 0, 0, hz);
    if (no.indexOf('b') < 0) face(0, -1, 0, hx, 0, 0, 0, 0, hz);
    if (no.indexOf('s') < 0) face(0, 0, 1, hx, 0, 0, 0, hy, 0);
    if (no.indexOf('n') < 0) face(0, 0, -1, hx, 0, 0, 0, hy, 0);
    return this;
  }
  // Box given by min/max corners.
  boxMM(x0, y0, z0, x1, y1, z1, mat, opts) {
    return this.box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, mat, opts);
  }

  // Box with chamfered edges whose normals blend across the bevel (reads as rounded).
  rbox(cx, cy, cz, sx, sy, sz, bevel, mat) {
    this.use(mat);
    const h = [sx / 2, sy / 2, sz / 2];
    const b = Math.min(bevel, h[0] * 0.95, h[1] * 0.95, h[2] * 0.95);
    const base = this.n;
    const c = [cx, cy, cz];
    for (let k = 0; k < 8; k++) {
      const s = [k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1];
      for (let a = 0; a < 3; a++) {
        const p = [s[0] * (h[0] - b), s[1] * (h[1] - b), s[2] * (h[2] - b)];
        p[a] = s[a] * h[a];
        const nn = [0, 0, 0]; nn[a] = s[a];
        this.v(c[0] + p[0], c[1] + p[1], c[2] + p[2], nn[0], nn[1], nn[2]);
      }
    }
    const vid = (k, a) => base + k * 3 + a;
    const corner = (s0, s1, s2) => (s0 > 0 ? 1 : 0) | (s1 > 0 ? 2 : 0) | (s2 > 0 ? 4 : 0);
    for (let a = 0; a < 3; a++) {
      const o1 = (a + 1) % 3, o2 = (a + 2) % 3;
      for (const s of [-1, 1]) {
        const sv = [0, 0, 0]; sv[a] = s;
        const q = [];
        for (const [u, w] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { sv[o1] = u; sv[o2] = w; q.push(vid(corner(sv[0], sv[1], sv[2]), a)); }
        this.quadI(q[0], q[1], q[2], q[3]);
      }
    }
    for (let e = 0; e < 3; e++) {
      const a1 = (e + 1) % 3, a2 = (e + 2) % 3;
      for (const s1 of [-1, 1]) for (const s2 of [-1, 1]) {
        const sv = [0, 0, 0]; sv[a1] = s1; sv[a2] = s2;
        const k0 = corner(sv[0], sv[1], sv[2]); sv[e] = 1; const k1 = corner(sv[0], sv[1], sv[2]);
        this.quadI(vid(k0, a1), vid(k1, a1), vid(k1, a2), vid(k0, a2));
      }
    }
    for (let k = 0; k < 8; k++) this.tri(vid(k, 0), vid(k, 1), vid(k, 2));
    return this;
  }

  // Cylinder / frustum along +Y starting at (x, y, z). opts: r2, caps ('both'|'top'|'bottom'|'none'), axis ('x'|'y'|'z'), capMat
  cyl(x, y, z, r, h, seg, mat, opts) {
    const o = opts || {};
    const r2 = o.r2 === undefined ? r : o.r2;
    const caps = o.caps || 'both';
    const axis = o.axis || 'y';
    const A = axis === 'x' ? [1, 0, 0] : (axis === 'z' ? [0, 0, 1] : [0, 1, 0]);
    const U = axis === 'x' ? [0, 1, 0] : [1, 0, 0];
    const W = [A[1] * U[2] - A[2] * U[1], A[2] * U[0] - A[0] * U[2], A[0] * U[1] - A[1] * U[0]];
    const slope = (r - r2) / h;
    const P = (a, b, c) => [x + U[0] * a + W[0] * b + A[0] * c, y + U[1] * a + W[1] * b + A[1] * c, z + U[2] * a + W[2] * b + A[2] * c];
    this.use(mat);
    const base = this.n;
    for (let i = 0; i <= seg; i++) {
      const t = (i / seg) * Math.PI * 2, cs = Math.cos(t), sn = Math.sin(t);
      let nx = U[0] * cs + W[0] * sn, ny = U[1] * cs + W[1] * sn, nz = U[2] * cs + W[2] * sn;
      const l = Math.hypot(nx, ny, nz);
      nx = nx / l + A[0] * slope; ny = ny / l + A[1] * slope; nz = nz / l + A[2] * slope;
      const p0 = P(cs * r, sn * r, 0), p1 = P(cs * r2, sn * r2, h);
      this.v(p0[0], p0[1], p0[2], nx, ny, nz);
      this.v(p1[0], p1[1], p1[2], nx, ny, nz);
    }
    for (let i = 0; i < seg; i++) {
      const a = base + i * 2;
      this.quadI(a, a + 2, a + 3, a + 1);
    }
    const cap = (c, rr, sgn) => {
      if (rr <= 1e-5) return;
      this.use(o.capMat || mat);
      const pc = P(0, 0, c);
      const ci = this.v(pc[0], pc[1], pc[2], A[0] * sgn, A[1] * sgn, A[2] * sgn);
      const b0 = this.n;
      for (let i = 0; i <= seg; i++) {
        const t = (i / seg) * Math.PI * 2;
        const p = P(Math.cos(t) * rr, Math.sin(t) * rr, c);
        this.v(p[0], p[1], p[2], A[0] * sgn, A[1] * sgn, A[2] * sgn);
      }
      for (let i = 0; i < seg; i++) this.tri(ci, b0 + i, b0 + i + 1);
    };
    if (caps === 'both' || caps === 'bottom') cap(0, r, -1);
    if (caps === 'both' || caps === 'top') cap(h, r2, 1);
    return this;
  }

  // Ellipsoid.
  sphere(cx, cy, cz, rx, ry, rz, segW, segH, mat) {
    this.use(mat);
    const base = this.n;
    for (let j = 0; j <= segH; j++) {
      const ph = (j / segH) * Math.PI, sp = Math.sin(ph), cp = Math.cos(ph);
      for (let i = 0; i <= segW; i++) {
        const th = (i / segW) * Math.PI * 2;
        const ux = sp * Math.cos(th), uy = cp, uz = sp * Math.sin(th);
        let nx = ux / rx, ny = uy / ry, nz = uz / rz;
        const l = Math.hypot(nx, ny, nz) || 1;
        this.v(cx + ux * rx, cy + uy * ry, cz + uz * rz, nx / l, ny / l, nz / l);
      }
    }
    const w = segW + 1;
    for (let j = 0; j < segH; j++) for (let i = 0; i < segW; i++) {
      const a = base + j * w + i;
      if (j > 0) this.tri(a, a + w, a + 1);
      if (j < segH - 1) this.tri(a + 1, a + w, a + w + 1);
    }
    return this;
  }

  // Surface of revolution around +Y. profile: [[r, y], ...] bottom to top.
  lathe(x, y, z, profile, seg, mat, flat) {
    this.use(mat);
    const np = profile.length;
    const segN = [];
    for (let i = 0; i < np - 1; i++) {
      const dr = profile[i + 1][0] - profile[i][0], dy = profile[i + 1][1] - profile[i][1];
      const l = Math.hypot(dr, dy) || 1;
      segN.push([dy / l, -dr / l]);
    }
    const vN = (i, k) => {
      const a = segN[Math.max(0, i - 1)], b = segN[Math.min(np - 2, i)];
      const nx = a[0] + b[0], ny = a[1] + b[1], l = Math.hypot(nx, ny) || 1;
      return [nx / l, ny / l];
    };
    const ring = (i, n) => {
      const b = this.n;
      for (let s = 0; s <= seg; s++) {
        const t = (s / seg) * Math.PI * 2, cs = Math.cos(t), sn = Math.sin(t);
        this.v(x + cs * profile[i][0], y + profile[i][1], z + sn * profile[i][0], cs * n[0], n[1], sn * n[0]);
      }
      return b;
    };
    for (let i = 0; i < np - 1; i++) {
      let b0, b1;
      if (flat) { b0 = ring(i, segN[i]); b1 = ring(i + 1, segN[i]); }
      else { b0 = ring(i, vN(i)); b1 = ring(i + 1, vN(i + 1)); }
      for (let s = 0; s < seg; s++) this.quadI(b0 + s, b0 + s + 1, b1 + s + 1, b1 + s);
    }
    return this;
  }

  // Tube swept along a polyline (array of [x, y, z]). opts: caps (bool), closed (bool), radii (per point scale)
  tube(path, radius, seg, mat, opts) {
    const o = opts || {};
    this.use(mat);
    const n = path.length;
    const pts = path.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
    const tang = [];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      tang.push(new THREE.Vector3().subVectors(b, a).normalize());
    }
    const nrm = new THREE.Vector3();
    const t0 = tang[0];
    nrm.set(Math.abs(t0.y) < 0.9 ? 0 : 1, Math.abs(t0.y) < 0.9 ? 1 : 0, 0);
    nrm.addScaledVector(t0, -nrm.dot(t0)).normalize();
    const base = this.n;
    const bin = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const t = tang[i];
      nrm.addScaledVector(t, -nrm.dot(t)).normalize();
      bin.crossVectors(t, nrm).normalize();
      const rr = radius * (o.radii ? o.radii[i] : 1);
      for (let s = 0; s <= seg; s++) {
        const a = (s / seg) * Math.PI * 2, cs = Math.cos(a), sn = Math.sin(a);
        const dx = nrm.x * cs + bin.x * sn, dy = nrm.y * cs + bin.y * sn, dz = nrm.z * cs + bin.z * sn;
        this.v(pts[i].x + dx * rr, pts[i].y + dy * rr, pts[i].z + dz * rr, dx, dy, dz);
      }
    }
    const w = seg + 1;
    for (let i = 0; i < n - 1; i++) for (let s = 0; s < seg; s++) {
      const a = base + i * w + s;
      this.quadI(a, a + 1, a + w + 1, a + w);
    }
    if (o.caps) {
      for (const end of [0, n - 1]) {
        const t = tang[end];
        const sgn = end === 0 ? -1 : 1;
        const ci = this.v(pts[end].x, pts[end].y, pts[end].z, t.x * sgn, t.y * sgn, t.z * sgn);
        const b0 = this.n;
        const rr = radius * (o.radii ? o.radii[end] : 1);
        for (let s = 0; s <= seg; s++) {
          const a = (s / seg) * Math.PI * 2, cs = Math.cos(a), sn = Math.sin(a);
          const dx = nrm.x * cs + bin.x * sn, dy = nrm.y * cs + bin.y * sn, dz = nrm.z * cs + bin.z * sn;
          this.v(pts[end].x + dx * rr, pts[end].y + dy * rr, pts[end].z + dz * rr, t.x * sgn, t.y * sgn, t.z * sgn);
        }
        for (let s = 0; s < seg; s++) this.tri(ci, b0 + s, b0 + s + 1);
      }
    }
    return this;
  }

  // Torus around +Y (use at() to orient).
  torus(cx, cy, cz, R, r, segR, segr, mat) {
    this.use(mat);
    const base = this.n;
    for (let i = 0; i <= segR; i++) {
      const u = (i / segR) * Math.PI * 2, cu = Math.cos(u), su = Math.sin(u);
      for (let j = 0; j <= segr; j++) {
        const v = (j / segr) * Math.PI * 2, cv = Math.cos(v), sv = Math.sin(v);
        this.v(cx + (R + r * cv) * cu, cy + r * sv, cz + (R + r * cv) * su, cv * cu, sv, cv * su);
      }
    }
    const w = segr + 1;
    for (let i = 0; i < segR; i++) for (let j = 0; j < segr; j++) {
      const a = base + i * w + j;
      this.quadI(a, a + w, a + w + 1, a + 1);
    }
    return this;
  }

  // Flat quad from four corners (counter-clockwise seen from the front).
  quad(p0, p1, p2, p3, mat, doubleSided) {
    this.use(mat);
    const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
    const vx = p3[0] - p0[0], vy = p3[1] - p0[1], vz = p3[2] - p0[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const i0 = this.v(p0[0], p0[1], p0[2], nx, ny, nz);
    const i1 = this.v(p1[0], p1[1], p1[2], nx, ny, nz);
    const i2 = this.v(p2[0], p2[1], p2[2], nx, ny, nz);
    const i3 = this.v(p3[0], p3[1], p3[2], nx, ny, nz);
    this.quadI(i0, i1, i2, i3);
    if (doubleSided) {
      const j0 = this.v(p0[0], p0[1], p0[2], -nx, -ny, -nz);
      const j1 = this.v(p1[0], p1[1], p1[2], -nx, -ny, -nz);
      const j2 = this.v(p2[0], p2[1], p2[2], -nx, -ny, -nz);
      const j3 = this.v(p3[0], p3[1], p3[2], -nx, -ny, -nz);
      this.quadI(j0, j1, j2, j3);
    }
    return this;
  }

  // Extrude a 2D outline (array of [x, y], counter-clockwise) along +Z from z0 to z1.
  extrude(shape, z0, z1, mat, capMat) {
    const n = shape.length;
    const area = THREE.ShapeUtils.area(shape);
    const shp = area < 0 ? shape.slice().reverse() : shape;
    for (let i = 0; i < n; i++) {
      const a = shp[i], b = shp[(i + 1) % n];
      const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
      this.use(mat);
      const i0 = this.v(a[0], a[1], z0, dy / l, -dx / l, 0);
      const i1 = this.v(b[0], b[1], z0, dy / l, -dx / l, 0);
      const i2 = this.v(b[0], b[1], z1, dy / l, -dx / l, 0);
      const i3 = this.v(a[0], a[1], z1, dy / l, -dx / l, 0);
      this.quadI(i0, i1, i2, i3);
    }
    const tris = THREE.ShapeUtils.triangulateShape(shp.map((p) => new THREE.Vector2(p[0], p[1])), []);
    this.use(capMat || mat);
    for (const [z, sgn] of [[z0, -1], [z1, 1]]) {
      const b0 = this.n;
      for (const p of shp) this.v(p[0], p[1], z, 0, 0, sgn);
      for (const t of tris) this.tri(b0 + t[0], b0 + t[1], b0 + t[2]);
    }
    return this;
  }

  // Soft contact shadow on the deck under a prop.
  shadow(cx, cz, sx, sz, strength, y) {
    if (!this.contact) return this;
    const yy = y === undefined ? 0.064 : y;
    const q = this.contact;
    const base = q.n;
    const pts = [[cx - sx / 2, cz - sz / 2], [cx + sx / 2, cz - sz / 2], [cx + sx / 2, cz + sz / 2], [cx - sx / 2, cz + sz / 2]];
    const uvs = [[0, 0], [1, 0], [1, 1], [0, 1]];
    for (let i = 0; i < 4; i++) q.dv(pts[i][0], yy, pts[i][1], uvs[i][0], uvs[i][1], 1, 1, 1, -strength);
    q.quadI(base, base + 1, base + 2, base + 3);
    return this;
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.done(), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nrm.done(), 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col.done(), 4, true));
    g.setAttribute('aMat', new THREE.BufferAttribute(this.mat.done(), 4, true));
    if (this.hasUV) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.uvs), 2));
    g.setIndex(new THREE.BufferAttribute(this.idx.done(), 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

function faceKey(nx, ny, nz) {
  if (nx > 0) return 'east'; if (nx < 0) return 'west';
  if (ny > 0) return 'top'; if (ny < 0) return 'bottom';
  return nz > 0 ? 'south' : 'north';
}

// Decal batch: position + uv + colour/emissive (or shadow strength when alpha < 0).
export class DecalBatch {
  constructor() { this.pos = new Grow(Float32Array, 1024); this.uv = new Grow(Float32Array, 1024); this.col = new Grow(Float32Array, 1024); this.idx = new Grow(Uint32Array, 2048); this.n = 0; }
  dv(x, y, z, u, v, r, g, b, a) {
    const p = this.pos, t = this.uv, c = this.col;
    p.need(3); t.need(2); c.need(4);
    p.a[p.n++] = x; p.a[p.n++] = y; p.a[p.n++] = z;
    t.a[t.n++] = u; t.a[t.n++] = v;
    c.a[c.n++] = r; c.a[c.n++] = g; c.a[c.n++] = b; c.a[c.n++] = a;
    return this.n++;
  }
  quadI(a, b, c, d) { const i = this.idx; i.need(6); i.a[i.n++] = a; i.a[i.n++] = b; i.a[i.n++] = c; i.a[i.n++] = a; i.a[i.n++] = c; i.a[i.n++] = d; }
  // Rectangle with corners in counter-clockwise order (seen from the front), uv rect in the atlas.
  // uv = [u0, vTop, u1, vBottom] in canvas space (v = 0 is the top row of the canvas).
  // p0..p3 are the bottom-left, bottom-right, top-right, top-left corners seen from the front.
  rect(p0, p1, p2, p3, uv, r, g, b, a) {
    const base = this.n;
    this.dv(p0[0], p0[1], p0[2], uv[0], uv[3], r, g, b, a);
    this.dv(p1[0], p1[1], p1[2], uv[2], uv[3], r, g, b, a);
    this.dv(p2[0], p2[1], p2[2], uv[2], uv[1], r, g, b, a);
    this.dv(p3[0], p3[1], p3[2], uv[0], uv[1], r, g, b, a);
    this.quadI(base, base + 1, base + 2, base + 3);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.done(), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv.done(), 2));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col.done(), 4));
    g.setIndex(new THREE.BufferAttribute(this.idx.done(), 1));
    g.computeBoundingSphere();
    return g;
  }
}
