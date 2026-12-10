// Drag-to-resize: call from a grip's pointerdown.

/**
 * @param {PointerEvent} e
 * @param {number} start current size, px
 * @param {(size: number) => void} set
 * @param {{ min?: number, max?: number, invert?: boolean, axis?: 'x' | 'y' }} [o]
 *   invert: dragging up (or left) grows; axis: 'y' resizes height, 'x' width
 */
export function dragResize(e, start, set, { min = 24, max = 1200, invert = false, axis = 'y' } = {}) {
	e.preventDefault()
	const at = (/** @type {PointerEvent} */ ev) => (axis === 'x' ? ev.clientX : ev.clientY)
	const p0 = at(e)
	const move = (/** @type {PointerEvent} */ m) => {
		const d = (at(m) - p0) * (invert ? -1 : 1)
		set(Math.min(max, Math.max(min, start + d)))
	}
	const up = () => {
		window.removeEventListener('pointermove', move)
		window.removeEventListener('pointerup', up)
		document.body.style.cursor = ''
	}
	window.addEventListener('pointermove', move)
	window.addEventListener('pointerup', up)
	document.body.style.cursor = axis === 'x' ? 'ew-resize' : 'ns-resize'
}
