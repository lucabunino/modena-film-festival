# Red Rush Motion Tool — Build Plan

Dec 9, 2026 · @Luca

## Decisions (override the plan below where they differ)

Terms: see `CONTEXT.md`. The tool is **Visual**; Generators are **Emme** (was Rush: rows of the M) and **Bands** (soft colour bands over colour, photo/video or transparent). "Red" is Emme's default Colour preset.

- **Hosting:** public at visual.modenafilmfestival.it (Vercel project, root `visual/`). Bots blocked: robots.txt, noindex meta, `X-Robots-Tag`.
- **Stack:** SvelteKit SPA (ssr off, prerendered), JS + JSDoc, no TypeScript. Render core is framework-free JS. Tweakpane for the control panel.
- **Generators:** dropdown on one screen: Emme, Bands. Registry in `$lib/generators/index.js`; each folder exports a descriptor (`types.js`): defaults, looks, renderer, panel, period/cycle, export source. Shared in `$lib`: motion, tracks, looks storage (per Generator), panel kit, timeline, export. Switching keeps each Generator's settings for the session.
- **Bands media:** photo/video picked locally, never stored in looks or links; video seeks to the playhead in preview and export. Transparent exports only in formats with alpha (PNG seq, ProRes 4444, PNG, WebP).
- **Export:** MP4/WebM via WebCodecs (BT.709 limited, colr forced), ProRes 422 HQ/4444 via ffmpeg.wasm, PNG sequence (16-bit), GIF, stills, SVG (Emme), look JSON.
- **Tracks:** any slider param (not canvas size, not motion settings) can be keyframed in the timeline below the speed curve. Same monotone interpolation; ends share one value so loops stay seamless; colours blend in linear light. A slider with a track sets a key at the playhead (never while playing; curves are locked during playback). Keys have bezier handles (one slope per key, auto unless dragged).
- **M transforms:** skew and free-angle rotation (the M's size blends so quarter turns fill the box); Duplicate columns tile the skewed/rotated Ms so gaps fill. Frame: flat border of chosen size/colour.
- **Progression:** an M axis steps over n rows or columns and back (ping-pong); the loop travels a whole row cycle so it stays seamless.
- **Looks:** built-in full-setting presets (many animate tracks/progressions), named saves in localStorage, JSON download/open, share link (settings in the URL hash). M shape and Motion have their own presets; "Reset M".
- **Timeline:** ruler scrub, click key or empty space to seek (snapped to frames, so panel edits hit that key), Ctrl/⌘-wheel zoom, sideways/Shift-wheel pan, −/Fit/+, lanes expand.
- **Default motion = Rise** (low → top → low, under 0.5 periods/frame: no backward illusion). Presets split into calm (no illusion) and wheel (illusion on purpose).
- **Chrome only.** No WebCodecs/Safari fallbacks.
- **Quality:** float32 render pipeline, dither before 8-bit (default on), MP4 default 40 Mbps (8–80), ProRes 422 HQ via single-thread `ffmpeg.wasm` (lazy), 16-bit PNG sequence.
- **M:** only parallel lines, no gaps, apex always on the bottom edge. Five axes replace the plan's table: left stem, left leg, apex x, right leg, right stem (+ flip; no skew). Default margins 36, blur 0. Offsets x/y; optional Columns repeat the M sideways with a chosen gap. Defaults = v7 made parallel (left leg averaged to 230.07 px); the logo (`reference/m-logo.svg`) is the origin.
- **Tests:** no suites, no Playwright. Only checks that matter (e.g. `ffprobe` BT.709 on MP4). Luca reviews visually.
- **Stops:** 3 — (1) static frame, (2) motion + controls + curve editor + presets, (3) export + polish.

## Goal and scope

Build a local web tool that recreates the Red Rush background loop (v7 "fluid") and exposes every visual and motion choice as a slider, then exports stills and seamless video loops. The first milestone is a pixel match with the v7 render; everything else layers on top.

In scope:

- Live preview of the looping pattern at the export frame rate
- Sliders for the M shape (every axis), pattern offsets, canvas size (default 1080 × 1440), margins, shape size, colours, blur and motion
- A speed-curve editor with presets (v1 ramp, v5 wheel, v7 fluid)
- Export of PNG / JPG / WebP / SVG stills and MP4 / WebM / GIF / PNG-sequence loops
- Save, load and share settings as JSON

Out of scope for now:

- Canvas size stays fixed within one export; exporting several sizes in one batch comes later.
- Audio, text overlays, multiple layers

**Prompt to start Claude Code with:**

```
Read PLAN.md. Build the Red Rush Motion Tool exactly as specified, milestone by milestone. After each milestone, run its acceptance checks and stop to show me the result before starting the next one.
```

Export this doc as Markdown and save it in the repo as PLAN.md before running the prompt.

## Stack and architecture

The tool is a static Vite + TypeScript app that renders with WebGL2. Everything flows into one pure function, `renderFrame(params, i)`, so preview and export can never disagree.

&#91;embedded content: render pipeline · params to frames\]

Params feed every stage; the geometry and tile are cached by a hash of the params that affect them, so dragging a motion slider never re-blurs the tile.

### Stack

- **Vite + TypeScript**, no UI framework. **Tweakpane v4** for the control panel.
- **WebGL2** for rendering. Canvas 2D `ctx.filter` blur is missing in some Safari versions and too slow for 60 fps preview at 1080 × 1440.
- **Libraries:** `mp4-muxer`, `webm-muxer`, `gifenc`, `fflate`, `@ffmpeg/ffmpeg` (lazy-loaded for ProRes and fallback only). Tests: Vitest, Playwright.
- Runs locally with `npm run dev`; `npm run build` produces a static folder that can be hosted anywhere.

### File layout

```
src/
  params.ts        Params type, defaults, clamping, presets
  geometry.ts      M axes -> polygons (per row, with stagger/flip)
  gl/tile.ts       3-period framebuffer, separable Gaussian, wrapped tile
  gl/frame.ts      frame shader: offset sampling + motion blur in linear light
  motion.ts        PCHIP curve, step per frame, seamless scale, fps holds
  render.ts        renderFrame(params, i) + caches
  export/          stills.ts, webcodecs.ts, ffmpeg.ts, gif.ts, zip.ts
  ui/              panel.ts, curve-editor.ts, transport.ts, presets.ts
reference/         render_v7.py, tile780.png, reference frames
tests/
```

## Parameters

Every parameter lives in one typed `Params` object with the defaults below; the defaults reproduce the Figma SVG exactly. Horizontal M axes are stored as fractions of the shape-box width, so changing margins or size scales the M without distorting it (a "lock proportions" toggle, on by default; off = axes stay in px).

### Canvas, size and margins

| Parameter | Default | Range | Notes |
| --- | --- | --- | --- |
| Canvas | 1080 × 1440 px | presets + custom 320–4096 px per side | Default in `CANVAS`; presets 1080 × 1350, 1080 × 1920, 1080 × 1080, or custom W × H |
| Margin left | 52 px | 0–300 | Link toggle for symmetric margins |
| Margin right | 52 px | 0–300 | Shape-box width = canvas width − left − right (976 default) |
| Shape height | 736 px | 200–canvas height | Height of one M |
| Row gap | 44 px | 0–400 | Period = height + gap (780 default); can be negative down to −height/2 for overlap |

**Canvas changes.** A "Scale with canvas" toggle (on by default) scales margins, shape height, row gap, blur and stagger by new width ÷ 1080, so the look carries across sizes. Off keeps them in px and only the shape box widens. Height only changes how many rows show, because the pattern tiles vertically; motion stays in periods per frame, so wheel effects look the same at any size.

### M shape axes

The M is three filled polygons inside the shape box: left stem, middle V-piece, right stem. Defaults in px at the 976-wide box, measured from the SVG.

| Axis | Default | Range | What it moves |
| --- | --- | --- | --- |
| Left stem width | 262.55 | 0–60% of box | Left bar width |
| Left gap | 0 | 0–120 | Space between left stem and middle piece |
| Left foot inset | 112.13 | 0–300 | How far the middle piece's left edge leans in at the bottom |
| Notch top width | 162.59 | 0–500 | Width of the V cut at the top |
| Notch centre | 0.5336 | 0–1 | Position of the V cut across the middle piece's top |
| Apex x shift | −2.42 | −200–200 | Apex offset from notch centre (skews the V) |
| Apex depth | 0.9998 | 0–1 | How far down the V cut reaches (1 = bottom edge) |
| Right foot inset | 83.73 | 0–300 | Lean of the middle piece's right edge |
| Right gap | 0.225 | 0–120 | Space between middle piece and right stem |
| Right stem width | 103.23 | 0–40% of box | Right bar width |
| Skew | 0° | −30–30° | Italic slant of the whole M |
| Flip horizontal | off | toggle | Mirror the M |

The middle piece's width is whatever the stems and gaps leave. The UI clamps axes so polygons never self-intersect (notch stays inside the middle piece, insets stay under half its width).

### Pattern offsets

| Parameter | Default | Range | Notes |
| --- | --- | --- | --- |
| Phase | 0 px | 0–period | Vertical start offset of the pattern |
| Row stagger x | 0 px | −300–300 | Odd rows shift sideways; period doubles when non-zero |
| Alternate-row flip | off | toggle | Odd rows mirrored; period doubles |
| Global x offset | 0 px | −540–540 | Shifts the whole pattern sideways |
| Direction | down | down / up | Scroll direction |

### Colour and blur

| Parameter | Default | Notes |
| --- | --- | --- |
| Background | #FF99E1 | Hex input + picker |
| Shape colour | #FF5C40 | Applies to all three parts |
| Per-part colours | off | Toggle; left stem, middle, right stem get their own colours |
| Alternate-row colour | off | Toggle; odd rows use a second shape colour (period doubles) |
| Colour presets | Red Rush | Save named palettes in localStorage |
| Shape blur | 15 px | 0–80; Gaussian stdDeviation, same as the Figma layer blur |
| Linear-light blending | on | Motion-blur mixes in linear light so pink + red streaks stay bright |

## Motion model

Motion is defined as a per-frame step, in periods (shape height + gap), sampled from one smooth speed curve. Thinking in "periods per frame" is what makes the wheel effects controllable: a step of 0.5 flickers between two positions, just under 1.0 crawls backwards, exactly 1.0 freezes, just over 1.0 creeps forward.

### Speed curve

- Keyframes `(time s, step periods/frame)`, interpolated with a monotone cubic (PCHIP, Fritsch–Carlson). Monotone means no overshoot between keys, so the curve never wobbles past a target.
- Step per frame `d[i] = curve(i / fps)`; offset `y[i] = Σ d[0..i−1] × period`.
- **Seamless loop:** scale every `d[i]` by `round(Σd) / Σd` so total travel is a whole number of periods. Frame N equals frame 0 exactly. Show the scale factor in the UI; warn if it differs from 1 by more than 2%.
- Direction "up" negates offsets.

### Frame rate

| Mode | Behaviour |
| --- | --- |
| Constant | Every frame renders (default; 24 fps) |
| Ramp | Held frames: effective fps rises with speed, from a min fps to the output fps (v1 look) |
| Inverted | Effective fps falls as speed rises, down to a min fps |

Output fps: 24, 25, 30, 50 or 60. Held-frame modes repeat the last rendered frame until `1 / effectiveFps` has passed. The wheel effect depends on fps, so changing fps keeps the curve in periods per frame, not px per second.

### Motion blur

- Vertical box filter along the scroll direction, length `L = min(cap, d[i] × period × shutter)`.
- Defaults: shutter 0.15, cap 110 px. Sliders: shutter 0–2, cap 0–period.
- Averaging happens in linear light, then converts back to sRGB.

### Presets

| Preset | fps | Length | Keyframes (time s : step) | Blur |
| --- | --- | --- | --- | --- |
| v7 Fluid (default) | 24 constant | 8 s | 0:0.03, 0.6:0.05, 1.6:0.45, 2.4:0.92, 4.0:0.99, 5.4:1.06, 6.4:0.45, 7.4:0.05, 8.0:0.03 | shutter 0.15, cap 110 |
| v5 Wheel | 24 constant | 7 s | eased ramp 0→0.94 over 2 s, hold 3.2 s, ease down 1.8 s; floor 0.016 | shutter 0.15, cap 110 |
| v1 Ramp | 60 ramp (5→60) | 10 s | slow build to 0.5, hold, release | shutter 2.0, cap 780 |

The last keyframe always repeats the first so the loop is smooth across the seam (the editor enforces it).

## UI

One screen: preview on the left at fit-to-height, control panel on the right, timeline across the bottom.

- **Control panel** (Tweakpane): folders for Canvas, Size & margins, M shape, Offsets, Colour, Blur, Motion, Export. Every slider has a number field and double-click-to-reset. A "Show guides" toggle draws the shape box, margins and polygon vertices over the preview.
- **Curve editor** (bottom strip): x = time, y = step in periods/frame. Drag keyframes, double-click to add, right-click to delete. Dashed reference lines at 0.5 (flicker), 1.0 (freeze) and 2.0, labelled, so the wheel zones are visible while editing.
- **Transport:** play/pause, frame scrubber, frame counter, current step readout (for example "0.94 → backward crawl"), loop toggle, playback at 0.25× / 1×.
- **Presets:** dropdown with v7 / v5 / v1 plus user presets. Save, duplicate, delete. Import/export JSON. Full state mirrored to the URL hash so a link reproduces the look.
- **Undo/redo** on every parameter change (Cmd/Ctrl+Z).
- Preview plays at the output fps from a frame cache, so what you see is frame-for-frame what exports.

## Export

Exports render offline, frame by frame, through the same `renderFrame(i)` used by the preview. They never record the screen, so output is identical on every machine and never drops frames.

| Format | Kind | How | Notes |
| --- | --- | --- | --- |
| PNG | Still | Canvas `toBlob` | Current frame, 1× or 2× |
| JPG | Still | Canvas `toBlob` | Quality slider, default 92 |
| WebP | Still | Canvas `toBlob` | Quality slider |
| SVG | Still | Generated from geometry | Static frame with `feGaussianBlur`; no motion blur. Re-imports into Figma |
| MP4 (H.264) | Video | WebCodecs `VideoEncoder` + `mp4-muxer` | Default. High profile, 12 Mbps, BT.709 tags |
| WebM (VP9) | Video | WebCodecs + `webm-muxer` | Smaller file, web embeds |
| MOV (ProRes 422) | Video | `ffmpeg.wasm`, lazy-loaded | For editors; large files |
| GIF | Video | `gifenc`, palette from sampled frames | Optional 540 × 720 downscale |
| PNG sequence | Frames | ZIP via `fflate` | Lossless master for After Effects / Premiere |
| Settings | Data | JSON download | Same file the preset importer reads |

Export dialog options: number of loops (1–5, joined seamlessly), filename pattern `red-rush_{preset}_{w}x{h}_{fps}fps_{yyyymmdd}`, and a progress bar with cancel.

### Colour correctness

The v3 "grey" issue came from untagged BT.601 encoding. Every video export must:

- Convert RGB to YUV with BT.709 coefficients, limited range
- Tag the stream with `colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false }`
- Fall back to `ffmpeg.wasm` with `-vf scale=out_color_matrix=bt709:out_range=tv -colorspace bt709 -color_primaries bt709 -color_trc bt709` when WebCodecs is unavailable (older Safari, Firefox without H.264 encode)

## Milestones and acceptance tests

Each milestone ends with automated checks (Vitest + Playwright) and a stop for review.

1. **Scaffold and static match.** Vite + TS app, `Params` defaults, geometry builder, WebGL2 tile + Gaussian blur, static frame 0.
   - Frame 0 matches an `rsvg-convert` render of the original Figma SVG within mean ΔE < 1 and max channel error ≤ 3.
   - Background and shape pixels read exactly #FF99E1 and #FF5C40.
2. **Motion engine.** PCHIP curve, offsets, seamless scaling, motion blur, fps modes, preview playback.
   - Rendering frame N gives pixels identical to frame 0 (seamless).
   - The v7 preset matches frames rendered by the appendix reference script at t = 0.3, 2.0, 4.0 and 6.5 s within max channel error ≤ 3.
3. **Controls.** All sliders, guides overlay, clamping, lock proportions, offsets, colours.
   - Property test: 1,000 random valid `Params` never produce self-intersecting polygons or NaNs.
   - Changing margins with lock on keeps every horizontal axis ratio within 0.1%. Switching the canvas to 1080 × 1920 and back reproduces frame 0 exactly.
4. **Curve editor and presets.** Keyframe editing, reference lines, step readout, presets, JSON, URL hash, undo.
   - Exporting JSON, reloading the page and importing it reproduces a byte-identical frame.
5. **Export.** All formats in the export table, BT.709 tagging, progress and cancel.
   - `ffprobe` on the MP4 reports bt709 for colour space, primaries and transfer; 24/1 fps; exact frame count.
   - A decoded MP4 frame samples within ±2 of #FF99E1 and #FF5C40 in flat areas.
   - The PNG sequence matches the preview frames exactly.
6. **Polish.** Keyboard shortcuts, performance (preview at 60 fps on an M1 laptop), README with run instructions.

## Appendix: reference geometry and algorithm

### Source artwork

One M, shape box at x 52–1028, height 736, from the Figma export. The original stacks three copies at y = −391, 389 and 1169 (period 780). Each copy has a 15 px Gaussian blur, sRGB filter space.

```
Left stem:    M314.55 0 L52 0 L52 736 H314.55 Z
Middle piece: M723.838 0 L640.117 735.866 L561.246 0 L314.55 0 L426.681 736 L840.819 736 L924.55 0 Z
Right stem:   M1028 0 H924.775 V736 H1028 Z
Background #FF99E1, shapes #FF5C40
```

### Seamless tile

Render three stacked copies (y = 0, period, 2 × period) over the background and blur each. Keep only the middle period as the tile. It then carries the blur bleed from both neighbours and wraps with no seam. In WebGL: draw polygons into a 3-period framebuffer, apply a separable Gaussian (two passes), copy the middle band into a REPEAT-wrapped texture.

### Reference script (v7)

This Python script produced the approved v7 file. Keep it in `reference/render_v7.py` and use it to generate test frames. It needs `tile780.png`, the middle band of the 3-copy render made with `rsvg-convert`.

```python
import numpy as np
from PIL import Image
from scipy.interpolate import PchipInterpolator
W, H, P, FPS, DUR = 1080, 1440, 780, 24, 8.0
N = int(FPS * DUR)

def to_lin(c): c = c/255; return np.where(c <= 0.04045, c/12.92, ((c+0.055)/1.055)**2.4)
def to_srgb(l): l = np.clip(l, 0, 1); return 255*np.where(l <= 0.0031308, l*12.92, 1.055*l**(1/2.4) - 0.055)

tile = to_lin(np.asarray(Image.open('tile780.png').convert('RGB')).astype(np.float64))
ext = np.concatenate([tile, tile, tile], 0)
cs = np.concatenate([np.zeros((1, W, 3)), np.cumsum(ext, 0)], 0)   # for box blur

kt = [0, 0.6, 1.6, 2.4, 4.0, 5.4, 6.4, 7.4, 8.0]
kd = [0.03, 0.05, 0.45, 0.92, 0.99, 1.06, 0.45, 0.05, 0.03]
d = PchipInterpolator(kt, kd)(np.arange(N) / FPS)   # periods per frame
d *= np.round(d.sum()) / d.sum()                    # whole number of periods = seamless
offs = np.concatenate([[0], np.cumsum(d * P)])[:N]

def frame(i):
    o = offs[i] % P
    L = int(min(110, d[i] * P * 0.15))                # motion blur length, px
    rows = (np.arange(H) - int(o)) % P + P
    img = (cs[rows+1] - cs[rows+1-L]) / L if L >= 2 else ext[rows]
    return np.clip(to_srgb(img) + 0.5, 0, 255).astype(np.uint8)

# encode: ffmpeg -f rawvideo -pix_fmt rgb24 -s 1080x1440 -r 24 -i - \
#   -vf scale=out_color_matrix=bt709:out_range=tv,format=yuv420p \
#   -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv \
#   -c:v libx264 -crf 16 out.mp4
```

The web tool does the same in a fragment shader: sample the wrapped tile at `y − offset`, averaging `L` taps (or a prefix-sum texture) in linear light.
