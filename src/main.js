// Boot: build the engine and the world, wire the menus, run the frame loop and keep the
// frame rate up by stepping the resolution / quality preset down when a device struggles.
import { Engine } from './engine/engine.js';
import { World } from './world/world.js';
import { Game } from './game/game.js';
import { QUALITY_ORDER, QUALITY, guessQuality } from './core/quality.js';

const $ = (id) => document.getElementById(id);
const stage = $('stage'), canvas = $('view');
const show = (el) => el.classList.remove('hidden');
const hide = (el) => el.classList.add('hidden');
const params = new URLSearchParams(location.search);

function fatal(msg) {
  $('loadText').textContent = msg;
  show($('loading'));
  console.error(msg);
}
window.addEventListener('error', (e) => { if (!$('loading').classList.contains('hidden')) fatal('Something went wrong while loading: ' + (e.message || 'unknown error')); });

function webgl2() {
  try {
    const c = document.createElement('canvas');
    return !!c.getContext('webgl2');
  } catch (e) { return false; }
}

function boot() {
  if (!webgl2()) { fatal('This game needs WebGL 2. Please use a recent version of Safari, Chrome or Firefox.'); return; }
  let engine;
  try { engine = new Engine(canvas); } catch (e) { fatal('Could not start the graphics engine: ' + e.message); return; }

  const world = new World(engine);
  world.build();

  const ui = {
    stage, stick: $('stick'), knob: $('knob'), toast: $('toast'),
    btnJump: $('btnJump'), btnDive: $('btnDive'), btnFlip: $('btnFlip'),
    hudDucks: $('hudDucks'), hudScore: $('hudScore'), hudTime: $('hudTime'),
  };
  const game = new Game(engine, world, ui);

  // ---- quality ----
  let pref = params.get('q') || localStorage.getItem('pool2.quality') || 'auto';
  if (pref !== 'auto' && !QUALITY[pref]) pref = 'auto';
  let auto = pref === 'auto';
  const markQuality = () => {
    document.querySelectorAll('[data-quality] button').forEach((b) => b.classList.toggle('on', b.dataset.q === pref));
  };
  const applyQuality = (name) => {
    try { engine.setQuality(name); } catch (e) { console.error(e); }
    markQuality();
  };
  const setPref = (p) => {
    pref = p; auto = p === 'auto';
    try { localStorage.setItem('pool2.quality', p); } catch (e) { /* private mode */ }
    applyQuality(auto ? guessQuality() : p);
  };
  document.querySelectorAll('[data-quality] button').forEach((b) => b.addEventListener('click', () => { game.audio.unlock(); game.audio.blip(); setPref(b.dataset.q); }));
  applyQuality(auto ? guessQuality() : pref);

  // ---- adaptive resolution / preset ----
  const adapt = { acc: 0, frames: 0, slow: 0, cool: 5 };
  const adaptFrame = (dt) => {
    if (!auto || game.mode !== 'play') return;
    adapt.acc += dt; adapt.frames++;
    if (adapt.acc < 1) return;
    const fps = adapt.frames / adapt.acc;
    adapt.acc = 0; adapt.frames = 0;
    adapt.cool -= 1;
    if (adapt.cool > 0) return;
    adapt.slow = fps < 38 ? adapt.slow + 1 : 0;
    if (adapt.slow >= 2) {
      adapt.slow = 0; adapt.cool = 5;
      const i = QUALITY_ORDER.indexOf(engine.qualityName);
      if (engine.dynScale > 0.62) engine.setDynamicScale(engine.dynScale - 0.17);
      else if (i > 0) engine.setQuality(QUALITY_ORDER[i - 1]);
    }
  };

  // ---- menus ----
  const menu = $('menu'), pause = $('pause'), hud = $('hud'), pad = $('pad'), btnMenu = $('btnMenu');
  $('btnStart').addEventListener('click', () => {
    game.audio.unlock(); game.audio.chime();
    hide(menu); show(hud); show(pad); show(btnMenu);
    game.start();
  });
  const doPause = () => { game.pause(); show(pause); };
  btnMenu.addEventListener('click', doPause);
  $('btnResume').addEventListener('click', () => { hide(pause); game.resume(); });
  $('btnRestart').addEventListener('click', () => { hide(pause); game.restart(); });
  const btnSound = $('btnSound');
  let muted = localStorage.getItem('pool2.muted') === '1';
  const markSound = () => { btnSound.textContent = 'Sound: ' + (muted ? 'off' : 'on'); };
  game.audio.setMuted(muted); markSound();
  btnSound.addEventListener('click', () => { muted = !muted; game.audio.setMuted(muted); markSound(); try { localStorage.setItem('pool2.muted', muted ? '1' : '0'); } catch (e) { /* ignore */ } });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (game.mode === 'play') doPause(); if (game.audio.ctx) game.audio.ctx.suspend(); }
    else if (game.audio.ctx) game.audio.ctx.resume();
  });
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' || e.code === 'KeyP') { if (game.mode === 'play') doPause(); else if (game.mode === 'paused') { hide(pause); game.resume(); } }
  });

  // ---- sizing ----
  const resize = () => {
    engine.resize();
    const aspect = engine.w / engine.h;
    engine.camera.fov = aspect < 1 ? 72 : (aspect < 1.4 ? 64 : 58);
    engine.camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 250));
  resize();

  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); fatal('The graphics context was lost. Tap to reload.'); $('loading').onclick = () => location.reload(); });

  // ---- frame loop ----
  const fpsEl = $('fps');
  let showFps = params.has('fps');
  if (showFps) show(fpsEl);
  let last = performance.now(), fpsAcc = 0, fpsFrames = 0, fpsText = '';
  const frame = (now) => {
    requestAnimationFrame(frame);
    const real = Math.min(0.25, (now - last) / 1000);
    last = now;
    if (document.hidden) return;
    const dt = Math.min(real, 0.066);
    try {
      game.update(dt);
      engine.frame(dt);
    } catch (e) {
      console.error(e);
      if (!window.__err) { window.__err = true; fatal('Render error: ' + e.message); }
      return;
    }
    adaptFrame(real);
    if (showFps) {
      fpsAcc += real; fpsFrames++;
      if (fpsAcc >= 0.5) {
        const s = engine.stats;
        fpsText = (fpsFrames / fpsAcc).toFixed(0) + ' fps  ' + engine.w + 'x' + engine.h + '  ' + engine.qualityName + (engine.dynScale < 1 ? ' x' + engine.dynScale.toFixed(2) : '') + '\n' + s.calls + ' calls  ' + (s.tris / 1000).toFixed(0) + 'k tris';
        fpsEl.textContent = fpsText;
        fpsAcc = 0; fpsFrames = 0;
      }
    }
  };
  hide($('loading'));
  show(menu);
  requestAnimationFrame(frame);
  window.__pool = { engine, world, game };
}

// let the loading screen paint before the heavy lifting starts
requestAnimationFrame(() => setTimeout(boot, 30));
