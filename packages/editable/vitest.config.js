import { defineConfig } from 'vitest/config'

const ONE_MINUTE = 1000 * 60

export default defineConfig({
	test: {
		include: ['tests/**/*.test.{js,ts}'],
		exclude: ['tests/setup/*'],
		testTimeout: ONE_MINUTE * 3,
		hookTimeout: ONE_MINUTE * 3,
		globalSetup: ['tests/setup/global.js'],
		// a fresh clone has no synced template yet, so the suite may be empty
		passWithNoTests: true,
		expect: {
			requireAssertions: true,
		},
	},
})
