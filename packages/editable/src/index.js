import fs from 'node:fs'
import path from 'node:path'

import { pnpm, transforms } from './sv-utils.js'

import { getType, TEMPLATE_SOURCE, templatePaths, writeTemplate } from '@sv-addon/utils'
import { defineAddon, defineAddonOptions } from 'sv'

// dependencies of https://github.com/michael/editable, minus what the `sv`
// scaffold or the tailwindcss add-on already provide
const dependencies = {
	'@jsquash/webp': '^1.5.0',
	'@mediabunny/aac-encoder': '^1.61.0',
	'@sveltejs/adapter-node': '^6.0.0',
	'@twinkleplop/bash': '^0.1.5',
	'@twinkleplop/core': '^0.2.2',
	'@twinkleplop/css': '^0.1.5',
	'@twinkleplop/diff': '^0.1.5',
	'@twinkleplop/diff-basic': '^0.1.5',
	'@twinkleplop/dotenv': '^0.1.5',
	'@twinkleplop/go': '^0.1.5',
	'@twinkleplop/html': '^0.1.5',
	'@twinkleplop/http': '^0.1.5',
	'@twinkleplop/ini': '^0.1.5',
	'@twinkleplop/javascript': '^0.1.5',
	'@twinkleplop/json': '^0.1.5',
	'@twinkleplop/jsonc': '^0.1.2',
	'@twinkleplop/markdown': '^0.1.5',
	'@twinkleplop/python': '^0.1.5',
	'@twinkleplop/rust': '^0.1.5',
	'@twinkleplop/shellsession': '^0.1.5',
	'@twinkleplop/sql': '^0.1.5',
	'@twinkleplop/svelte': '^0.1.5',
	'@twinkleplop/toml': '^0.1.5',
	'@twinkleplop/tsx': '^0.1.5',
	'@twinkleplop/typescript': '^0.1.5',
	'@twinkleplop/yaml': '^0.1.5',
	'@valibot/to-json-schema': '^1.8.0',
	aws4fetch: '^1.0.20',
	'mdast-util-from-markdown': '^2.0.3',
	mediabunny: '^1.61.0',
	nanoid: '^6.0.1',
	slugify: '^1.6.9',
	svedit: '^0.15.1',
	valibot: '^1.5.0',
}

const devDependencies = {
	'@eslint/compat': '^2.1.1',
	'@eslint/js': '^10.0.1',
	'@sveltejs/adapter-static': '^4.0.0',
	'@sveltejs/kit': '^3.0.0',
	'@sveltejs/load-config': '^0.2.3',
	'@sveltejs/vite-plugin-svelte': '^7.3.1',
	'@tailwindcss/forms': '^0.5.11',
	'@tailwindcss/vite': '^4.3.3',
	'@types/node': '^26.6.4',
	'@typescript-eslint/eslint-plugin': '^8.71.0',
	'@typescript-eslint/parser': '^8.71.0',
	eslint: '^10.11.0',
	'eslint-config-prettier': '^10.1.8',
	'eslint-plugin-svelte': '^3.23.0',
	globals: '^17.13.0',
	'happy-dom': '^20.14.5',
	prettier: '^3.9.9',
	'prettier-plugin-svelte': '^4.1.1',
	'prettier-plugin-tailwindcss': '^0.8.1',
	svelte: '^5.57.1',
	'svelte-check': '^4.7.6',
	tailwindcss: '^4.3.3',
	typescript: '^6.0.3',
	vite: '^8.3.2',
	vitest: '^5.0.3',
}

// upstream scripts, minus the ones identical to the `sv create` scaffold
// (dev/build/preview/prepare/check) and the excluded deploy tooling (vps:*,
// litestream:install)
const scripts = {
	test: 'vitest run',
	'test:unit': 'vitest',
	'migration:create': 'node scripts/create-migration.js',
	format: 'prettier --write .',
	lint: 'prettier --check . && eslint .',
	'data:help': './scripts/data.sh help',
	'data:pull': './scripts/data.sh pull',
	'data:push': './scripts/data.sh push',
	'data:backup': './scripts/data.sh backup',
	'data:backups': './scripts/data.sh backups',
	'data:restore': './scripts/data.sh restore',
	'data:restore-cloud': './scripts/data.sh restore-cloud',
	'data:pull-cloud': './scripts/data.sh pull-cloud',
	'data:cloud-snapshots': './scripts/data.sh cloud-snapshots',
	'data:translations': './scripts/data.sh translations',
	'data:purge-translations': './scripts/data.sh purge-translations',
	'data:verify': './scripts/data.sh verify',
	'data:reset': './scripts/data.sh reset',
}

// fonts and other binaries cannot pass through sv.file's text editing
const BINARY_PATTERN =
	/\.(woff2?|ttf|otf|eot|png|jpe?g|gif|webp|avif|ico|mp4|webm|mp3|wav|ogg|pdf|zip|wasm)$/i

const options = defineAddonOptions().build()

export default defineAddon({
	id: '@sv-addon/editable',
	options,

	run: ({ cwd, file, packageManager, sv }) => {
		for (const [pkg, version] of Object.entries(dependencies)) sv.dependency(pkg, version)
		for (const [pkg, version] of Object.entries(devDependencies)) sv.devDependency(pkg, version)

		if (packageManager === 'pnpm') {
			sv.file(file.findUp('pnpm-workspace.yaml'), pnpm.allowBuilds({ cwd, packages: ['esbuild'] }))
		}

		const type = getType(file.typeConfig)
		// editable's TypeScript is too dense for checkjs stripping — checkjs
		// projects get the plain JS variant
		const variant = type === 'typescript' ? 'typescript' : 'none'
		const { generated } = templatePaths(path.join(import.meta.dirname, TEMPLATE_SOURCE))
		writeTemplate(variant, generated, (name, contents) => {
			if (BINARY_PATTERN.test(name)) {
				fs.writeFileSync(path.join(cwd, name), Buffer.from(contents(), 'base64'))
			} else {
				sv.file(name, contents)
			}
		})

		// plain JS projects scaffold a vite.config.ts alongside the template's
		// vite.config.js — vite must not end up with both
		if (variant === 'none' && fs.existsSync(path.join(cwd, 'vite.config.ts'))) {
			sv.removeFile('vite.config.ts')
		}

		sv.file(
			file.package,
			transforms.json(({ data }) => {
				data.imports ??= {}
				data.imports['#lib/*'] = './src/lib/*'
				data.imports['#app/*'] = './src/app/*'
				data.engines ??= {}
				data.engines.node = '>=24'
				// pnpm downloads this node version when running the project,
				// so the workspace's own node pin doesn't get in the way
				if (packageManager === 'pnpm') {
					data.devEngines ??= {}
					data.devEngines.runtime ??= { name: 'node', version: '^26.12.1', onFail: 'download' }
				}
				for (const [name, script] of Object.entries(scripts)) {
					data.scripts[name] ??= script
				}
			}),
		)

		sv.file('.env', (content) => {
			if (content) return false // leave an existing .env alone
			return `ADMIN_PASSWORD="change-me"\nORIGIN="http://localhost:5173"\nLANGUAGES="en"\n`
		})
	},

	setup: ({ isKit, unsupported }) => {
		if (!isKit) unsupported('Requires SvelteKit')
	},
})
