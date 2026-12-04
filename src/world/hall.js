// The natatorium: walls with glowing frosted windows, the arched roof with skylights and
// trusses, hanging lamps, doors, the spectator stands, banners and the scoreboard.
import { DECK_Y, HALL } from '../core/config.js';
import { LAYER } from '../core/layers.js';
import { MAT } from './materials.js';

export const ROOF_Z = [-26, -24.5, -21.5, -18.5, -15.5, -12.5, -9.5, -6.5, -3.5, -0.5, 2.5, 5.5, 8.5, 11.5, 14.5, 17.5, 20.5, 22];
export const RIBS = [];
for (let x = -72; x <= 64.01; x += 8) RIBS.push(x);
export const BAYS = [HALL.minX, ...RIBS, HALL.maxX];
export const ZBAYS = [-26, -18, -10, -2, 6, 14, 22];
export const roofY = (z) => HALL.wallH + (HALL.ridgeH - HALL.wallH) * (1 - Math.pow((z - HALL.ridgeZ) / 24, 2));

const T = 0.4;
const GLOW_S = [5.4, 4.8, 4.0];   // sunlit south windows: warm
const GLOW_N = [1.7, 2.1, 2.7];   // north clerestory: cool sky
const GLOW_W = [2.5, 2.8, 3.2];
const GLOW_E = [2.0, 2.3, 2.8];
const GLOW_SKY = [4.4, 4.5, 4.8];
const GLOW_DOOR = [2.4, 2.6, 2.9];

