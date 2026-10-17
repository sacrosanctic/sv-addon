import fs from 'node:fs'
import path from 'node:path'
import { expect, test } from 'vitest'

import addon from '../src/index.js'
import { add, create, officialAddons } from 'sv'
import type { AddonMap, OptionMap } from 'sv'

// when `reactive` is off, the fork must produce byte identical output to the
// official `sv` paraglide add-on bundled in the same `sv` version
const PARITY_DIR = path.join(import.meta.dirname, '..', '..', '.test-output', 'parity')
const TAGS = 'en, fr, hu'

const languageTypes = ['typescript', 'none'] as const
type LanguageType = (typeof languageTypes)[number]

test.concurrent.for(languageTypes)(
	'reactive-off output is byte identical to official ($languageTypes)',
	async (languageType) => {
		const officialDir = path.join(PARITY_DIR, `official-${languageType}`)
		const forkDir = path.join(PARITY_DIR, `fork-${languageType}`)

		const projects: { dir: string; addons: AddonMap; options: OptionMap<AddonMap> }[] = [
			{
				dir: officialDir,
				addons: { paraglide: officialAddons.paraglide },
				options: { paraglide: { languageTags: TAGS, demo: true } },
			},
			{
				dir: forkDir,
				addons: { [addon.id]: addon },
				options: { [addon.id]: { languageTags: TAGS, demo: true, reactive: false } },
			},
		]

		for (const { dir, addons, options } of projects) {
			fs.rmSync(dir, { recursive: true, force: true })
			fs.mkdirSync(dir, { recursive: true })
			create({ cwd: dir, name: 'parity-test', template: 'minimal', types: languageType })

			await add({ addons, cwd: dir, options, packageManager: 'pnpm' })

			// ensure files actually gets collected before the `diff`
			// since a `diff` to an empty array can easily pass
			expect(Object.keys(collect(dir)).length).toBeGreaterThan(10)
		}

		expect(diff(officialDir, forkDir)).toEqual([])
	},
)

function diff(a: string, b: string): string[] {
	const filesA = collect(a)
	const filesB = collect(b)

	const mismatches: string[] = []
	const paths = new Set([...Object.keys(filesA), ...Object.keys(filesB)])
	for (const p of paths) {
		const contentA = filesA[p]
		const contentB = filesB[p]
		if (!contentA || !contentB) {
			mismatches.push(`${p}: missing in ${!contentA ? 'official' : 'fork'} output`)
			continue
		}
		if (!contentA.equals(contentB)) {
			mismatches.push(`${p}: content differs\n${diffDetails(a, b, p)}`)
		}
	}

	return mismatches.sort()
}

function collect(
	dir: string,
	relative = '',
	files: Record<string, Buffer> = {},
): Record<string, Buffer> {
	for (const entry of fs.readdirSync(dir)) {
		const entryPath = path.join(dir, entry)
		const relPath = path.join(relative, entry)
		if (fs.statSync(entryPath).isDirectory()) collect(entryPath, relPath, files)
		else files[relPath] = fs.readFileSync(entryPath)
	}
	return files
}

function diffDetails(a: string, b: string, p: string): string {
	const linesOfficial = fs.readFileSync(path.join(a, p), 'utf8').split('\n')
	const linesFork = fs.readFileSync(path.join(b, p), 'utf8').split('\n')

	for (let i = 0; i < Math.max(linesOfficial.length, linesFork.length); i++) {
		const lineOfficial = linesOfficial[i]
		const lineFork = linesFork[i]
		if (lineOfficial !== lineFork) {
			return `first differing line:\nofficial: ${JSON.stringify(lineOfficial)}\nfork:     ${JSON.stringify(lineFork)}`
		}
	}

	return 'full fork output:\n' + linesFork.join('\n')
}
