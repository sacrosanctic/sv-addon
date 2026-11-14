import path from 'node:path'

import { getType, TEMPLATE_SOURCE, templatePaths, writeTemplate } from '@sv-addon/utils'
import { defineAddon, defineAddonOptions } from 'sv'

// https://svelte.dev/docs/cli/addon-api-reference for the full sv API:
// sv.dependency / sv.devDependency, sv.file + transforms (see @sveltejs/sv-utils),
// defineAddonOptions for interactive prompts, and setup() for dependsOn /
// unsupported / runsAfter ordering against other add-ons.

const options = defineAddonOptions().build()

export default defineAddon({
	id: '@sv-addon/TODO',
	options,

	run: ({ file, sv }) => {
		// dependencies, e.g.:
		// sv.dependency('svedit', '^0.15.1')
		// sv.devDependency('tailwindcss', '^4.3.3')

		// write the template synced from src/template/source.json into the
		// target project, language variants generated at build time
		const type = getType(file.typeConfig)
		const { generated } = templatePaths(path.join(import.meta.dirname, TEMPLATE_SOURCE))
		writeTemplate(type, generated, sv.file)

		// file transforms, e.g. upsert into the target package.json without
		// overwriting what `sv create` or other add-ons put there:
		// import { transforms } from './sv-utils.js'
		// sv.file(
		// 	file.package,
		// 	transforms.json(({ data }) => {
		// 		data.imports ??= {}
		// 		data.imports['#lib/*'] = './src/lib/*'
		// 	}),
		// )
	},

	// setup: ({ dependsOn, isKit, runsAfter, unsupported }) => {
	// 	requires other add-ons, declares unsupported projects, orders runs, e.g.:
	// 	if (!isKit) unsupported('Requires SvelteKit')
	// 	dependsOn('tailwindcss')
	// 	runsAfter('aiTools')
	// },
})
