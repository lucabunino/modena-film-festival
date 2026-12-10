// Small WebGL2 helpers shared by every Generator.

export const FULLSCREEN_VS = `#version 300 es
void main() {
	vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
	gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`

/** sRGB ↔ linear, shared by fragment shaders. */
export const COLOR_GLSL = `
vec3 toLinear(vec3 c) {
	return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
}
vec3 toSrgb(vec3 l) {
	l = clamp(l, 0.0, 1.0);
	return mix(l * 12.92, 1.055 * pow(l, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, l));
}`

/** @param {WebGL2RenderingContext} gl */
export function program(gl, fs, vs = FULLSCREEN_VS) {
	const prog = gl.createProgram()
	for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
		const sh = /** @type {WebGLShader} */ (gl.createShader(type))
		gl.shaderSource(sh, src)
		gl.compileShader(sh)
		if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) ?? '')
		gl.attachShader(prog, sh)
	}
	gl.linkProgram(prog)
	if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? '')
	/** @type {Record<string, WebGLUniformLocation | null>} */
	const u = {}
	const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS)
	for (let i = 0; i < n; i++) {
		const name = /** @type {WebGLActiveInfo} */ (gl.getActiveUniform(prog, i)).name.replace(/\[0\]$/, '')
		u[name] = gl.getUniformLocation(prog, name)
	}
	return { prog, u }
}

/**
 * Texture (+ framebuffer) with nearest sampling; float formats render via EXT_color_buffer_float.
 * @param {WebGL2RenderingContext} gl
 */
export function target(gl, w, h, internal = gl.RGBA32F, format = gl.RGBA, type = gl.FLOAT) {
	const tex = gl.createTexture()
	gl.bindTexture(gl.TEXTURE_2D, tex)
	gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, null)
	for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST)
	for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE)
	const fbo = gl.createFramebuffer()
	gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
	gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
	gl.bindFramebuffer(gl.FRAMEBUFFER, null)
	return {
		tex,
		fbo,
		w,
		h,
		free() {
			gl.deleteTexture(tex)
			gl.deleteFramebuffer(fbo)
		}
	}
}
