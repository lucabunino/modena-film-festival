// Export encoders shared by every Generator. Each takes a frame source:
//   { w, h, fps, count, frame8(i) → RGBA bytes, frame16(i) → RGB 16-bit }
// and returns a Blob. Frames are rendered offline, one by one, so output never drops frames.

import { Muxer as Mp4Muxer, ArrayBufferTarget as Mp4Target } from 'mp4-muxer'
import { Muxer as WebmMuxer, ArrayBufferTarget as WebmTarget } from 'webm-muxer'
import { zipSync, zlibSync } from 'fflate'
import { GIFEncoder, applyPalette, quantize } from 'gifenc'

/**
 * @typedef {object} Source
 * @property {number} w
 * @property {number} h
 * @property {number} fps
 * @property {number} count frames to export (loops included)
 * @property {(i: number) => Uint8Array | Promise<Uint8Array>} frame8 RGBA, rows top-down
 * @property {(i: number) => Uint16Array | Promise<Uint16Array>} frame16 RGB (or RGBA with alpha), rows top-down
 * @property {3 | 4} [channels] 4 = frame16 carries alpha (transparent output)
 * @typedef {{ onProgress: (f: number) => void, signal: AbortSignal }} Run
 */

// BT.709 primaries and matrix (= sRGB primaries), but the sRGB transfer curve: pixels are
// sRGB values, and tagging them BT.709-gamma makes QuickTime / Safari / macOS show them
// washed out next to the PNG. With the sRGB tag they display like the PNG and like Figma.
const BT709 = /** @type {VideoColorSpaceInit} */ ({
	primaries: 'bt709',
	transfer: 'iec61966-2-1',
	matrix: 'bt709',
	fullRange: false
})

const tick = () => new Promise((r) => setTimeout(r, 0))
const check = (/** @type {AbortSignal} */ s) => {
	if (s.aborted) throw new DOMException('Export cancelled', 'AbortError')
}

/** BT.709 limited-range YUV → 8-bit RGB, as Chrome and most players decode it. */
const yuvToRgb = (/** @type {number} */ Y, /** @type {number} */ u, /** @type {number} */ v) => {
	const l = 1.164383 * (Y - 16)
	const k = (/** @type {number} */ n) => Math.min(255, Math.max(0, Math.round(n)))
	return [k(l + 1.792741 * (v - 128)), k(l - 0.213249 * (u - 128) - 0.532909 * (v - 128)), k(l + 2.112402 * (u - 128))]
}

/** @type {Map<number, number[]>} */
const SNAP = new Map()
/** Best YUV for one sRGB colour: smallest worst-channel error after decode (search ±2 around the plain conversion). */
function snapYUV(/** @type {number} */ c) {
	let t = SNAP.get(c)
	if (t) return t
	const r = c >> 16
	const g = (c >> 8) & 255
	const b = c & 255
	const L = 0.2126 * r + 0.7152 * g + 0.0722 * b
	const y0 = Math.round(16 + (219 * L) / 255)
	const u0 = Math.round(128 + (224 * ((b - L) / 1.8556)) / 255)
	const v0 = Math.round(128 + (224 * ((r - L) / 1.5748)) / 255)
	let best = Infinity
	t = [y0, u0, v0]
	for (let dy = -2; dy <= 2; dy++)
		for (let du = -2; du <= 2; du++)
			for (let dv = -2; dv <= 2; dv++) {
				const [R, G, B] = yuvToRgb(y0 + dy, u0 + du, v0 + dv)
				const e = Math.abs(R - r) + Math.abs(G - g) + Math.abs(B - b)
				const score = Math.max(Math.abs(R - r), Math.abs(G - g), Math.abs(B - b)) * 1000 + e
				if (score < best) {
					best = score
					t = [y0 + dy, u0 + du, v0 + dv]
				}
			}
	SNAP.set(c, t)
	return t
}

/**
 * avcC record from the SPS/PPS inside an H.264 keyframe (length-prefixed or Annex B), for
 * encoders that put them in-band and report no decoder description.
 */
