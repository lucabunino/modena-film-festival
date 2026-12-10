// Overlay: artwork laid over every Generator's output (logo, titles, dates…), pasted from
// Figma (Copy as PNG ⇧⌘C → image on the clipboard; Copy as SVG → <svg> text) or loaded
// from a file. Fitted inside the canvas, centred, aspect kept, so a Figma frame of the same
// ratio lands 1:1. Composited in sRGB like Figma, at export size (SVG stays sharp).

/** @typedef {{ kind: 'svg' | 'image', src: string, name: string }} Overlay  src = data URL */

const KEY = 'visual.overlay'

/** Read a file or blob as a data URL. */
const dataURL = (/** @type {Blob} */ b) =>
	new Promise((ok, no) => {
		const r = new FileReader()
		r.onload = () => ok(/** @type {string} */ (r.result))
		r.onerror = () => no(r.error)
		r.readAsDataURL(b)
	})

const svgURL = (/** @type {string} */ text) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text)

/** @returns {Promise<Overlay | null>} */
export async function overlayFromFile(/** @type {File} */ f) {
	if (f.type === 'image/svg+xml' || f.name.endsWith('.svg')) return { kind: 'svg', src: svgURL(await f.text()), name: f.name }
	if (f.type.startsWith('image/')) return { kind: 'image', src: await dataURL(f), name: f.name }
	return null
}

/** From a paste or drop: an image file, or SVG markup as text. @returns {Promise<Overlay | null>} */
export async function overlayFromTransfer(/** @type {DataTransfer | null} */ dt) {
	if (!dt) return null
	for (const f of dt.files) {
		const o = await overlayFromFile(f)
		if (o) return o
	}
	for (const item of dt.items) {
		if (item.kind === 'file' && item.type.startsWith('image/')) {
			const f = item.getAsFile()
			if (f) return overlayFromFile(f)
		}
	}
	const text = dt.getData('text/plain') || dt.getData('text/html')
	const m = text.match(/<svg[\s\S]*<\/svg>/i)
	if (m) return { kind: 'svg', src: svgURL(m[0]), name: 'Pasted SVG' }
	return null
}

/** @returns {Promise<HTMLImageElement>} */
export function loadImage(/** @type {string} */ src) {
	return new Promise((ok, no) => {
		const img = new Image()
		img.onload = () => ok(img)
		img.onerror = () => no(new Error('Could not read that image'))
		img.src = src
	})
}

/** Contain-fit box of an image inside w × h. */
export function fitBox(/** @type {HTMLImageElement} */ img, /** @type {number} */ w, /** @type {number} */ h) {
	const iw = img.naturalWidth || w
	const ih = img.naturalHeight || h
	const k = Math.min(w / iw, h / ih)
	const dw = iw * k
	const dh = ih * k
	return [(w - dw) / 2, (h - dh) / 2, dw, dh]
}

/** Draw the overlay into a 2D context of w × h. */
export function drawOverlay(/** @type {CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D} */ ctx, /** @type {HTMLImageElement} */ img, /** @type {number} */ w, /** @type {number} */ h) {
	ctx.clearRect(0, 0, w, h)
	ctx.imageSmoothingQuality = 'high'
	const [x, y, dw, dh] = fitBox(img, w, h)
	ctx.drawImage(img, x, y, dw, dh)
}

/** Overlay pixels (RGBA, straight alpha) at export size. */
function pixels(/** @type {HTMLImageElement} */ img, /** @type {number} */ w, /** @type {number} */ h) {
	const c = new OffscreenCanvas(w, h)
	const ctx = /** @type {OffscreenCanvasRenderingContext2D} */ (c.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' }))
	drawOverlay(ctx, img, w, h)
	return ctx.getImageData(0, 0, w, h, { colorSpace: 'srgb' }).data
}

/**
 * Wrap an export source so every frame carries the overlay ("over", sRGB like Figma).
 * @template {import('$lib/export/encode.js').Source & { svg?: (i: number) => string }} S
 * @param {S} src @param {HTMLImageElement | null} img @param {Overlay | null} ov
 * @returns {S}
 */
export function withOverlay(src, img, ov) {
	if (!img || !ov) return src
	/** @type {Uint8ClampedArray | null} */
	let px = null
	const ovPx = () => (px ??= pixels(img, src.w, src.h))
	const out = { ...src }
	out.frame8 = async (i) => {
		const f = (await src.frame8(i)).slice()
		const o = ovPx()
		for (let p = 0; p < f.length; p += 4) {
			const a = o[p + 3] / 255
			if (a === 0) continue
			const sa = f[p + 3] / 255
			const oa = a + sa * (1 - a)
			for (let c = 0; c < 3; c++) f[p + c] = Math.round((o[p + c] * a + f[p + c] * sa * (1 - a)) / oa)
			f[p + 3] = Math.round(oa * 255)
		}
		return f
	}
	out.frame16 = async (i) => {
		const f = (await src.frame16(i)).slice()
		const o = ovPx()
		const ch = src.channels ?? 3
		for (let p = 0, q = 0; q < o.length; p += ch, q += 4) {
			const a = o[q + 3] / 255
			if (a === 0) continue
			const sa = ch === 4 ? f[p + 3] / 65535 : 1
			const oa = a + sa * (1 - a)
			for (let c = 0; c < 3; c++) f[p + c] = Math.round((o[q + c] * 257 * a + f[p + c] * sa * (1 - a)) / oa)
			if (ch === 4) f[p + 3] = Math.round(oa * 65535)
		}
		return f
	}
	if (src.svg) {
		const svg = src.svg.bind(src)
		const [x, y, dw, dh] = fitBox(img, src.w, src.h)
		out.svg = (i) =>
			svg(i).replace(/<\/svg>\s*$/, `<image href="${ov.src}" x="${x}" y="${y}" width="${dw}" height="${dh}" preserveAspectRatio="none"/>\n</svg>`)
	}
	return out
}

export function saveOverlay(/** @type {Overlay | null} */ ov) {
	try {
		if (ov) localStorage.setItem(KEY, JSON.stringify(ov))
		else localStorage.removeItem(KEY)
	} catch {
		/* too big for storage: it stays for this session only */
	}
}
/** @returns {Overlay | null} */
export function loadOverlay() {
	try {
		return JSON.parse(localStorage.getItem(KEY) ?? 'null')
	} catch {
		return null
	}
}
