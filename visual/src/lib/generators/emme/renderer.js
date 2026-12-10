// Emme renderer: params → seamless tile (cached) → frame.
//
// Tile: every M is drawn as one coverage mask (alpha) into a stack of the row cycle plus a
// period each side; overlapping Ms cancel (XOR), so crossings show the background. The mask
// is Gaussian-blurred in float and the middle band is coloured into a linear-light tile.
// Because the blur is linear, blurring the mask then colouring equals blurring the coloured
// artwork in sRGB, like Figma's layer blur. The band carries bleed from both neighbours, so
// it wraps with no seam.
//
// Frame: sample the tile at (y − offset) mod period, average `blurLen` trailing rows
// in linear light (motion blur), convert to sRGB, dither, quantise.

import { COLOR_GLSL, program, target } from '$lib/gl/util.js'
import { hexToRgb, period } from './params.js'
import { rowCycle } from './progression.js'
import { layoutMs } from './layout.js'

const BLUR_FS = `#version 300 es
precision highp float;
uniform sampler2D src;
uniform ivec2 dir;
uniform float sigma;
out vec4 o;
void main() {
	ivec2 p = ivec2(gl_FragCoord.xy);
	ivec2 size = textureSize(src, 0);
	if (sigma < 0.01) { o = texelFetch(src, p, 0); return; }
	int r = int(ceil(sigma * 3.5));
	vec4 acc = vec4(0.0);
	float ws = 0.0;
	for (int i = -r; i <= r; i++) {
		ivec2 q = p + dir * i;
		float w = exp(-float(i * i) / (2.0 * sigma * sigma));
		ws += w;
		// mirror past the canvas: a shape touching it (margin 0) stays solid, and a thin margin
		// only glows as much as it is wide (clamping would stretch it into an endless strip)
		if (q.x < 0) q.x = -q.x - 1;
		if (q.y < 0) q.y = -q.y - 1;
		if (q.x >= size.x) q.x = 2 * size.x - 1 - q.x;
		if (q.y >= size.y) q.y = 2 * size.y - 1 - q.y;
		acc += texelFetch(src, clamp(q, ivec2(0), size - 1), 0) * w;
	}
	o = acc / ws;
}`

const COMPOSITE_FS = `#version 300 es
precision highp float;
uniform sampler2D mask;
uniform int band; // y of the middle period in the stack
uniform vec3 bg, c0;
out vec4 o;
${COLOR_GLSL}
void main() {
	ivec2 p = ivec2(gl_FragCoord.xy);
	float m = clamp(texelFetch(mask, ivec2(p.x, p.y + band), 0).a, 0.0, 1.0);
	vec3 c = mix(bg, c0, m);
	o = vec4(toLinear(c), 1.0);
}`

