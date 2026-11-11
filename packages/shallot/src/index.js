import fs from 'node:fs'
import path from 'node:path'

import { latestRange } from '@sv-addon/utils'
import { defineAddon, defineAddonOptions } from 'sv'

import { defineDemoPage, transforms } from './sv-utils.js'

import {
	buildDemo,
	EXAMPLES,
	extraDependencies,
	fetchExample,
	isBinaryPath,
	SHALLOT_RANGE,
} from './examples.js'

const options = defineAddonOptions()
	.add('example', {
		question: 'Which shallot example should be added as a demo?',
		type: 'select',
		default: 'none',
		options: [...EXAMPLES.map((name) => ({ value: name })), { value: 'none' }],
	})
	.build()

// Page chrome shared by the scaffold and the example demos: a canvas render
// target and the bootstrap element shallot's loading screens attach to.
const pageStyles = `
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
	}

	canvas {
		width: 100%;
		height: 100%;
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
`

// The game takes over the page, per shallot's own SvelteKit integration
// (shallot-svelte/stuff): a module script globs every games/<name>/app.ts for
// its AppPlugin (SSR only evaluates the glob, runApp is called client-side),
// a canvas is the render target, and an attachment on the bootstrap element
// drives shallotDark's loading/error screen around the boot.
const gamePage = (typescript) => {
	const script = typescript ? '<script lang="ts" module>' : '<script module>'
	const globType = typescript ? '<Plugin>' : ''
	const pluginType = typescript ? ', type Plugin' : ''
	const gameKey = typescript
		? "page.url.searchParams.get('game') as keyof typeof games"
		: "page.url.searchParams.get('game')"

	return `${script}
	import { page } from '$app/state'
	import { runApp, shallotDark${pluginType} } from '@dylanebert/shallot'

	// Eagerly imports AppPlugin from all matching app.ts files
	const plugins = import.meta.glob${globType}('#lib/shallot/games/*/app.ts', {
		base: '../lib/shallot/games',
		eager: true,
		import: 'AppPlugin',
	})

	// glob keys are './<name>/app.ts' — map to a clean name -> plugin record
	const games = Object.fromEntries(
		Object.entries(plugins).map(([key, plugin]) => [key.slice(2).split('/')[0], plugin]),
	)
</script>

<form action="/">
	<select name="game">
		{#each Object.entries(games) as [name] (name)}
			<option value={name}>{name}</option>
		{/each}
	</select>
	<button>go</button>
</form>

<canvas id="canvas"></canvas>
<div
	data-shallot-bootstrap
	data-state="loading"
	role="status"
	{@attach (bootstrap) => {
		const plugin = games[${gameKey}] ?? Object.values(games)[0]
		runApp({
			plugins: plugin ? [plugin] : [],
			loading: shallotDark({ bootstrap }),
		})
	}}
>
	Loading…
</div>

<style>${pageStyles}</style>
`
}

// Example demos reuse the same shell but import the example's transplanted
// wiring (`start`) from an attachment: the dynamic import keeps the module
// graph off the server (runApp is client-side), and `bootstrap` hands our
// element to wirings that pass `loading: shallotDark({ bootstrap })`.
// Wirings without a `loading` param get shallot's default loading screen.
const demoShell = (importPath) => `
<canvas id="canvas"></canvas>
<div
	data-shallot-bootstrap
	data-state="loading"
	role="status"
	{@attach async (bootstrap) => {
		const { start } = await import('${importPath}')
		await start(bootstrap)
	}}
>
	Loading…
</div>

<style>${pageStyles}</style>
`

export default defineAddon({
	id: '@sv-addon/shallot',
	shortDescription: 'shallot game engine',
	homepage: 'https://github.com/dylanebert/shallot',
	options,

	run: async ({ options, file, sv, language, directory, dependencyVersion, cwd }) => {
		sv.devDependency('@dylanebert/shallot', SHALLOT_RANGE)

		sv.file(
			file.viteConfig,
			transforms.script(({ ast, js }) => {
				js.imports.addNamed(ast, { imports: ['shallot'], from: '@dylanebert/shallot/vite' })
				js.vite.addPlugin(ast, { code: 'shallot()', mode: 'prepend' })
			}),
		)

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
			// shallot's runtime imports `webgpu` (its optional peer) for the node
			// path; without the types svelte-check flags the shallot source
			sv.devDependency('webgpu', '^0.6.2')
			// TypeScript 7 only checks .svelte files through svelte-check's
			// content mappers (svelte-check errors without one on tsconfig)
			sv.devDependency(
				'@sveltejs/ts-content-mapper',
				await latestRange('@sveltejs/ts-content-mapper'),
			)
			if (file.typeConfig) {
				sv.file(
					file.typeConfig,
					transforms.json(({ data }) => {
						data.contentMappers ??= [{ package: '@sveltejs/ts-content-mapper' }]
					}),
				)
			}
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

		if (options.example === 'none') {
			const page = `${directory.kitRoutes}/+page.svelte`

			sv.file(page, (content) => (content.includes('runApp') ? false : gamePage(language === 'ts')))
			return
		}

		const { addonPath, layout, links } = defineDemoPage('shallot', language, directory.kitRoutes)

		const { files } = await fetchExample(options.example)
		const demo = buildDemo(options.example, files)
		for (const [pkg, range] of extraDependencies(files)) sv.devDependency(pkg, range)

		const exampleRoot = `${addonPath}/examples/${options.example}`
		for (const [name, data] of files) {
			if (!name.startsWith('src/')) continue
			// vitest/bun specs and their node-only variants reference runner
			// internals the project does not have
			if (name.endsWith('.test.ts') || name.endsWith('.node.ts')) continue
			sv.file(`${exampleRoot}/${name}`, () => data.toString())
		}
		sv.file(`${exampleRoot}/${demo.module.path}`, () => demo.module.contents)

		for (const [name, data] of files) {
			if (!name.startsWith('public/')) continue
			if (name === 'public/icon.svg') {
				sv.file(`${directory.lib}/assets/favicon.svg`, () => data.toString())
				continue
			}
			if (name.includes('/fonts/') || name === 'public/startup.js') continue
			const target = `${exampleRoot}/${name}`
			if (isBinaryPath(name)) {
				fs.mkdirSync(path.join(cwd, path.dirname(target)), { recursive: true })
				fs.writeFileSync(path.join(cwd, target), data)
			} else {
				sv.file(target, () => data.toString())
			}
		}

		const specifier = file
			.getRelative({
				from: `${addonPath}/+page.svelte`,
				to: `${exampleRoot}/${demo.module.path}`,
			})
			.replace(/\.ts$/, '')
			.replace(/\\/g, '/')
		sv.file(...links)
		sv.file(...layout)
		sv.file(`${addonPath}/+page.svelte`, () =>
			demoShell(specifier.startsWith('.') ? specifier : `./${specifier}`),
		)
	},

	setup: ({ isKit, unsupported }) => {
		if (!isKit) unsupported('Requires SvelteKit')
	},

	nextSteps: ({ options }) =>
		options.example === 'none'
			? ['Add your first game to `src/lib/shallot/games/<name>/app.ts` exporting `AppPlugin`']
			: [
					`Open the /demo/shallot route to play the ${options.example} example demo`,
					`Edit the game under \`src/routes/demo/shallot/examples/${options.example}/\` — the generated \`demo.ts\` wires it up`,
				],
})
