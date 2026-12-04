// Canvas-drawn atlas for every printed thing in the hall: lane numbers, depth markers,
// signs, banners, clock faces. Packed with a simple shelf packer.
import * as THREE from '../../vendor/three.min.js';

const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';

function rr(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

export class Atlas {
  constructor(size) {
    this.size = size;
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = size;
    this.ctx = this.canvas.getContext('2d');
    this.x = 2; this.y = 2; this.rowH = 0;
    this.rects = {};
  }
  add(name, w, h, draw) {
    if (this.x + w + 2 > this.size) { this.x = 2; this.y += this.rowH + 4; this.rowH = 0; }
    const c = this.ctx;
    c.save();
    c.translate(this.x, this.y);
    c.beginPath(); c.rect(0, 0, w, h); c.clip();
    draw(c, w, h);
    c.restore();
    const s = this.size;
    const r = { uv: [this.x / s, this.y / s, (this.x + w) / s, (this.y + h) / s], w, h };
    this.rects[name] = r;
    this.x += w + 4;
    this.rowH = Math.max(this.rowH, h);
    return r;
  }
  get(name) {
    const r = this.rects[name];
    if (!r) throw new Error('atlas: missing ' + name);
    return r;
  }
  texture() {
    const t = new THREE.CanvasTexture(this.canvas);
    t.flipY = false;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  }
}

export function buildAtlas() {
  const a = new Atlas(2048);
  const font = (px, weight) => `${weight || 700} ${px}px ${FONT}`;
  const center = (c, str, w, h, px, color, weight) => {
    c.fillStyle = color;
    c.font = font(px, weight);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(str, w / 2, h / 2 + px * 0.05);
  };

  // lane numbers
  for (let i = 1; i <= 10; i++) {
    a.add('num' + i, 96, 96, (c, w, h) => {
      c.fillStyle = '#1752c4'; rr(c, 3, 3, w - 6, h - 6, 14); c.fill();
      c.strokeStyle = '#ffffff'; c.lineWidth = 5; c.stroke();
      center(c, String(i), w, h, 62, '#ffffff');
    });
  }
  // depth markers (dark text on a pale plate, for the deck)
  const depths = [['1.1 m', 'd11'], ['1.5 m', 'd15'], ['2.2 m', 'd22'], ['2.6 m', 'd26'], ['3.0 m', 'd30'], ['5.0 m', 'd50']];
  for (const [s, n] of depths) {
    a.add(n, 224, 96, (c, w, h) => {
      c.fillStyle = '#f4f6f8'; rr(c, 3, 3, w - 6, h - 6, 12); c.fill();
      c.strokeStyle = '#17408f'; c.lineWidth = 6; c.stroke();
      center(c, s, w, h, 54, '#12357c');
    });
  }
  // deck lettering
  const deckText = (name, str, w, px) => a.add(name, w, 96, (c, w2, h) => center(c, str, w2, h, px, '#17408f', 800));
  deckText('deepEnd', 'DEEP END', 420, 64);
  deckText('shallowEnd', 'SHALLOW END', 560, 64);
  deckText('noDiving', 'NO DIVING', 460, 64);
  deckText('warmUp', 'WARM-UP POOL', 560, 60);
  deckText('compPool', 'COMPETITION POOL', 700, 60);
  deckText('diveWell', 'DIVING WELL', 500, 64);
  deckText('m50', '50 m', 200, 64);
  deckText('m25', '25 m', 200, 64);
  // wall signs
  const sign = (name, str, w, h, bg, fg, px) => a.add(name, w, h, (c) => {
    c.fillStyle = bg; rr(c, 3, 3, w - 6, h - 6, 16); c.fill();
    c.strokeStyle = fg; c.lineWidth = 5; c.stroke();
    center(c, str, w, h, px, fg);
  });
  sign('sExit', 'EXIT', 256, 96, '#0c8a43', '#ffffff', 60);
  sign('sShowers', 'SHOWERS', 360, 96, '#1752c4', '#ffffff', 52);
  sign('sLockers', 'LOCKERS', 360, 96, '#1752c4', '#ffffff', 52);
  sign('sFirstAid', 'FIRST AID', 360, 96, '#0c8a43', '#ffffff', 52);
  sign('sAED', 'AED', 200, 96, '#0c8a43', '#ffffff', 58);
  sign('sNoRunning', 'NO RUNNING', 440, 96, '#d42a20', '#ffffff', 52);
  sign('sNoDiving', 'NO DIVING', 440, 96, '#d42a20', '#ffffff', 52);
  sign('sDeep', 'DEEP END  3.0 m', 560, 96, '#1752c4', '#ffffff', 50);
  sign('sShallow', 'SHALLOW END  1.1 m', 640, 96, '#1752c4', '#ffffff', 48);
  sign('sDive', 'DIVING', 360, 96, '#f2c21a', '#1a1a1a', 56);
  sign('sStaff', 'STAFF ONLY', 440, 96, '#2b3036', '#ffffff', 48);
  sign('sLane', 'LANE 5', 320, 96, '#1752c4', '#ffffff', 54);
  // pool rules board
  a.add('rules', 384, 512, (c, w, h) => {
    c.fillStyle = '#f7f8f9'; rr(c, 3, 3, w - 6, h - 6, 18); c.fill();
    c.fillStyle = '#1752c4'; rr(c, 3, 3, w - 6, 84, 18); c.fill();
    center(c, 'POOL RULES', w, 86, 44, '#ffffff');
    const rules = ['Shower before entering', 'No running on deck', 'No diving in shallow water', 'Children must be supervised', 'Swim within your lane', 'Do not hang on lane ropes', 'Glass containers prohibited', 'Report injuries to staff'];
    c.font = font(23, 600); c.textAlign = 'left'; c.fillStyle = '#20262d';
    rules.forEach((r, i) => {
      c.fillStyle = '#1752c4'; c.beginPath(); c.arc(30, 132 + i * 46, 6, 0, 6.3); c.fill();
      c.fillStyle = '#20262d'; c.fillText(r, 46, 140 + i * 46);
    });
  });
  // big wall lettering (transparent background)
  const big = (name, str, w, px, color) => a.add(name, w, px + 40, (c, w2, h) => center(c, str, w2, h, px, color || '#1752c4', 800));
  big('title', 'POOL 2 AQUATICS', 1400, 150);
  big('banner1', 'SWIM', 400, 150, '#ffffff');
  big('banner2', 'DIVE', 400, 150, '#ffffff');
  big('banner3', 'POOL 2', 460, 150, '#ffffff');
  big('banner4', 'AQUATICS', 620, 150, '#ffffff');
  big('flag1', '50 m', 300, 110, '#ffffff');
  big('flag2', '25 m', 300, 110, '#ffffff');
  // pace clock face
  a.add('clock', 256, 256, (c, w) => {
    const r = w / 2;
    c.fillStyle = '#f6f7f8'; c.beginPath(); c.arc(r, r, r - 4, 0, 6.3); c.fill();
    c.strokeStyle = '#20262d'; c.lineWidth = 8; c.stroke();
    c.fillStyle = '#20262d'; c.font = font(26); c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let i = 0; i < 60; i++) {
      const ang = (i / 60) * Math.PI * 2, big2 = i % 5 === 0;
      const r0 = r - (big2 ? 26 : 16), r1 = r - 10;
      c.lineWidth = big2 ? 4 : 2;
      c.beginPath(); c.moveTo(r + Math.sin(ang) * r0, r - Math.cos(ang) * r0); c.lineTo(r + Math.sin(ang) * r1, r - Math.cos(ang) * r1); c.stroke();
    }
    for (let i = 5; i <= 60; i += 5) {
      const ang = (i / 60) * Math.PI * 2;
      c.fillText(String(i), r + Math.sin(ang) * (r - 48), r - Math.cos(ang) * (r - 48));
    }
  });
  // arrow
  a.add('arrow', 160, 96, (c, w, h) => {
    c.fillStyle = '#17408f';
    c.beginPath(); c.moveTo(10, 36); c.lineTo(100, 36); c.lineTo(100, 12); c.lineTo(150, 48); c.lineTo(100, 84); c.lineTo(100, 60); c.lineTo(10, 60); c.closePath(); c.fill();
  });
  // wet-floor warning triangle
  a.add('warn', 128, 128, (c, w, h) => {
    c.fillStyle = '#16181b';
    c.beginPath(); c.moveTo(64, 8); c.lineTo(124, 116); c.lineTo(4, 116); c.closePath(); c.fill();
    c.fillStyle = '#f5c518';
    c.beginPath(); c.moveTo(64, 24); c.lineTo(108, 106); c.lineTo(20, 106); c.closePath(); c.fill();
    c.fillStyle = '#16181b';
    rr(c, 58, 44, 12, 38, 5); c.fill();
    c.beginPath(); c.arc(64, 94, 7, 0, 6.3); c.fill();
  });
  // vending machine front
  a.add('vend', 256, 448, (c, w, h) => {
    c.fillStyle = '#123a8f'; rr(c, 0, 0, w, h, 10); c.fill();
    c.fillStyle = '#dcecff'; rr(c, 14, 14, w - 28, 250, 6); c.fill();
    const cols = ['#e23b2e', '#f2c21a', '#2aa84a', '#1f6fd9', '#f28c1a', '#8e44ad'];
    for (let r = 0; r < 4; r++) for (let k = 0; k < 5; k++) {
      c.fillStyle = cols[(r * 2 + k) % cols.length];
      rr(c, 24 + k * 43, 24 + r * 60, 32, 48, 6); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.5)'; c.fillRect(28 + k * 43, 28 + r * 60, 8, 40);
    }
    c.fillStyle = '#0b1f4d'; rr(c, 14, 282, w - 28, 70, 6); c.fill();
    c.fillStyle = '#7fe0ff'; c.font = font(30); c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('COLD DRINKS', w / 2, 318);
    c.fillStyle = '#0a0d12'; rr(c, 40, 372, w - 80, 56, 6); c.fill();
  });
  return a;
}

