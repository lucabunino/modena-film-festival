// Bands renderer: one fragment pass. Every edge is a Gaussian-blurred step (computed
// exactly with erf), so bands stay smooth at any blur; stripes are periodic blurred boxes
// averaged over the motion-blur window. Colours mix in sRGB like Figma's layer blur.
// Transparent mode writes straight alpha.

import { COLOR_GLSL, program, target } from '$lib/gl/util.js'
import { hexToRgb, period } from './params.js'

const FS = `#version 300 es
precision highp float;
uniform vec2 size;
uniform float top, bottom, sigma;
uniform bool stripes;
uniform float stripeH, stripeP, offset, direction;
uniform int blurLen;
uniform vec3 band, bg;
uniform int bgMode; // 0 colour, 1 media, 2 transparent
uniform sampler2D media;
uniform bool hasMedia;
uniform vec4 mediaUV; // uv = p * xy + zw
uniform float frameSize;
uniform vec3 frameColor;
uniform bool dither;
uniform float seed;
out vec4 o;
${COLOR_GLSL}
float erf_(float x) {
	float s = sign(x);
	x = abs(x);
	float t = 1.0 / (1.0 + 0.3275911 * x);
	float y = 1.0 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * exp(-x * x);
	return s * y;
}
// coverage of the region d >= 0 after a Gaussian blur of sigma
float edge(float d, float s) { return s < 0.01 ? step(0.0, d) : 0.5 * (1.0 + erf_(d / (s * 1.41421356))); }
float stripesAt(float y) {
	float yy = mod(y - offset, stripeP);
	int n = int(ceil(4.0 * sigma / stripeP)) + 1;
	float c = 0.0;
	for (int k = -n; k <= n; k++) {
		float a = yy - float(k) * stripeP;
		c += edge(a, sigma) - edge(a - stripeH, sigma);
	}
	return clamp(c, 0.0, 1.0);
}
float hash(vec2 p) {
	p = fract(p * vec2(443.897, 441.423) + seed);
	p += dot(p, p.yx + 19.19);
	return fract((p.x + p.y) * p.x);
}
void main() {
	vec2 p = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y); // pixel centre, rows top-down
	float ct = top > 0.0 ? edge(top - p.y, sigma) : 0.0;
	float cb = bottom > 0.0 ? edge(p.y - (size.y - bottom), sigma) : 0.0;
	float cs = 0.0;
	if (stripes && stripeH > 0.0) {
		if (blurLen < 2) cs = stripesAt(p.y);
		else {
			// trailing window: where the stripes have just been
			for (int i = 0; i < blurLen; i++) cs += stripesAt(p.y - direction * float(i));
			cs /= float(blurLen);
		}
	}
	float cover = 1.0 - (1.0 - ct) * (1.0 - cb) * (1.0 - cs);
	// frame continues past the canvas, so only its inner edge softens
	float fc = 0.0;
	if (frameSize > 0.0) {
		float ix = edge(p.x - frameSize, sigma) - edge(p.x - (size.x - frameSize), sigma);
		float iy = edge(p.y - frameSize, sigma) - edge(p.y - (size.y - frameSize), sigma);
		fc = 1.0 - ix * iy;
	}
	vec3 behind = bg;
	if (bgMode == 1 && hasMedia) behind = texture(media, clamp(p * mediaUV.xy + mediaUV.zw, 0.0, 1.0)).rgb;
	vec3 c;
	float a = 1.0;
	if (bgMode == 2) {
		a = 1.0 - (1.0 - cover) * (1.0 - fc);
		c = a > 0.0 ? (band * cover * (1.0 - fc) + frameColor * fc) / a : band;
	} else {
		c = mix(mix(behind, band, cover), frameColor, fc);
	}
	if (dither) c += (vec3(hash(gl_FragCoord.xy), hash(gl_FragCoord.yx + 7.1), hash(gl_FragCoord.xy + 3.7)) - 0.5) / 255.0;
	o = vec4(c, a);
}`