function avcC(/** @type {Uint8Array} */ d) {
	/** @type {Uint8Array[]} */
	const nals = []
	if (d[0] === 0 && d[1] === 0 && (d[2] === 1 || (d[2] === 0 && d[3] === 1))) {
		let i = 0
		let start = -1
		while (i + 2 < d.length) {
			if (d[i] === 0 && d[i + 1] === 0 && d[i + 2] === 1) {
				if (start >= 0) nals.push(d.subarray(start, i > 0 && d[i - 1] === 0 ? i - 1 : i))
				start = i + 3
				i += 3
			} else i++
		}
		if (start >= 0) nals.push(d.subarray(start))
	} else {
		for (let i = 0; i + 4 <= d.length; ) {
			const n = (d[i] << 24) | (d[i + 1] << 16) | (d[i + 2] << 8) | d[i + 3]
			nals.push(d.subarray(i + 4, i + 4 + n))
			i += 4 + n
		}
	}
	const sps = nals.find((n) => (n[0] & 31) === 7)
	const pps = nals.find((n) => (n[0] & 31) === 8)
	if (!sps || !pps) return null
	const out = new Uint8Array(11 + sps.length + pps.length)
	out.set([1, sps[1], sps[2], sps[3], 0xff, 0xe1, sps.length >> 8, sps.length & 255])
	out.set(sps, 8)
	out.set([1, pps.length >> 8, pps.length & 255], 8 + sps.length)
	out.set(pps, 11 + sps.length)
	return out.buffer
}

/** RGBA → I420, BT.709 coefficients, limited (TV) range. 2×2 chroma average. */
export function rgbaToI420(/** @type {Uint8Array} */ px, /** @type {number} */ w, /** @type {number} */ h) {
	const cw = w >> 1
	const ch = h >> 1
	const out = new Uint8Array(w * h + 2 * cw * ch)
	const U = w * h
	const V = U + cw * ch
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const i = (y * w + x) * 4
			const Y = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]
			out[y * w + x] = Math.round(16 + (219 * Y) / 255)
		}
	}
	for (let y = 0; y < ch; y++) {
		for (let x = 0; x < cw; x++) {
			// flat 2×2 block: use the YUV triple that decodes back closest to the exact RGB
			const a = ((2 * y) * w + 2 * x) * 4
			const c = (px[a] << 16) | (px[a + 1] << 8) | px[a + 2]
			let flat = true
			for (const o of [4, w * 4, w * 4 + 4]) {
				if (((px[a + o] << 16) | (px[a + o + 1] << 8) | px[a + o + 2]) !== c) flat = false
			}
			if (flat) {
				const t = snapYUV(c)
				out[2 * y * w + 2 * x] = out[2 * y * w + 2 * x + 1] = t[0]
				out[(2 * y + 1) * w + 2 * x] = out[(2 * y + 1) * w + 2 * x + 1] = t[0]
				out[U + y * cw + x] = t[1]
				out[V + y * cw + x] = t[2]
				continue
			}
			let r = 0
			let g = 0
			let b = 0
			for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
				const i = ((2 * y + dy) * w + 2 * x + dx) * 4
				r += px[i]
				g += px[i + 1]
				b += px[i + 2]
			}
			r /= 4
			g /= 4
			b /= 4
			const Y = 0.2126 * r + 0.7152 * g + 0.0722 * b
			out[U + y * cw + x] = Math.round(128 + (224 * ((b - Y) / 1.8556)) / 255)
			out[V + y * cw + x] = Math.round(128 + (224 * ((r - Y) / 1.5748)) / 255)
		}
	}
	return out
}

/**
 * MP4 (H.264 High) or WebM (VP9) through WebCodecs, tagged BT.709 limited range, sRGB transfer.
 * @param {Source} src @param {'mp4' | 'webm'} kind @param {number} bitrate bits/s @param {Run} run
 */
