// Emme control panel: shared blocks from the panel kit plus the M's own sections.
import { createKit, opts } from '$lib/panel-kit.js'
import { M_DEFAULTS, M_PRESETS } from './params.js'
import { MAX_N, PROGRESSABLE } from './progression.js'

// Horizontal M axes: stored as fractions of the M's width, shown in px.
const AXES = ['leftStem', 'leftLeg', 'rightLeg', 'rightStem']
const M_KEYS = /** @type {(keyof typeof M_DEFAULTS)[]} */ (Object.keys(M_DEFAULTS))

/** Params that can become tracks, in panel order. */
export const ANIMATABLE = /** @type {const} */ ([
	['marginLeft', 'Margin left'],
	['marginRight', 'Margin right'],
	['marginTop', 'Margin top'],
	['marginBottom', 'Margin bottom'],
	['shapeHeight', 'Shape height'],
	['rowGap', 'Row gap'],
	['frame', 'Frame'],
	['frameColor', 'Frame colour'],
	['leftStem', 'Left stem'],
	['leftLeg', 'Left leg'],
	['apex', 'Apex x'],
	['rightLeg', 'Right leg'],
	['rightStem', 'Right stem'],
	['skew', 'Skew'],
	['rotation', 'Rotation'],
	['offsetX', 'Offset x'],
	['offsetY', 'Offset y'],
	['columnGap', 'Column gap'],
	['background', 'Background'],
	['shape', 'Shape colour'],
	['blur', 'Blur']
])
export const LABELS = Object.fromEntries(ANIMATABLE)
/**
 * @param {HTMLElement} container
 * @param {import('./params.js').EmmeParams} params
 * @param {import('$lib/panel-kit.js').Hooks} hooks
 */
export function createEmmePanel(container, params, hooks) {
	const { rebuild } = hooks
	const { folder, bind, when, get, set, pv, addLook, addCanvas, addMotion, finish } = createKit(container, params, hooks, LABELS)
	const boxW = () => params.width - params.marginLeft - params.marginRight

	// px view over the fractional axes; each clamped so the parts never overlap
	/** @type {Record<string, number>} */
	const axes = {}
	for (const key of AXES) {
		Object.defineProperty(axes, key, {
			get: () => get(key) * boxW(),
			set: (px) => {
				const others = AXES.filter((k) => k !== key).reduce((s, k) => s + get(k), 0)
				set(key, Math.min(Math.max(0, px / boxW()), Math.max(0, 1 - others)))
			}
		})
	}

	addLook()
	addCanvas()

	const size = folder('Margins & size')
	bind(size, pv, 'marginLeft', { min: 0, max: 400, step: 1 })
	bind(size, pv, 'marginRight', { min: 0, max: 400, step: 1 })
	bind(size, pv, 'marginTop', { min: 0, max: 1200, step: 1 })
	bind(size, pv, 'marginBottom', { min: 0, max: 1200, step: 1 })
	bind(size, pv, 'shapeHeight', { min: 100, max: 4096, step: 1 })
	bind(size, pv, 'rowGap', { min: -368, max: 600, step: 1 })

	bind(size, pv, 'frame', { min: 0, max: 300, step: 1 })
	when(bind(size, pv, 'frameColor'), () => params.frame > 0 || !!params.tracks.frame)

	// M shape: presets, reset, axes
	const mview = {
		get preset() {
			const hit = Object.entries(M_PRESETS).find(([, m]) =>
				M_KEYS.every((k) => Math.abs(Number(m[k]) - Number(params[k])) < 1e-4)
			)
			return hit ? hit[0] : 'Custom'
		},
		set preset(name) {
			const m = /** @type {any} */ (M_PRESETS)[name]
			if (m) for (const k of M_KEYS) /** @type {any} */ (params)[k] = m[k]
		}
	}
	const m = folder('M shape')
	m.addBinding(mview, 'preset', { label: 'Preset', options: opts([...Object.keys(M_PRESETS), 'Custom']) })
	m.addButton({ title: 'Reset M' }).on('click', () => {
		for (const k of M_KEYS) {
			/** @type {any} */ (params)[k] = M_DEFAULTS[k]
			delete params.tracks[k]
		}
		params.progressions = params.progressions.filter((g) => !M_KEYS.includes(/** @type {any} */ (g.key)))
		rebuild()
	})
	for (const key of ['leftStem', 'leftLeg']) bind(m, axes, key, { min: 0, max: boxW(), step: 0.01 })
	bind(m, pv, 'apex', { min: 0, max: 1, step: 0.001 })
	for (const key of ['rightLeg', 'rightStem']) bind(m, axes, key, { min: 0, max: boxW(), step: 0.01 })
	bind(m, pv, 'skew', { min: -60, max: 60, step: 0.1 })
	bind(m, pv, 'rotation', { min: -180, max: 180, step: 0.1 })
	m.addBinding(params, 'flip', { label: 'Flip horizontal' })

	// Progression: consecutive Ms step an axis over n rows/columns and back
	const pg = folder('Progression')
	const PLABEL = Object.fromEntries(PROGRESSABLE)
	params.progressions.forEach((g, i) => {
		const px = AXES.includes(g.key)
		const gv = {
			get to() {
				return px ? g.to * boxW() : g.to
			},
			set to(v) {
				g.to = px ? v / boxW() : v
			}
		}
		const sub = pg.addFolder({ title: `${PLABEL[g.key]} → over ${g.along}` })
		sub.addBinding(gv, 'to', {
			label: 'To',
			min: px || g.key === 'apex' ? 0 : g.key === 'skew' ? -60 : -180,
			max: px ? boxW() : g.key === 'apex' ? 1 : g.key === 'skew' ? 60 : 180,
			step: g.key === 'apex' ? 0.001 : 0.1
		})
		sub.addBinding(g, 'n', { label: 'Over n', min: 2, max: MAX_N, step: 1 })
		sub.addBinding(g, 'along', { label: 'Along', options: { Rows: 'rows', Columns: 'columns' } })
		sub.addButton({ title: 'Remove' }).on('click', () => {
			params.progressions = params.progressions.filter((_, j) => j !== i)
			rebuild()
		})
	})
	const add = { key: '' }
	pg.addBinding(add, 'key', {
		label: 'Add',
		options: { '—': '', ...Object.fromEntries(PROGRESSABLE.map(([k, l]) => [l, k])) }
	}).on('change', (ev) => {
		if (!ev.value) return
		const key = ev.value
		const from = /** @type {any} */ (params)[key]
		const to = AXES.includes(key) ? Math.max(0, from * 0.5) : key === 'apex' ? (from < 0.5 ? 1 : 0) : from + 15
		params.progressions = [...params.progressions, { key, to, along: 'rows', n: 4 }]
		rebuild()
	})

	const off = folder('Offsets & columns')
	bind(off, pv, 'offsetX', { min: -1080, max: 1080, step: 1 })
	bind(off, pv, 'offsetY', { min: 0, max: 1200, step: 1 })
	off.addBinding(params, 'columns', { label: 'Duplicate columns' })
	when(bind(off, pv, 'columnGap', { min: -300, max: 600, step: 1 }), () => params.columns)
	when(
		off.addBinding(params, 'columnDrift', { label: 'Column drift', min: -4, max: 4, step: 1 }),
		() => params.columns
	)

	addMotion()

	const col = folder('Colour & blur')
	bind(col, pv, 'background')
	bind(col, pv, 'shape')
	bind(col, pv, 'blur', { min: 0, max: 160, step: 0.5 })
	col.addBinding(params, 'dither', { label: 'Dither' })

	return finish()
}
