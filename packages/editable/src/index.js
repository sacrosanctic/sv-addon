import fs from 'node:fs'
import path from 'node:path'

import { pnpm, transforms } from './sv-utils.js'

import { getType, TEMPLATE_SOURCE, templatePaths, writeTemplate } from '@sv-addon/utils'
import { defineAddon, defineAddonOptions } from 'sv'

const AGENTS_SOURCE = 'AGENTS.md'

// dependencies of https://github.com/michael/editable, minus what the `sv`
// scaffold or the tailwindcss add-on already provide — refreshed at each
// template sync
const dependencies = {
	'@jsquash/webp': '^1.5.0',
	'@mediabunny/aac-encoder': '^1.66.0',
	'@sveltejs/adapter-node': '^6.0.2',
	'@twinkleplop/bash': '^0.1.7',
	'@twinkleplop/core': '^0.3.1',
	'@twinkleplop/css': '^0.1.7',
	'@twinkleplop/diff': '^0.1.7',
	'@twinkleplop/diff-basic': '^0.1.7',
	'@twinkleplop/dotenv': '^0.1.7',
	'@twinkleplop/go': '^0.1.7',
	'@twinkleplop/html': '^0.1.7',
	'@twinkleplop/http': '^0.1.7',
	'@twinkleplop/ini': '^0.1.7',
	'@twinkleplop/javascript': '^0.1.7',
	'@twinkleplop/json': '^0.1.7',
	'@twinkleplop/jsonc': '^0.1.4',
	'@twinkleplop/markdown': '^0.2.1',
	'@twinkleplop/python': '^0.1.7',
	'@twinkleplop/rust': '^0.1.7',
	'@twinkleplop/shellsession': '^0.1.7',
	'@twinkleplop/sql': '^0.1.7',
	'@twinkleplop/svelte': '^0.1.7',
	'@twinkleplop/toml': '^0.1.7',
	'@twinkleplop/tsx': '^0.1.7',
	'@twinkleplop/typescript': '^0.1.7',
	'@twinkleplop/yaml': '^0.1.7',
	'@valibot/to-json-schema': '^1.8.0',
	aws4fetch: '^1.0.20',
	'mdast-util-from-markdown': '^2.1.0',
	mediabunny: '^1.66.0',
	nanoid: '^6.0.2',
	slugify: '^1.6.9',
	svedit: '^0.15.2',
	valibot: '^1.5.0',
}

