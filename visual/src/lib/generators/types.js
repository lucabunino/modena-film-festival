// What every Generator provides to the page. Plain JSDoc, no runtime code.

/**
 * @typedef {object} GenRenderer
 * @property {(p: any) => void} setParams
 * @property {(f: { offset: number, blurLen: number, direction: 1 | -1, seed: number }) => void} render
 * @property {(media: HTMLImageElement | HTMLVideoElement | null) => void} [setMedia]
 */

/**
 * @typedef {object} Generator
 * @property {string} id also the file-name prefix and the saved-looks key
 * @property {string} name shown in the dropdown
 * @property {any} defaults full settings, including `motion` and `tracks`
 * @property {Record<string, any>} looks built-in looks: partial settings over the defaults
 * @property {string} defaultLook
 * @property {readonly (readonly [string, string])[]} animatable keys that can become tracks, with labels
 * @property {Record<string, string>} labels
 * @property {new (canvas: HTMLCanvasElement) => GenRenderer} Renderer
 * @property {(container: HTMLElement, params: any, hooks: import('$lib/panel-kit.js').Hooks) => { pane: import('tweakpane').Pane, refresh: () => void }} createPanel
 * @property {(p: any) => number} period px the speed curve's "one period" means
 * @property {(p: any) => number} cycle periods after which the pattern repeats
 * @property {(key: string, p: any) => ((v: number) => string) | undefined} format lane value labels
 * @property {(renderer: any, params: any, o?: { loops?: number, scale?: number, media?: any }) => any} source export frames
 * @property {boolean} [media] has a photo/video background
 */

export {}