const FRAME_FS = `#version 300 es
precision highp float;
uniform sampler2D tile;
uniform int canvasH;
uniform int offset; // whole px, already wrapped into [0, period)
uniform int blurLen; // motion-blur window, px (< 2 = off)
uniform int direction; // 1 down, -1 up
uniform bool dither;
uniform float seed;
uniform int frameSize;
uniform vec3 frameColor;
uniform float frameBlur; // Gaussian sigma, px (same as the shapes)
uniform vec2 marginsTB; // top / bottom margins, px: background outside them
uniform vec3 bgColor;
out vec4 o;
${COLOR_GLSL}
float hash(vec2 p) {
	p = fract(p * vec2(443.897, 441.423) + seed);
	p += dot(p, p.yx + 19.19);
	return fract((p.x + p.y) * p.x);
}
// Gaussian CDF via erf (Abramowitz–Stegun 7.1.26, error < 1.5e-7)
float erf_(float x) {
	float s = sign(x);
	x = abs(x);
	float t = 1.0 / (1.0 + 0.3275911 * x);
	float y = 1.0 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * exp(-x * x);
	return s * y;
}
float cdf(float z) { return 0.5 * (1.0 + erf_(z / 1.41421356)); }
// blurred frame coverage: 1 − blurred inner rectangle; the frame continues past the canvas
float frameCover(vec2 p, vec2 size, float f, float sigma) {
	if (f <= 0.0) return 0.0;
	if (sigma < 0.01) return (p.x < f || p.y < f || p.x >= size.x - f || p.y >= size.y - f) ? 1.0 : 0.0;
	vec2 c = p + 0.5;
	float ix = cdf((c.x - f) / sigma) - cdf((c.x - (size.x - f)) / sigma);
	float iy = cdf((c.y - f) / sigma) - cdf((c.y - (size.y - f)) / sigma);
	return 1.0 - ix * iy;
}
void main() {
	ivec2 size = textureSize(tile, 0);
	int x = int(gl_FragCoord.x);
	int y = canvasH - 1 - int(gl_FragCoord.y); // image rows run top-down
	int row = y - offset;
	vec3 c;
	if (blurLen < 2) {
		c = texelFetch(tile, ivec2(x, ((row % size.y) + size.y) % size.y), 0).rgb;
	} else {
		c = vec3(0.0);
		// trailing window: rows the shape has just passed through
		for (int i = 0; i < blurLen; i++) {
			int r = row + direction * i * -1;
			c += texelFetch(tile, ivec2(x, ((r % size.y) + size.y) % size.y), 0).rgb;
		}
		c /= float(blurLen);
	}
	vec3 s = toSrgb(c);
	// top/bottom margins show the background, softened like the shapes
	if (marginsTB.x > 0.0 || marginsTB.y > 0.0) {
		float cy = float(y) + 0.5;
		float inside = frameBlur < 0.01
			? step(marginsTB.x, cy) * step(cy, float(canvasH) - marginsTB.y)
			: cdf((cy - marginsTB.x) / frameBlur) - cdf((cy - (float(canvasH) - marginsTB.y)) / frameBlur);
		if (marginsTB.x <= 0.0) inside = 1.0 - (frameBlur < 0.01 ? step(float(canvasH) - marginsTB.y, cy) : cdf((cy - (float(canvasH) - marginsTB.y)) / frameBlur));
		if (marginsTB.y <= 0.0) inside = frameBlur < 0.01 ? step(marginsTB.x, cy) : cdf((cy - marginsTB.x) / frameBlur);
		s = mix(bgColor, s, clamp(inside, 0.0, 1.0));
	}
	float fc = frameCover(vec2(x, y), vec2(size.x, canvasH), float(frameSize), frameBlur);
	s = mix(s, frameColor, fc);
	if (dither) s += (vec3(hash(gl_FragCoord.xy), hash(gl_FragCoord.yx + 7.1), hash(gl_FragCoord.xy + 3.7)) - 0.5) / 255.0;
	o = vec4(s, 1.0);
}`

export class EmmeRenderer {
	/** @param {HTMLCanvasElement} canvas */
	constructor(canvas) {
		const gl = canvas.getContext('webgl2', {
			antialias: false,
			premultipliedAlpha: false,
			preserveDrawingBuffer: true
		})
		if (!gl) throw new Error('WebGL2 not available')
		if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('Float render targets not available')
		this.gl = gl
		this.canvas = canvas
		this.blur = program(gl, BLUR_FS)
		this.composite = program(gl, COMPOSITE_FS)
		this.frame = program(gl, FRAME_FS)
		this.vao = gl.createVertexArray()
		/** @type {ReturnType<typeof target> | null} */
		this.tile = null
		this.tileKey = ''
		/** @type {import('./params.js').EmmeParams | null} */
		this.params = null
		/** @type {ReturnType<typeof target> | null} float target for 16-bit export */
		this.float = null
	}

