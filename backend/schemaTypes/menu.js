import {MenuIcon} from '@sanity/icons/Menu'
import {link, linkFields, HREF_PATTERN} from './fields/link.js'

export default {
	name: 'menu',
	type: 'document',
	icon: MenuIcon,
	fields: [
		{
			name: 'name',
			type: 'string',
			description: 'Which site uses this menu: "main" (production), "stage" (the stage branch) or "dev" (local development)',
			options: {list: ['main', 'stage', 'dev'], layout: 'radio', direction: 'horizontal'},
			initialValue: 'main',
			validation: (Rule) => Rule.required(),
		},
		{
			name: 'items',
			type: 'array',
			description: 'Level 2 items are subpages of the closest level 1 item above them, shown only while visiting that section',
			of: [
				{
					name: 'menuItem',
					type: 'object',
					fields: [
						{
							name: 'label',
							type: 'string',
							validation: (Rule) => Rule.required(),
						},
						...linkFields.map((field) =>
							field.name === 'href'
								? {
										...field,
										description:
											'Level 1: full path or URL (e.g. /festival). Level 2: also just the last part (e.g. regolamento → /festival/regolamento)',
										// level 2 may be relative to its level 1 parent: a bare segment, no leading /
										validation: (Rule) =>
											Rule.required().custom((href, {parent}) => {
												if (!href) return true
												if (HREF_PATTERN.test(href)) return true
												if (parent?.level === 2 && /^[a-z0-9][a-z0-9/_-]*$/i.test(href)) return true
												return 'Must be a URL, mailto:, tel:, an internal path starting with /, or (level 2) a path segment'
											}),
									}
								: field,
						),
						{
							name: 'level',
							type: 'number',
							options: {
								list: [
									{title: '1 — Top level', value: 1},
									{title: '2 — Subpage', value: 2},
								],
								layout: 'radio',
								direction: 'horizontal',
							},
							initialValue: 1,
							validation: (Rule) => Rule.required(),
						},
					],
					preview: {
						select: {title: 'label', href: 'href', level: 'level'},
						prepare({title, href, level}) {
							return {title: level === 2 ? `↳ ${title}` : title, subtitle: href}
						},
					},
				},
			],
			validation: (Rule) =>
				Rule.custom((items) =>
					items?.[0]?.level === 2 ? 'The first item must be level 1 (a subpage needs a parent above it)' : true,
				),
		},
		{
			name: 'socials',
			type: 'array',
			of: [
				{
					name: 'social',
					type: 'object',
					fields: [
						{
							name: 'label',
							type: 'string',
							options: {list: ['Instagram', 'Facebook']},
							validation: (Rule) => Rule.required(),
						},
						...linkFields,
					],
					preview: {select: {title: 'label', subtitle: 'href'}},
				},
			],
		},
		{
			name: 'dates',
			type: 'string',
			description: 'Festival dates shown next to the logo (e.g. "7–11.4.2027"). Leave empty to hide them',
		},
		{
			name: 'showNewsletter',
			title: 'Show newsletter',
			type: 'boolean',
			description: 'The newsletter button after the socials and the newsletter block in the footer; both open the signup',
			initialValue: true,
		},
		{
			name: 'showTicketsButton',
			title: 'Show tickets button',
			type: 'boolean',
			description: 'The Biglietti button (set below) in the sidebar and in the mobile menu',
			initialValue: true,
		},
		{
			...link('cta'),
			title: 'Button',
			description: 'Optional highlighted button (e.g. Biglietti). Leave empty to hide it',
		},
	],
	preview: {
		select: {name: 'name'},
		prepare({name}) {
			return {title: `Menu: ${name ?? 'main'}`}
		},
	},
}
