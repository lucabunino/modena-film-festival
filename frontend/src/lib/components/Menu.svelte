<script>
    import { page } from "$app/state";
	import SocialRow from '$lib/components/SocialRow.svelte'
	import { buildMenu, isCurrent } from '$lib/utils/menu.js'
	let { menu } = $props()
	const groups = $derived(buildMenu(menu?.items, page.url.pathname))
	function current(href) {
		return page.url.pathname === href ? 'page' : isCurrent(href, page.url.pathname) ? 'true' : undefined
	}
    import { fade, slide } from "svelte/transition";
	import { useScrollLock } from '$lib/utils/scrollLock.svelte.js'
	let open = $state(false);
	let shaking = $state(false);
	useScrollLock(() => open)
	function handleLockedclick(e) {
		e.preventDefault()
		if (shaking) return;
		shaking = true;
		setTimeout(() => (shaking = false), 600);
	}
	function toggleMenu() {
		open = !open
	}
	function closeMenu() {
		open = false
	}
</script>

<header class="mobile-only {open ? 'open' : ''}">
	<section class="main">
		<a href="/" class="logo" aria-label="Modena Film Festival" onclick={() => {closeMenu()}}>
			{#if menu?.dates}
				<!-- as in the 2026 build: name on one line, dates on the second line (live text matched to the outlines) -->
				<svg width="671" height="90" viewbox="0 0 671 90" fill="none" xmlns="http://www.w3.org/2000/svg">
					<path d="M664.32 40V.73h6.6V40h-6.6ZM642.655 40.66c-6.215 0-10.835-3.52-10.835-9.186 0-6.49 5.115-7.975 11-8.91l9.13-1.54v-1.43c0-3.355-2.035-5.28-6.05-5.28-3.905 0-6.27 1.815-6.49 4.895h-6.49c.165-5.995 4.84-9.295 13.035-9.295 6.27 0 9.9 1.595 11.495 4.895.605 1.265.935 3.025.935 4.73v13.53c0 3.135.055 3.905.33 6.93h-6.435l-.055-2.805h-.165c-1.54 1.705-4.51 3.465-9.405 3.465Zm1.705-4.4c4.4 0 7.755-2.696 7.755-6.93v-4.126l-7.92 1.485c-3.135.55-5.665 1.65-5.665 4.675 0 3.08 2.475 4.895 5.83 4.895ZM612.969 40l-11.055-29.426h6.82l4.345 12.375c1.485 4.235 2.585 7.7 3.465 11.165h.22c.935-3.52 1.98-6.93 3.465-11.165l4.4-12.375h6.82L620.339 40h-7.37ZM592.142 40V10.576h6.6v29.426h-6.6Zm-.165-33.275V.73h6.985v5.995h-6.985ZM583.143 40c-4.895 0-7.15-1.374-7.15-6.6V15.03h-4.181v-4.454h4.181v-7.15h6.599v7.15h5.446v4.455h-5.446v17.655c0 1.76.661 2.585 2.256 2.585h2.915V40h-4.62ZM557.399 40.66c-7.865 0-12.54-3.19-12.76-9.626h6.6c.33 3.52 2.64 5.17 6.27 5.17 3.85 0 6.325-1.485 6.325-4.07 0-2.475-1.705-3.3-5.445-4.07l-2.695-.55c-6.82-1.375-10.505-3.135-10.505-8.69 0-5.115 5.225-8.91 12.21-8.91 6.93 0 12.1 2.86 12.32 8.855h-6.6c-.165-2.97-2.86-4.4-5.83-4.4-3.025 0-5.665 1.375-5.665 3.74s1.705 3.135 5.17 3.85l2.695.55c6.71 1.375 10.78 2.97 10.78 8.91 0 5.5-5.17 9.24-12.87 9.24ZM528.054 40.66c-9.515 0-14.63-5.5-14.63-15.4 0-9.956 6.27-15.346 14.74-15.346 9.295 0 13.97 5.555 13.97 15.895v.825h-22.22c.33 6.16 3.19 9.405 8.25 9.405 3.465 0 6.215-1.705 6.93-5.17h6.545c-.825 6.325-6.71 9.79-13.585 9.79Zm7.48-18.426c-.495-5.225-3.135-7.81-7.535-7.81s-7.205 2.695-7.975 7.81h15.51ZM485.693 40V.73h25.905v5.665h-19.03v11.22h17.93v5.666h-17.93V40h-6.875ZM424.796 40V15.083l-.11-4.51h6.6l.11 3.795h.165c1.155-2.695 5.005-4.455 8.36-4.455 4.62 0 7.59 2.09 8.855 5.005h.11c1.595-3.245 5.28-5.005 9.515-5.005 5.94 0 10.01 3.52 10.01 10.175V40h-6.6V21.08c0-4.95-3.025-6.215-5.61-6.215-2.695 0-6.325 1.815-6.325 7.755V40h-6.6V21.08c0-4.95-2.97-6.215-5.555-6.215-2.695 0-6.325 1.815-6.325 7.755V40h-6.6ZM411.889 40V.73h6.6V40h-6.6ZM399.091 40V10.576h6.6v29.426h-6.6Zm-.165-33.275V.73h6.985v5.995h-6.985ZM369.119 40V.73h25.905v5.665h-19.03v11.22h17.93v5.666h-17.93V40h-6.875ZM336.093 40.66c-6.215 0-10.835-3.52-10.835-9.186 0-6.49 5.115-7.975 11-8.91l9.13-1.54v-1.43c0-3.355-2.035-5.28-6.05-5.28-3.905 0-6.27 1.815-6.49 4.895h-6.49c.165-5.995 4.84-9.295 13.035-9.295 6.27 0 9.9 1.595 11.495 4.895.605 1.265.935 3.025.935 4.73v13.53c0 3.135.055 3.905.33 6.93h-6.435l-.055-2.805h-.165c-1.54 1.705-4.51 3.465-9.405 3.465Zm1.705-4.4c4.4 0 7.755-2.696 7.755-6.93v-4.126l-7.92 1.485c-3.135.55-5.665 1.65-5.665 4.675 0 3.08 2.475 4.895 5.83 4.895ZM294.403 40V15.25l-.11-4.676h6.6l.11 4.29h.165c1.265-2.53 4.675-4.95 9.295-4.95 6.435 0 10.725 4.015 10.725 10.89V40h-6.6V21.74c0-4.4-2.31-6.82-6.16-6.82-4.62 0-7.425 3.465-7.425 8.525V40h-6.6ZM275.839 40.66c-9.515 0-14.63-5.5-14.63-15.4 0-9.956 6.27-15.346 14.74-15.346 9.295 0 13.97 5.555 13.97 15.895v.825h-22.22c.33 6.16 3.19 9.405 8.25 9.405 3.465 0 6.215-1.705 6.93-5.17h6.545c-.825 6.325-6.71 9.79-13.585 9.79Zm7.48-18.426c-.495-5.225-3.135-7.81-7.535-7.81s-7.205 2.695-7.975 7.81h15.51ZM240.718 40.66c-8.14 0-13.2-5.72-13.2-15.4 0-10.395 6.105-15.345 13.475-15.345 4.015 0 7.59 2.146 9.02 4.18h.055V.73h6.6v32.12l.165 7.15h-6.6l-.165-4.07h-.055c-1.265 2.53-4.84 4.73-9.295 4.73Zm1.595-4.894c5.225 0 8.085-4.29 8.085-10.505 0-6.27-2.915-10.45-8.085-10.45-5.17 0-8.195 4.235-8.195 10.45 0 6.27 3.025 10.505 8.195 10.505ZM209.908 40.66c-9.13 0-14.74-5.83-14.74-15.4 0-9.626 5.61-15.346 14.74-15.346 9.185 0 14.74 5.775 14.74 15.345 0 9.625-5.555 15.4-14.74 15.4Zm0-4.786c5.335 0 8.14-4.125 8.14-10.615 0-6.545-2.86-10.56-8.14-10.56-5.335 0-8.14 4.07-8.14 10.56 0 6.545 2.805 10.615 8.14 10.615ZM150.734 40V.73h8.8l8.03 22.99c1.265 3.686 1.98 6.27 2.97 9.956h.22c.99-3.74 1.705-6.27 2.915-9.956L181.534.73h8.8V40h-6.49V20.53c0-3.684.055-6.105.165-9.68h-.22c-.88 2.75-1.595 5.005-2.86 8.69L173.889 40h-6.71l-7.205-20.46c-.99-2.86-1.815-5.554-2.75-8.69h-.22c.11 2.86.22 6.05.22 9.68V40h-6.49ZM102.626.004l-10.26 89.118L74.426.005h-30.21l17.94 89.14h46.509l10.26-89.14h-16.299Zm24 89.136h-7.701V0h7.701v89.14Zm-82.41 0H0V0h44.215v89.14Z" fill="#000"/>
				</svg>
				<span class="dates wb">{menu.dates}</span>
			{:else}
				<svg width="453" height="90" viewbox="0 0 453 90" fill="none" xmlns="http://www.w3.org/2000/svg">
					<path d="m102.626.004-10.26 89.118L74.426.005h-30.21l17.94 89.14h46.509l10.26-89.14h-16.299Zm24 89.136h-7.701V0h7.701v89.14Zm-82.41 0H0V0h44.215v89.14ZM445.827 89.145v-39.27h6.6v39.27h-6.6ZM424.163 89.804c-6.215 0-10.835-3.52-10.835-9.185 0-6.49 5.115-7.975 11-8.91l9.13-1.54v-1.43c0-3.355-2.035-5.28-6.05-5.28-3.905 0-6.27 1.815-6.49 4.895h-6.49c.165-5.995 4.84-9.295 13.035-9.295 6.27 0 9.9 1.595 11.495 4.895.605 1.265.935 3.025.935 4.73v13.53c0 3.135.055 3.905.33 6.93h-6.435l-.055-2.805h-.165c-1.54 1.705-4.51 3.465-9.405 3.465Zm1.705-4.4c4.4 0 7.755-2.695 7.755-6.93v-4.125l-7.92 1.485c-3.135.55-5.665 1.65-5.665 4.675 0 3.08 2.475 4.895 5.83 4.895ZM394.476 89.144l-11.055-29.425h6.82l4.345 12.375c1.485 4.235 2.585 7.7 3.465 11.165h.22c.935-3.52 1.98-6.93 3.465-11.165l4.4-12.375h6.82l-11.11 29.425h-7.37ZM373.647 89.145V59.72h6.6v29.425h-6.6Zm-.165-33.275v-5.995h6.985v5.995h-6.985ZM364.65 89.145c-4.895 0-7.15-1.375-7.15-6.6v-18.37h-4.18V59.72h4.18v-7.15h6.6v7.15h5.445v4.455H364.1V81.83c0 1.76.66 2.585 2.255 2.585h2.915v4.73h-4.62ZM338.906 89.804c-7.865 0-12.54-3.19-12.76-9.625h6.6c.33 3.52 2.64 5.17 6.27 5.17 3.85 0 6.325-1.485 6.325-4.07 0-2.475-1.705-3.3-5.445-4.07l-2.695-.55c-6.82-1.375-10.505-3.135-10.505-8.69 0-5.115 5.225-8.91 12.21-8.91 6.93 0 12.1 2.86 12.32 8.855h-6.6c-.165-2.97-2.86-4.4-5.83-4.4-3.025 0-5.665 1.375-5.665 3.74s1.705 3.135 5.17 3.85l2.695.55c6.71 1.375 10.78 2.97 10.78 8.91 0 5.5-5.17 9.24-12.87 9.24ZM309.562 89.804c-9.515 0-14.63-5.5-14.63-15.4 0-9.955 6.27-15.345 14.74-15.345 9.295 0 13.97 5.555 13.97 15.895v.825h-22.22c.33 6.16 3.19 9.405 8.25 9.405 3.465 0 6.215-1.705 6.93-5.17h6.545c-.825 6.325-6.71 9.79-13.585 9.79Zm7.48-18.425c-.495-5.225-3.135-7.81-7.535-7.81s-7.205 2.695-7.975 7.81h15.51ZM267.2 89.145v-39.27h25.905v5.665h-19.03v11.22h17.93v5.665h-17.93v16.72H267.2ZM206.303 89.144V64.229l-.11-4.51h6.6l.11 3.795h.165c1.155-2.695 5.005-4.455 8.36-4.455 4.62 0 7.59 2.09 8.855 5.005h.11c1.595-3.245 5.28-5.005 9.515-5.005 5.94 0 10.01 3.52 10.01 10.175v19.91h-6.6v-18.92c0-4.95-3.025-6.215-5.61-6.215-2.695 0-6.325 1.815-6.325 7.755v17.38h-6.6v-18.92c0-4.95-2.97-6.215-5.555-6.215-2.695 0-6.325 1.815-6.325 7.755v17.38h-6.6ZM193.396 89.145v-39.27h6.6v39.27h-6.6ZM180.598 89.145V59.72h6.6v29.425h-6.6Zm-.165-33.275v-5.995h6.985v5.995h-6.985ZM150.626 89.145v-39.27h25.905v5.665h-19.03v11.22h17.93v5.665h-17.93v16.72h-6.875ZM336.094 40.804c-6.215 0-10.835-3.52-10.835-9.185 0-6.49 5.115-7.975 11-8.91l9.13-1.54v-1.43c0-3.355-2.035-5.28-6.05-5.28-3.905 0-6.27 1.815-6.49 4.895h-6.49c.165-5.995 4.84-9.295 13.035-9.295 6.27 0 9.9 1.595 11.495 4.895.605 1.265.935 3.025.935 4.73v13.53c0 3.135.055 3.905.33 6.93h-6.435l-.055-2.805h-.165c-1.54 1.705-4.51 3.465-9.405 3.465Zm1.705-4.4c4.4 0 7.755-2.695 7.755-6.93v-4.125l-7.92 1.485c-3.135.55-5.665 1.65-5.665 4.675 0 3.08 2.475 4.895 5.83 4.895ZM294.404 40.144v-24.75l-.11-4.675h6.6l.11 4.29h.165c1.265-2.53 4.675-4.95 9.295-4.95 6.435 0 10.725 4.015 10.725 10.89v19.195h-6.6v-18.26c0-4.4-2.31-6.82-6.16-6.82-4.62 0-7.425 3.465-7.425 8.525v16.555h-6.6ZM275.839 40.804c-9.515 0-14.63-5.5-14.63-15.4 0-9.955 6.27-15.345 14.74-15.345 9.295 0 13.97 5.555 13.97 15.895v.825h-22.22c.33 6.16 3.19 9.405 8.25 9.405 3.465 0 6.215-1.705 6.93-5.17h6.545c-.825 6.325-6.71 9.79-13.585 9.79Zm7.48-18.425c-.495-5.225-3.135-7.81-7.535-7.81s-7.205 2.695-7.975 7.81h15.51ZM240.719 40.805c-8.14 0-13.2-5.72-13.2-15.4 0-10.395 6.105-15.345 13.475-15.345 4.015 0 7.59 2.145 9.02 4.18h.055V.875h6.6v32.12l.165 7.15h-6.6l-.165-4.07h-.055c-1.265 2.53-4.84 4.73-9.295 4.73Zm1.595-4.895c5.225 0 8.085-4.29 8.085-10.505 0-6.27-2.915-10.45-8.085-10.45-5.17 0-8.195 4.235-8.195 10.45 0 6.27 3.025 10.505 8.195 10.505ZM209.909 40.804c-9.13 0-14.74-5.83-14.74-15.4 0-9.625 5.61-15.345 14.74-15.345 9.185 0 14.74 5.775 14.74 15.345 0 9.625-5.555 15.4-14.74 15.4Zm0-4.785c5.335 0 8.14-4.125 8.14-10.615 0-6.545-2.86-10.56-8.14-10.56-5.335 0-8.14 4.07-8.14 10.56 0 6.545 2.805 10.615 8.14 10.615ZM150.736 40.145V.875h8.8l8.03 22.99c1.265 3.685 1.98 6.27 2.97 9.955h.22c.99-3.74 1.705-6.27 2.915-9.955l7.865-22.99h8.8v39.27h-6.49v-19.47c0-3.685.055-6.105.165-9.68h-.22c-.88 2.75-1.595 5.005-2.86 8.69l-7.04 20.46h-6.71l-7.205-20.46c-.99-2.86-1.815-5.555-2.75-8.69h-.22c.11 2.86.22 6.05.22 9.68v19.47h-6.49Z" fill="#000"/>
				</svg>
			{/if}
		</a>
		<button aria-label="Menu switch" class="switch " onclick={() => {toggleMenu()}}>
			<div class="line"></div>
			<div class="line"></div>
			<div class="line"></div>
			<div class="line"></div>
		</button>
	</section>
	{#if open}
		<nav in:fade={{duration: 200, delay: 200}} class="menu wb-32-mb" aria-label="Main navigation">
			<ul>
				{#each groups as item (item._key)}
					<li>
						<a aria-current={current(item.href) ?? (item.open ? 'true' : undefined)} href={item.href} target={item.openInNewTab ? '_blank' : undefined} rel={item.openInNewTab ? 'noopener noreferrer' : undefined} onclick={() => {closeMenu()}}>{item.label}</a>
						{#if item.open && item.children.length}
							<ul class="children wb-21-mb" transition:slide={{ duration: 300 }}>
								{#each item.children as child (child._key)}
									<li><a aria-current={current(child.href)} href={child.href} target={child.openInNewTab ? '_blank' : undefined} rel={child.openInNewTab ? 'noopener noreferrer' : undefined} onclick={() => {closeMenu()}}>{child.label}</a></li>
								{/each}
							</ul>
						{/if}
					</li>
				{/each}
			</ul>
		</nav>
		<section in:fade={{duration: 200, delay: 200}} class="social" aria-label="Social media">
			<SocialRow socials={menu?.socials} onnavigate={closeMenu} />
			{#if menu?.cta?.href && menu.showTicketsButton !== false}
				<a href={menu.cta.href} class="tickets btn-m" target={menu.cta.openInNewTab ? '_blank' : undefined} rel={menu.cta.openInNewTab ? 'noopener noreferrer' : undefined} onclick={() => {closeMenu()}}>{menu.cta.label}</a>
			{/if}
		</section>
	{/if}
</header>

<style lang="scss">
@use '$lib/scss/breakpoints.module' as *;
/* Header */
header {
	@media (width <= #{$lg}) {
		--iconSize: 2.95rem; // bottom row height: socials circles = Biglietti button
		background-color:  var(--white);
		position: fixed;
		top: 0;
		display: block;
		width: 100%;
		z-index: 6;
		height: var(--menuHeight);
		transition: var(--transition-xs);

		&.open {
			background-color: var(--pink);
			overflow: hidden; // nothing inside the open menu should scroll
			height: 100dvh;

			.main {
				.switch {
					.line {					
						&:nth-child(1) {
							top: 50%;
							transform: scaleX(0);
						}
						&:nth-child(2) {
							width: 80%;
							left: 10%;
							transform: rotate(25deg);
						}
						&:nth-child(3) {
							width: 80%;
							left: 10%;
							transform: scaleX(1) rotate(-25deg);
						}
						&:nth-child(4) {
							top: 50%;
							transform: scaleX(0);
						}
					}
				}
			}
		}

		.main {
			border-bottom: solid 1px var(--black);
			padding: var(--margin);
			display: flex;
			justify-content: space-between;
			align-items: center;

			.logo {
				--logoHeight: clamp(30px, 8vw, 50px);
				position: relative;
				display: block;

				svg {
					display: block;
					transition: var(--transition-xs);
					height: var(--logoHeight);
					width: auto;
				}
				// second line of the 671×90 logo: starts at x 146, caps 39.3 units tall from y 49.9
				// (Waldenburg: cap height .714em → 55 units; line-height 1 puts the cap top .143em down)
				.dates {
					transition: var(--transition-xs); // same as the logo svg, so both move together
					position: absolute;
					left: calc(146.1 / 671 * 100%);
					top: calc(var(--logoHeight) * (49.9 - .143 * 55) / 90);
					font-size: calc(var(--logoHeight) * 55 / 90);
					line-height: 1;
					letter-spacing: -.03em;
					white-space: nowrap;
				}
			}

			.switch {
				transition: var(--transition-xs);
				width: clamp(45px, 12vw, 80px);
				height: clamp(15px, 4vw, 25px);
				position: relative;

				.line {
					height: 3px;
					width: 100%;
					background-color: var(--black);
					position: absolute;
					left: 0;
					transition: var(--transition-xs);

					@media (width <= #{$sm}) {
						height: 2.5px;
					}
					@media (width <= #{$xxs}) {
						height: 2px;
					}

					&:nth-child(1) {
						top: 0%;
					}
					&:nth-child(2) {
						top: 50%;
					}
					&:nth-child(3) {
						top: 50%;
						transform: scaleX(0);
					}
					&:nth-child(4) {
						top: 100%;
					}
				}
			}
		}

		// between the top bar and the bottom row (socials + Biglietti), never taller than the screen
		.menu {
			--bottomRow: calc(var(--iconSize) + var(--margin) * 2);
			position: absolute;
			inset: var(--menuHeight) 0 var(--bottomRow);
			padding: var(--sp-26) var(--margin) var(--sp-24);
			line-height: 1.2;
			overflow-y: auto; // a long menu scrolls here, the page stays locked

			// submenus: no indent; their active item keeps the --sp-24 indent but has no bar (only top-level items do)
			.children {
				margin: .2em 0 .5em;

				[aria-current]::before {
					display: none;
				}
			}

			// active item (or the parent of the open section): indented --sp-24, with a 6px bar
			// at --margin from the left (the menu's text line), cap-height tall and top-aligned to the capitals of its first line
			[aria-current] {
				--barShift: var(--sp-36); // from the text start back to the --margin line
				display: block;
				padding-left: var(--sp-36);

				&::before {
					content: "";
					display: inline-block;
					vertical-align: baseline; // sits on the baseline, so its top meets the cap line
					width: 12px;
					height: .7em; // fallback for browsers without the cap unit
					height: 1cap;
					background-color: currentColor;
					// pull back to the --margin line, then return the same amount: the text doesn't move
					margin-left: calc(var(--barShift) * -1);
					margin-right: calc(var(--barShift) - 12px);
				}
			}
		}

		// bottom row, left corner: socials, then Biglietti filling the rest (same height)
		.social {
			position: absolute;
			inset: auto 0 0;
			padding: var(--margin);
			display: flex;
			align-items: center;
			gap: var(--sp-6);

			.tickets {
				flex: 1;
				height: var(--iconSize);
				display: flex;
				align-items: center;
				justify-content: center;
				padding-block: 0;
			}
		}
	}
}
svg {
	fill: var(--black);
}
a:hover:not(.logo) {
	color: var(--white);
}
a:hover:not(.logo) svg {
	fill: var(--white);
}
</style>