export async function encodeVideo(src, kind, bitrate, { onProgress, signal }) {
	const { w, h, fps, count } = src
	if (w % 2 || h % 2) throw new Error('Video needs an even width and height')
	const candidates =
		kind === 'mp4'
			? ['avc1.640028', 'avc1.640032', 'avc1.640033', 'avc1.640034']
			: ['vp09.00.40.08', 'vp09.00.50.08', 'vp09.00.51.08']
	let config = null
	for (const codec of candidates) {
		const c = { codec, width: w, height: h, bitrate, framerate: fps, bitrateMode: /** @type {const} */ ('variable') }
		if ((await VideoEncoder.isConfigSupported(c)).supported) {
			config = kind === 'mp4' ? { ...c, avc: { format: /** @type {const} */ ('avc') } } : c
			break
		}
	}
	if (!config) throw new Error(`This browser can't encode ${kind.toUpperCase()} at ${w}×${h}`)

	const target = kind === 'mp4' ? new Mp4Target() : new WebmTarget()
	const muxer =
		kind === 'mp4'
			? new Mp4Muxer({
					target: /** @type {Mp4Target} */ (target),
					video: { codec: 'avc', width: w, height: h, frameRate: fps },
					fastStart: 'in-memory'
				})
			: new WebmMuxer({
					target: /** @type {WebmTarget} */ (target),
					video: { codec: 'V_VP9', width: w, height: h, frameRate: fps }
				})
	/** @type {Error | null} */
	let failed = null
	/** @type {VideoDecoderConfig | null} */
	let dc = null
	/** @type {EncodedVideoChunk | null} */
	let first = null
	const encoder = new VideoEncoder({
		output: (chunk, meta) => {
			/** @type {any} */
			let m = meta
			if (meta?.decoderConfig) {
				// force BT.709 limited + sRGB transfer in the container colour box, whatever the encoder reports
				dc = { ...meta.decoderConfig, colorSpace: BT709 }
				m = { ...meta, decoderConfig: dc }
			}
			if (!first) {
				const data = new Uint8Array(chunk.byteLength)
				chunk.copyTo(data)
				first = new EncodedVideoChunk({ type: chunk.type, timestamp: chunk.timestamp, data })
				if (!dc) {
					// some hardware encoders give no config: build it from the stream itself
					const description = kind === 'mp4' ? avcC(data) : undefined
					if (kind === 'mp4' && !description) return void (failed = new Error('H.264 encoder gave no stream header'))
					dc = { codec: config.codec, codedWidth: w, codedHeight: h, colorSpace: BT709, ...(description && { description }) }
					m = { ...meta, decoderConfig: dc }
				}
			}
			/** @type {any} */ (muxer).addVideoChunk(chunk, m)
		},
		error: (e) => (failed = e)
	})
	encoder.configure(config)
	const us = 1e6 / fps
	try {
		for (let i = 0; i < count; i++) {
			check(signal)
			if (failed) throw failed
			const data = rgbaToI420(await src.frame8(i), w, h)
			const frame = new VideoFrame(data, {
				format: 'I420',
				codedWidth: w,
				codedHeight: h,
				timestamp: Math.round(i * us),
				duration: Math.round(us),
				colorSpace: BT709
			})
			encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 })
			frame.close()
			while (encoder.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 1))
			onProgress((i + 1) / count)
			if (i % 4 === 0) await tick()
		}
		await encoder.flush()
	} finally {
		if (encoder.state !== 'closed') encoder.close()
	}
	if (failed) throw failed
	if (!first || !dc) throw new Error('The encoder produced no frames')
	muxer.finalize()
	const blob = new Blob([/** @type {any} */ (target).buffer], { type: kind === 'mp4' ? 'video/mp4' : 'video/webm' })
	return { blob, decode: () => decodeChunk(/** @type {any} */ (first), /** @type {any} */ (dc), w, h) }
}

/** Decode one encoded frame to RGBA the way Chrome would show it. */
async function decodeChunk(/** @type {EncodedVideoChunk} */ chunk, /** @type {VideoDecoderConfig} */ cfg, /** @type {number} */ w, /** @type {number} */ h) {
	/** @type {VideoFrame | null} */
	let f = null
	const dec = new VideoDecoder({ output: (v) => (f = v), error: () => {} })
	dec.configure(cfg)
	dec.decode(chunk)
	await dec.flush()
	dec.close()
	if (!f) return null
	const c = new OffscreenCanvas(w, h)
	const ctx = /** @type {OffscreenCanvasRenderingContext2D} */ (c.getContext('2d', { willReadFrequently: true }))
	ctx.drawImage(/** @type {any} */ (f), 0, 0, w, h)
	/** @type {VideoFrame} */ (/** @type {any} */ (f)).close()
	return ctx.getImageData(0, 0, w, h).data
}

/** Decode a still image file back to RGBA, no colour management. */
export async function decodeStill(/** @type {Blob} */ blob, /** @type {number} */ w, /** @type {number} */ h) {
	const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
	const c = new OffscreenCanvas(w, h)
	const ctx = /** @type {OffscreenCanvasRenderingContext2D} */ (c.getContext('2d', { willReadFrequently: true }))
	ctx.drawImage(bmp, 0, 0)
	bmp.close()
	return ctx.getImageData(0, 0, w, h).data
}

/**
 * Compare an export with the exact hex colours of its settings. Only flat areas count
 * (a pixel equal to its right and lower neighbours in the rendered frame, near a settings colour).
 * @param {Uint8Array} src rendered RGBA @param {Uint8ClampedArray} out decoded RGBA
 * @param {number} w @param {number} h @param {string[]} hexes
 */
