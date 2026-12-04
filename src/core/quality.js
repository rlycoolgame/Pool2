// Graphics presets. Everything that costs fill-rate or vertex-rate lives here so the
// game can be tuned for anything from an older iPad to a desktop GPU.
export const QUALITY_ORDER = ['low', 'medium', 'high', 'ultra'];

export const QUALITY = {
  low: {
    label: 'Low',
    maxPixels: 0.8e6,
    msaa: 0, fxaa: true,
    reflection: 0,          // planar reflection scale (0 = static cube map only)
    shadowStatic: 1024, shadowDynamic: 0, pcfTaps: 1, shadowSoft: 1.0,
    bloomLevels: 3,
    ssao: 0,
    volumetric: 0,
    caustics: 0,
    ripples: 0,
    waveDetail: 1,
    anisotropy: 2,
    dispersion: false,
    detail: 0,
    envSize: 128,
    particleScale: 0.5,
  },
  medium: {
    label: 'Medium',
    maxPixels: 1.5e6,
    msaa: 0, fxaa: true,
    reflection: 0.5,
    shadowStatic: 2048, shadowDynamic: 1024, pcfTaps: 4, shadowSoft: 1.5,
    bloomLevels: 4,
    ssao: 0,
    volumetric: 8,
    caustics: 256,
    ripples: 256,
    waveDetail: 2,
    anisotropy: 4,
    dispersion: false,
    detail: 1,
    envSize: 256,
    particleScale: 0.8,
  },
  high: {
    label: 'High',
    maxPixels: 2.4e6,
    msaa: 4, fxaa: false,
    reflection: 0.7,
    shadowStatic: 4096, shadowDynamic: 2048, pcfTaps: 8, shadowSoft: 2.2,
    bloomLevels: 5,
    ssao: 8,
    volumetric: 12,
    caustics: 512,
    ripples: 512,
    waveDetail: 3,
    anisotropy: 8,
    dispersion: false,
    detail: 1,
    envSize: 256,
    particleScale: 1.0,
  },
  ultra: {
    label: 'Ultra',
    maxPixels: 4.0e6,
    msaa: 4, fxaa: true,
    reflection: 1.0,
    shadowStatic: 4096, shadowDynamic: 2048, pcfTaps: 16, shadowSoft: 2.8,
    bloomLevels: 5,
    ssao: 12,
    volumetric: 20,
    caustics: 512,
    ripples: 1024,
    waveDetail: 3,
    anisotropy: 16,
    dispersion: true,
    detail: 1,
    envSize: 512,
    particleScale: 1.25,
  },
};

// Cheap heuristic used for the initial "Auto" pick before the frame timer has data.
export function guessQuality() {
  const ua = navigator.userAgent || '';
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const mem = navigator.deviceMemory || 4;
  const cores = navigator.hardwareConcurrency || 4;
  if (isIOS) {
    // iPads with Apple silicon handle "high" comfortably; older ones start lower.
    const m = ua.match(/OS (\d+)_/);
    const major = m ? parseInt(m[1], 10) : 15;
    if (major >= 17 && mem >= 4) return 'high';
    if (major >= 15) return 'medium';
    return 'low';
  }
  if (/Android/i.test(ua)) return mem >= 6 ? 'medium' : 'low';
  if (cores >= 8 && mem >= 8) return 'high';
  if (cores >= 4) return 'medium';
  return 'low';
}
