// Rendering engine: render targets, shadow maps, planar reflection, environment capture,
// the water simulations and the post-processing chain. All quality dependent behaviour is
// driven by the preset in core/quality.js.
import * as THREE from '../../vendor/three.min.js';
import { U } from '../core/uniforms.js';
import { QUALITY } from '../core/quality.js';
import { HALL, POOLS, WATER_Y, waveHeight, poolAt } from '../core/config.js';
import { LAYER, MASK_MAIN, MASK_REFLECT, MASK_STATIC_SHADOW, MASK_DYNAMIC_SHADOW, MASK_CUBE } from '../core/layers.js';
import { BAKE_VERT, BAKE_FRAG, NOISE_FRAG, WATER_NORMAL_FRAG, LAYER_BUMP, LAYER_WORLD, LAYER_COUNT } from '../shaders/bake.js';
import { CAUSTIC_FRAG, RIPPLE_FRAG } from '../shaders/water.js';
import { FS_VERT, BLOOM_PREFILTER_FRAG, BLOOM_DOWN_FRAG, BLOOM_UP_FRAG, SSAO_FRAG, AO_BLUR_FRAG, VOL_FRAG, VOL_BLUR_FRAG, COMPOSITE_FRAG, FXAA_FRAG } from '../shaders/post.js';
import { makeDepthMaterial, surfaceDefines } from '../shaders/surface.js';

const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
const _v = new THREE.Vector3();
const _t = new THREE.Vector3();

const fsGeo = new THREE.BufferGeometry();
fsGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
fsGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));

class FSPass {
  constructor(frag, uniforms, defines, extra) {
    this.material = new THREE.ShaderMaterial(Object.assign({
      uniforms, vertexShader: FS_VERT, fragmentShader: frag, depthTest: false, depthWrite: false,
      blending: THREE.NoBlending, defines: defines || {},
    }, extra || {}));
    this.u = this.material.uniforms;
  }
}

export class Engine {
  constructor(canvas) {
    THREE.ColorManagement.enabled = false;
    this.canvas = canvas;
    const renderer = this.renderer = new THREE.WebGLRenderer({
      canvas, antialias: false, alpha: false, depth: false, stencil: false,
      powerPreference: 'high-performance', preserveDrawingBuffer: false,
    });
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    renderer.autoClear = false;
    renderer.info.autoReset = false;
    renderer.setPixelRatio(1);
    const gl = renderer.getContext();
    this.gl = gl;
    this.hdr = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    gl.getExtension('OES_texture_float_linear');
    this.maxAniso = renderer.capabilities.getMaxAnisotropy();
    let samples = [];
    try {
      samples = gl.getInternalformatParameter(gl.RENDERBUFFER, this.hdr ? gl.RGBA16F : gl.RGBA8, gl.SAMPLES) || [];
    } catch (e) { samples = []; }
    this.maxSamples = samples.length ? Math.max.apply(null, Array.from(samples)) : 0;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, 1, 0.12, 420);
    this.camera.layers.mask = MASK_MAIN;
    this.reflCam = new THREE.PerspectiveCamera();
    this.reflCam.layers.mask = MASK_REFLECT;
    this.cubeCam = new THREE.CubeCamera(0.2, 320, null);
    this.cubeCam.layers.mask = MASK_CUBE;

    this.fsScene = new THREE.Scene();
    this.fsMesh = new THREE.Mesh(fsGeo, null);
    this.fsMesh.frustumCulled = false;
    this.fsScene.add(this.fsMesh);
    this.fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this.depthMat = makeDepthMaterial();
    this.materials = [];
    this.waterMeshes = [];
    this.poolShells = [];

    this.qualityName = null;
    this.q = QUALITY.medium;
    this.dynScale = 1;
    this.w = 0; this.h = 0;
    this.time = 0;
    this.underwater = false;
    this.focus = new THREE.Vector3(0, 0, 0);
    this.exposure = 0.82;
    this.fx = { waterline: 0, vignette: 0.42, ca: 0.0016, saturation: 1.06, contrast: 1.03 };
    this.stats = { ms: 16, fps: 60, calls: 0, tris: 0 };
    this.frameCount = 0;

