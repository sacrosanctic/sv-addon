import fs from 'node:fs'
import path from 'node:path'

import addon from '../src/index.js'
import { setupTest } from './setup/suite.js'

import { expect } from 'vitest'

// set to true to enable browser testing
const browser = false

// the add-on writes the synced template — a fresh clone has generated nothing
// yet, so the suite stays empty until `pnpm sync-template && pnpm build`
const hasTemplate = fs.existsSync(
	new URL('../src/template/generated/typescript.json', import.meta.url),
)

const { test, prepareServer, testCases } = setupTest(
	{ addon },
	{
		kinds: [{ type: 'default', options: { [addon.id]: {} } }],
		filter: (testCase) => testCase.variant.includes('kit'),
		browser,
	},
)

if (hasTemplate) {
	test.concurrent.for(testCases)(
		'@sv-addon/TODO $kind.type $variant',
		async (testCase, { page, ...ctx }) => {
			const cwd = ctx.cwd(testCase)

			// TODO: assert on the files your add-on writes, e.g.:
			// const templatePath = path.resolve(cwd, 'src/routes/+page.svelte')
			// expect(fs.readFileSync(templatePath, 'utf8')).toContain('svelte')
			expect(fs.existsSync(path.resolve(cwd, 'package.json'))).toBe(true)

			// For browser testing
			if (browser) {
				const { close } = await prepareServer({ cwd, page })
				// kill server process when we're done
				ctx.onTestFinished(async () => await close())
			}
		},
	)
} else {
	test.skip('template not synced yet — run `pnpm sync-template && pnpm build` first')
}
