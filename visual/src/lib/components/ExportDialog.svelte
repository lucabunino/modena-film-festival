<script>
	// Export dialog: format, options, progress with cancel. Generator-agnostic: it gets a
	// `source(opts)` that renders frames, plus SVG and JSON makers.
	import {
		colourCheck,
		decodeStill,
		download,
		encodeGIF,
		encodePNGSequence,
		encodeProRes,
		encodeStill,
		encodeVideo
	} from '$lib/export/encode.js'

	/**
	 * @type {{
	 *   source: (o: { loops: number, scale: number, overlay?: boolean }) => import('$lib/export/encode.js').Source & { N: number, svg?: (i: number) => string },
	 *   prefix: string,
 *   hasOverlay?: boolean,
	 *   frame: number,
	 *   name: string,
	 *   json: () => object,
	 *   onclose: () => void,
	 *   ondone: () => void
	 * }}
	 */
	let { source, prefix, hasOverlay = false, frame, name, json, onclose, ondone } = $props()
	// the overlay (logo, titles…) goes into the export unless unticked
	let overlay = $state(true)

	const FORMATS = [
		{ id: 'mp4', label: 'MP4 · H.264', ext: 'mp4', video: true },
		{ id: 'webm', label: 'WebM · VP9', ext: 'webm', video: true },
		{ id: 'mov', label: 'MOV · ProRes 422 HQ', ext: 'mov', video: true },
		{ id: 'pngseq', label: 'PNG sequence · 16-bit ZIP', ext: 'zip', video: true },
		{ id: 'gif', label: 'GIF', ext: 'gif', video: true },
		{ id: 'png', label: 'PNG still', ext: 'png' },
		{ id: 'jpg', label: 'JPG still', ext: 'jpg' },
		{ id: 'webp', label: 'WebP still', ext: 'webp' },
		{ id: 'svg', label: 'SVG still', ext: 'svg' },
		{ id: 'json', label: 'Settings · JSON', ext: 'json' }
	]

	// transparent output keeps only formats that carry alpha
	const probe = source({ loops: 1, scale: 1 })
	const alpha = probe.channels === 4
	const available = FORMATS.filter((f) =>
		f.id === 'svg' ? !!probe.svg : alpha ? ['mov', 'pngseq', 'png', 'webp', 'json'].includes(f.id) : true
	).map((f) => (alpha && f.id === 'mov' ? { ...f, label: 'MOV · ProRes 4444 (alpha)' } : f))
	let format = $state(alpha ? 'mov' : 'mp4')
	let loops = $state(1)
	// stills: 1× / 2×, or an exact width or height in px (the other side follows the ratio)
	let sizeMode = $state('1')
	let sizePx = $state(2160)
	const scale = $derived(
		sizeMode === 'w'
			? Math.min(8192, Math.max(16, sizePx || 16)) / probe.w
			: sizeMode === 'h'
				? Math.min(8192, Math.max(16, sizePx || 16)) / probe.h
				: Number(sizeMode)
	)
	let quality = $state(92)
	let mbps = $state(40)
	let gifWidth = $state(540)
	let progress = $state(0)
	let busy = $state(false)
	let error = $state('')
	/** colour check of the last export: shown instead of closing */
	let report = $state('')
	/** @type {AbortController | null} */
	let ctl = null

	const fmt = $derived(/** @type {(typeof FORMATS)[number]} */ (available.find((f) => f.id === format) ?? available[0]))
	const info = $derived(source({ loops: 1, scale: fmt.video ? 1 : scale }))
	const date = new Date().toISOString().slice(0, 10).replace(/-/g, '')
	const fileName = $derived(
		`${prefix}_${name.replace(/^★ /, '').replace(/\W+/g, '-').toLowerCase()}_${info.w}x${info.h}_${info.fps}fps_${date}.${fmt.ext}`
	)

	// Rough size before encoding: bitrate for H.264/VP9, typical bits per pixel otherwise.
	const estimate = $derived.by(() => {
		const px = info.w * info.h
		const n = info.N * loops
		const q = (quality - 50) / 50
		const gw = Math.min(gifWidth, info.w)
		/** @type {Record<string, number>} */
		const bytes = {
			mp4: (mbps * 1e6 * n) / info.fps / 8,
			webm: (mbps * 1e6 * n) / info.fps / 8,
			mov: (px * n * (alpha ? 5.3 : 3.5)) / 8, // ProRes ≈ 3.5 bits/px (422 HQ), 5.3 (4444)
			pngseq: px * n * (alpha ? 8 : 6) * 0.6, // 16-bit; dither keeps it from compressing much
			gif: gw * Math.round((gw * info.h) / info.w) * n * 0.35,
			png: px * (alpha ? 8 : 6) * 0.6,
			jpg: px * (0.08 + q * 0.5),
			webp: px * (0.05 + q * 0.3),
			svg: 40e3,
			json: 6e3
		}
		const b = bytes[format] ?? 0
		return b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b >= 1e6 ? `${Math.round(b / 1e6)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`
	})

	/** every #rrggbb in the settings (base values and keyframes) */
	function hexes(/** @type {any} */ o, /** @type {string[]} */ acc = []) {
		if (typeof o === 'string') {
			if (/^#[0-9a-f]{6}$/i.test(o)) acc.push(o)
		} else if (o && typeof o === 'object') for (const v of Object.values(o)) hexes(v, acc)
		return acc
	}

	/** @param {Uint8Array} src @param {Uint8ClampedArray | null} out @param {number} w @param {number} h */
	function check(src, out, w, h) {
		if (!out) return 'Colour check: could not decode the file.'
		const r = colourCheck(src, out, w, h, hexes(json()))
		if (!r.n) return 'Colour check: no flat settings colour in this frame.'
		if (!r.worst.length) return `Colour check: flat colours match the settings hex exactly (${r.n.toLocaleString()} px).`
		const pct = ((100 * r.exact) / r.n).toFixed(1)
		return `Colour check: ${pct}% exact · off by up to ${r.worst.map(([h, e]) => `${h} ±${e}`).join(', ')} (/255).`
	}

	async function run() {
		error = ''
		report = ''
		busy = true
		progress = 0
		ctl = new AbortController()
		const job = { onProgress: (/** @type {number} */ f) => (progress = f), signal: ctl.signal }
		try {
			/** @type {Blob} */
			let blob
			let msg = ''
			if (format === 'json') {
				blob = new Blob([JSON.stringify(json(), null, '\t')], { type: 'application/json' })
			} else if (format === 'svg') {
				blob = new Blob([/** @type {any} */ (source({ loops: 1, scale, overlay })).svg(frame)], { type: 'image/svg+xml' })
			} else if (!fmt.video) {
				const src = source({ loops: 1, scale, overlay })
				const type = `image/${format === 'jpg' ? 'jpeg' : format}`
				const px = await src.frame8(frame)
				blob = await encodeStill(px, src.w, src.h, type, quality / 100)
				msg = check(px, await decodeStill(blob, src.w, src.h).catch(() => null), src.w, src.h)
			} else {
				const src = source({ loops, scale: 1, overlay })
				if (format === 'mp4' || format === 'webm') {
					const v = await encodeVideo(src, format, mbps * 1e6, job)
					blob = v.blob
					const px = (await src.frame8(0)).slice()
					msg = check(px, await v.decode().catch(() => null), src.w, src.h) + ' (first frame, as Chrome decodes it)'
				} else if (format === 'mov') blob = await encodeProRes(src, job)
				else if (format === 'gif') blob = await encodeGIF(src, gifWidth, job)
				else blob = await encodePNGSequence(src, fileName.replace(/\.zip$/, ''), job)
			}
			download(blob, fileName)
			if (msg) report = msg
			else onclose()
		} catch (e) {
			if (!(e instanceof DOMException && e.name === 'AbortError')) {
				error = e instanceof Error ? e.message : String(e)
			}
		} finally {
			busy = false
			ctl = null
			ondone()
		}
	}

	/** @param {KeyboardEvent} e */
	function onkeydown(e) {
		if (e.key === 'Escape' && !busy) onclose()
	}
</script>

<svelte:window {onkeydown} />

<div class="backdrop" role="presentation" onclick={() => !busy && onclose()}>
	<div class="dialog" role="dialog" aria-modal="true" aria-label="Export" tabindex="-1" onclick={(e) => e.stopPropagation()} onkeydown={() => {}}>
		<h2>Export</h2>
		<label>
			Format
			<select bind:value={format} disabled={busy}>
				{#each available as f (f.id)}<option value={f.id}>{f.label}</option>{/each}
			</select>
		</label>
		{#if hasOverlay && format !== 'json'}
			<label class="check">
				<input type="checkbox" bind:checked={overlay} disabled={busy} />
				Include overlay
			</label>
		{/if}
		{#if fmt.video}
			<label>
				Loops
				<select bind:value={loops} disabled={busy}>
					{#each [1, 2, 3, 4, 5] as n (n)}<option value={n}>{n}</option>{/each}
				</select>
			</label>
		{:else if format !== 'json'}
			<label>
				Size
				<select
					bind:value={sizeMode}
					onchange={() => (sizePx = sizeMode === 'h' ? probe.h : probe.w)}
					disabled={busy}
				>
					<option value="1">1×</option>
					<option value="2">2×</option>
					<option value="w">Width…</option>
					<option value="h">Height…</option>
				</select>
			</label>
			{#if sizeMode === 'w' || sizeMode === 'h'}
				<label>
					{sizeMode === 'w' ? 'Width' : 'Height'} px
					<input type="number" min="16" max="8192" step="1" bind:value={sizePx} disabled={busy} />
				</label>
			{/if}
		{/if}
		{#if format === 'mp4' || format === 'webm'}
			<label>
				Bitrate <span class="num">{mbps} Mbps</span>
				<input type="range" min="8" max="80" step="1" bind:value={mbps} disabled={busy} />
			</label>
		{/if}
		{#if format === 'jpg' || format === 'webp'}
			<label>
				Quality <span class="num">{quality}</span>
				<input type="range" min="50" max="100" step="1" bind:value={quality} disabled={busy} />
			</label>
		{/if}
		{#if format === 'gif'}
			<label>
				Width
				<select bind:value={gifWidth} disabled={busy}>
					<option value={540}>540 px</option>
					<option value={720}>720 px</option>
					<option value={4096}>Full size</option>
				</select>
			</label>
		{/if}
		<p class="meta">
			{#if fmt.video}{info.N * loops} frames · {((info.N * loops) / info.fps).toFixed(1)} s ·{/if}
			{info.w}×{info.h}
			{#if !fmt.video && format !== 'json'}· frame {frame + 1}{/if}
			· ≈ {estimate}{#if format === 'mp4' || format === 'webm'} at most{/if}
		</p>
		<p class="file">{fileName}</p>
		{#if alpha}<p class="note">Transparent background: only formats with alpha are offered.</p>{/if}
		{#if format === 'mov'}<p class="note">ProRes loads a ~30 MB encoder the first time and is slow.</p>{/if}
		{#if error}<p class="error">{error}</p>{/if}
		{#if report}<p class="note">{report}</p>{/if}
		{#if busy}
			<div class="bar"><div style:width="{progress * 100}%"></div></div>
			<div class="actions">
				<span class="num">{Math.round(progress * 100)}%</span>
				<button onclick={() => ctl?.abort()}>Cancel</button>
			</div>
		{:else}
			<div class="actions">
				<button onclick={onclose}>Close</button>
				<button class="go" onclick={run}>Export</button>
			</div>
		{/if}
	</div>
</div>

<style lang="scss">
	.backdrop {
		position: fixed;
		inset: 0;
		background: rgb(0 0 0 / 0.55);
		display: grid;
		place-items: center;
		z-index: 10;
	}
	.dialog {
		width: 360px;
		background: var(--panel);
		border: 1px solid var(--darkGray);
		border-radius: 6px;
		padding: var(--sp-16);
		display: flex;
		flex-direction: column;
		gap: var(--sp-12);
	}
	h2 {
		font-size: 14px;
		color: var(--white);
	}
	label.check {
		display: flex;
		gap: var(--sp-8);
		align-items: center;
		cursor: pointer;
		input {
			margin: 0;
		}
	}
	label:not(.check) {
		display: grid;
		grid-template-columns: 90px 1fr;
		align-items: center;
		gap: var(--sp-8);
		.num {
			grid-column: 1;
			grid-row: 2;
			color: #888;
		}
		input {
			grid-column: 2;
		}
		input[type='number'] {
			padding: var(--sp-4) var(--sp-8);
			background: var(--darkGray);
			color: var(--lightGray);
			border-radius: 3px;
			font-variant-numeric: tabular-nums;
		}
	}
	.meta,
	.note {
		color: #888;
	}
	.file {
		font-family: ui-monospace, monospace;
		font-size: 11px;
		word-break: break-all;
	}
	.error {
		color: #ff6b6b;
	}
	.bar {
		height: 6px;
		background: var(--darkGray);
		border-radius: 3px;
		overflow: hidden;
		div {
			height: 100%;
			background: #ff5c40;
		}
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		align-items: center;
		gap: var(--sp-8);
		.num {
			margin-right: auto;
		}
		button {
			padding: var(--sp-4) var(--sp-12);
			background: var(--darkGray);
			color: var(--white);
			border-radius: 3px;
		}
		.go {
			background: #ff5c40;
		}
	}
</style>