	/** @param {import('./params.js').EmmeParams} p */
	setParams(p) {
		this.params = p
		if (this.canvas.width !== p.width) this.canvas.width = p.width
		if (this.canvas.height !== p.height) this.canvas.height = p.height
		// Only what shapes the tile; motion and dither changes never rebuild it.
		const { offsetY, dither, motion, tracks, frame, frameColor, marginTop, marginBottom, phase, ...rest } = p
		// the loop phase only shapes the tile while columns drift
		const key = JSON.stringify(p.columns && p.columnDrift ? { ...rest, phase } : rest)
		if (key !== this.tileKey) {
			this.buildTile(p)
			this.tileKey = key
		}
	}

	/** @param {import('./params.js').EmmeParams} p */
	buildTile(p) {
		const { gl } = this
		const W = p.width
		const P = Math.max(1, Math.round(period(p)))
		const C = rowCycle(p) // rows before the pattern repeats
		const S = (C + 2) * P // stack: the cycle plus one period of bleed each side

		// 1. Coverage mask in alpha. Each M is one path (its parts abut, no seams); Ms are
		// combined with XOR, so where Ms overlap the background shows (even–odd).
		const mc = new OffscreenCanvas(W, S)
		const ctx = /** @type {OffscreenCanvasRenderingContext2D} */ (mc.getContext('2d'))
		ctx.globalCompositeOperation = 'xor'
		ctx.fillStyle = '#fff'

		// row r's top sits at (r + 1) · P, so row 0 starts the tile band at y = P
		for (const m of layoutMs(p, -3, C + 2, (r) => (r + 1) * P)) {
			ctx.beginPath()
			for (const poly of m) {
				poly.forEach(([x, y], j) => ctx[j ? 'lineTo' : 'moveTo'](x, y))
				ctx.closePath()
			}
			ctx.fill()
		}

		const src = target(gl, W, S, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE)
		gl.bindTexture(gl.TEXTURE_2D, src.tex)
		gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE)
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
		// Upload so texture row y = canvas row y (we address rows top-down everywhere).
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, mc)

		// 2. Separable Gaussian in float.
		const a = target(gl, W, S)
		const b = target(gl, W, S)
		gl.bindVertexArray(this.vao)
		gl.useProgram(this.blur.prog)
		gl.uniform1f(this.blur.u.sigma, p.blur / 2) // Figma layer blur: sigma = blur / 2
		gl.uniform1i(this.blur.u.src, 0)
		this.pass(a, src.tex, () => gl.uniform2i(this.blur.u.dir, 1, 0))
		this.pass(b, a.tex, () => gl.uniform2i(this.blur.u.dir, 0, 1))

		// 3. Middle period → coloured linear-light tile.
		this.tile?.free()
		this.tile = target(gl, W, C * P)
		const c = this.composite
		gl.useProgram(c.prog)
		gl.uniform1i(c.u.mask, 0)
		gl.uniform1i(c.u.band, P)
		gl.uniform3fv(c.u.bg, hexToRgb(p.background))
		const col = hexToRgb(p.shape)
		gl.uniform3fv(c.u.c0, col)
		this.pass(this.tile, b.tex)

		src.free()
		a.free()
		b.free()
	}

	/**
	 * @param {ReturnType<typeof target>} dst
	 * @param {WebGLTexture | null} srcTex
	 * @param {() => void} [setup]
	 */
	pass(dst, srcTex, setup) {
		const { gl } = this
		setup?.()
		gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo)
		gl.viewport(0, 0, dst.w, dst.h)
		gl.activeTexture(gl.TEXTURE0)
		gl.bindTexture(gl.TEXTURE_2D, srcTex)
		gl.drawArrays(gl.TRIANGLES, 0, 3)
	}

	/**
	 * Draw one frame to the canvas.
	 * @param {{ offset?: number, blurLen?: number, direction?: 1 | -1, seed?: number, period?: number }} [f]
	 *   offset in px of travel, blurLen in px
	 */
	render({ offset = 0, blurLen = 0, direction = 1, seed = 0, period: base = 0 } = {}, dst = null) {
		const { gl } = this
		const p = /** @type {import('./params.js').EmmeParams} */ (this.params)
		const tile = /** @type {ReturnType<typeof target>} */ (this.tile)
		const P = tile.h
		// scroll phase in rows, not px: a tracked row gap changes the period every frame
		// (phase = fraction of the tile, scaled by the tile's own whole-px height: using the exact
		// period here made the picture jump ~1 px per row travelled whenever the rounded height
		// changed while the row gap animates)
		const k = base > 0 ? period(p) / base : 1
		blurLen *= k
		const C = rowCycle(p) // periods in the tile
		const travel = base > 0 ? (direction * offset) / base / C : (direction * offset) / P // in tiles
		const phase = (travel - Math.floor(travel)) * P
		const o = (((Math.floor(phase + p.offsetY + p.marginTop)) % P) + P) % P
		const f = this.frame
		gl.bindFramebuffer(gl.FRAMEBUFFER, dst?.fbo ?? null)
		gl.viewport(0, 0, p.width, p.height)
		gl.useProgram(f.prog)
		gl.bindVertexArray(this.vao)
		gl.activeTexture(gl.TEXTURE0)
		gl.bindTexture(gl.TEXTURE_2D, tile.tex)
		gl.uniform1i(f.u.tile, 0)
		gl.uniform1i(f.u.canvasH, p.height)
		gl.uniform1i(f.u.offset, o)
		gl.uniform1i(f.u.blurLen, Math.floor(blurLen))
		gl.uniform1i(f.u.direction, direction)
		gl.uniform1i(f.u.dither, p.dither && !dst ? 1 : 0) // float targets keep full precision
		gl.uniform1f(f.u.seed, seed)
		gl.uniform1i(f.u.frameSize, Math.round(p.frame))
		gl.uniform3fv(f.u.frameColor, hexToRgb(p.frameColor))
		gl.uniform1f(f.u.frameBlur, p.blur / 2)
		gl.uniform2f(f.u.marginsTB, p.marginTop, p.marginBottom)
		gl.uniform3fv(f.u.bgColor, hexToRgb(p.background))
		gl.drawArrays(gl.TRIANGLES, 0, 3)
	}

	/** Canvas pixels as 8-bit RGBA, rows top-down (after render). */
	read8() {
		const { gl } = this
		const { width: w, height: h } = this.canvas
		const buf = new Uint8Array(w * h * 4)
		gl.bindFramebuffer(gl.FRAMEBUFFER, null)
		gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf)
		return flipRows(buf, w, h, 4)
	}

	/**
	 * Render a frame in float and return 16-bit RGB (sRGB-encoded), rows top-down. No dither:
	 * 16 bits is enough to keep gradients smooth.
	 * @param {Parameters<EmmeRenderer['render']>[0]} f
	 */
	render16(f) {
		const { gl } = this
		const { width: w, height: h } = this.canvas
		if (!this.float || this.float.w !== w || this.float.h !== h) {
			this.float?.free()
			this.float = target(gl, w, h)
		}
		this.render(f, this.float)
		const px = new Float32Array(w * h * 4)
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.float.fbo)
		gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, px)
		gl.bindFramebuffer(gl.FRAMEBUFFER, null)
		const out = new Uint16Array(w * h * 3)
		for (let y = 0; y < h; y++) {
			const src = (h - 1 - y) * w * 4
			const dst = y * w * 3
			for (let x = 0; x < w; x++) {
				for (let c = 0; c < 3; c++) {
					const v = px[src + x * 4 + c]
					out[dst + x * 3 + c] = Math.round(Math.min(1, Math.max(0, v)) * 65535)
				}
			}
		}
		return out
	}
}

/** @param {Uint8Array} buf @param {number} w @param {number} h @param {number} ch */
function flipRows(buf, w, h, ch) {
	const row = w * ch
	const out = new Uint8Array(buf.length)
	for (let y = 0; y < h; y++) out.set(buf.subarray((h - 1 - y) * row, (h - y) * row), y * row)
	return out
}
