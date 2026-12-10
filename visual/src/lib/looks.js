// Looks shared by every Generator: whole settings, built in or saved by name in this browser,
// as JSON files or as a share link. Saved looks are kept per Generator.

/** Full settings for a look over the Generator's defaults. */
export function lookState(/** @type {any} */ defaults, /** @type {any} */ partial) {
	return { ...structuredClone(defaults), ...structuredClone(partial), generator: defaults.generator }
}

/** Replace every setting in place (params is the live, reactive object). */
export function applyState(/** @type {any} */ params, /** @type {any} */ defaults, /** @type {any} */ state) {
	const full = lookState(defaults, state)
	for (const k of Object.keys(params)) if (!(k in full)) delete params[k]
	for (const k of Object.keys(full)) params[k] = full[k]
}

/** Deep compare, tolerant of slider rounding (numbers within 1e-4 + 0.1 %). */
export function same(/** @type {any} */ a, /** @type {any} */ b) {
	if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= 1e-4 + 1e-3 * Math.abs(b)
	if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => same(v, b[i]))
	if (a && b && typeof a === 'object' && typeof b === 'object') {
		const ka = Object.keys(a).filter((k) => a[k] !== undefined)
		const kb = Object.keys(b).filter((k) => b[k] !== undefined)
		return ka.length === kb.length && kb.every((k) => same(a[k], b[k]))
	}
	return a === b
}

/** Settings that differ from a reference state (top-level keys; tracks per animated setting). */
export function overrides(/** @type {any} */ state, /** @type {any} */ ref) {
	/** @type {string[]} */
	const out = []
	for (const k of new Set([...Object.keys(state), ...Object.keys(ref)])) {
		if (k === 'generator' || k === 'tracks') continue
		if (!same(state[k], ref[k])) out.push(k)
	}
	const ta = state.tracks ?? {}
	const tb = ref.tracks ?? {}
	for (const k of new Set([...Object.keys(ta), ...Object.keys(tb)])) {
		if (!same(ta[k], tb[k]) && !out.includes(k)) out.push(k)
	}
	return out
}

const key = (/** @type {string} */ gen) => `visual.${gen}.looks`

/** @returns {Record<string, any>} */
export function savedLooks(/** @type {string} */ gen) {
	try {
		const old = localStorage.getItem('visual.rush.looks') // Emme was called Rush
		if (gen === 'emme' && old && !localStorage.getItem(key(gen))) localStorage.setItem(key(gen), old)
		return JSON.parse(localStorage.getItem(key(gen)) ?? '{}')
	} catch {
		return {}
	}
}
export function saveLook(/** @type {string} */ gen, /** @type {string} */ name, /** @type {any} */ state) {
	localStorage.setItem(key(gen), JSON.stringify({ ...savedLooks(gen), [name]: state }))
}
export function deleteLook(/** @type {string} */ gen, /** @type {string} */ name) {
	const all = savedLooks(gen)
	delete all[name]
	localStorage.setItem(key(gen), JSON.stringify(all))
}

// Files and links
export function downloadJSON(/** @type {any} */ state, /** @type {string} */ name) {
	const blob = new Blob([JSON.stringify(state, null, '\t')], { type: 'application/json' })
	const a = document.createElement('a')
	a.href = URL.createObjectURL(blob)
	a.download = `${name}.json`
	a.click()
	URL.revokeObjectURL(a.href)
}
/** @returns {Promise<any>} */
export function pickJSON() {
	return new Promise((res, rej) => {
		const input = document.createElement('input')
		input.type = 'file'
		input.accept = 'application/json,.json'
		input.onchange = async () => {
			try {
				res(JSON.parse(await /** @type {File} */ (input.files?.[0]).text()))
			} catch (e) {
				rej(e)
			}
		}
		input.click()
	})
}
export function encodeLink(/** @type {any} */ state) {
	const bytes = new TextEncoder().encode(JSON.stringify(state))
	const b64 = btoa(String.fromCharCode(...bytes))
	return `${location.origin}${location.pathname}#look=${b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`
}
export function decodeLink(/** @type {string} */ hash) {
	const m = hash.match(/look=([\w-]+)/)
	if (!m) return null
	try {
		const b64 = m[1].replace(/-/g, '+').replace(/_/g, '/')
		const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
		return JSON.parse(new TextDecoder().decode(bytes))
	} catch {
		return null
	}
}