const devDependencies = {
	'@eslint/compat': '^2.1.1',
	'@eslint/js': '^10.0.1',
	'@sveltejs/kit': '^3.2.0',
	'@sveltejs/load-config': '^0.2.3',
	'@sveltejs/vite-plugin-svelte': '^7.3.1',
	'@tailwindcss/forms': '^0.5.11',
	'@types/node': '^26.6.6',
	'@typescript-eslint/eslint-plugin': '^8.73.0',
	'@typescript-eslint/parser': '^8.73.0',
	eslint: '^10.15.0',
	'eslint-config-prettier': '^10.1.8',
	'eslint-plugin-svelte': '^3.24.1',
	globals: '^17.14.0',
	'happy-dom': '^21.0.4',
	prettier: '^3.10.1',
	'prettier-plugin-svelte': '^4.1.1',
	svelte: '^5.58.0',
	'svelte-check': '^4.7.8',
	typescript: '^6.0.3',
	vite: '^8.3.8',
	vitest: '^5.1.0',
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

// scripts added when the deploy option calls for them
const deploy_scripts = {
	'vps:deploy': './scripts/vps-deploy.sh',
	'vps:env': './scripts/vps-deploy.sh env',
	'vps:status': './scripts/vps-deploy.sh status',
	'vps:logs': './scripts/vps-deploy.sh logs',
	'litestream:install': './scripts/install-litestream.sh',
}

const engines = { node: '>=24' }
// pnpm downloads this node version when running the project,
// so the workspace's own node pin doesn't get in the way
const dev_engines = {
	runtime: { name: 'node', version: '^26.13.1', onFail: 'download' },
}

// fonts and other binaries cannot pass through sv.file's text editing
const BINARY_PATTERN =
	/\.(woff2?|ttf|otf|eot|png|jpe?g|gif|webp|avif|ico|mp4|webm|mp3|wav|ogg|pdf|zip|wasm)$/i

// upstream deploy files, written only for the matching deploy option;
// files several options share (Dockerfile) are gated by membership
const deploy_files = {
	fly: ['Dockerfile', '.dockerignore', 'fly.toml'],
	vps: [
		'Dockerfile',
		'docker-compose.yml',
		'scripts/vps-deploy.sh',
		'scripts/install-litestream.sh',
	],
	vercel: ['vercel.json'],
	docker: ['Dockerfile', 'docker-compose.yml', '.dockerignore'],
}

const options = defineAddonOptions()
	.add('deploy', {
		question: 'Where will the site be deployed?',
		type: 'select',
		default: 'fly',
		options: [
			{ value: 'fly', label: 'Fly.io', hint: 'recommended: scale-to-zero, ready-made fly.toml' },
			{ value: 'vps', label: 'Docker VPS', hint: 'any amd64 host, deployed with pnpm vps:deploy' },
			{ value: 'vercel', label: 'Vercel', hint: 'deploys from the repo with vercel.json' },
			{ value: 'docker', label: 'docker-compose', hint: 'run by hand behind your own TLS proxy' },
			{ value: 'none', label: 'Nowhere yet', hint: 'run locally for now, decide later' },
		],
	})
	.build()

export default defineAddon({
	id: '@sv-addon/editable',
	options,
	shortDescription: 'Editable: edit your Svelte website directly on the page',
	homepage: 'https://editable.website',

	setup: ({ dependsOn, isKit, runsAfter, unsupported }) => {
		if (!isKit) unsupported('Requires SvelteKit')

		// implies runsAfter: the add-on writes src/app.css and the vite
		dependsOn('tailwindcss', { plugins: ['forms'] })
		runsAfter('ai-tools')
	},

	run: ({ cwd, file, options, packageManager, sv }) => {
		for (const [name, version] of Object.entries(dependencies)) sv.dependency(name, version)
		for (const [name, version] of Object.entries(devDependencies)) sv.devDependency(name, version)

		if (packageManager === 'pnpm') {
			const pnpmWorkspace = file.findUp('pnpm-workspace.yaml')

			sv.file(pnpmWorkspace, pnpm.allowBuilds({ cwd, packages: ['esbuild'] }))
			sv.file(
				pnpmWorkspace,
				transforms.yaml(({ data }) => {
					// Tailwind pins a lightningcss that warns about the standard ::highlight()
					// selector — pin the version that doesn't
					const overrides = data.get('overrides') ?? {}
					overrides['@tailwindcss/node>lightningcss'] = '1.33.0'
					data.set('overrides', overrides)
				}),
			)
		}

		const type = getType(file.typeConfig)
		// editable's TypeScript is too dense for checkjs stripping — checkjs
		// projects get the plain JS variant
		const variant = type === 'typescript' ? 'typescript' : 'none'
		const { generated } = templatePaths(path.join(import.meta.dirname, TEMPLATE_SOURCE))

		// Most files are written as-is (overwrite — the site IS the template).
		// AGENTS.md is the one exception: it is appended, since ai-tools may
		// have written it already.
		let agents = undefined
		const names = []
		writeTemplate(variant, generated, (name, contents) => {
			names.push(name)
			// deploy files are synced but only written for the matching option;
			// files several options share (Dockerfile) are gated by membership
			if (
				Object.values(deploy_files).some((files) => files.includes(name)) &&
				!deploy_files[options.deploy]?.includes(name)
			) {
				return
			}
			if (name === AGENTS_SOURCE) {
				agents = contents()
				return
			}
			if (BINARY_PATTERN.test(name)) {
				fs.writeFileSync(path.join(cwd, name), Buffer.from(contents(), 'base64'))
				return
			}
			sv.file(name, contents)
		})

		// executable bits don't survive the contents-only template pipeline
		for (const name of names) {
			if (name.startsWith('scripts/') && name.endsWith('.sh')) {
				const script = path.join(cwd, name)
				if (fs.existsSync(script)) fs.chmodSync(script, 0o755)
			}
		}

		// the base scaffold serves robots.txt from `static/`; upstream serves it
		// from a route that also links the sitemap, and static files would shadow it
		fs.rmSync(path.join(cwd, 'static/robots.txt'), { force: true })

		sv.file(
			file.package,
			transforms.json(({ data }) => {
				data.imports ??= {}
				data.imports['#lib/*'] = './src/lib/*'
				data.imports['#app/*'] = './src/app/*'

				data.engines ??= {}
				data.engines.node = engines.node
				if (packageManager === 'pnpm') data.devEngines = dev_engines

				for (const [name, script] of Object.entries(scripts)) {
					data.scripts[name] ??= script
				}
				if (options.deploy === 'vps') {
					for (const [name, script] of Object.entries(deploy_scripts)) {
						data.scripts[name] ??= script
					}
				}
			}),
		)

		sv.file(
			file.gitignore,
			transforms.text(({ content, text }) =>
				text.add(text.add(text.add(content, 'data/*'), 'data-backups/'), '.pnpm-store/'),
			),
		)

		if (agents) {
			const body = agents.replace(/^# AGENTS\.md\n+/, '')
			sv.file(AGENTS_SOURCE, (content) => (content ? `${content.trimEnd()}\n\n${body}` : agents))
		}
	},

	nextSteps: ({ options }) => {
		const steps = [
			'Run cp .env.example .env, then set ADMIN_PASSWORD',
			'Run pnpm dev, open http://localhost:5173, and press ⌘/Ctrl + E to edit the site',
		]

		if (options.deploy === 'fly') {
			steps.push(
				'Run fly auth login, then fly apps create <name> and set app = "<name>" in fly.toml',
				'Run fly secrets set ORIGIN=<your-url> BODY_SIZE_LIMIT=100M ADMIN_PASSWORD=<strong-password>',
				'Run fly deploy',
			)
		} else if (options.deploy === 'vps') {
			steps.push(
				'Check docker info — deploys build the image locally and stream it over ssh',
				'Run pnpm vps:deploy root@<server-ip> <your-domain>',
				'Add DEPLOY_HOST="root@<server-ip>" to .env so later commands need no address',
			)
		} else if (options.deploy === 'vercel') {
			steps.push(
				'Push the repo to Vercel and import the project — vercel.json sets the output directory',
				"Set ORIGIN to the site's public URL in .env",
			)
		} else if (options.deploy === 'docker') {
			steps.push(
				"Set ORIGIN to the site's public URL in .env",
				'Run docker compose up -d --build and put a TLS reverse proxy in front of 127.0.0.1:3000',
			)
		}

		return steps
	},
})