export function buildHall(w) {
  const shell = w.batch('hallShell');
  const roof = w.batch('roof');
  const x0 = HALL.minX, x1 = HALL.maxX, z0 = HALL.minZ, z1 = HALL.maxZ;
  const first = RIBS[0], last = RIBS[RIBS.length - 1];

  // ---------------- south wall: tall windows ----------------
  shell.boxMM(x0, DECK_Y - 0.1, z1, x1, 1.2, z1 + T, MAT.wallLow);
  shell.boxMM(x0, 11.2, z1, x1, HALL.wallH + 0.6, z1 + T, MAT.wallHigh);
  shell.boxMM(x0, 1.2, z1, first - 0.4, 11.2, z1 + T, MAT.wallHigh);
  shell.boxMM(last + 0.4, 1.2, z1, x1, 11.2, z1 + T, MAT.wallHigh);
  for (const x of RIBS) {
    shell.boxMM(x - 0.4, 1.2, z1, x + 0.4, 11.2, z1 + T, MAT.wallHigh);
    shell.boxMM(x - 0.3, DECK_Y, z1 - 0.55, x + 0.3, HALL.wallH, z1 - 0.05, MAT.concrete);
  }
  for (let i = 0; i < RIBS.length - 1; i++) {
    const xa = RIBS[i] + 0.4, xb = RIBS[i + 1] - 0.4;
    w.pane([xa, 1.2, z1 + 0.12], [xb, 1.2, z1 + 0.12], [xb, 11.2, z1 + 0.12], [xa, 11.2, z1 + 0.12], GLOW_S, [0, 0, -1]);
    for (let k = 1; k < 4; k++) { const x = xa + (xb - xa) * k / 4; shell.boxMM(x - 0.035, 1.2, z1 - 0.02, x + 0.035, 11.2, z1 + 0.14, MAT.mullion); }
    for (let k = 1; k < 4; k++) { const y = 1.2 + 2.5 * k; shell.boxMM(xa, y - 0.035, z1 - 0.02, xb, y + 0.035, z1 + 0.14, MAT.mullion); }
  }

  // ---------------- north wall: clerestory above the stands ----------------
  shell.boxMM(x0, DECK_Y - 0.1, z0 - T, x1, 4.6, z0, MAT.wallLow);
  shell.boxMM(x0, 4.6, z0 - T, x1, 8.5, z0, MAT.wallHigh);
  shell.boxMM(x0, 12.5, z0 - T, x1, HALL.wallH + 0.6, z0, MAT.wallHigh);
  shell.boxMM(x0, 8.5, z0 - T, first - 0.4, 12.5, z0, MAT.wallHigh);
  shell.boxMM(last + 0.4, 8.5, z0 - T, x1, 12.5, z0, MAT.wallHigh);
  for (const x of RIBS) {
    shell.boxMM(x - 0.4, 8.5, z0 - T, x + 0.4, 12.5, z0, MAT.wallHigh);
    shell.boxMM(x - 0.3, DECK_Y, z0 + 0.05, x + 0.3, HALL.wallH, z0 + 0.55, MAT.concrete);
  }
  for (let i = 0; i < RIBS.length - 1; i++) {
    const xa = RIBS[i] + 0.4, xb = RIBS[i + 1] - 0.4;
    w.pane([xa, 8.5, z0 - 0.12], [xb, 8.5, z0 - 0.12], [xb, 12.5, z0 - 0.12], [xa, 12.5, z0 - 0.12], GLOW_N, [0, 0, 1]);
    for (let k = 1; k < 4; k++) { const x = xa + (xb - xa) * k / 4; shell.boxMM(x - 0.035, 8.5, z0 - 0.14, x + 0.035, 12.5, z0 + 0.02, MAT.mullion); }
    shell.boxMM(xa, 10.47, z0 - 0.14, xb, 10.53, z0 + 0.02, MAT.mullion);
  }

  // ---------------- west / east end walls ----------------
  const endWall = (x, face, lowTop, winBot, winTop, glow) => {
    const xi = x, xo = x + (face > 0 ? -T : T);
    const xa = Math.min(xi, xo), xb = Math.max(xi, xo);
    shell.boxMM(xa, DECK_Y - 0.1, z0, xb, lowTop, z1, MAT.wallLow);
    shell.boxMM(xa, lowTop, z0, xb, winBot, z1, MAT.wallHigh);
    for (let i = 0; i < ZBAYS.length; i++) {
      const za = ZBAYS[i], zb = i + 1 < ZBAYS.length ? ZBAYS[i + 1] : z1;
      shell.boxMM(xa, winBot, za - 0.4, xb, winTop, za + 0.4, MAT.wallHigh);
      if (i + 1 < ZBAYS.length) {
        const ga = za + 0.4, gb = zb - 0.4, gx = xi - face * 0.12;
        w.pane([gx, winBot, ga], [gx, winBot, gb], [gx, winTop, gb], [gx, winTop, ga], glow, [face, 0, 0]);
        for (let k = 1; k < 4; k++) { const z = ga + (gb - ga) * k / 4; shell.boxMM(gx - 0.08, winBot, z - 0.035, gx + 0.08, winTop, z + 0.035, MAT.mullion); }
        const mid = (winBot + winTop) / 2;
        shell.boxMM(gx - 0.08, mid - 0.035, ga, gx + 0.08, mid + 0.035, gb, MAT.mullion);
      }
    }
    // gable following the roof arch
    for (let i = 0; i < ROOF_Z.length - 1; i++) {
      const za = ROOF_Z[i], zb = ROOF_Z[i + 1];
      shell.quad([xi, winTop, za], [xi, winTop, zb], [xi, roofY(zb), zb], [xi, roofY(za), za], MAT.wallHigh, true);
    }
  };
  endWall(x0, 1, 3.0, 3.0, 12.0, GLOW_W);
  endWall(x1, -1, 3.0, 9.5, 12.5, GLOW_E);

  // ---------------- arched roof with skylights ----------------
  for (let j = 0; j < BAYS.length - 1; j++) {
    const xa = BAYS[j], xb = BAYS[j + 1];
    for (let i = 0; i < ROOF_Z.length - 1; i++) {
      const za = ROOF_Z[i], zb = ROOF_Z[i + 1], ya = roofY(za), yb = roofY(zb);
      if (i === 8 && j % 2 === 1) {
        w.pane([xa + 0.6, ya - 0.02, za + 0.3], [xb - 0.6, ya - 0.02, za + 0.3], [xb - 0.6, yb - 0.02, zb - 0.3], [xa + 0.6, yb - 0.02, zb - 0.3], GLOW_SKY, [0, -1, 0]);
        // curb around the opening
        roof.boxMM(xa, ya - 0.25, za + 0.2, xa + 0.6, ya + 0.1, zb - 0.2, MAT.wallHigh);
        roof.boxMM(xb - 0.6, ya - 0.25, za + 0.2, xb, ya + 0.1, zb - 0.2, MAT.wallHigh);
        roof.boxMM(xa, ya - 0.25, za, xb, ya + 0.1, za + 0.3, MAT.wallHigh);
        roof.boxMM(xa, yb - 0.25, zb - 0.3, xb, yb + 0.1, zb, MAT.wallHigh);
        const xm = (xa + xb) / 2;
        roof.boxMM(xm - 0.04, ya - 0.08, za + 0.3, xm + 0.04, yb - 0.02, zb - 0.3, MAT.mullion);
      } else {
        roof.quad([xa, ya, za], [xb, ya, za], [xb, yb, zb], [xa, yb, zb], MAT.ceiling);
      }
    }
  }
  // purlins
  for (let i = 1; i < ROOF_Z.length - 1; i += 2) {
    const z = ROOF_Z[i], y = roofY(z) - 0.1;
    roof.boxMM(x0, y - 0.12, z - 0.07, x1, y + 0.08, z + 0.07, MAT.truss);
  }

  // ---------------- trusses and lamps ----------------
  const chordY = 13.25;
  for (const x of RIBS) {
    for (let i = 0; i < ROOF_Z.length - 1; i++) {
      const za = ROOF_Z[i], zb = ROOF_Z[i + 1];
      const ya = roofY(za) - 0.3, yb = roofY(zb) - 0.3;
      const dy = yb - ya, dz = zb - za, len = Math.hypot(dy, dz);
      roof.at(x, (ya + yb) / 2, (za + zb) / 2, Math.atan2(-dy, dz), 0, 0, (b) => b.box(0, 0, 0, 0.22, 0.5, len + 0.04, MAT.truss));
    }
    roof.tube([[x, chordY, -20], [x, chordY, 16]], 0.07, 6, MAT.truss);
    let prev = null;
    for (let i = 0; i < ROOF_Z.length; i++) {
      const z = ROOF_Z[i], top = roofY(z) - 0.55;
      if (z < -20 || z > 16 || top - chordY < 0.25) { prev = null; continue; }
      roof.tube([[x, chordY, z], [x, top, z]], 0.035, 5, MAT.truss);
      if (prev !== null) roof.tube([[x, chordY, prev], [x, top, z]], 0.03, 5, MAT.truss);
      prev = z;
    }
    for (const z of [-14, -2, 10]) {
      const top = roofY(z) - 0.55, ly = 12.0;
      roof.tube([[x, top, z], [x, ly + 0.22, z]], 0.02, 5, MAT.steelDark);
      roof.cyl(x, ly, z, 0.44, 0.22, 12, MAT.steelDark, { r2: 0.16, caps: 'top', capMat: MAT.lamp });
      roof.cyl(x, ly - 0.014, z, 0.4, 0.014, 12, MAT.lamp, { caps: 'bottom' });
    }
  }

  // ---------------- doors ----------------
  const door = (x, z, dir, width) => {
    // dir: 's' wall at +z side facing -z, 'n' facing +z, 'e' facing -x, 'w' facing +x
    const b = shell;
    const h = 2.25, d = 0.08;
    const along = (dir === 's' || dir === 'n') ? [1, 0, 0] : [0, 0, 1];
    const out = { s: [0, 0, -1], n: [0, 0, 1], e: [-1, 0, 0], w: [1, 0, 0] }[dir];
    const P = (u, y, o) => [x + along[0] * u + out[0] * o, DECK_Y + y, z + along[2] * u + out[2] * o];
    const fr = 0.09;
    const bx = (u0, u1, y0, y1, o0, o1, mat) => {
      const a = P(u0, y0, o0), c = P(u1, y1, o1);
      b.boxMM(Math.min(a[0], c[0]), a[1], Math.min(a[2], c[2]), Math.max(a[0], c[0]), c[1], Math.max(a[2], c[2]), mat);
    };
    bx(-width / 2 - fr, -width / 2, 0, h + fr, 0, d, MAT.mullion);
    bx(width / 2, width / 2 + fr, 0, h + fr, 0, d, MAT.mullion);
    bx(-width / 2, width / 2, h, h + fr, 0, d, MAT.mullion);
    for (const s of [-1, 1]) {
      const u0 = s < 0 ? -width / 2 + 0.02 : 0.02, u1 = s < 0 ? -0.02 : width / 2 - 0.02;
      w.pane(P(u0, 0.12, 0.03), P(u1, 0.12, 0.03), P(u1, h - 0.02, 0.03), P(u0, h - 0.02, 0.03), GLOW_DOOR, out);
      bx(u0, u1, 0, 0.12, 0, d * 0.6, MAT.steel);
      bx(s < 0 ? -0.16 : 0.07, s < 0 ? -0.07 : 0.16, 0.95, 1.05, d * 0.6, d * 1.6, MAT.steel);
    }
    const c = P(0, h + 0.45, 0.02);
    const R = [out[2], 0, -out[0]];   // right = up x facing
    w.decal('sExit', c, R, [0, 1, 0], 0.9, 0.34, [1, 1, 1], 2.2);
  };
  door(-74.2, z1, 's', 1.9);
  door(67.2, z1, 's', 1.9);
  door(-74.2, z0, 'n', 1.9);
  door(67.2, z0, 'n', 1.9);
  door(x1, -21.5, 'e', 1.9);

  // ---------------- spectator stands (north side of the competition pool) ----------------
  const bl = w.batch('bleachers');
  const seats = w.batch('bleacherSeats', LAYER.DETAIL);
  const bx0 = -30, bx1 = 30, zf = -16.5, rows = 10, rd = 0.9, rh = 0.42, y0r = 0.48;
  const aisles = [-24, -12, 0, 12, 24];
  for (let i = 0; i < rows; i++) {
    const y = y0r + rh * i, za = zf - rd * i, zb = za - rd;
    bl.boxMM(bx0, DECK_Y, zb, bx1, y, za, MAT.concrete, { no: 'b' });
    for (let x = bx0 + 0.4; x < bx1 - 0.3; x += 0.56) {
      if (aisles.some((a) => Math.abs(x + 0.23 - a) < 0.75)) continue;
      const mat = ((Math.floor((x + 30) / 6) + i) % 2 === 0) ? MAT.blue : MAT.blueLight;
      seats.box(x + 0.23, y + 0.40, za - 0.50, 0.46, 0.05, 0.40, mat, { no: 'b' });
      seats.box(x + 0.23, y + 0.62, za - 0.72, 0.46, 0.36, 0.05, mat);
    }
    w.addWalk(bx0, bx1, zb, za, y);
    // seat blocks are solid
    let seg = bx0;
    for (const a of aisles.concat([bx1 + 1])) {
      const a0 = a - 0.6, a1 = a + 0.6;
      if (a0 > seg) w.addWall(seg, a0, zb + 0.02, za - 0.42, y, y + 0.8);
      seg = a1;
    }
  }
  bl.boxMM(bx0, DECK_Y, z0, bx1, y0r + rh * (rows - 1) + 1.15, zf - rd * rows, MAT.concrete);
  bl.boxMM(bx0 - 0.25, DECK_Y, z0, bx0, y0r + rh * (rows - 1) + 1.15, zf, MAT.concrete);
  bl.boxMM(bx1, DECK_Y, z0, bx1 + 0.25, y0r + rh * (rows - 1) + 1.15, zf, MAT.concrete);
  const topY = y0r + rh * (rows - 1) + 1.15;
  w.addWall(bx0, bx1, z0, zf - rd * rows + 0.3, 0, topY + 3);
  w.addWall(bx0 - 0.25, bx0, z0, zf, 0, topY);
  w.addWall(bx1, bx1 + 0.25, z0, zf, 0, topY);
  // aisles are ramps
  for (const a of aisles) w.addWalk(a - 0.6, a + 0.6, zf - rd * rows, zf, y0r + rh * (rows - 1), y0r, 'z');
  // top rail
  bl.tube([[bx0, topY + 0.05, zf - rd * rows + 0.15], [bx1, topY + 0.05, zf - rd * rows + 0.15]], 0.03, 6, MAT.steel);

  // ---------------- banners ----------------
  const ban = w.batch('banners');
  const bannerDefs = [[-56, 'banner1', MAT.fabricBlue], [-40, 'banner2', MAT.fabricRed], [-24, 'banner3', MAT.fabricBlue], [-8, 'banner4', MAT.fabricTeal],
    [8, 'banner1', MAT.fabricRed], [24, 'banner2', MAT.fabricBlue], [40, 'banner3', MAT.fabricOrange], [56, 'banner4', MAT.fabricBlueDark || MAT.fabricBlue]];
  for (const [x, name, mat] of bannerDefs) {
    const z = -8.5, yt = 12.9, h = 4.2, wd = 1.7;
    ban.box(x, yt - h / 2, z, wd, h, 0.02, mat);
    ban.tube([[x - wd / 2 - 0.1, yt + 0.05, z], [x + wd / 2 + 0.1, yt + 0.05, z]], 0.025, 6, MAT.steel);
    ban.tube([[x - wd / 2, yt + 0.05, z], [x - wd / 2, roofY(z) - 0.5, z]], 0.008, 4, MAT.steelDark);
    ban.tube([[x + wd / 2, yt + 0.05, z], [x + wd / 2, roofY(z) - 0.5, z]], 0.008, 4, MAT.steelDark);
    w.decal(name, [x, yt - 0.75, z + 0.012], [1, 0, 0], [0, 1, 0], wd * 0.86, wd * 0.86 * 0.37, [1, 1, 1], 1);
    w.decal(name, [x, yt - 0.75, z - 0.012], [-1, 0, 0], [0, 1, 0], wd * 0.86, wd * 0.86 * 0.37, [1, 1, 1], 1);
  }

  // ---------------- pennant strings across the hall ----------------
  const pen = w.batch('pennants', LAYER.DETAIL, { mat: 'pennant', uv: true });
  pen.hasUV = true;
  const cols = [MAT.fabricBlue, MAT.fabricWhite, MAT.fabricRed, MAT.fabricYellow, MAT.fabricGreen];
  const string = (x, y, za, zb, sag) => {
    const n = 24, pts = [];
    for (let i = 0; i <= n; i++) { const t = i / n; pts.push([x, y - sag * 4 * t * (1 - t), za + (zb - za) * t]); }
    pen.tube(pts, 0.006, 4, MAT.white);
    const count = Math.floor(Math.abs(zb - za) / 0.5);
    for (let i = 0; i < count; i++) {
      const t0 = (i + 0.12) / count, t1 = (i + 0.88) / count, tm = (i + 0.5) / count;
      const f = (t) => [x, y - sag * 4 * t * (1 - t), za + (zb - za) * t];
      const a = f(t0), b2 = f(t1), c = f(tm);
      pen.use(cols[i % cols.length]);
      const i0 = pen.vuv(a[0], a[1], a[2], 1, 0, 0, 0, 0);
      const i1 = pen.vuv(b2[0], b2[1], b2[2], 1, 0, 0, 1, 0);
      const i2 = pen.vuv(c[0], c[1] - 0.42, c[2], 1, 0, 0, 0.5, 1);
      pen.tri(i0, i1, i2);
    }
  };
  string(-40, 10.2, -25.5, 21.5, 0.9);
  string(-8, 10.2, -25.5, 21.5, 0.9);
  string(24, 10.2, -25.5, 21.5, 0.9);
  string(56, 10.2, -25.5, 21.5, 0.9);

  // ---------------- scoreboard (east wall) ----------------
  shell.boxMM(x1 - 0.25, 4.9, -6.4, x1, 8.3, 6.4, MAT.black);
  shell.boxMM(x1 - 0.3, 4.8, -6.5, x1, 4.92, 6.5, MAT.steelDark);
  shell.boxMM(x1 - 0.3, 8.28, -6.5, x1, 8.4, 6.5, MAT.steelDark);
  w.boardDecals.rect([x1 - 0.26, 5.0, -6.2], [x1 - 0.26, 5.0, 6.2], [x1 - 0.26, 8.2, 6.2], [x1 - 0.26, 8.2, -6.2], [0, 0, 1, 1], 1, 1, 1, 3.2);
  w.wallDecal('title', x0 + 0.02, 13.6, -2, 22, 2.2, 'x+', [1, 1, 1], 1.6);
  w.wallDecal('title', 0, 6.75, z0 + 0.02, 26, 2.6, 'z+', [1, 1, 1], 1.6);
}