export function colourCheck(src, out, w, h, hexes) {
	const cols = [...new Set(hexes.map((x) => x.toLowerCase()))].map((x) => [1, 3, 5].map((k) => parseInt(x.slice(k, k + 2), 16)))
	/** @type {Map<string, number>} worst error per colour */
	const worst = new Map()
	let n = 0
	let exact = 0
	for (let y = 0; y < h - 1; y += 2) {
		for (let x = 0; x < w - 1; x += 2) {
			const i = (y * w + x) * 4
			if (src[i + 3] < 255) continue
			let flat = true
			for (const o of [4, w * 4]) for (let c = 0; c < 3; c++) if (src[i + o + c] !== src[i + c]) flat = false
			if (!flat) continue
			let k = -1
			let d = 5
			for (let j = 0; j < cols.length; j++) {
				const e = Math.max(...cols[j].map((v, c) => Math.abs(v - src[i + c])))
				if (e < d) [d, k] = [e, j]
			}
			if (k < 0) continue
			const err = Math.max(...cols[k].map((v, c) => Math.abs(v - out[i + c])))
			const hex = '#' + cols[k].map((v) => v.toString(16).padStart(2, '0')).join('')
			worst.set(hex, Math.max(worst.get(hex) ?? 0, err))
			n++
			if (err === 0) exact++
		}
	}
	return { n, exact, worst: [...worst].filter(([, e]) => e > 0).sort((a, b) => b[1] - a[1]) }
}

/** CRC-32 for PNG chunks. */
const CRC = new Uint32Array(256).map((_, n) => {
	let c = n
	for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
	return c >>> 0
})
const crc32 = (/** @type {Uint8Array} */ b) => {
	let c = 0xffffffff
	for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8)
	return (c ^ 0xffffffff) >>> 0
}

/** 16-bit RGB or RGBA PNG (lossless master), tagged sRGB. */
export function encodePNG16(
	/** @type {Uint16Array} */ rgb,
	/** @type {number} */ w,
	/** @type {number} */ h,
	/** @type {3 | 4} */ ch = 3
) {
	const row = w * 2 * ch
	const raw = new Uint8Array((row + 1) * h)
	for (let y = 0; y < h; y++) {
		const o = y * (row + 1) // filter byte 0
		for (let x = 0; x < w * ch; x++) {
			const v = rgb[y * w * ch + x]
			raw[o + 1 + x * 2] = v >> 8
			raw[o + 2 + x * 2] = v & 255
		}
	}
	/** @type {Uint8Array[]} */
	const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])]
	const chunk = (/** @type {string} */ type, /** @type {Uint8Array} */ data) => {
		const b = new Uint8Array(12 + data.length)
		const dv = new DataView(b.buffer)
		dv.setUint32(0, data.length)
		for (let i = 0; i < 4; i++) b[4 + i] = type.charCodeAt(i)
		b.set(data, 8)
		dv.setUint32(8 + data.length, crc32(b.subarray(4, 8 + data.length)))
		parts.push(b)
	}
	const ihdr = new Uint8Array(13)
	const dv = new DataView(ihdr.buffer)
	dv.setUint32(0, w)
	dv.setUint32(4, h)
	ihdr.set([16, ch === 4 ? 6 : 2, 0, 0, 0], 8) // 16-bit, truecolour (+ alpha)
	chunk('IHDR', ihdr)
	chunk('sRGB', new Uint8Array([0]))
	chunk('IDAT', zlibSync(raw, { level: 6 }))
	chunk('IEND', new Uint8Array(0))
	return new Blob(/** @type {BlobPart[]} */ (parts), { type: 'image/png' })
}

/**
 * 16-bit PNG sequence in a ZIP (stored, PNGs are already compressed).
 * @param {Source} src @param {string} base file name stem @param {Run} run
 */
export async function encodePNGSequence(src, base, { onProgress, signal }) {
	/** @type {Record<string, Uint8Array>} */
	const files = {}
	const digits = String(src.count - 1).length
	for (let i = 0; i < src.count; i++) {
		check(signal)
		const png = encodePNG16(await src.frame16(i), src.w, src.h, src.channels ?? 3)
		files[`${base}_${String(i).padStart(Math.max(4, digits), '0')}.png`] = new Uint8Array(await png.arrayBuffer())
		onProgress(((i + 1) / src.count) * 0.95)
		await tick()
	}
	const zip = zipSync(files, { level: 0 })
	onProgress(1)
	return new Blob([/** @type {BlobPart} */ (zip)], { type: 'application/zip' })
}

/**
 * ProRes 422 HQ (10-bit) in MOV via ffmpeg.wasm, fed 16-bit PNGs. Loaded only when used.
 * @param {Source} src @param {Run} run
 */
