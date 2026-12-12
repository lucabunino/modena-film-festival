<script>
	import { onMount, untrack } from 'svelte'
	import { GENERATORS, BY_ID } from '$lib/generators/index.js'
	import { buildMotion, normalizeKeys, stepZone } from '$lib/motion.js'
	import { normalizeTrack, resolve } from '$lib/tracks.js'
	import KeyCurve from '$lib/components/KeyCurve.svelte'
	import TrackLane from '$lib/components/TrackLane.svelte'
	import ExportDialog from '$lib/components/ExportDialog.svelte'
	import { dragResize } from '$lib/resize.js'
	import { seekVideo } from '$lib/generators/bands/export.js'
	import { STOCK_BY_ID } from '$lib/generators/bands/stock.js'
	import {
		applyState,
		decodeLink,
		deleteLook,
		downloadJSON,
		encodeLink,
		lookState,
		pickJSON,
		overrides,
		saveLook,
		savedLooks
	} from '$lib/looks.js'
	import {
		drawOverlay,
		loadImage,
		loadOverlay,
		overlayFromFile,
		overlayFromTransfer,
		saveOverlay,
		withOverlay
	} from '$lib/overlay.js'

	let generator = $state('emme')
	const gen = $derived(BY_ID[generator])
	let params = $state(lookState(BY_ID.emme.defaults, BY_ID.emme.looks[BY_ID.emme.defaultLook]))
	/** @type {HTMLCanvasElement | undefined} */
	let canvas = $state()
	/** @type {HTMLElement | undefined} */
	let controls = $state()
	/** @type {any} */
	let renderer = $state.raw(null)
	let error = $state('')

	let frame = $state(0)
	let playing = $state(false)
	let speed = $state(1)
	let loop = $state(true)

	const plan = $derived(buildMotion(params.motion, gen.period(params), gen.cycle(params)))
	const current = $derived(((frame % plan.N) + plan.N) % plan.N)
	const step = $derived(plan.step[current] ?? 0)
	const scaleOff = $derived(Math.abs(plan.scale - 1) > 0.02)
	const shown = $derived(plan.frame(current))
	// held frames hold the tracks too
	const time = $derived(shown.seed / params.motion.fps)
	const free = $derived(gen.animatable.filter(([k]) => !params.tracks[k]))

	/** @type {{ pane: import('tweakpane').Pane, refresh: () => void } | undefined} */
	let panel
	let lookName = $state('Red')
	// Preview zoom / pan: 1 = fit. Pinch or Ctrl/⌘+wheel zooms at the cursor,
	// wheel or drag pans, double-click fits.
	let view2 = $state({ z: 1, x: 0, y: 0 })
	/** @type {HTMLElement | undefined} */
	let stageEl = $state()
	const pct = $derived(canvas && canvas.width ? Math.round(((view2.z * canvas.clientWidth) / canvas.width) * 100) : 100)
	/** @param {number} z2 @param {number} [px] @param {number} [py] cursor from stage centre */
	function zoomTo(z2, px = 0, py = 0) {
		z2 = Math.min(16, Math.max(0.1, z2))
		const k = z2 / view2.z
		view2 = { z: z2, x: px - (px - view2.x) * k, y: py - (py - view2.y) * k }
	}
	const fitView = () => (view2 = { z: 1, x: 0, y: 0 })
	/** actual pixels: one canvas px per screen px */
	const actualSize = () => canvas && zoomTo(canvas.width / canvas.clientWidth)
	/** @param {WheelEvent} e */
	function stageWheel(e) {
		e.preventDefault()
		if (e.ctrlKey || e.metaKey) {
			const r = /** @type {HTMLElement} */ (stageEl).getBoundingClientRect()
			zoomTo(view2.z * Math.exp(-e.deltaY * 0.01), e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2)
		} else view2 = { ...view2, x: view2.x - e.deltaX, y: view2.y - e.deltaY }
	}
	/** @param {PointerEvent} e */
	function stagePan(e) {
		if (e.button !== 0 && e.button !== 1) return
		if (/** @type {HTMLElement} */ (e.target).closest('button, .dialog, dialog')) return
		const sx = e.clientX
		const sy = e.clientY
		const { x, y } = view2
		const move = (/** @type {PointerEvent} */ m) => (view2 = { ...view2, x: x + m.clientX - sx, y: y + m.clientY - sy })
		const up = () => {
			window.removeEventListener('pointermove', move)
			window.removeEventListener('pointerup', up)
		}
		window.addEventListener('pointermove', move)
		window.addEventListener('pointerup', up)
	}

	let toast = $state('')
	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let toastTimer
	function notify(/** @type {string} */ msg) {
		toast = msg
		clearTimeout(toastTimer)
		toastTimer = setTimeout(() => (toast = ''), 2000)
	}

	// Timeline zoom: visible window as fractions of the loop, so it survives length changes.
	let zoom = $state([0, 1])
	const view = $derived(
		/** @type {[number, number]} */ ([zoom[0] * params.motion.duration, zoom[1] * params.motion.duration])
	)
	/** @type {SVGSVGElement | undefined} */
	let ruler = $state()
	let rulerW = $state(600)
	const RPAD = { l: 34, r: 10 }
	const ticks = $derived.by(() => {
		const span = view[1] - view[0]
		const stepS = span > 12 ? 2 : span > 4 ? 1 : span > 1.5 ? 0.5 : 0.25
		const out = []
		for (let t = Math.ceil(view[0] / stepS) * stepS; t <= view[1] + 1e-9; t += stepS) out.push(+t.toFixed(3))
		return out
	})
	const rx = (/** @type {number} */ t) =>
		RPAD.l + ((t - view[0]) / (view[1] - view[0])) * (rulerW - RPAD.l - RPAD.r)

	/** time under the pointer, from the ruler's geometry (every lane shares it) */
	function timeAt(/** @type {number} */ clientX) {
		const r = /** @type {SVGSVGElement} */ (ruler).getBoundingClientRect()
		const f = (clientX - r.left - RPAD.l) / (r.width - RPAD.l - RPAD.r)
		return Math.min(params.motion.duration, Math.max(0, view[0] + f * (view[1] - view[0])))
	}
	function seek(/** @type {number} */ t) {
		playing = false
		frame = Math.min(plan.N - 1, Math.round(t * params.motion.fps))
	}
	let scrubbing = $state(false)

	/**
	 * Ctrl/⌘ or Alt (as in After Effects) + wheel zooms time around the pointer;
	 * Shift + wheel zooms the lanes' height; sideways wheel pans.
	 */
	let vzoom = $state(1)
	let speedH = $state(150) // speed curve height, px (drag its grip)
	let tracksH = $state(320) // timeline height, px (drag its top edge)
	let panelW = $state(320) // left panel width, px (drag its right edge)
	function onwheel(/** @type {WheelEvent} */ e) {
		if (!ruler) return
		const [a, b] = zoom
		const span = b - a
		// macOS turns Shift + wheel into a sideways delta
		const d = e.deltaY || e.deltaX
		if (e.shiftKey) {
			e.preventDefault()
			vzoom = Math.min(4, Math.max(0.5, vzoom * Math.exp(-d * 0.005)))
		} else if (e.ctrlKey || e.metaKey || e.altKey) {
			e.preventDefault()
			const r = ruler.getBoundingClientRect()
			const f = Math.min(1, Math.max(0, (e.clientX - r.left - RPAD.l) / (r.width - RPAD.l - RPAD.r)))
			const pivot = a + f * span
			const next = Math.min(1, Math.max(0.02, span * Math.exp(d * 0.01)))
			setZoom(pivot - f * next, next)
		} else if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
			e.preventDefault()
			setZoom(a + (e.deltaX / rulerW) * span, span)
		}
	}
	function setZoom(/** @type {number} */ start, /** @type {number} */ span) {
		const st = Math.min(1 - span, Math.max(0, start))
		zoom = [st, st + span]
	}
	function zoomBy(/** @type {number} */ k) {
		const [a, b] = zoom
		const c = Math.min(Math.max(time / params.motion.duration, a), b)
		const span = Math.min(1, Math.max(0.02, (b - a) * k))
		setZoom(c - span / 2, span)
	}

	// Looks: built-in, saved in this browser (★), JSON files, share links
	const lookNames = () => {
		const names = [...Object.keys(gen.looks), ...Object.keys(savedLooks(gen.id)).map((n) => `★ ${n}`)]
		return names.includes(lookName) ? names : [...names, lookName]
	}
	const snapshot = () => $state.snapshot(params)
	function setLook(/** @type {any} */ state, /** @type {string} */ name) {
		applyState(params, gen.defaults, state)
		lookName = name
		frame = 0
		rebuild()
	}
	const looks = {
		names: lookNames,
		current: () => lookName,
		apply: (/** @type {string} */ name) => {
			const state = name.startsWith('★ ') ? savedLooks(gen.id)[name.slice(2)] : gen.looks[name]
			if (state) setLook(state, name)
		},
		save: () => {
			const name = prompt('Save look as', lookName.replace(/^★ /, ''))?.trim()
			if (!name) return
			saveLook(gen.id, name, snapshot())
			lookName = `★ ${name}`
			notify(`Saved “${name}”`)
			rebuild()
		},
		remove: () => {
			const name = lookName.replace(/^★ /, '')
			if (!confirm(`Delete saved look “${name}”?`)) return
			deleteLook(gen.id, name)
			lookName = 'Custom'
			rebuild()
		},
		download: () =>
			downloadJSON(snapshot(), `${gen.id}_${lookName.replace(/^★ /, '').replace(/\W+/g, '-').toLowerCase()}`),
		upload: async () => {
			try {
				const state = await pickJSON()
				if (state.generator && state.generator !== gen.id && BY_ID[state.generator]) switchGenerator(state.generator)
				setLook(state, 'Custom')
			} catch {
				notify('Could not read that file')
			}
		},
		link: async () => {
			await navigator.clipboard.writeText(encodeLink(snapshot()))
			notify('Share link copied')
		},
		edits: () => edits
	}
	// what differs from the chosen look (null when the settings come from no look)
	const edits = $derived.by(() => {
		const ref = lookName.startsWith('★ ') ? savedLooks(gen.id)[lookName.slice(2)] : gen.looks[lookName]
		return ref ? overrides($state.snapshot(params), lookState(gen.defaults, ref)) : null
	})

	function makePanel() {
		panel = gen.createPanel(/** @type {HTMLElement} */ (controls), params, {
			time: () => time,
			playing: () => playing,
			toggleTrack: (key) => (params.tracks[key] ? removeTrack(key) : addTrack(key)),
			rebuild,
			looks,
			pickMedia,
			clearMedia,
			mediaName: () => mediaName
		})
	}

	// Switching Generator keeps each one's settings for this session.
	/** @type {Record<string, { params: any, look: string }>} */
	const stash = {}
	function switchGenerator(/** @type {string} */ id) {
		if (id === generator || !BY_ID[id]) return
		stash[generator] = { params: $state.snapshot(params), look: lookName }
		const next = BY_ID[id]
		const kept = stash[id]
		playing = false
		frame = 0
		zoom = [0, 1]
		generator = id
		params = kept?.params ?? lookState(next.defaults, next.looks[next.defaultLook])
		lookName = kept?.look ?? next.defaultLook
		renderer = new next.Renderer(/** @type {HTMLCanvasElement} */ (canvas))
		renderer.setMedia?.(mediaEl)
		rebuild()
	}

	// Photo / video behind a Generator (not part of looks: files stay on this machine)
	/** @type {HTMLImageElement | HTMLVideoElement | null} */
	let mediaEl = $state.raw(null)
	let mediaName = $state('')
	/** @param {string} url @param {boolean} isVideo */
	async function openMedia(url, isVideo) {
		if (isVideo) {
			const v = document.createElement('video')
			v.crossOrigin = 'anonymous'
			v.muted = true
			v.playsInline = true
			v.preload = 'auto'
			v.src = url
			await new Promise((res, rej) => ((v.onloadeddata = res), (v.onerror = rej)))
			return v
		}
		const img = new Image()
		img.crossOrigin = 'anonymous'
		img.src = url
		await img.decode()
		return img
	}
	/** @param {HTMLImageElement | HTMLVideoElement | null} el @param {string} name */
	function useMedia(el, name) {
		if (mediaEl?.src.startsWith('blob:')) URL.revokeObjectURL(mediaEl.src)
		if (mediaEl instanceof HTMLVideoElement) mediaEl.pause()
		mediaEl = el
		mediaName = name
		renderer?.setMedia?.(el)
		if (el instanceof HTMLVideoElement && Number.isFinite(el.duration)) fitLength(el.duration)
		redraw()
	}
	/** Loop length follows a video (whole frames, 1–120 s): curve keys and tracks stretch with it. */
	function fitLength(/** @type {number} */ seconds) {
		const m = params.motion
		const D = Math.min(120, Math.max(1, Math.round(seconds * m.fps) / m.fps))
		const k = D / m.duration
		if (Math.abs(k - 1) < 1e-6) return
		m.keys = m.keys.map(([t, ...r]) => [t * k, ...r])
		for (const [key, tr] of Object.entries(params.tracks)) {
			params.tracks[key] = /** @type {any[]} */ (tr).map(([t, ...r]) => [t * k, ...r])
		}
		m.duration = D
		frame = 0
		rebuild()
		notify(`Loop length set to the video: ${D.toFixed(2)} s`)
	}
	function pickMedia() {
		const input = document.createElement('input')
		input.type = 'file'
		input.accept = 'image/*,video/*'
		input.onchange = async () => {
			const file = input.files?.[0]
			if (!file) return
			const url = URL.createObjectURL(file)
			try {
				const el = await openMedia(url, file.type.startsWith('video/'))
				params.stock = ''
				loadedStock = ''
				useMedia(el, file.name)
				params.bgMode = 'media'
				rebuild()
			} catch {
				URL.revokeObjectURL(url)
				notify('Could not open that file')
			}
		}
		input.click()
	}
	function clearMedia() {
		params.stock = ''
		loadedStock = ''
		useMedia(null, '')
		if (params.bgMode === 'media') params.bgMode = 'colour'
		rebuild()
	}
	// stock media follows params.stock (looks and share links can set it)
	let loadedStock = ''
	$effect(() => {
		const id = params.stock
		if (!id && loadedStock) {
			loadedStock = ''
			untrack(() => useMedia(null, ''))
			return
		}
		if (!id || id === loadedStock || !STOCK_BY_ID[id]) return
		loadedStock = id
		const m = STOCK_BY_ID[id]
		mediaName = `${m.name} (loading…)`
		openMedia(m.src, m.kind === 'video').then(
			(el) => {
				if (params.stock !== id) return
				useMedia(el, m.name)
				panel?.refresh()
			},
			() => {
				loadedStock = ''
				mediaName = ''
				notify(`Could not load ${m.name}`)
			}
		)
	})
	// a video background follows the playhead
	// playing: video plays natively, resynced only on drift (seeking every frame flickers);
	// paused: exact seek to the playhead.
	$effect(() => {
		const v = mediaEl
		if (!(v instanceof HTMLVideoElement) || params.bgMode !== 'media') return
		const t = time
		if (playing) {
			v.playbackRate = speed
			if (v.paused) v.play().catch(() => {})
			const target = v.duration ? t % v.duration : 0
			let drift = Math.abs(v.currentTime - target)
			if (v.duration) drift = Math.min(drift, v.duration - drift)
			if (drift > 0.2 && !v.seeking) v.currentTime = target
		} else {
			v.pause()
			seekVideo(v, t).then(redraw)
		}
	})

	/** Rebuild after structural changes; deferred so it never runs inside a pane event. */
	function rebuild() {
		queueMicrotask(() => {
			const aside = controls?.parentElement
			const top = aside?.scrollTop ?? 0
			panel?.pane.dispose()
			makePanel()
			if (aside) aside.scrollTop = top
		})
	}

	/** @param {string} key */
	function addTrack(key) {
		if (!key) return
		const v = /** @type {any} */ (params)[key]
		params.tracks[key] = [[0, v], [params.motion.duration, v]]
		panel?.refresh()
	}
	/** @param {string} key */
	function removeTrack(key) {
		/** @type {any} */ (params)[key] = resolve($state.snapshot(params), time)[key]
		delete params.tracks[key]
		panel?.refresh()
	}

	// Overlay: artwork over every frame (pasted from Figma, dropped or uploaded); kept in this browser
	/** @type {import('$lib/overlay.js').Overlay | null} */
	let overlay = $state.raw(null)
	/** @type {HTMLImageElement | null} */
	let overlayImg = $state.raw(null)
	let showOverlay = $state(true)
	/** @type {HTMLCanvasElement | undefined} */
	let overlayCanvas = $state()
	/** @type {HTMLInputElement | undefined} */
	let overlayInput = $state()
	async function setOverlay(/** @type {import('$lib/overlay.js').Overlay | null} */ ov, store = true) {
		try {
			overlayImg = ov ? await loadImage(ov.src) : null
			overlay = ov
			showOverlay = true
			if (store) saveOverlay(ov)
			if (ov && store) notify(`Overlay: ${ov.name}`)
		} catch (e) {
			notify(e instanceof Error ? e.message : 'Could not read that image')
		}
	}
	/** @param {ClipboardEvent} e */
	async function onpaste(e) {
		const t = /** @type {HTMLElement} */ (e.target)
		if (t.closest?.('input, textarea, [contenteditable]')) return
		const ov = await overlayFromTransfer(e.clipboardData)
		if (ov) {
			e.preventDefault()
			setOverlay(ov)
		}
	}
	/** @param {DragEvent} e */
	async function onDrop(e) {
		e.preventDefault()
		const ov = await overlayFromTransfer(e.dataTransfer)
		if (ov) setOverlay(ov)
		else notify('Drop a PNG, JPG, WebP or SVG')
	}
	// preview layer: same size and CSS as the main canvas, so it lines up at any zoom
	$effect(() => {
		const c = overlayCanvas
		if (!c) return
		const w = params.width
		const h = params.height
		c.width = w
		c.height = h
		const ctx = c.getContext('2d')
		if (ctx && overlayImg) drawOverlay(ctx, overlayImg, w, h)
		else ctx?.clearRect(0, 0, w, h)
	})

	// The working session (Generator, settings, look name) survives a reload.
	const SESSION = 'visual.session'
	function restoreSession() {
		try {
			const s = JSON.parse(localStorage.getItem(SESSION) ?? 'null')
			if (!s || !BY_ID[s.generator]) return
			for (const [id, v] of Object.entries(s.stash ?? {})) if (BY_ID[id]) stash[id] = v
			generator = s.generator
			params = lookState(BY_ID[generator].defaults, s.params ?? {})
			lookName = s.look ?? 'Custom'
		} catch {
			/* broken or old session: start from the default look */
		}
	}
	let saveTimer = 0
	$effect(() => {
		const data = { generator, params: $state.snapshot(params), look: lookName }
		clearTimeout(saveTimer)
		saveTimer = setTimeout(() => {
			try {
				localStorage.setItem(SESSION, JSON.stringify({ ...data, stash }))
			} catch {
				/* storage full or blocked: keep working without it */
			}
		}, 300)
	})

	// A share link pasted into an already open tab only changes the hash: no reload, so onMount never sees it.
	// Apply it here too. Priority is always: share link → last session in this browser → defaults.
	function onhashchange() {
		const shared = decodeLink(location.hash)
		if (!shared) return
		if (shared.generator && BY_ID[shared.generator]) switchGenerator(shared.generator)
		setLook(shared, 'Custom')
		history.replaceState(null, '', location.pathname)
	}

	onMount(() => {
		try {
			const shared = decodeLink(location.hash)
			if (!shared) restoreSession()
			const ov = loadOverlay()
			if (ov) setOverlay(ov, false)
			if (shared?.generator && BY_ID[shared.generator] && shared.generator !== generator) {
				generator = shared.generator
				params = lookState(BY_ID[generator].defaults, {})
			}
			renderer = new BY_ID[generator].Renderer(/** @type {HTMLCanvasElement} */ (canvas))
		} catch (e) {
			error = e instanceof Error ? e.message : String(e)
			return
		}
		const shared = decodeLink(location.hash)
		if (shared) {
			applyState(params, gen.defaults, shared)
			lookName = 'Custom'
			history.replaceState(null, '', location.pathname)
		}
		makePanel()
		return () => panel?.pane.dispose()
	})

	// Draw whenever params or the frame change.
	$effect(() => {
		if (!renderer) return
		renderer.setParams(resolve($state.snapshot(params), time))
		renderer.render(shown)
	})
	let exporting = $state(false)
	/** after an export used the renderer, show the preview frame again */
	function redraw() {
		if (!renderer) return
		renderer.setParams(resolve($state.snapshot(params), time))
		renderer.render(shown)
	}

	// Animated sliders follow the playhead.
	$effect(() => {
		time
		if (Object.keys(params.tracks).length) untrack(() => panel?.refresh())
	})

	// Playback at the output fps; the frame index is what drives rendering.
	$effect(() => {
		if (!playing) return
		const fps = params.motion.fps
		const sp = speed
		const start = performance.now()
		const from = untrack(() => current)
		let raf = requestAnimationFrame(function tick(now) {
			const next = from + Math.floor(((now - start) / 1000) * fps * sp)
			if (!loop && next >= plan.N - 1) {
				frame = plan.N - 1
				playing = false
				return
			}
			frame = next % plan.N
			raf = requestAnimationFrame(tick)
		})
		return () => cancelAnimationFrame(raf)
	})

	/** @param {KeyboardEvent} e */
	function onkeydown(e) {
		const tag = /** @type {HTMLElement} */ (e.target).tagName
		if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return
		if (e.code === 'Space') {
			e.preventDefault()
			togglePlay()
		} else if (e.code === 'ArrowRight') frame = (current + 1) % plan.N
		else if (e.code === 'ArrowLeft') frame = (current - 1 + plan.N) % plan.N
	}

	function togglePlay() {
		if (!playing && !loop && current >= plan.N - 1) frame = 0
		playing = !playing
	}
