import fs from 'node:fs'
import path from 'node:path'

import addon from '../src/index.js'
import { setupTest } from './setup/suite.js'

import { expect } from 'vitest'

// set to true to enable browser testing
const browser = false

const { test, prepareServer, testCases } = setupTest(
	{ addon },
	{
		kinds: [
			{ type: 'default', options: { [addon.id]: {} } },
			// one kind exercises the deploy option; the default kind checks none
			{ type: 'deploy-fly', options: { [addon.id]: { deploy: 'fly' } } },
		],
		filter: (testCase) => testCase.variant.includes('kit'),
		browser,
	},
)

test.concurrent.for(testCases)(
	'@sv-addon/editable $kind.type $variant',
	async (testCase, { page, ...ctx }) => {
		const cwd = ctx.cwd(testCase)

		// the template files were written, in both language variants
		expect(fs.existsSync(path.resolve(cwd, 'src/app/components/Button.svelte'))).toBe(true)
		expect(
			fs.existsSync(path.resolve(cwd, 'src/hooks.server.ts')) ||
				fs.existsSync(path.resolve(cwd, 'src/hooks.server.js')),
		).toBe(true)

		// binary template files are written intact
		expect(fs.existsSync(path.resolve(cwd, 'src/fonts/InterVariable.woff2'))).toBe(true)

		// the migration loader stays TypeScript in every language variant
		expect(fs.existsSync(path.resolve(cwd, 'src/app/migrations.ts'))).toBe(true)

		// vite ends up with exactly one config
		const vite_configs = fs.readdirSync(cwd).filter((name) => /^vite\.config\./.test(name))
		expect(vite_configs).toHaveLength(1)

		// dependencies, the node engine and the import map were added
		const pkg = JSON.parse(fs.readFileSync(path.resolve(cwd, 'package.json'), 'utf8'))
		expect(pkg.dependencies.svedit).toBe('^0.15.1')
		expect(pkg.devDependencies['@sveltejs/kit']).toBe('^3.0.0')
		expect(pkg.engines.node).toBe('>=24')
		expect(pkg.imports['#app/*']).toBe('./src/app/*')

		// upstream's manual, license and agent guidance ship with every site
		expect(fs.existsSync(path.resolve(cwd, 'README.md'))).toBe(true)
		expect(fs.existsSync(path.resolve(cwd, 'LICENSE.md'))).toBe(true)
		expect(fs.existsSync(path.resolve(cwd, 'AGENTS.md'))).toBe(true)

		// deploy files only appear for the matching deploy option
		const fly = testCase.kind.options[addon.id].deploy === 'fly'
		expect(fs.existsSync(path.resolve(cwd, 'fly.toml'))).toBe(fly)
		expect(fs.existsSync(path.resolve(cwd, 'Dockerfile'))).toBe(fly)
		expect(fs.existsSync(path.resolve(cwd, 'vercel.json'))).toBe(false)
		expect(pkg.scripts['vps:deploy']).toBeUndefined()

		// For browser testing
		if (browser) {
			const { close } = await prepareServer({ cwd, page })
			// kill server process when we're done
			ctx.onTestFinished(async () => await close())

			// expectations
			const bodyText = await page.locator('body').textContent()
			expect(bodyText).toContain('Editable')
		}
	},
)
