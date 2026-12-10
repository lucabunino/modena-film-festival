// Panel building blocks shared by every Generator (Tweakpane).
// Bindings go through a view over `params`: a param with a track reads its value at the
// playhead and writes a key there (never while playing); any other param reads and writes
// directly. Structural changes (looks, progressions, media) rebuild the whole panel.
import { PALETTE } from './palette.js'
import { Pane } from 'tweakpane'
import { MOTION_PRESETS, copyMotion, stepZone } from '$lib/motion.js'
import { setKey, valueAt } from '$lib/tracks.js'
import { same } from '$lib/looks.js'

export const opts = (/** @type {string[]} */ names) => Object.fromEntries(names.map((k) => [k, k]))

const CANVAS_PRESETS = {
	'1080 × 1440': [1080, 1440],
	'1080 × 1350': [1080, 1350],
	'1080 × 1920': [1080, 1920],
	'1080 × 1080': [1080, 1080],
	'1920 × 1080': [1920, 1080],
	Custom: null
}

/** folder open/closed survives rebuilds */
/** @type {Record<string, boolean>} */
const expanded = { Look: true, Motion: true }

/**
 * @typedef {object} Hooks
 * @property {() => number} time playhead, s
 * @property {() => boolean} playing tracks are read-only while true
 * @property {(key: string) => void} toggleTrack add or remove a param's track
 * @property {() => void} rebuild rebuild the panel after a structural change
 * @property {{ names: () => string[], current: () => string, apply: (name: string) => void,
 *   save: () => void, remove: () => void, download: () => void, upload: () => void,
 *   link: () => void, edits: () => string[] | null }} looks  edits: changed settings vs the look, null = no look
 * @property {() => void} [pickMedia] Generators with a media background
 * @property {() => void} [clearMedia]
 * @property {() => string} [mediaName]
 */

/**
 * @param {HTMLElement} container
 * @param {any} params live params
 * @param {Hooks} hooks
 * @param {Record<string, string>} labels animatable keys → labels
 */
