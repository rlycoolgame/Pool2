# Pool 2

Pool but another one — a 3D swimming-pool game that runs in the browser. Collect all 24 rubber
ducks around an aquatics centre: walk the deck, swim the lanes, and dive from the springboards
and the 10 m tower for bonus points.

No build step. Everything is plain ES modules plus a vendored copy of three.js (r187).

## Run it

ES modules need to be served over HTTP, so start any static server in the repository root:

```sh
python3 -m http.server 8000
# or: npx serve .
```

Then open <http://localhost:8000>. A WebGL2 capable browser is required.

Useful URL options:

| Option | Effect |
| --- | --- |
| `?q=low` / `medium` / `high` / `ultra` | Force a graphics preset (otherwise the last choice or `auto` is used) |
| `?fps=1` | Show the frame-rate read-out |

The quality buttons in the menu and the pause screen switch presets at any time. `Auto` picks a
preset from the device and then adapts the render resolution to hold the frame rate.

## Controls

| | Desktop | Touch |
| --- | --- | --- |
| Move | `W` `A` `S` `D` or arrow keys | left thumb stick |
| Look | drag with the mouse | drag on the right half |
| Jump (climbs out at ladders) | `Space` | JUMP |
| Dive (on a board or near the end of a platform) | `F`, `E` or `Enter` | DIVE |
| Flip (hold while in the air) | `Shift` or `Q` | FLIP |
| Swim under water | hold dive while swimming | hold DIVE |
| Pause | `Esc` or `P` | II button |

## Scoring

- Each duck is worth 50 points. Collect all 24 to finish the round; a new best time adds 500
  points, otherwise 200.
- A dive scores `height × 20 × (1 + 0.5 × flips) × entry quality`, rounded to the nearest 5.
  Entry quality is best when you enter head first and vertical: *Perfect entry!* > *Clean entry*
  > *Belly flop!* / *Feet first*.
- Best time, quality preset and sound setting are kept in `localStorage`.

## Graphics presets

| | Low | Medium | High | Ultra |
| --- | --- | --- | --- | --- |
| Render resolution cap | 0.8 MP | 1.5 MP | 2.4 MP | 4.0 MP |
| Anti-aliasing | FXAA | FXAA | 4× MSAA | 4× MSAA + FXAA |
| Water reflection | cube map | planar ½ res | planar 0.7 res | planar full res |
| Shadows (static / dynamic) | 1024 / – | 2048 / 1024 | 4096 / 2048 | 4096 / 2048 |
| Caustics, interactive ripples | – | 256² | 512² | 512² / 1024² |
| SSAO / volumetric light | – | – / 8 steps | 8 / 12 | 12 / 20 |
| Chromatic dispersion | – | – | – | yes |

## Project layout

```
index.html            page shell: canvas, HUD, menu, pause and touch controls
css/style.css         HUD and menu styling
vendor/three.min.js   three.js r187 (MIT, see vendor/THREE-LICENSE.txt)
src/main.js           boot, quality picker, adaptive resolution, frame loop
src/core/             config (hall and pool dimensions), quality presets, shared uniforms, layers
src/shaders/          GLSL: surface, water, procedural texture baking, post-processing
src/engine/engine.js  renderer, shadows, planar reflection, environment capture, simulations
src/world/            geometry builder, texture atlas, hall, pools, diving tower, props, collision
src/game/             input, audio, particles, player, ducks, game rules
```

The water is a ray-traced surface: the refracted view ray is intersected analytically with the
pool shell and shaded with the same tiles, caustics and shadow maps as the real geometry.
All textures are generated procedurally at start-up, so there are no image or model assets.
