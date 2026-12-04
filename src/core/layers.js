// Render layers. The engine uses several cameras (main, planar reflection, two shadow
// cameras, cube map) and each one sees a different subset of the scene.
export const LAYER = {
  WORLD: 0,     // static world: main view, reflection, static shadows
  DETAIL: 1,    // fine props: main view + static shadows, skipped by the reflection pass
  DYNAMIC: 2,   // swimmer + toys: main view, reflection, dynamic shadows
  NOSHADOW: 3,  // emissive / see-through statics: main view + reflection, never in a shadow map
  VIEWONLY: 4,  // water, pool shell, particles, decals: main view only
};

export const MASK_MAIN = (1 << 0) | (1 << 1) | (1 << 2) | (1 << 3) | (1 << 4);
export const MASK_REFLECT = (1 << 0) | (1 << 2) | (1 << 3);
export const MASK_STATIC_SHADOW = (1 << 0) | (1 << 1);
export const MASK_DYNAMIC_SHADOW = (1 << 2);
export const MASK_CUBE = (1 << 0) | (1 << 1) | (1 << 3) | (1 << 4);