</script>

<svelte:window
	{onkeydown}
	{onhashchange}
	{onpaste}
	onpointermove={(e) => scrubbing && seek(timeAt(e.clientX))}
	onpointerup={() => (scrubbing = false)}
/>

<main style:grid-template-columns="{panelW}px 1fr">
	<aside class="panel">
		<label class="generator">
			Generator
			<select value={generator} onchange={(e) => switchGenerator(e.currentTarget.value)}>
				{#each GENERATORS as g (g.id)}<option value={g.id}>{g.name}</option>{/each}
			</select>
		</label>
		<div class="overlay-ui">
			<span class="label">Overlay</span>
			<span class="name" title={overlay ? overlay.name : 'Paste from Figma (⌘V): Copy as PNG or Copy as SVG'}>
				{overlay ? overlay.name : '⌘V from Figma'}
			</span>
			<button type="button" onclick={() => overlayInput?.click()} title="Upload PNG / SVG / JPG / WebP">Upload…</button>
			{#if overlay}
				<button type="button" onclick={() => (showOverlay = !showOverlay)} title="Show in preview">{showOverlay ? '◉' : '○'}</button>
				<button type="button" onclick={() => setOverlay(null)} aria-label="Remove overlay">✕</button>
			{/if}
			<input
				bind:this={overlayInput}
				type="file"
				accept="image/png,image/svg+xml,image/jpeg,image/webp"
				hidden
				onchange={async (e) => {
					const f = e.currentTarget.files?.[0]
					e.currentTarget.value = ''
					const ov = f && (await overlayFromFile(f))
					if (ov) setOverlay(ov)
				}}
			/>
		</div>
		<div bind:this={controls}></div>
	</aside>
	<div
		class="side"
		style:left="{panelW - 3}px"
		role="separator"
		aria-orientation="vertical"
		aria-label="Resize panel"
		onpointerdown={(e) => dragResize(e, panelW, (v) => (panelW = v), { min: 240, max: 640, axis: 'x' })}
	></div>

	<section
		class="stage"
		bind:this={stageEl}
		onwheel={stageWheel}
		onpointerdown={stagePan}
		ondblclick={fitView}
		ondragover={(e) => e.preventDefault()}
		ondrop={onDrop}
		role="presentation"
	>
		<canvas
			bind:this={canvas}
			class={params.bgMode === 'transparent' ? 'checker' : ''}
			style:transform="translate({view2.x}px, {view2.y}px) scale({view2.z})"
			aria-label="Preview"
		></canvas>
		<canvas
			bind:this={overlayCanvas}
			class="overlay"
			hidden={!overlayImg || !showOverlay}
			style:transform="translate({view2.x}px, {view2.y}px) scale({view2.z})"
			aria-hidden="true"
		></canvas>
		<div class="viewzoom" role="group" aria-label="Preview zoom">
			<button type="button" onclick={actualSize} title="Actual pixels">{pct}%</button>
			<button type="button" onclick={() => zoomTo(view2.z / 1.25)} aria-label="Zoom out">−</button>
			<button type="button" onclick={fitView} title="Fit (double-click)">Fit</button>
			<button type="button" onclick={() => zoomTo(view2.z * 1.25)} aria-label="Zoom in">+</button>
		</div>
		{#if error}<p class="error">{error}</p>{/if}
		{#if toast}<p class="toast">{toast}</p>{/if}
		{#if exporting && renderer}
			<ExportDialog
				source={(o) => {
					const s = gen.source(renderer, $state.snapshot(params), o)
					return o.overlay ? withOverlay(s, overlayImg, overlay) : s
				}}
				prefix={gen.id}
				hasOverlay={!!overlayImg}
				frame={current}
				name={edits?.length ? `${lookName} edited` : lookName}
				json={() => $state.snapshot(params)}
				onclose={() => (exporting = false)}
				ondone={redraw}
			/>
		{/if}
	</section>

	<footer class="timeline">
		<div
			class="edge"
			role="separator"
			aria-orientation="horizontal"
			aria-label="Resize timeline"
			onpointerdown={(e) => dragResize(e, tracksH, (v) => (tracksH = v), { min: 120, invert: true })}
		></div>
		<div class="transport">
			<button class="play" onclick={togglePlay} aria-label={playing ? 'Pause' : 'Play'}>
				<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
					{#if playing}<path d="M2 1h3v10H2zM7 1h3v10H7z" />{:else}<path d="M2.5 1l8.5 5-8.5 5z" />{/if}
				</svg>
			</button>
			<input
				class="scrub"
				type="range"
				min="0"
				max={plan.N - 1}
				value={current}
				oninput={(e) => {
					playing = false
					frame = +e.currentTarget.value
				}}
				aria-label="Frame"
			/>
			<span class="num">{current + 1} / {plan.N}</span>
			<span class="num">{step.toFixed(3)} → {stepZone(step)}</span>
			<span class="num" class:warn={scaleOff} title="Curve scaled so the loop travels a whole number of periods">
				× {plan.scale.toFixed(3)}
			</span>
			<label><input type="checkbox" bind:checked={loop} /> Loop</label>
			<select bind:value={speed} aria-label="Playback speed">
				<option value={0.25}>0.25×</option>
				<option value={1}>1×</option>
			</select>
			<button class="export" onclick={() => ((playing = false), (exporting = true))}>Export</button>
			<span class="zoom" role="group" aria-label="Timeline zoom">
				<button type="button" onclick={() => zoomBy(1.5)} aria-label="Zoom out">−</button>
				<button type="button" onclick={() => (zoom = [0, 1])} title="Fit loop">Fit</button>
				<button type="button" onclick={() => zoomBy(1 / 1.5)} aria-label="Zoom in">+</button>
			</span>
		</div>
		<div class="tracks" style:max-height="{tracksH}px" {onwheel}>
			<div class="row">
				<span class="name">{time.toFixed(2)} s</span>
				<svg
					class="ruler"
					bind:this={ruler}
					bind:clientWidth={rulerW}
					height="20"
					role="slider"
					tabindex="-1"
					aria-label="Playhead"
					aria-valuenow={current}
					onpointerdown={(e) => {
						scrubbing = true
						seek(timeAt(e.clientX))
					}}
				>
					{#each ticks as t (t)}
						<line x1={rx(t)} x2={rx(t)} y1="12" y2="20" />
						<text x={rx(t) + 3} y="11">{t}s</text>
					{/each}
					<path class="cursor" d={`M${rx(time) - 5},12 h10 l-5,7 z`} />
				</svg>
			</div>
			<div class="row">
				<span class="name">Speed</span>
				<KeyCurve
					keys={normalizeKeys(params.motion)}
					duration={params.motion.duration}
					{time}
					height={speedH * vzoom}
					speed
					locked={playing}
					{view}
					fps={params.motion.fps}
					onseek={seek}
					refs={[
						[0.5, 'flicker'],
						[1, 'freeze'],
						[2, '2.0']
					]}
					onchange={(keys) => {
						params.motion.keys = keys
						panel?.refresh()
					}}
				/>
				<div
					class="grip"
					role="separator"
					aria-orientation="horizontal"
					aria-label="Resize speed curve"
					onpointerdown={(e) => dragResize(e, speedH * vzoom, (v) => (speedH = v / vzoom), { min: 60 })}
				></div>
			</div>
			{#each Object.keys(params.tracks) as key (key)}
				<TrackLane
					label={gen.labels[key] ?? key}
					keys={normalizeTrack(params.tracks[key], params.motion.duration)}
					duration={params.motion.duration}
					{time}
					locked={playing}
					{view}
					fps={params.motion.fps}
					onseek={seek}
					vzoom={vzoom}
					format={gen.format(key, params)}
					onchange={(keys) => {
						params.tracks[key] = keys
						panel?.refresh()
					}}
					onremove={() => removeTrack(key)}
				/>
			{/each}
		</div>
		{#if free.length}
			<select
				class="add"
				value=""
				onchange={(e) => {
					addTrack(e.currentTarget.value)
					e.currentTarget.value = ''
				}}
				aria-label="Add track"
			>
				<option value="" disabled>+ Track</option>
				{#each free as [k, label] (k)}<option value={k}>{label}</option>{/each}
			</select>
		{/if}
	</footer>
</main>

<style lang="scss">
	main {
		display: grid;
		grid-template-rows: 1fr auto;
		height: 100vh;
	}
	.panel {
		position: relative;
		grid-row: 1 / 3;
		background: var(--panel);
		padding: var(--sp-12);
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		gap: var(--sp-12);
	}
	.generator {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: var(--sp-8);
	}
	.stage {
		position: relative;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		cursor: grab;
		touch-action: none;
		&:active {
			cursor: grabbing;
		}
	}
	.viewzoom {
		position: absolute;
		right: var(--sp-12);
		bottom: var(--sp-12);
		display: flex;
		gap: var(--sp-4);
		cursor: default;
	}
	/* preview zoom buttons wear the timeline's transport style */
	.viewzoom button {
		min-width: 24px;
		height: 24px;
		padding: 0 var(--sp-8);
		background: var(--darkGray);
		color: var(--white);
		border-radius: 3px;
		font-variant-numeric: tabular-nums;
	}
	canvas {
		position: absolute;
		inset: var(--sp-24);
		margin: auto;
		max-width: calc(100% - 2 * var(--sp-24));
		max-height: calc(100% - 2 * var(--sp-24));
	}
	canvas.overlay {
		pointer-events: none;
		&[hidden] {
			display: none;
		}
	}
	.overlay-ui {
		display: flex;
		align-items: center;
		gap: var(--sp-4);
		.label {
			margin-right: var(--sp-4);
		}
		.name {
			flex: 1;
			min-width: 0;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
			opacity: 0.6;
		}
		button {
			height: 22px;
			padding: 0 var(--sp-8);
			background: var(--darkGray);
			color: var(--white);
			border-radius: 3px;
		}
	}
	.checker {
		background: repeating-conic-gradient(#ccc 0 25%, #fff 0 50%) 0 0 / 24px 24px;
	}
	.error {
		position: absolute;
		inset: var(--sp-24);
		color: #ff6b6b;
	}
	.timeline {
		min-width: 0;
		border-top: 1px solid var(--darkGray);
		padding: var(--sp-8) var(--sp-12);
	}
	.transport {
		display: flex;
		align-items: center;
		gap: var(--sp-12);
		margin-bottom: var(--sp-4);
		button {
			width: 32px;
			height: 24px;
			background: var(--darkGray);
			color: var(--white);
			border-radius: 3px;
		}
		label {
			display: flex;
			align-items: center;
			gap: var(--sp-4);
		}
	}
	.play {
		display: grid;
		place-items: center;
		svg {
			fill: currentColor;
		}
	}
	.tracks {
		overflow-y: auto;
	}
	.timeline {
		position: relative;
	}
	.edge,
	.grip {
		position: absolute;
		left: 0;
		right: 0;
		height: 6px;
		cursor: ns-resize;
		z-index: 1;
		&:hover {
			background: rgb(255 255 255 / 0.12);
		}
	}
	.edge {
		top: -3px;
	}
	.side {
		position: fixed;
		top: 0;
		bottom: 0;
		width: 6px;
		z-index: 2;
		cursor: ew-resize;
		&:hover {
			background: rgb(255 255 255 / 0.12);
		}
	}
	.grip {
		bottom: -3px;
	}
	.row {
		position: relative;
		display: grid;
		grid-template-columns: 120px 1fr;
		align-items: center;
		.name {
			color: #ccc;
		}
	}
	.ruler {
		display: block;
		width: 100%;
		cursor: ew-resize;
		user-select: none;
		line {
			stroke: #555;
		}
		text {
			fill: #888;
			font-size: 9px;
		}
		.cursor {
			fill: #fff;
		}
	}
	.export {
		width: auto !important;
		padding: 0 var(--sp-12);
		background: #ff5c40 !important;
	}
	.zoom {
		display: flex;
		gap: var(--sp-4);
		button {
			width: auto;
			min-width: 24px;
			padding: 0 var(--sp-8);
		}
	}
	.toast {
		position: absolute;
		left: 50%;
		bottom: var(--sp-24);
		transform: translateX(-50%);
		background: var(--darkGray);
		color: var(--white);
		padding: var(--sp-8) var(--sp-12);
		border-radius: 4px;
	}
	.add {
		margin-top: var(--sp-8);
	}
	.scrub {
		flex: 1;
	}
	.num {
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.warn {
		color: #ffb020;
	}
</style>