export function createKit(container, params, hooks, labels) {
	const pane = new Pane({ container })
	const { time, playing, toggleTrack, looks } = hooks

	/** @param {string} title */
	const folder = (title) => {
		const f = pane.addFolder({ title, expanded: expanded[title] ?? false })
		f.on('fold', (ev) => (expanded[title] = ev.expanded))
		return f
	}

	/** @param {string} key */
	const get = (key) => {
		const tr = params.tracks[key]
		return tr ? valueAt(tr, time(), params.motion.duration) : params[key]
	}
	// true while the pane re-reads values (time moved, preset applied…): sliders round and
	// write back then, which must never add keyframes
	let syncing = false
	/** @param {string} key @param {any} v */
	const set = (key, v) => {
		const tr = params.tracks[key]
		if (tr && (playing() || syncing)) return // never key a moving playhead or a refresh
		if (tr) params.tracks[key] = setKey(tr, time(), v, params.motion.duration, params.motion.fps)
		else params[key] = v
	}
	const pv = new Proxy(/** @type {any} */ ({}), {
		has: () => true,
		get: (_, k) => get(/** @type {string} */ (k)),
		set: (_, k, v) => (set(/** @type {string} */ (k), v), true)
	})

	/** @type {Map<string, HTMLButtonElement>} */
	const toggles = new Map()
	/** Controls shown only while their mode is on. @type {[any, () => boolean][]} */
	const conditions = []
	/** @param {any} b binding, button or folder @param {() => boolean} cond */
	const when = (b, cond) => (conditions.push([b, cond]), b)
	/**
	 * Animatable binding: ◇ on hover adds a track, ◆ removes it.
	 * @param {any} f @param {any} target @param {string} key @param {object} [o]
	 */
	const bind = (f, target, key, o = {}) => {
		const b = f.addBinding(target, key, { label: labels[key] ?? key, ...o })
		const btn = document.createElement('button')
		btn.className = 'track-toggle'
		btn.type = 'button'
		btn.addEventListener('click', (e) => {
			e.stopPropagation()
			toggleTrack(key)
		})
		b.element.classList.add('has-toggle')
		b.element.prepend(btn)
		toggles.set(key, btn)
		const v = params.tracks[key] ? params.tracks[key][0]?.[1] : target[key]
		if (typeof v === 'string' && v.startsWith('#')) {
			// festival colours one click away
			const row = document.createElement('div')
			row.className = 'swatches'
			for (const [name, hex] of Object.entries(PALETTE)) {
				const sw = document.createElement('button')
				sw.type = 'button'
				sw.title = `${name} ${hex}`
				sw.style.background = hex
				sw.addEventListener('click', () => {
					set(key, hex)
					pane.refresh()
				})
				row.append(sw)
			}
			;(b.element.querySelector('.tp-lblv_v') ?? b.element).append(row)
		}
		return b
	}

	function addLook() {
		const lk = folder('Look')
		const lv = {
			get look() {
				return looks.current()
			},
			set look(name) {
				if (name !== looks.current()) looks.apply(name)
			}
		}
		lk.addBinding(lv, 'look', { label: 'Look', options: opts(looks.names()) })
		// settings changed since the look was applied: the menu name alone would claim 1:1
		const named = (/** @type {string} */ k) => (k === 'motion' ? 'Motion' : (labels[k] ?? k.replace(/([A-Z])/g, ' $1').toLowerCase()))
		const ed = {
			get edited() {
				const keys = looks.edits()
				if (!keys) return '—'
				if (!keys.length) return 'none, as preset'
				const list = keys.map(named)
				return `${list.length} · ${list.slice(0, 4).join(', ')}${list.length > 4 ? '…' : ''}`
			}
		}
		lk.addBinding(ed, 'edited', { label: 'Edited', readonly: true })
		lk.addButton({ title: 'Save look…' }).on('click', looks.save)
		if (looks.current().startsWith('★ ')) lk.addButton({ title: 'Delete saved look' }).on('click', looks.remove)
		lk.addButton({ title: 'Download JSON' }).on('click', looks.download)
		lk.addButton({ title: 'Open JSON…' }).on('click', looks.upload)
		lk.addButton({ title: 'Copy share link' }).on('click', looks.link)
	}

	function addCanvas() {
		const view = {
			get canvas() {
				const hit = Object.entries(CANVAS_PRESETS).find(
					([, s]) => s && s[0] === params.width && s[1] === params.height
				)
				return hit ? hit[0] : 'Custom'
			},
			set canvas(name) {
				const s = /** @type {any} */ (CANVAS_PRESETS)[name]
				if (s) [params.width, params.height] = s
			}
		}
		const canvas = folder('Canvas')
		canvas.addBinding(view, 'canvas', { options: opts(Object.keys(CANVAS_PRESETS)), label: 'Size' })
		canvas.addBinding(params, 'width', { min: 320, max: 4096, step: 1 })
		canvas.addBinding(params, 'height', { min: 320, max: 4096, step: 1 })
		return canvas
	}

	/**
	 * Motion folder. A Generator can pass its own presets (a motion plus other settings,
	 * e.g. stripe layout) and add its own controls right under the preset.
	 * @param {{ presets?: Record<string, { motion: any, [k: string]: any }>, extra?: (f: any) => void }} [o]
	 */
	function addMotion({ presets, extra } = {}) {
		const motion = params.motion
		let lastDuration = motion.duration
		const list = presets ?? Object.fromEntries(Object.entries(MOTION_PRESETS).map(([n, m]) => [n, { motion: m }]))
		// sliders round what they write back, so numbers match within a hair
		/** @returns {boolean} */
		const mv = {
			get preset() {
				const hit = Object.entries(list).find(([, { motion: m, ...rest }]) =>
					same(m, motion) && Object.entries(rest).every(([k, v]) => same(params[k], v))
				)
				return hit ? hit[0] : 'Custom'
			},
			set preset(name) {
				if (!list[name]) return
				const { motion: m, ...rest } = list[name]
				const next = copyMotion(m)
				const k = next.duration / motion.duration
				// tracks keep their shape over the new length
				for (const [key, tr] of Object.entries(params.tracks)) {
					params.tracks[key] = /** @type {any[]} */ (tr).map(([t, ...r]) => [t * k, ...r])
				}
				Object.assign(motion, next)
				Object.assign(params, structuredClone(rest))
				lastDuration = motion.duration
				if (Object.keys(rest).length) queueMicrotask(() => hooks.rebuild())
			}
		}
		const mo = folder('Motion')
		mo.addBinding(mv, 'preset', { label: 'Preset', options: opts([...Object.keys(list), 'Custom']) })
		extra?.(mo)

		// Min/max speed (rows per frame): remap every key between the curve's lowest and highest
		// step. Min always stays under max, so the curve never collapses to a flat line.
		const GAP = 0.0005
		const range = () => {
			const s = motion.keys.map((/** @type {number[]} */ k) => k[1])
			return [Math.min(...s), Math.max(...s)]
		}
		/** @param {number} lo @param {number} hi */
		const remap = (lo, hi) => {
			const [a, b] = range()
			if (b - a < 1e-6) {
				// flat curve: min moves it all; max adds a peak halfway through the loop
				if (hi - lo < GAP) {
					motion.keys = motion.keys.map(([t, , ...rest]) => [t, lo, ...rest])
					return
				}
				const D = motion.duration
				const ends = motion.keys.filter((/** @type {number[]} */ k) => k[0] < 0.01 || k[0] > D - 0.01).map(([t]) => [t, lo])
				motion.keys = [ends[0], [D / 2, hi], ...ends.slice(1)]
				return
			}
			const f = (hi - lo) / (b - a)
			motion.keys = motion.keys.map(([t, s, d]) => {
				const v = lo + (s - a) * f
				return d === undefined ? [t, v] : [t, v, d * f]
			})
		}
		const speed = {
			get min() {
				return range()[0]
			},
			set min(v) {
				const [a, b] = range()
				remap(b - a < 1e-6 ? v : Math.min(v, b - GAP), b - a < 1e-6 ? v : b)
			},
			get max() {
				return range()[1]
			},
			set max(v) {
				remap(range()[0], Math.max(v, range()[0]))
			},
			get looks() {
				const top = range()[1]
				return `${(top * motion.fps).toFixed(1)} rows/s · ${stepZone(top)}`
			}
		}
		mo.addBinding(speed, 'min', { label: 'Speed min', min: 0, max: 1.2, step: 0.0001 })
		mo.addBinding(speed, 'max', { label: 'Speed max', min: 0, max: 1.2, step: 0.0001 })
		mo.addBinding(speed, 'looks', { label: 'Top speed', readonly: true })
		mo.addBinding(motion, 'direction', { label: 'Direction', options: { Down: 1, Up: -1 } })
		mo.addBinding(motion, 'fps', { label: 'Fps', options: { 3: 3, 6: 6, 12: 12, 24: 24, 25: 25, 30: 30, 50: 50, 60: 60 } })
		// Changing the length stretches the curve and every track rather than cutting them.
		mo.addBinding(motion, 'duration', { label: 'Length s', min: 1, max: 120, step: 0.1 }).on('change', (ev) => {
			const k = ev.value / lastDuration
			if (k !== 1) {
				motion.keys = motion.keys.map(([t, ...rest]) => [t * k, ...rest])
				for (const [key, tr] of Object.entries(params.tracks)) {
					params.tracks[key] = /** @type {any[]} */ (tr).map(([t, ...rest]) => [t * k, ...rest])
				}
			}
			lastDuration = ev.value
		})
		mo.addBinding(motion, 'fpsMode', {
			label: 'Frame rate',
			options: { Constant: 'constant', Ramp: 'ramp', Inverted: 'inverted' }
		})
		when(mo.addBinding(motion, 'minFps', { label: 'Min fps', min: 1, max: 60, step: 1 }), () => motion.fpsMode !== 'constant')
		mo.addBinding(motion, 'shutter', { label: 'Shutter', min: 0, max: 2, step: 0.01 })
		mo.addBinding(motion, 'cap', { label: 'Blur cap px', min: 0, max: 1200, step: 1 })
		return mo
	}

	/** Call last: wires refresh and returns the panel handle the page keeps. */
	function finish() {
		const refresh = () => {
			syncing = true
			for (const [key, btn] of toggles) {
				const on = !!params.tracks[key]
				btn.textContent = on ? '◆' : '◇'
				btn.classList.toggle('on', on)
				btn.parentElement?.classList.toggle('tracked', on)
				btn.title = on ? `Remove ${labels[key]} track` : `Animate ${labels[key]}`
			}
			for (const [b, cond] of conditions) b.hidden = !cond()
			pane.refresh()
			syncing = false
		}
		pane.on('change', () => {
			if (!syncing) refresh() // keep px views, presets and ◆ marks in sync
		})
		refresh()
		return { pane, refresh }
	}

	return { pane, folder, bind, when, get, set, pv, addLook, addCanvas, addMotion, finish }
}