export async function encodeProRes(src, { onProgress, signal }) {
	const [{ FFmpeg }, { default: coreURL }, { default: wasmURL }] = await Promise.all([
		import('@ffmpeg/ffmpeg'),
		import('@ffmpeg/core?url'),
		import('@ffmpeg/core/wasm?url')
	])
	const ff = new FFmpeg()
	const stop = () => ff.terminate()
	signal.addEventListener('abort', stop)
	try {
		await ff.load({ coreURL, wasmURL })
		for (let i = 0; i < src.count; i++) {
			check(signal)
			const png = encodePNG16(await src.frame16(i), src.w, src.h, src.channels ?? 3)
			await ff.writeFile(`f${String(i).padStart(5, '0')}.png`, new Uint8Array(await png.arrayBuffer()))
			onProgress(((i + 1) / src.count) * 0.5)
		}
		ff.on('progress', ({ progress }) => onProgress(0.5 + Math.min(1, progress) * 0.5))
		// prettier-ignore
		await ff.exec([
			'-framerate', String(src.fps), '-i', 'f%05d.png',
			// ProRes 422 HQ, or 4444 when the frames carry alpha
			'-c:v', 'prores_ks', '-vendor', 'apl0',
			...(src.channels === 4 ? ['-profile:v', '4', '-pix_fmt', 'yuva444p10le'] : ['-profile:v', '3', '-pix_fmt', 'yuv422p10le']),
			'-vf', 'scale=out_color_matrix=bt709:out_range=tv',
			'-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'iec61966-2-1', '-color_range', 'tv',
			'out.mov'
		])
		check(signal)
		const data = /** @type {Uint8Array} */ (await ff.readFile('out.mov'))
		if (!data.length) throw new Error('ProRes encode produced no data')
		return new Blob([/** @type {BlobPart} */ (data)], { type: 'video/quicktime' })
	} finally {
		signal.removeEventListener('abort', stop)
		ff.terminate()
	}
}

/**
 * GIF with one palette sampled across the loop; optional downscale.
 * @param {Source} src @param {number} width output width, px @param {Run} run
 */
export async function encodeGIF(src, width, { onProgress, signal }) {
	const k = Math.min(1, width / src.w)
	const w = Math.round(src.w * k)
	const h = Math.round(src.h * k)
	const canvas = new OffscreenCanvas(w, h)
	const ctx = /** @type {OffscreenCanvasRenderingContext2D} */ (canvas.getContext('2d', { willReadFrequently: true }))
	const full = new OffscreenCanvas(src.w, src.h)
	const fctx = /** @type {OffscreenCanvasRenderingContext2D} */ (full.getContext('2d'))
	const scaled = async (/** @type {number} */ i) => {
		fctx.putImageData(new ImageData(new Uint8ClampedArray((await src.frame8(i)).buffer), src.w, src.h), 0, 0)
		ctx.imageSmoothingQuality = 'high'
		ctx.drawImage(full, 0, 0, w, h)
		return ctx.getImageData(0, 0, w, h).data
	}
	// palette from ~8 frames spread over the loop
	const picks = Array.from({ length: Math.min(8, src.count) }, (_, j) => Math.floor((j * src.count) / Math.min(8, src.count)))
	const sample = new Uint8ClampedArray(picks.length * w * h * 4)
	for (const [j, i] of picks.entries()) sample.set(await scaled(i), j * w * h * 4)
	const palette = quantize(sample, 256)
	const gif = GIFEncoder()
	const delay = Math.round(1000 / src.fps)
	for (let i = 0; i < src.count; i++) {
		check(signal)
		gif.writeFrame(applyPalette(await scaled(i), palette), w, h, { palette: i ? undefined : palette, delay })
		onProgress((i + 1) / src.count)
		if (i % 2 === 0) await tick()
	}
	gif.finish()
	return new Blob([gif.bytes()], { type: 'image/gif' })
}

/** One still from 8-bit pixels. */
export async function encodeStill(
	/** @type {Uint8Array} */ px,
	/** @type {number} */ w,
	/** @type {number} */ h,
	/** @type {string} */ type,
	/** @type {number} */ quality
) {
	const c = new OffscreenCanvas(w, h)
	const ctx = /** @type {OffscreenCanvasRenderingContext2D} */ (c.getContext('2d'))
	ctx.putImageData(new ImageData(new Uint8ClampedArray(px.buffer), w, h), 0, 0)
	return c.convertToBlob({ type, quality })
}

export function download(/** @type {Blob} */ blob, /** @type {string} */ name) {
	const a = document.createElement('a')
	a.href = URL.createObjectURL(blob)
	a.download = name
	a.click()
	setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}
