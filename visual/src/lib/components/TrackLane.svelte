<script>
	// One Track: name, expand and remove buttons, and its curve.
	import KeyCurve from './KeyCurve.svelte'
	import { dragResize } from '$lib/resize.js'

	/**
	 * @type {{
	 *   label: string,
	 *   keys: import('$lib/tracks.js').Key[],
	 *   duration: number,
	 *   time: number,
	 *   locked?: boolean,
	 *   view: [number, number],
	 *   fps: number,
	 *   vzoom?: number,
	 *   format?: (v: number) => string,
	 *   onseek: (t: number) => void,
	 *   onchange: (keys: import('$lib/tracks.js').Key[]) => void,
	 *   onremove: () => void
	 * }}
	 */
	let { label, keys, duration, time, locked = false, view, fps, vzoom = 1, format, onseek, onchange, onremove } =
		$props()
	let size = $state(44)
</script>

<div class="lane">
	<div class="head">
		<span>◆ {label}</span>
		<span class="btns">
			<button onclick={onremove} aria-label={`Remove ${label} track`}>×</button>
		</span>
	</div>
	<KeyCurve {keys} {duration} {time} {locked} {view} {fps} {format} {onseek} {onchange} height={size * vzoom} />
	<div
		class="grip"
		role="separator"
		aria-orientation="horizontal"
		aria-label={`Resize ${label} lane`}
		onpointerdown={(e) => dragResize(e, size * vzoom, (v) => (size = v / vzoom), { min: 28 })}
	></div>
</div>

<style lang="scss">
	.lane {
		position: relative;
		display: grid;
		grid-template-columns: 120px 1fr;
		align-items: center;
		border-top: 1px solid #222;
	}
	.head {
		display: flex;
		justify-content: space-between;
		align-items: center;
		padding-right: var(--sp-8);
		color: #ccc;
		button {
			color: #888;
			font-size: 13px;
			padding: 0 var(--sp-4);
			&:hover {
				color: #fff;
			}
		}
	}
	.grip {
		position: absolute;
		left: 0;
		right: 0;
		bottom: -3px;
		height: 6px;
		cursor: ns-resize;
		z-index: 1;
		&:hover {
			background: rgb(255 255 255 / 0.12);
		}
	}
</style>
