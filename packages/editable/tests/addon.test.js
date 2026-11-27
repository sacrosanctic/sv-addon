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
			// kinds exercising the deploy option; the default kind checks none
			{ type: 'deploy-fly', options: { [addon.id]: { deploy: 'fly' } } },
			{ type: 'deploy-vercel', options: { [addon.id]: { deploy: 'vercel' } } },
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

		// the base scaffold's static robots.txt must not shadow upstream's route
		expect(fs.existsSync(path.resolve(cwd, 'static/robots.txt'))).toBe(false)

		// the stylesheet lands where the tailwindcss add-on writes its stub —
		// the template overwrites it, and the scaffold's src/app.css does not linger
		expect(fs.existsSync(path.resolve(cwd, 'src/routes/layout.css'))).toBe(true)
		expect(fs.existsSync(path.resolve(cwd, 'src/app.css'))).toBe(false)

		// the data scripts arrive executable (the exec bit is not reported on Windows)
		if (process.platform !== 'win32') {
			expect(fs.statSync(path.resolve(cwd, 'scripts/data.sh')).mode & 0o111).not.toBe(0)
		}

		// dependencies, scripts, the node engine and the import map were merged
		// into the project's own package.json
		const read = (file) => fs.readFileSync(path.resolve(cwd, file), 'utf8')
		const pkg = JSON.parse(read('package.json'))
		expect(pkg.dependencies.svedit).toBe('^0.15.2')
		expect(pkg.devDependencies['@sveltejs/kit']).toBe('^3.2.0')
		expect(pkg.scripts['data:pull']).toBe('./scripts/data.sh pull')
		expect(pkg.imports['#lib/*']).toBe('./src/lib/*')
		expect(pkg.imports['#app/*']).toBe('./src/app/*')
		expect(pkg.engines.node).toBe('>=24')
		expect(pkg.devEngines.runtime.version).toBe('^26.13.1')

		// the addon leaves .env to the user — upstream's example ships instead
		expect(fs.existsSync(path.resolve(cwd, '.env'))).toBe(false)
		expect(read('.env.example')).toContain('ADMIN_PASSWORD')

		// the project's gitignore learned about the data directory
		expect(read('.gitignore')).toContain('data/*')

		// upstream's manual, license and agent guidance ship with every site
		expect(fs.existsSync(path.resolve(cwd, 'README.md'))).toBe(true)
		expect(fs.existsSync(path.resolve(cwd, 'LICENSE.md'))).toBe(true)
		expect(read('AGENTS.md')).toContain('Repository-specific guidance for coding agents')

		// deploy files only appear for the matching deploy option (fly is the default)
		const deploy = testCase.kind.options[addon.id].deploy ?? 'fly'
		expect(fs.existsSync(path.resolve(cwd, 'fly.toml'))).toBe(deploy === 'fly')
		expect(fs.existsSync(path.resolve(cwd, 'Dockerfile'))).toBe(
			deploy === 'fly' || deploy === 'vps',
		)
		expect(fs.existsSync(path.resolve(cwd, 'vercel.json'))).toBe(deploy === 'vercel')
		expect(pkg.scripts['vps:deploy']).toBe(deploy === 'vps' ? './scripts/vps-deploy.sh' : undefined)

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
