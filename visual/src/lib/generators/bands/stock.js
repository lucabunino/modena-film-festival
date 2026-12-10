// Stock media to try Bands on: portraits and people moving.
// Photos: CC0 (Unsplash via Wikimedia Commons), self-hosted in static/stock.
// Videos: Mixkit free licence, streamed from Mixkit's CDN (CORS open).
// Unlike files you open, a stock id is part of a look and of share links.

const mixkit = (/** @type {number} */ id, r = 1080) => `https://assets.mixkit.co/videos/${id}/${id}-${r}.mp4`

/** @type {{ id: string, name: string, kind: 'image' | 'video', src: string }[]} */
export const STOCK = [
	{ id: 'woman-green', name: 'Woman, hedge', kind: 'image', src: '/stock/woman-green.jpg' },
	{ id: 'man-golden', name: 'Man, golden light', kind: 'image', src: '/stock/man-golden.jpg' },
	{ id: 'woman-forest', name: 'Profile, forest', kind: 'image', src: '/stock/woman-forest.jpg' },
	{ id: 'man-shadow', name: 'Man, shadows (b/w)', kind: 'image', src: '/stock/man-shadow.jpg' },
	{ id: 'man-grey', name: 'Grey-haired man', kind: 'image', src: '/stock/man-grey.jpg' },
	{ id: 'elder-door', name: 'Elder, green door', kind: 'image', src: '/stock/elder-door.jpg' },
	{ id: 'child-beach', name: 'Child, beach wind', kind: 'image', src: '/stock/child-beach.jpg' },
	{ id: 'dancer', name: 'Dancer (b/w)', kind: 'image', src: '/stock/dancer.jpg' },
	{ id: 'v-beach-portrait', name: 'Portrait, beach', kind: 'video', src: mixkit(1221) },
	{ id: 'v-street-smile', name: 'Smile, street', kind: 'video', src: mixkit(4815) },
	{ id: 'v-window', name: 'Face at a window', kind: 'video', src: mixkit(42734, 720) },
	{ id: 'v-beach-walk', name: 'Walking, beach', kind: 'video', src: mixkit(1213) },
	{ id: 'v-sunset-walk', name: 'Walking, sunset', kind: 'video', src: mixkit(4629) },
	{ id: 'v-town', name: 'People across town', kind: 'video', src: mixkit(25890, 720) },
	{ id: 'v-crossing', name: 'Crowd crossing', kind: 'video', src: mixkit(4401, 720) },
	{ id: 'v-wind', name: 'Man in the wind', kind: 'video', src: mixkit(2385, 720) },
	{ id: 'v-dancer', name: 'Dancer in the dark', kind: 'video', src: mixkit(1038, 720) }
]

export const STOCK_BY_ID = Object.fromEntries(STOCK.map((m) => [m.id, m]))