    this.poolData = POOLS.map((pool) => {
      const sx = pool.maxX - pool.minX, sz = pool.maxZ - pool.minZ;
      return {
        pool, sx, sz,
        uniforms: {
          uPoolMin: { value: new THREE.Vector3(pool.minX, pool.minZ, -pool.depth0) },
          uPoolMax: { value: new THREE.Vector3(pool.maxX, pool.maxZ, -pool.depth1) },
          uPoolRect: { value: new THREE.Vector4(pool.minX, pool.minZ, 1 / sx, 1 / sz) },
          uPoolDepth: { value: new THREE.Vector4(pool.depth0, pool.depth1, pool.wallH, 0) },
          uFloorMask: { value: null },
          uWallMask: { value: null },
          uSideMask: { value: null },
          uRippleTex: { value: null },
          uRippleSize: { value: new THREE.Vector2(1, 1) },
          uRippleSlope: { value: 0 },
        },
        sim: null,
        drops: [],
      };
    });

    this._initPasses();
    this.bakeTextures();
  }

  // ------------------------------------------------------------------ helpers
  pass(material, target, layer) {
    this.fsMesh.material = material;
    this.renderer.setRenderTarget(target, layer || 0);
    this.renderer.render(this.fsScene, this.fsCam);
  }

  rtType() { return this.hdr ? THREE.HalfFloatType : THREE.UnsignedByteType; }

  makeRT(w, h, opts) {
    return new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), Object.assign({
      type: this.rtType(), format: THREE.RGBAFormat, depthBuffer: false,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false,
    }, opts || {}));
  }

  registerMaterial(mat, kind, opts) {
    // the options are needed to rebuild the shader defines on every quality change
    this.materials.push({ mat, kind, opts: opts || mat.userData.surfaceOpts || {} });
    return mat;
  }

  _initPasses() {
    this.causticPass = new FSPass(CAUSTIC_FRAG, { uTime: U.uTime });
    this.ripplePass = new FSPass(RIPPLE_FRAG, {
      uPrev: { value: null }, uTexel: { value: new THREE.Vector2() },
      uDrops: { value: new Float32Array(32) }, uDropInfo: { value: new Float32Array(16) },
      uDamp: { value: 0.992 }, uFoamDecay: { value: 0.985 },
    });
    this.prefilterPass = new FSPass(BLOOM_PREFILTER_FRAG, {
      tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: new THREE.Vector2(1.0, 0.6) },
    });
    this.downPass = new FSPass(BLOOM_DOWN_FRAG, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });
    this.upPass = new FSPass(BLOOM_UP_FRAG, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uWeight: { value: 1.0 } },
      {}, { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
    this.aoPass = new FSPass(SSAO_FRAG, {
      tDepth: { value: null }, uProjInv: { value: new THREE.Matrix4() }, uTexel: { value: new THREE.Vector2() },
      uAO: { value: new THREE.Vector4(0.55, 1.15, 300, 0) },
    }, { AO_SAMPLES: 8 });
    this.aoBlurPass = new FSPass(AO_BLUR_FRAG, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });
    this.volPass = new FSPass(VOL_FRAG, {
      tDepth: { value: null }, uInvViewProj: { value: new THREE.Matrix4() }, uCamPos: { value: new THREE.Vector3() },
      uSunDir: U.uSunDir, uSunColor: U.uSunColor, uShadowStatic: U.uShadowStatic, uShadowMatStatic: U.uShadowMatStatic,
      uShadowBias: U.uShadowBias, uCamUnder: U.uCamUnder, uVol: { value: new THREE.Vector4(0.02, 70, 0.012, 0) },
      uPools: { value: POOLS.map((p) => new THREE.Vector4(p.minX, p.minZ, p.maxX, p.maxZ)) },
      uNoiseTex: U.uNoiseTex, uTime: U.uTime, uCaustics: U.uCaustics, uCausticInfo: U.uCausticInfo, uSunDirW: U.uSunDirW,
    }, { VOL_STEPS: 12 });
    this.volBlurPass = new FSPass(VOL_BLUR_FRAG, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });
    this.compositePass = new FSPass(COMPOSITE_FRAG, {
      tScene: { value: null }, tBloom: { value: null }, tAO: { value: null }, tVol: { value: null },
      uNoiseTex: U.uNoiseTex, uParams: { value: new THREE.Vector4(1, 0.07, 0.85, 1) },
      uFx: { value: new THREE.Vector4() }, uFx2: { value: new THREE.Vector4() }, uHazeCol: U.uHazeCol,
    });
    this.fxaaPass = new FSPass(FXAA_FRAG, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });
  }

  // ------------------------------------------------------------------ procedural textures
  bakeTextures() {
    const size = 512;
    const aniso = Math.min(16, this.maxAniso);
    const mk = () => {
      const rt = new THREE.WebGLArrayRenderTarget(size, size, LAYER_COUNT, {
        depthBuffer: false, type: THREE.UnsignedByteType, format: THREE.RGBAFormat,
        generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
        wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
      });
      rt.texture.anisotropy = aniso;
      return rt;
    };
    const alb = mk(), nrm = mk();
    const bake = new FSPass(BAKE_FRAG, {
      uLayer: { value: 0 }, uOut: { value: 0 }, uTexel: { value: 1 / size }, uBump: { value: 0.005 },
    });
    for (let i = 0; i < LAYER_COUNT; i++) {
      bake.u.uLayer.value = i;
      bake.u.uOut.value = 0;
      this.pass(bake.material, alb, i);
      bake.u.uOut.value = 1;
      bake.u.uBump.value = LAYER_BUMP[i] / LAYER_WORLD[i];
      this.pass(bake.material, nrm, i);
    }
    bake.material.dispose();
    this.albedoRT = alb; this.normalRT = nrm;
    U.uAlbedoArr.value = alb.texture;
    U.uNormalArr.value = nrm.texture;

    const mk2 = (frag, s) => {
      const rt = new THREE.WebGLRenderTarget(s, s, {
        depthBuffer: false, type: THREE.UnsignedByteType, format: THREE.RGBAFormat,
        generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
        wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
      });
      rt.texture.anisotropy = Math.min(8, aniso);
      const p = new FSPass(frag, {});
      this.pass(p.material, rt);
      p.material.dispose();
      return rt;
    };
    this.noiseRT = mk2(NOISE_FRAG, 256);
    this.waterNRT = mk2(WATER_NORMAL_FRAG, 256);
    U.uNoiseTex.value = this.noiseRT.texture;
    U.uWaterN.value = this.waterNRT.texture;
    this.renderer.setRenderTarget(null);
  }

  // ------------------------------------------------------------------ quality
  setQuality(name) {
    if (!QUALITY[name]) name = 'medium';
    const q = QUALITY[name];
    const prev = this.q;
    this.qualityName = name;
    this.q = q;
    this.dynScale = 1;
    // recompile materials whose feature set changed
    for (const m of this.materials) {
      if (m.kind === 'surface') m.mat.defines = surfaceDefines(m.opts, q);
      else if (m.kind === 'water') {
        const d = { PCF_TAPS: q.pcfTaps, WAVE_DETAIL: q.waveDetail };
        if (q.shadowDynamic > 0) d.DYN_SHADOW = 1;
        if (q.ripples > 0) d.RIPPLES = 1;
        if (q.dispersion) d.DISPERSION = 1;
        m.mat.defines = d;
      }
      m.mat.needsUpdate = true;
    }
    this.aoPass.material.defines.AO_SAMPLES = Math.max(4, q.ssao || 4);
    this.aoPass.material.needsUpdate = true;
    this.volPass.material.defines.VOL_STEPS = Math.max(4, q.volumetric || 4);
    this.volPass.material.needsUpdate = true;
    const cd = {};
    if (q.bloomLevels > 0) cd.USE_BLOOM = 1;
    if (q.ssao > 0) cd.USE_AO = 1;
    if (q.volumetric > 0) cd.USE_VOL = 1;
    if (q.dispersion) cd.USE_CA = 1;
    this.compositePass.material.defines = cd;
    this.compositePass.material.needsUpdate = true;
    if (this.scene) this.scene.traverse((o) => { if (o.userData.minDetail) o.visible = q.detail >= o.userData.minDetail; });

    this._setupShadows();
    this._setupSims();
    this.w = 0;
    this.resize();
    this.renderStaticShadow();
    // The dynamic shadow map has to exist as a real depth texture before anything samples it
    // (a sampler2DShadow bound to a not-yet-created texture makes every draw fail).
    this.renderDynamicShadow();
    this.captureEnvironment();
    if (prev !== q && this.onQuality) this.onQuality(name);
  }

  // ------------------------------------------------------------------ render targets
  resize() {
    const cssW = Math.max(1, this.canvas.clientWidth || window.innerWidth);
    const cssH = Math.max(1, this.canvas.clientHeight || window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let w = cssW * dpr, h = cssH * dpr;
    const cap = this.q.maxPixels * this.dynScale;
    if (w * h > cap) { const s = Math.sqrt(cap / (w * h)); w *= s; h *= s; }
    w = Math.max(32, Math.round(w)); h = Math.max(32, Math.round(h));
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this._allocate();
  }

  setDynamicScale(s) {
    s = Math.min(1, Math.max(0.5, s));
    if (Math.abs(s - this.dynScale) < 0.04) return;
    this.dynScale = s;
    this.resize();
  }

  _allocate() {
    const q = this.q, w = this.w, h = this.h;
    const dispose = (rt) => { if (rt) { if (rt.depthTexture) rt.depthTexture.dispose(); rt.dispose(); } };
    dispose(this.rtScene); dispose(this.rtRefl); dispose(this.rtAO); dispose(this.rtAO2); dispose(this.rtVol); dispose(this.rtVol2); dispose(this.rtLDR);
    (this.bloomRTs || []).forEach(dispose);

    const samples = Math.min(q.msaa, this.maxSamples);
    const depthTex = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    depthTex.minFilter = THREE.NearestFilter; depthTex.magFilter = THREE.NearestFilter;
    this.rtScene = this.makeRT(w, h, { depthBuffer: true, depthTexture: depthTex, samples });
    this.rtScene.texture.minFilter = THREE.LinearFilter;

    if (q.reflection > 0) {
      this.rtRefl = this.makeRT(Math.round(w * q.reflection), Math.round(h * q.reflection), { depthBuffer: true });
    } else this.rtRefl = null;

    if (q.ssao > 0) {
      this.rtAO = this.makeRT(w >> 1, h >> 1, { type: THREE.UnsignedByteType });
      this.rtAO2 = this.makeRT(w >> 1, h >> 1, { type: THREE.UnsignedByteType });
    } else { this.rtAO = this.rtAO2 = null; }

    if (q.volumetric > 0) {
      const s = q.volumetric >= 16 ? 0.5 : (q.volumetric >= 10 ? 0.34 : 0.25);
      this.rtVol = this.makeRT(Math.round(w * s), Math.round(h * s));
      this.rtVol2 = this.makeRT(Math.round(w * s), Math.round(h * s));
    } else { this.rtVol = this.rtVol2 = null; }

    this.bloomRTs = [];
    let bw = w >> 1, bh = h >> 1;
    for (let i = 0; i < q.bloomLevels; i++) {
      this.bloomRTs.push(this.makeRT(bw, bh));
      bw = Math.max(2, bw >> 1); bh = Math.max(2, bh >> 1);
    }
    this.rtLDR = q.fxaa ? this.makeRT(w, h, { type: THREE.UnsignedByteType }) : null;
    U.uResolution.value.set(w, h);
    U.uReflTex.value = this.rtRefl ? this.rtRefl.texture : null;
  }

  // ------------------------------------------------------------------ shadows
  _setupShadows() {
    const q = this.q;
    const dispose = (rt) => { if (rt) { if (rt.depthTexture) rt.depthTexture.dispose(); rt.dispose(); } };
    dispose(this.shadowStaticRT); dispose(this.shadowDynRT);

    // static: one orthographic map covering the whole hall
    const size = q.shadowStatic;
    const mk = (s) => {
      const rt = new THREE.WebGLRenderTarget(s, s, {
        depthBuffer: true, format: THREE.RedFormat, type: THREE.UnsignedByteType,
        minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false,
      });
      const dt = new THREE.DepthTexture(s, s, THREE.UnsignedIntType);
      dt.compareFunction = THREE.LessEqualCompare;
      dt.minFilter = THREE.LinearFilter; dt.magFilter = THREE.LinearFilter;
      rt.depthTexture = dt;
      return rt;
    };
    this.shadowStaticRT = mk(size);
    const cam = this.shadowCam = new THREE.OrthographicCamera();
    cam.layers.mask = MASK_STATIC_SHADOW;
    const L = U.uSunDir.value;
    const c = new THREE.Vector3((HALL.minX + HALL.maxX) / 2, HALL.ridgeH / 2, (HALL.minZ + HALL.maxZ) / 2);
    cam.position.copy(c).addScaledVector(L, 150);
    cam.up.set(0, 1, 0);
    cam.lookAt(c);
    cam.updateMatrixWorld(true);
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9, minZ = 1e9, maxZ = -1e9;
    for (let i = 0; i < 8; i++) {
      _v.set(i & 1 ? HALL.maxX + 1 : HALL.minX - 1, i & 2 ? HALL.ridgeH + 1 : -0.5, i & 4 ? HALL.maxZ + 1 : HALL.minZ - 1).applyMatrix4(cam.matrixWorldInverse);
      minX = Math.min(minX, _v.x); maxX = Math.max(maxX, _v.x);
      minY = Math.min(minY, _v.y); maxY = Math.max(maxY, _v.y);
      minZ = Math.min(minZ, _v.z); maxZ = Math.max(maxZ, _v.z);
    }
    cam.left = minX; cam.right = maxX; cam.bottom = minY; cam.top = maxY;
    cam.near = -maxZ - 4; cam.far = -minZ + 4;
    cam.updateProjectionMatrix();
    U.uShadowMatStatic.value.copy(BIAS).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    U.uShadowStatic.value = this.shadowStaticRT.depthTexture;
    U.uShadowInfo.value.x = 1 / size;
    U.uShadowInfo.value.z = 1;
    U.uShadowBias.value.x = 0.05 / (cam.far - cam.near);
    U.uShadowBias.value.z = q.shadowSoft;

    if (q.shadowDynamic > 0) {
      const ds = q.shadowDynamic;
      this.shadowDynRT = mk(ds);
      const dc = this.shadowDynCam = new THREE.OrthographicCamera(-8, 8, 8, -8, 1, 110);
      dc.layers.mask = MASK_DYNAMIC_SHADOW;
      U.uShadowDynamic.value = this.shadowDynRT.depthTexture;
      U.uShadowInfo.value.y = 1 / ds;
      U.uShadowInfo.value.w = 1;
      U.uShadowBias.value.y = 0.03 / 109;
    } else {
      this.shadowDynRT = null; this.shadowDynCam = null;
      U.uShadowDynamic.value = this.shadowStaticRT.depthTexture;
      U.uShadowInfo.value.w = 0;
    }
  }

  renderStaticShadow() {
    const r = this.renderer;
    this.scene.overrideMaterial = this.depthMat;
    r.setRenderTarget(this.shadowStaticRT);
    r.clear(true, true, false);
    r.render(this.scene, this.shadowCam);
    this.scene.overrideMaterial = null;
    r.setRenderTarget(null);
  }

  renderDynamicShadow() {
    if (!this.shadowDynRT) return;
    const cam = this.shadowDynCam, r = this.renderer;
    const L = U.uSunDir.value;
    const ext = 8, texel = (ext * 2) / this.q.shadowDynamic;
    // snap to texel grid so the shadow does not shimmer as the player moves
    _v.set(0, 1, 0).cross(L).normalize();
    const right = _v.clone();
    const up = L.clone().cross(right).normalize();
    const cr = this.focus.dot(right), cu = this.focus.dot(up);
    const dr = Math.round(cr / texel) * texel - cr, du = Math.round(cu / texel) * texel - cu;
    const c = _t.copy(this.focus).addScaledVector(right, dr).addScaledVector(up, du);
    cam.position.copy(c).addScaledVector(L, 55);
    cam.up.set(0, 1, 0);
    cam.lookAt(c);
    cam.updateMatrixWorld(true);
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    U.uShadowMatDynamic.value.copy(BIAS).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    this.scene.overrideMaterial = this.depthMat;
    r.setRenderTarget(this.shadowDynRT);
    r.clear(true, true, false);
    r.render(this.scene, cam);
    this.scene.overrideMaterial = null;
  }

  // ------------------------------------------------------------------ water simulations
  _setupSims() {
    const q = this.q;
    for (const pd of this.poolData) {
      if (pd.sim) { pd.sim.a.dispose(); pd.sim.b.dispose(); pd.sim = null; }
      if (q.ripples <= 0) { pd.uniforms.uRippleTex.value = null; continue; }
      const m = Math.max(pd.sx, pd.sz);
      const w = Math.max(16, Math.round(q.ripples * pd.sx / m)), h = Math.max(16, Math.round(q.ripples * pd.sz / m));
      const mk = () => this.makeRT(w, h, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
      pd.sim = { w, h, a: mk(), b: mk() };
      pd.uniforms.uRippleSize.value.set(w, h);
      pd.uniforms.uRippleSlope.value = 1 / (2 * (pd.sx / w));
      pd.uniforms.uRippleTex.value = pd.sim.a.texture;
    }
    if (this.causticRT) { this.causticRT.dispose(); this.causticRT = null; }
    if (q.caustics > 0) {
      this.causticRT = new THREE.WebGLRenderTarget(q.caustics, q.caustics, {
        depthBuffer: false, type: THREE.UnsignedByteType, format: THREE.RGBAFormat,
        generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
        wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
      });
      U.uCaustics.value = this.causticRT.texture;
      U.uCausticInfo.value.x = 1;
    } else {
      U.uCaustics.value = null;
      U.uCausticInfo.value.x = 0;
    }
    this.simAcc = 0;
  }

  // Disturb the water: a dent of `strength` metres with radius `radius` metres and some foam.
  addDrop(poolId, x, z, radius, strength, foam) {
    if (!this.q.ripples) return;
    for (const pd of this.poolData) {
      if (pd.pool.id !== poolId) continue;
      if (pd.drops.length < 24) pd.drops.push([x, z, radius, strength, foam || 0]);
      return;
    }
  }

  _stepSims(dt) {
    const q = this.q;
    if (q.caustics > 0) this.pass(this.causticPass.material, this.causticRT);
    if (q.ripples <= 0) return;
    this.simAcc = Math.min(this.simAcc + dt, 2 / 60);
    const u = this.ripplePass.u;
    while (this.simAcc >= 1 / 60) {
      this.simAcc -= 1 / 60;
      for (const pd of this.poolData) {
        if (!pd.sim) continue;
        const d = u.uDrops.value, di = u.uDropInfo.value;
        d.fill(0); di.fill(0);
        for (let i = 0; i < 8; i++) {
          const dr = pd.drops.shift();
          if (!dr) break;
          d[i * 4] = (dr[0] - pd.pool.minX) / pd.sx;
          d[i * 4 + 1] = (dr[1] - pd.pool.minZ) / pd.sz;
          d[i * 4 + 2] = dr[2] / pd.sx;
          d[i * 4 + 3] = dr[3];
          di[i * 2] = dr[4];
          di[i * 2 + 1] = pd.sx / pd.sz;
        }
        u.uPrev.value = pd.sim.a.texture;
        u.uTexel.value.set(1 / pd.sim.w, 1 / pd.sim.h);
        this.pass(this.ripplePass.material, pd.sim.b);
        const t = pd.sim.a; pd.sim.a = pd.sim.b; pd.sim.b = t;
        pd.uniforms.uRippleTex.value = pd.sim.a.texture;
      }
    }
  }

  // ------------------------------------------------------------------ environment cube map
  captureEnvironment() {
    const q = this.q, r = this.renderer;
    const size = Math.min(q.envSize, r.capabilities.maxCubemapSize);
    const mk = () => new THREE.WebGLCubeRenderTarget(size, {
      type: this.rtType(), format: THREE.RGBAFormat, generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    });
    const prevOn = U.uReflOn.value;
    U.uReflOn.value = 0;
    U.uReflPass.value = 0;
    this.cubeCam.position.copy(U.uEnvPos.value);
    const old = this.envRT;
    for (let bounce = 0; bounce < 2; bounce++) {
      const rt = mk();
      this.cubeCam.renderTarget = rt;
      if (bounce === 0) { U.uEnvMap.value = null; U.uEnvInfo.value.x = 0; }
      r.autoClear = true;
      this.cubeCam.update(r, this.scene);
      r.autoClear = false;
      U.uEnvMap.value = rt.texture;
      U.uEnvInfo.value.x = 1;
      U.uEnvInfo.value.y = Math.max(1, Math.log2(size) - 2.5);
      if (this.envRT && this.envRT !== old) this.envRT.dispose();
      this.envRT = rt;
    }
    if (old) old.dispose();
    U.uReflOn.value = prevOn;
    r.setRenderTarget(null);
  }

  // ------------------------------------------------------------------ planar reflection
  _renderReflection() {
    const cam = this.camera, v = this.reflCam, r = this.renderer;
    if (!this.rtRefl || this.underwater) { U.uReflOn.value = 0; return; }
    cam.updateMatrixWorld();
    v.position.set(cam.position.x, 2 * WATER_Y - cam.position.y, cam.position.z);
    _v.set(0, 0, -1).applyQuaternion(cam.quaternion).add(cam.position);
    _t.set(_v.x, 2 * WATER_Y - _v.y, _v.z);
    v.up.set(0, 1, 0).applyQuaternion(cam.quaternion);
    v.up.y = -v.up.y;
    v.lookAt(_t);
    v.near = cam.near; v.far = cam.far;
    v.projectionMatrix.copy(cam.projectionMatrix);
    v.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
    v.updateMatrixWorld(true);
    v.matrixWorldInverse.copy(v.matrixWorld).invert();
    U.uReflMat.value.copy(BIAS).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    U.uReflPass.value = 1;
    U.uReflOn.value = 0;
    for (const m of this.waterMeshes) m.visible = false;
    // Nothing may sample the target we are drawing into: the puddle reflection lookup has to
    // let go of it for the duration of the pass or the whole draw is rejected as a feedback loop.
    const reflTex = U.uReflTex.value;
    U.uReflTex.value = null;
    r.setRenderTarget(this.rtRefl);
    r.setClearColor(0x000000, 1);
    r.clear(true, true, false);
    r.render(this.scene, v);
    U.uReflTex.value = reflTex;
    for (const m of this.waterMeshes) m.visible = true;
    // force the sampler bindings to be re-uploaded even for the material drawn last
    for (const m of this.materials) m.mat.uniformsNeedUpdate = true;
    U.uReflPass.value = 0;
    U.uReflOn.value = 1;
  }

  // ------------------------------------------------------------------ frame
  frame(dt) {
    const r = this.renderer, q = this.q, cam = this.camera;
    this.time += dt;
    this.frameCount++;
    U.uTime.value = this.time;
    r.info.reset();

    const cp = cam.position;
    const wasUnder = this.underwater;
    const h = waveHeight(cp.x, cp.z, this.time);
    this.underwater = cp.y < WATER_Y + h - 0.015 && !!poolAt(cp.x, cp.z, 0.25);
    U.uCamUnder.value = this.underwater ? 1 : 0;
    if (wasUnder !== this.underwater) this.fx.waterline = 0.001;
    if (this.fx.waterline > 0) this.fx.waterline = Math.min(1, this.fx.waterline + dt * 2.2);
    for (const m of this.waterMeshes) { m.renderOrder = this.underwater ? 20 : -20; m.material.depthWrite = this.underwater; }
    for (const m of this.poolShells) m.visible = this.underwater;

    this._stepSims(dt);
    this.renderDynamicShadow();
    this._renderReflection();

    // main scene
    r.setRenderTarget(this.rtScene);
    r.setClearColor(0x000000, 1);
    r.clear(true, true, false);
    r.render(this.scene, cam);

    // ---- post ----
    const depth = this.rtScene.depthTexture;
    if (q.ssao > 0) {
      const u = this.aoPass.u;
      u.tDepth.value = depth;
      u.uProjInv.value.copy(cam.projectionMatrixInverse);
      u.uTexel.value.set(1 / this.rtAO.width, 1 / this.rtAO.height);
      this.pass(this.aoPass.material, this.rtAO);
      this.aoBlurPass.u.tSrc.value = this.rtAO.texture;
      this.aoBlurPass.u.uTexel.value.set(1 / this.rtAO.width, 1 / this.rtAO.height);
      this.pass(this.aoBlurPass.material, this.rtAO2);
    }
    if (q.volumetric > 0) {
      const u = this.volPass.u;
      u.tDepth.value = depth;
      u.uInvViewProj.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse);
      u.uCamPos.value.copy(cam.position);
      u.uVol.value.w = (this.frameCount % 8) * 0.125;
      u.uVol.value.x = this.underwater ? 0.085 : 0.020;
      u.uVol.value.y = this.underwater ? 26 : 75;
      this.pass(this.volPass.material, this.rtVol);
      this.volBlurPass.u.tSrc.value = this.rtVol.texture;
      this.volBlurPass.u.uTexel.value.set(1 / this.rtVol.width, 1 / this.rtVol.height);
      this.pass(this.volBlurPass.material, this.rtVol2);
    }
    let bloomTex = null;
    const b = this.bloomRTs;
    if (b.length) {
      this.prefilterPass.u.tSrc.value = this.rtScene.texture;
      this.prefilterPass.u.uTexel.value.set(1 / this.w, 1 / this.h);
      this.pass(this.prefilterPass.material, b[0]);
      for (let i = 1; i < b.length; i++) {
        this.downPass.u.tSrc.value = b[i - 1].texture;
        this.downPass.u.uTexel.value.set(1 / b[i - 1].width, 1 / b[i - 1].height);
        this.pass(this.downPass.material, b[i]);
      }
      for (let i = b.length - 2; i >= 0; i--) {
        this.upPass.u.tSrc.value = b[i + 1].texture;
        this.upPass.u.uTexel.value.set(1 / b[i + 1].width, 1 / b[i + 1].height);
        this.upPass.u.uWeight.value = 0.85;
        this.pass(this.upPass.material, b[i]);
      }
      bloomTex = b[0].texture;
    }
    const c = this.compositePass.u;
    c.tScene.value = this.rtScene.texture;
    c.tBloom.value = bloomTex;
    c.tAO.value = this.rtAO2 ? this.rtAO2.texture : null;
    c.tVol.value = this.rtVol2 ? this.rtVol2.texture : null;
    c.uParams.value.set(this.exposure, 0.065, 0.9, 1.0);
    c.uFx.value.set(this.underwater ? 1 : 0, this.time, this.fx.vignette, q.dispersion ? this.fx.ca : 0);
    c.uFx2.value.set(this.fx.waterline, this.fx.saturation, this.fx.contrast, 1.5 / 255);
    if (q.fxaa && this.rtLDR) {
      this.pass(this.compositePass.material, this.rtLDR);
      this.fxaaPass.u.tSrc.value = this.rtLDR.texture;
      this.fxaaPass.u.uTexel.value.set(1 / this.w, 1 / this.h);
      this.pass(this.fxaaPass.material, null);
    } else {
      this.pass(this.compositePass.material, null);
    }
    this.stats.calls = r.info.render.calls;
    this.stats.tris = r.info.render.triangles;
  }
}
