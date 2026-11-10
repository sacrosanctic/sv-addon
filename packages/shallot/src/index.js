import path from 'node:path'

import {
	TEMPLATE_SOURCE,
	getType,
	latestRange,
	templatePaths,
	writeTemplate,
} from '@sv-addon/utils'
import { defineAddon, defineAddonOptions } from 'sv'

import { transforms } from './sv-utils.js'

const options = defineAddonOptions()
	.add('example', {
		question: 'Include the Welcome cube example game?',
		type: 'boolean',
		default: true,
	})
	.build()

// The game takes over the page: full-viewport canvas, engine started client-side
// only (SSR never imports shallot). `onMount` may be async, but svelte honors a
// cleanup only when it is returned synchronously, so `onDestroy` tears down.
const gamePage = (example, typescript) => {
	const script = typescript ? '<script lang="ts">' : '<script>'
	const disposeDecl = typescript
		? '\n\tlet dispose: (() => void) | undefined\n'
		: '\n\t/** @type {(() => void) | undefined} */\n\tlet dispose\n'
	const exampleImport = example ? "\n\t\tconst { Welcome } = await import('$lib/game/welcome')" : ''
	const config = example ? '{ plugins: [Welcome] }' : '{ plugins: [] }'

	return `${script}
	import { onDestroy, onMount } from 'svelte'
${disposeDecl}
	onMount(async () => {
		const { runApp } = await import('@dylanebert/shallot')${exampleImport}
		const app = await runApp(${config})
		dispose = () => app.dispose()
	})

	onDestroy(() => dispose?.())
</script>

<canvas></canvas>

<style>
	:global(html),
	:global(body) {
		height: 100%;
		margin: 0;
		overflow: hidden;
		background: #141210;
	}

	canvas {
		position: fixed;
		inset: 0;
		width: 100%;
		height: 100%;
		display: block;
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
		sv.dependency('@dylanebert/shallot', await latestRange('@dylanebert/shallot'))

		// shallot() must precede sveltekit(): it serves cross-origin isolation
		// headers and transforms shallot sources
		sv.file(
			file.viteConfig,
			transforms.script(({ ast, js }) => {
				js.imports.addNamed(ast, { imports: ['shallot'], from: '@dylanebert/shallot/vite' })
				js.vite.addPlugin(ast, { code: 'shallot()', mode: 'prepend' })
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
			? ['Edit the game in `src/lib/game/welcome.ts`']
			: ['Add your first plugin to a `runApp({ plugins: [...] })` call'],
})
