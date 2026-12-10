// Bands control panel: shared blocks from the panel kit plus background, bands and stripes.
import { STOCK } from './stock.js'
import { MOTIONS } from './motions.js'
import { createKit } from '$lib/panel-kit.js'

export const ANIMATABLE = /** @type {const} */ ([
	['top', 'Top band'],
	['bottom', 'Bottom band'],
	['band', 'Band colour'],
	['blur', 'Blur'],
	['frame', 'Frame'],
	['frameColor', 'Frame colour'],
	['stripeHeight', 'Stripe height'],
	['stripeGap', 'Stripe gap'],
	['offsetY', 'Stripe offset'],
	['background', 'Background'],
	['mediaScale', 'Media scale'],
	['mediaX', 'Media x'],
	['mediaY', 'Media y']
])
export const LABELS = Object.fromEntries(ANIMATABLE)

/**
 * @param {HTMLElement} container
 * @param {import('./params.js').BandsParams} params
 * @param {import('$lib/panel-kit.js').Hooks} hooks
 */
export function createBandsPanel(container, params, hooks) {
	const { folder, bind, when, pv, addLook, addCanvas, addMotion, finish } = createKit(container, params, hooks, LABELS)
	addLook()
	addCanvas()

	const bands = folder('Bands')
	bind(bands, pv, 'top', { min: 0, max: params.height, step: 1 })
	bind(bands, pv, 'bottom', { min: 0, max: params.height, step: 1 })
	bind(bands, pv, 'band')
	bind(bands, pv, 'blur', { min: 0, max: 400, step: 0.5 })
	bind(bands, pv, 'frame', { min: 0, max: 300, step: 1 })
	when(bind(bands, pv, 'frameColor'), () => params.frame > 0 || !!params.tracks.frame)
	bands.addBinding(params, 'dither', { label: 'Dither' })

	const bg = folder('Background')
	bg.addBinding(params, 'bgMode', {
		label: 'Behind',
		options: { Colour: 'colour', 'Photo / video': 'media', Transparent: 'transparent' }
	})
	when(bind(bg, pv, 'background'), () => params.bgMode === 'colour' || !!params.tracks.background)
	const isMedia = () => params.bgMode === 'media'
	when(bg.addBinding(params, 'stock', {
		label: 'Stock',
		options: { '—': '', ...Object.fromEntries(STOCK.map((m) => [`${m.kind === 'video' ? '▶' : '◻'} ${m.name}`, m.id])) }
	}).on('change', () => {
		if (params.stock) params.bgMode = 'media'
		hooks.rebuild()
	}), isMedia)
	const media = { get name() { return hooks.mediaName?.() || '—' } }
	when(bg.addBinding(media, 'name', { label: 'Media', readonly: true }), isMedia)
	// opening a file switches to photo / video, so this one is always there
	bg.addButton({ title: 'Choose photo / video…' }).on('click', () => hooks.pickMedia?.())
	when(bg.addButton({ title: 'Remove media' }).on('click', () => hooks.clearMedia?.()), isMedia)
	when(bind(bg, pv, 'mediaScale', { min: 0.5, max: 4, step: 0.01 }), isMedia)
	when(bind(bg, pv, 'mediaX', { min: -2000, max: 2000, step: 1 }), isMedia)
	when(bind(bg, pv, 'mediaY', { min: -2000, max: 2000, step: 1 }), isMedia)

	// stripes are what moves in Bands: their layout lives with the speed curve
	addMotion({
		presets: MOTIONS,
		extra: (/** @type {any} */ mo) => {
			mo.addBinding(params, 'stripes', { label: 'Stripes' })
			const on = () => params.stripes
			when(bind(mo, pv, 'stripeHeight', { min: 2, max: 1200, step: 1 }), on)
			when(bind(mo, pv, 'stripeGap', { min: 0, max: 1200, step: 1 }), on)
			when(bind(mo, pv, 'offsetY', { min: 0, max: 1200, step: 1 }), on)
		}
	})
	return finish()
}