// The LED scoreboard has its own small canvas so it can be redrawn while a race runs.
export class Scoreboard {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 768; this.canvas.height = 256;
    this.ctx = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.flipY = false;
    this.texture.generateMipmaps = false;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.last = '';
    this.draw('POOL 2 AQUATICS', 'WELCOME', '', '');
  }
  // title, big line, sub line 1, sub line 2
  draw(title, big, l1, l2) {
    const key = title + '|' + big + '|' + l1 + '|' + l2;
    if (key === this.last) return;
    this.last = key;
    const c = this.ctx, w = 768, h = 256;
    c.fillStyle = '#05070a'; c.fillRect(0, 0, w, h);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#ffb21a'; c.font = `700 38px ${FONT}`; c.fillText(title, w / 2, 36);
    c.fillStyle = '#39ff88'; c.font = `700 104px ${FONT}`; c.fillText(big, w / 2, 128);
    c.fillStyle = '#ffd23a'; c.font = `600 40px ${FONT}`;
    c.fillText(l1, w / 4 * 1.0, 216); c.fillText(l2, w / 4 * 3.0, 216);
    // LED dot mask
    c.fillStyle = 'rgba(0,0,0,0.28)';
    for (let y = 0; y < h; y += 4) c.fillRect(0, y, w, 1);
    for (let x = 0; x < w; x += 4) c.fillRect(x, 0, 1, h);
    this.texture.needsUpdate = true;
  }
}
