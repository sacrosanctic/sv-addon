import path from 'node:path'

import { TEMPLATE_SOURCE, getType, templatePaths, writeTemplate } from '@sv-addon/utils'
import { defineAddon, defineAddonOptions } from 'sv'

import { transforms } from './sv-utils.js'

const options = defineAddonOptions()
	.add('example', {
		question: 'Include the Welcome cube example game?',
		type: 'boolean',
		default: true,
	})
	.build()

// The game takes over the page, per shallot's own SvelteKit integration
// (shallot-svelte/stuff): a module script holds the static imports (SSR only
// evaluates them, runApp is called client-side), a canvas is the render
// target, and an attachment on the bootstrap element drives shallotDark's
// loading/error screen around the boot.
const gamePage = (example, typescript) => {
	const script = typescript ? '<script lang="ts" module>' : '<script module>'
	const welcomeImport = example ? "\n\timport { Welcome } from './welcome'" : ''
	const plugins = example ? '[Welcome]' : '[]'

	return `${script}
	import { runApp, shallotDark } from '@dylanebert/shallot'${welcomeImport}
</script>

<canvas id="canvas"></canvas>
<div
	data-shallot-bootstrap
	data-state="loading"
	role="status"
	{@attach (bootstrap) => {
		runApp({ plugins: ${plugins}, loading: shallotDark({ bootstrap }) });
	}}
>
	Loading…
</div>

<style>
	:global {
		body,
		body * {
			user-select: none;
			-webkit-user-select: none;
			-webkit-tap-highlight-color: transparent;
			-webkit-touch-callout: none;
			-webkit-user-drag: none;
			cursor: default;
		}

		* {
			box-sizing: border-box;
			margin: 0;
		}

		html,
		body,
		canvas {
			width: 100%;
			height: 100%;
		}

		body {
			overflow: hidden;
			background: #141210;
		}

		canvas {
			display: block;
		}

		[data-shallot-bootstrap] {
			position: fixed;
			inset: 0;
			display: grid;
			place-items: center;
			background: #1c1917;
			color: #f0e6d6;
			font:
				400 13px/20px 'IBM Plex Sans',
				system-ui,
				sans-serif;
		}
	}
</style>
`
}

export default defineAddon({
	id: '@sv-addon/shallot',
	shortDescription: 'shallot game engine',
	homepage: 'https://github.com/dylanebert/shallot',
	options,

	run: async ({ options, file, sv, language, directory, dependencyVersion }) => {
		sv.devDependency('@dylanebert/shallot', '^0.10.3')

		// shallot() must precede sveltekit(): it serves cross-origin isolation
		// headers and transforms shallot sources
		sv.file(
			file.viteConfig,
			transforms.script(({ ast, js }) => {
				js.imports.addNamed(ast, { imports: ['shallot'], from: '@dylanebert/shallot/vite' })
				js.vite.addPlugin(ast, { code: 'shallot()', mode: 'prepend' })
			}),
		)

		// shallot's SSR module graph runs `Uint8Array.fromBase64` at top level
		// (V8 13.8+, unflagged from Node 25/26): the dev server and any
		// node-based SSR need it. Verified on 26; 24 only has it behind
		// `--js-base-64`
		const devEngines = {
			runtime: { name: 'node', version: '^26', onFail: 'download' },
		}

		sv.file(
			file.package,
			transforms.json(({ data }) => {
				data.devEngines ??= devEngines
			}),
		)

		// shallot ships TypeScript 7 source; svelte-check on the scaffolded TS 6
		// flags its internals. The dual install plus `--tsgo` is svelte-check's
		// own supported setup (verified: 0 errors, where plain svelte-check
		// fails on shallot and plain TS 7 refuses to load)
		if (dependencyVersion('svelte-check')) {
			sv.devDependency('@typescript/native', 'npm:typescript@^7')
			sv.file(
				file.package,
				transforms.json(({ data }) => {
					for (const [name, command] of Object.entries(data.scripts ?? {})) {
						if (typeof command !== 'string' || !command.includes('svelte-check')) continue
						if (command.includes('--tsgo')) continue
						data.scripts[name] = command.replace(/svelte-check(?!-)/g, 'svelte-check --tsgo')
					}
				}),
			)
		}

		const page = `${directory.kitRoutes}/+page.svelte`
		// fresh projects get the scaffolded placeholder replaced; reruns and
		// projects already driving a game keep their page (git diff resolves)
		sv.file(page, (content) =>
			content.includes('runApp') ? false : gamePage(options.example, language === 'ts'),
		)

		if (options.example) {
			const type = getType(file.typeConfig)
			const { generated } = templatePaths(path.join(import.meta.dirname, TEMPLATE_SOURCE))
			writeTemplate(type, generated, sv.file)
		}
	},

	setup: ({ isKit, unsupported }) => {
		if (!isKit) unsupported('Requires SvelteKit')
	},

	nextSteps: ({ options }) =>
		options.example
			? ['Edit the game in `src/routes/welcome.ts`']
			: ['Add your first plugin to the `runApp({ plugins: [...] })` call in `+page.svelte`'],
})
