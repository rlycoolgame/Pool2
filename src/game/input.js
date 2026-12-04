// Input: a floating virtual stick on the left, look-drag on the right, on-screen buttons,
// plus keyboard + mouse on desktop. Everything is pointer-event based so it works the
// same on iPadOS Safari, Android and desktop browsers.
export class Input {
  constructor(stage, stickEl, knobEl) {
    this.stage = stage;
    this.stickEl = stickEl;
    this.knobEl = knobEl;
    this.move = { x: 0, y: 0 };
    this.lookX = 0; this.lookY = 0;
    this.jump = false;      // edge triggered, cleared by consume()
    this.dive = false;      // edge triggered
    this.flip = false;      // held
    this.jumpHeld = false;
    this.diveHeld = false;
    this.keys = {};
    this.moveId = null; this.lookId = null;
    this.stick = { x: 0, y: 0 };
    this.enabled = false;
    this.sensitivity = 1;
    this.onFirstGesture = null;
    this.radius = 62;

    const opt = { passive: false };
    stage.addEventListener('pointerdown', (e) => this.down(e), opt);
    stage.addEventListener('pointermove', (e) => this.moveP(e), opt);
    stage.addEventListener('pointerup', (e) => this.up(e), opt);
    stage.addEventListener('pointercancel', (e) => this.up(e), opt);
    stage.addEventListener('lostpointercapture', (e) => this.up(e), opt);
    stage.addEventListener('contextmenu', (e) => e.preventDefault());
    // stop iOS from scrolling / zooming / selecting while playing
    for (const ev of ['touchstart', 'touchmove', 'touchend']) {
      stage.addEventListener(ev, (e) => { if (this.enabled) e.preventDefault(); }, opt);
    }
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('dblclick', (e) => { if (this.enabled) e.preventDefault(); });

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys[e.code] = true;
      if (!this.enabled) return;
      if (e.code === 'Space') { this.jump = true; this.jumpHeld = true; e.preventDefault(); }
      if (e.code === 'KeyF' || e.code === 'KeyE' || e.code === 'Enter') { this.dive = true; this.diveHeld = true; }
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyQ') this.flip = true;
      if (e.code.startsWith('Arrow')) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => {
      this.keys[e.code] = false;
      if (e.code === 'Space') this.jumpHeld = false;
      if (e.code === 'KeyF' || e.code === 'KeyE' || e.code === 'Enter') this.diveHeld = false;
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyQ') this.flip = false;
    });
    window.addEventListener('blur', () => { this.keys = {}; this.flip = false; this.jumpHeld = false; this.diveHeld = false; this.releaseAll(); });
  }

  gesture() { if (this.onFirstGesture) { const f = this.onFirstGesture; this.onFirstGesture = null; f(); } }

  down(e) {
    this.gesture();
    // Buttons and menus handle their own input. Capturing the pointer here would retarget
    // their click event to the stage, so only presses that start on the view count.
    if (e.target && e.target !== this.stage && e.target.tagName !== 'CANVAS') return;
    if (!this.enabled) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const r = this.stage.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    if (x < r.width * 0.42 && this.moveId === null) {
      this.moveId = e.pointerId;
      this.sx = x; this.sy = y;
      this.stickEl.style.transform = `translate(${x}px, ${y}px)`;
      this.stickEl.classList.add('on');
      this.stick.x = this.stick.y = 0;
      this.knobEl.style.transform = 'translate(0px, 0px)';
    } else if (this.lookId === null) {
      this.lookId = e.pointerId;
      this.lx = x; this.ly = y;
    } else return;
    try { this.stage.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    e.preventDefault();
  }

  moveP(e) {
    if (!this.enabled) return;
    const r = this.stage.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    if (e.pointerId === this.moveId) {
      let dx = x - this.sx, dy = y - this.sy;
      const d = Math.hypot(dx, dy), R = this.radius;
      if (d > R) { dx *= R / d; dy *= R / d; }
      this.stick.x = dx / R; this.stick.y = -dy / R;
      this.knobEl.style.transform = `translate(${dx}px, ${dy}px)`;
    } else if (e.pointerId === this.lookId) {
      const k = (e.pointerType === 'mouse' ? 0.0042 : 0.0052) * this.sensitivity;
      this.lookX += (x - this.lx) * k;
      this.lookY += (y - this.ly) * k;
      this.lx = x; this.ly = y;
    } else return;
    e.preventDefault();
  }

  up(e) {
    if (e.pointerId === this.moveId) {
      this.moveId = null; this.stick.x = this.stick.y = 0;
      this.stickEl.classList.remove('on');
    } else if (e.pointerId === this.lookId) {
      this.lookId = null;
    }
  }

  releaseAll() { this.moveId = null; this.lookId = null; this.stick.x = this.stick.y = 0; this.stickEl.classList.remove('on'); }

  // Wire an on-screen button: onDown fires on press, onUp on release.
  button(el, onDown, onUp) {
    const d = (e) => {
      this.gesture();
      e.preventDefault(); e.stopPropagation();
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      el.classList.add('down');
      if (onDown) onDown();
    };
    const u = (e) => { e.preventDefault(); el.classList.remove('down'); if (onUp) onUp(); };
    el.addEventListener('pointerdown', d, { passive: false });
    el.addEventListener('pointerup', u, { passive: false });
    el.addEventListener('pointercancel', u, { passive: false });
    el.addEventListener('lostpointercapture', u);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // Call once per frame before reading.
  poll() {
    const k = this.keys;
    let x = this.stick.x, y = this.stick.y;
    if (!this.enabled) { x = 0; y = 0; }
    if (k.KeyW || k.ArrowUp) y += 1;
    if (k.KeyS || k.ArrowDown) y -= 1;
    if (k.KeyD || k.ArrowRight) x += 1;
    if (k.KeyA || k.ArrowLeft) x -= 1;
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    this.move.x = x; this.move.y = y;
  }
  consumeLook() { const r = { x: this.lookX, y: this.lookY }; this.lookX = this.lookY = 0; return r; }
  consumeJump() { const j = this.jump; this.jump = false; return j; }
  consumeDive() { const j = this.dive; this.dive = false; return j; }
}