export class BandsRenderer {
	/** @param {HTMLCanvasElement} canvas */
	constructor(canvas) {
		const gl = canvas.getContext('webgl2', { antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: true })
		if (!gl) throw new Error('WebGL2 not available')
		if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('Float render targets not available')
		this.gl = gl
		this.canvas = canvas
		this.prog = program(gl, FS)
		this.vao = gl.createVertexArray()
		this.tex = gl.createTexture()
		gl.bindTexture(gl.TEXTURE_2D, this.tex)
		for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR)
		for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE)
		/** @type {HTMLImageElement | HTMLVideoElement | null} */
		this.media = null
		this.mediaDirty = false
		/** @type {any} */
		this.params = null
		/** @type {ReturnType<typeof target> | null} */
		this.float = null
	}

	/** @param {HTMLImageElement | HTMLVideoElement | null} el */
	setMedia(el) {
		this.media = el
		this.mediaDirty = true
		this.hasTex = false
	}

	/** @param {import('./params.js').BandsParams} p */
	setParams(p) {
		this.params = p
		if (this.canvas.width !== p.width) this.canvas.width = p.width
		if (this.canvas.height !== p.height) this.canvas.height = p.height
	}

	/**
	 * @param {{ offset?: number, blurLen?: number, direction?: 1 | -1, seed?: number, period?: number }} [f]
	 * @param {ReturnType<typeof target> | null} [dst] float target: no dither
	 */
	render({ offset = 0, blurLen = 0, direction = 1, seed = 0, period: base = 0 } = {}, dst = null) {
		const { gl } = this
		const p = /** @type {import('./params.js').BandsParams} */ (this.params)
		const { u, prog } = this.prog
		const el = this.media
		const isVideo = el instanceof HTMLVideoElement
		// a seeking video can hand back a stale or empty frame: keep the last good texture
		const ready = !!el && (isVideo ? el.readyState >= 2 && !el.seeking : el.complete && el.naturalWidth > 0)
		gl.activeTexture(gl.TEXTURE0)
		gl.bindTexture(gl.TEXTURE_2D, this.tex)
		if (ready && (isVideo || this.mediaDirty)) {
			gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
			gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
			gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE)
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, /** @type {any} */ (el))
			this.mediaDirty = false
			this.hasTex = true
		}
		gl.bindFramebuffer(gl.FRAMEBUFFER, dst?.fbo ?? null)
		gl.viewport(0, 0, p.width, p.height)
		gl.useProgram(prog)
		gl.bindVertexArray(this.vao)
		gl.uniform2f(u.size, p.width, p.height)
		gl.uniform1f(u.top, p.top)
		gl.uniform1f(u.bottom, p.bottom)
		gl.uniform1f(u.sigma, p.blur / 2) // Figma layer blur: sigma = blur / 2
		gl.uniform1i(u.stripes, p.stripes ? 1 : 0)
		gl.uniform1f(u.stripeH, p.stripeHeight)
		gl.uniform1f(u.stripeP, period(p))
		// scroll phase in stripe periods, not px: tracked stripe sizes keep their place
		const k = base > 0 ? period(p) / base : 1
		offset *= k
		blurLen *= k
		gl.uniform1f(u.offset, direction * offset + p.offsetY)
		gl.uniform1f(u.direction, direction)
		gl.uniform1i(u.blurLen, Math.floor(blurLen))
		gl.uniform3fv(u.band, hexToRgb(p.band))
		gl.uniform3fv(u.bg, hexToRgb(p.background))
		gl.uniform1i(u.bgMode, p.bgMode === 'media' ? 1 : p.bgMode === 'transparent' ? 2 : 0)
		gl.uniform1i(u.media, 0)
		// keep showing the last uploaded frame while a video seeks
		gl.uniform1i(u.hasMedia, this.hasTex ? 1 : 0)
		if (this.hasTex && el) {
			// cover the canvas, then scale and shift
			const mw = isVideo ? /** @type {HTMLVideoElement} */ (el).videoWidth : /** @type {HTMLImageElement} */ (el).naturalWidth
			const mh = isVideo ? /** @type {HTMLVideoElement} */ (el).videoHeight : /** @type {HTMLImageElement} */ (el).naturalHeight
			const k = Math.max(p.width / mw, p.height / mh) * p.mediaScale
			const dw = mw * k
			const dh = mh * k
			const ox = (p.width - dw) / 2 + p.mediaX
			const oy = (p.height - dh) / 2 + p.mediaY
			gl.uniform4f(u.mediaUV, 1 / dw, 1 / dh, -ox / dw, -oy / dh)
		}
		gl.uniform1f(u.frameSize, p.frame)
		gl.uniform3fv(u.frameColor, hexToRgb(p.frameColor))
		gl.uniform1i(u.dither, p.dither && !dst ? 1 : 0)
		gl.uniform1f(u.seed, seed)
		gl.drawArrays(gl.TRIANGLES, 0, 3)
	}

	/** Canvas pixels as 8-bit RGBA (straight alpha), rows top-down. */
	read8() {
		const { gl } = this
		const { width: w, height: h } = this.canvas
		const buf = new Uint8Array(w * h * 4)
		gl.bindFramebuffer(gl.FRAMEBUFFER, null)
		gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf)
		const out = new Uint8Array(buf.length)
		const row = w * 4
		for (let y = 0; y < h; y++) out.set(buf.subarray((h - 1 - y) * row, (h - y) * row), y * row)
		return out
	}

	/**
	 * Float render → 16-bit RGB, or RGBA when the background is transparent.
	 * @param {Parameters<BandsRenderer['render']>[0]} f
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
		const ch = this.params.bgMode === 'transparent' ? 4 : 3
		const out = new Uint16Array(w * h * ch)
		for (let y = 0; y < h; y++) {
			const src = (h - 1 - y) * w * 4
			const dst = y * w * ch
			for (let x = 0; x < w; x++) {
				for (let c = 0; c < ch; c++) {
					out[dst + x * ch + c] = Math.round(Math.min(1, Math.max(0, px[src + x * 4 + c])) * 65535)
				}
			}
		}
		return out
	}
}
