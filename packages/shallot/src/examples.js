// Example games for the shallot add-on. The list mirrors
// https://github.com/dylanebert/shallot/tree/main/examples. The code is not
// vendored: at add time the published `@dylanebert/shallot` package is fetched
// from the npm registry (it ships every example under `examples/`), so a demo
// always matches the engine version the project installs.
//
// Each example's `src/` tree is copied into the project as-is (its relative
// imports keep resolving) and its `index.html` wiring is transplanted into a
// generated module:
//
//   <verbatim imports>
//   export async function start(bootstrap: HTMLElement): Promise<void> {
//       <verbatim body, minus `const bootstrap = document.querySelector(...)`>
//   }
//
// `<link rel="stylesheet">` references become plain css imports. A demo page
// (the addon's canvas + bootstrap shell) imports `start` from an attachment,
// client-side only. No `loading` plumbing is needed: importing
// `@dylanebert/shallot` sets the shallotDark default and `runApp` falls back
// to it; examples that pass `loading: shallotDark({ bootstrap })` receive our
// bootstrap element as the `start` parameter.
//
// Wire-up kinds differ: most examples inline a module script in `index.html`
// (its imports are relative to the example root), a few (`physics`, and the
// skipped `rooms`/`embedded-scene`) point at a `src/main.ts` entry (its
// imports are relative to `src/`). The generated module is placed at the
// matching level so import specifiers need no rewriting.

import { gunzipSync } from 'node:zlib'

import { coerceVersion, downloadJson, isRangeWithin, transforms } from './sv-utils.js'

/** Engine range the addon installs; the tarball source resolves against it. */
export const SHALLOT_RANGE = '^0.10.3'

// Every example on shallot main, including ones the addon does not offer yet —
// kept visible (with the reason) so they are easy to revisit.
const ALL_EXAMPLES = [
	'ambient-occlusion',
	'bloom',
	'city',
	'color-grading',
	'day-night-cycle',
	'embedded-scene',
	'first-person',
	'gltf',
	'hud',
	'interact',
	'isometric',
	'lit-interior',
	'loading-screen',
	'low-res',
	'materials',
	'minimal',
	'minimap',
	'multiplayer',
	'particles',
	'physics',
	'post-processing',
	'rooms',
	'save-and-load',
	'snow-trails',
	'sound',
	'tonemapping',
	'view-model',
	'volumetric-fog',
	'voxel',
	'world-ui',
]

// Examples offered in the select; the rest are skipped with a reason each.
export const SKIPPED = {
	'embedded-scene':
		'embeds the scene into a custom DOM host (#frame/#scene with its own loading/error frame and reveal logic) instead of the standard canvas shell',
	multiplayer:
		'expects the multiplayer Bun server (Network/topology from ./runtime), so it cannot run as a plain SvelteKit demo route',
	rooms: 'same multiplayer-server dependency as multiplayer',
	// models load via `new URL(modelPath(scene), document.baseURI)` — relative
	// to the demo route, not the engine tree — and pull a multi-megabyte
	// assets/ corpus; needs an asset-path adapter for SvelteKit routes
	gltf: 'loads its model corpus relative to the page URL (document.baseURI), which breaks on a nested demo route',
	// upstream type bug (present on main too): Hud.svelte compares against
	// scenes missing from scenes.ts (`restitutionOvershoot`, `ghostCollisions`),
	// failing `pnpm check` in the scaffolded project
	physics: 'upstream Hud.svelte type errors (stale scene comparisons) break svelte-check',
}

export const EXAMPLES = ALL_EXAMPLES.filter((name) => !(name in SKIPPED))

const resolveTarball = async () => {
	const doc = await downloadJson('https://registry.npmjs.org/@dylanebert/shallot')
	// highest stable release within the pinned range; `isRangeWithin` also
	// excludes prereleases (a `^x.y.z-beta` subset never sits within a plain
	// caret superset)
	const satisfying = Object.keys(doc.versions ?? {}).filter((version) =>
		isRangeWithin(`^${version}`, SHALLOT_RANGE),
	)
	const version = satisfying.sort((a, b) => {
		const left = coerceVersion(a)
		const right = coerceVersion(b)
		for (const field of ['major', 'minor', 'patch']) {
			if (left[field] !== right[field]) return right[field] - left[field]
		}
		return 0
	})[0]
	const tarball = version ? doc.versions[version]?.dist?.tarball : undefined
	if (!tarball) throw new Error(`no version of @dylanebert/shallot satisfies ${SHALLOT_RANGE}`)
	return { version, tarball }
}

const readTarString = (header, start, length) =>
	header.toString('utf8', start, start + length).replace(/\0[\s\S]*$/, '').trim()

/** Minimal tar reader (ustar + pax `x`/gnu `L` long names) over a gunzipped tarball. */
const untar = (buffer) => {
	const files = new Map()
	let offset = 0
	let longName
	while (offset + 512 <= buffer.length) {
		const header = buffer.subarray(offset, offset + 512)
		if (header.every((byte) => byte === 0)) break

		const size = Number.parseInt(readTarString(header, 124, 12) || '0', 8) || 0
		const type = String.fromCharCode(header[156])
		const data = buffer.subarray(offset + 512, offset + 512 + size)
		offset += 512 + Math.ceil(size / 512) * 512

		if (type === 'L') {
			// gnu long name: the raw path for the next entry
			longName = data.toString('utf8').replace(/\0[\s\S]*$/, '')
			continue
		}
		if (type === 'x') {
			// pax extended header: `length path=value\n` records
			longName = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(data.toString('utf8'))?.[1]
			continue
		}
		const name = longName ?? [readTarString(header, 345, 155), readTarString(header, 0, 100)].filter(Boolean).join('/')
		longName = undefined
		if (type === '0' || type === '\0' || type === '') files.set(name, data)
	}
	return files
}

/**
 * Fetch the package tarball and return the files of one example,
 * keyed relative to `examples/<name>/`.
 */
export const fetchExample = async (name) => {
	const { version, tarball } = await resolveTarball()
	const response = await fetch(tarball)
	if (!response.ok) throw new Error(`tarball download failed for @dylanebert/shallot@${version} (${response.status})`)
	const files = untar(gunzipSync(Buffer.from(await response.arrayBuffer())))

	// npm pack nests everything under a top-level folder (`package/` here):
	// match `<any>/examples/<name>/` instead of hardcoding it
	const root = new RegExp(`^[^/]+/examples/${name}/`)
	const example = new Map()
	for (const [path, data] of files) {
		const match = root.exec(path)
		if (match) example.set(path.slice(match[0].length), data)
	}
	if (example.size === 0) {
		throw new Error(
			`@dylanebert/shallot@${version} does not ship examples/${name} — the select lists examples from shallot main; bump SHALLOT_RANGE or drop it from the list`,
		)
	}
	return { version, files: example }
}

const BINARY_HINT = /\.(png|jpe?g|webp|gif|ico|mp3|ogg|wav|flac|glb|gltf|ktx2|basis|dds|woff2?|ttf|otf|eot|mp4|webm|mov|bin|wasm|zip)$/i

export const isBinaryPath = (name) => BINARY_HINT.test(name)

// bare modules example sources may import beyond @dylanebert/shallot and
// svelte: shallot's optional peers (typegpu — TGSL shader code) and engine
// example helpers (earcut — physics triangulation)
const EXTRA_DEPENDENCIES = {
	typegpu: '~0.12.8',
	earcut: '^3.0.0',
}

/**
 * `[package, range]` pairs for bare modules the example sources actually
 * import — purely additive (no source rewriting), applied as devDependencies.
 *
 * @param {Map<string, Uint8Array>} files files relative to `examples/<name>/`
 * @returns {Array<[string, string]>}
 */
export const extraDependencies = (files) => {
	const used = new Set()
	for (const [name, data] of files) {
		if (!name.startsWith('src/') || name.endsWith('.test.ts') || name.endsWith('.node.ts')) continue
		for (const match of data.toString().matchAll(/from\s+['"]([^'"@][^'"]*)['"]/g)) {
			const pkg = match[1].split('/')[0]
			if (pkg in EXTRA_DEPENDENCIES) used.add(pkg)
		}
	}
	return [...used].map((pkg) => [pkg, EXTRA_DEPENDENCIES[pkg]])
}

/**
 * Transplant an example's wiring into a demo module.
 *
 * @param {string} name example name
 * @param {Map<string, Uint8Array>} files files relative to `examples/<name>/`
 * @returns {{ module: { path: string, contents: string } }}
 */
export const buildDemo = (name, files) => {
	const html = files.get('index.html')?.toString()
	if (!html) throw new Error(`examples/${name} has no index.html to wire from`)

	const inline = /<script type="module">([\s\S]*?)<\/script>/.exec(html)?.[1]
	const entrySource = /<script type="module" src="([^"]+)"/.exec(html)?.[1]
	// inline scripts sit at the example root; entries sit in src/ — place the
	// generated module at the same level so import specifiers stay verbatim
	const entry = entrySource ? files.get(entrySource.replace(/^\.?\//, ''))?.toString() : undefined
	const source = inline ?? entry
	if (!source) throw new Error(`could not find module wiring in examples/${name}/index.html`)

	const rootRelative = inline ? '' : 'src/'
	const specifier = (href) => {
		const cleaned = href.replace(/^\.?\//, '')
		return rootRelative ? `./${cleaned.replace(/^src\//, '')}` : `./${cleaned}`
	}
	const cssImports = [...html.matchAll(/<link\s+rel="stylesheet"\s+href="([^"]+)"/g)].map((match) =>
		`import ${JSON.stringify(specifier(match[1]))}`,
	)

	// sv-utils round-trips the wiring (TS annotations and comments preserved):
	// imports stay at the top level, the host-page bootstrap lookup is dropped
	// (our `start` parameter binds `bootstrap` instead) and the remaining
	// statements move into the exported starter the demo page awaits
	const demoTransform = transforms.script(({ ast, js }) => {
		const imports = ast.body.filter((node) => node.type === 'ImportDeclaration')
		const rest = ast.body.filter(
			(node) =>
				node.type !== 'ImportDeclaration' &&
				!(
					node.type === 'VariableDeclaration' &&
					node.declarations.some((declaration) => declaration.id?.name === 'bootstrap')
				),
		)
		const css = cssImports.map((code) => js.common.parseFromString(code))
		const exported = js.common.parseFromString(
			'export async function start(bootstrap: HTMLElement): Promise<void> {}',
		)
		ast.body = [...css, ...imports, exported]
		exported.declaration.body.body.push(...rest)
	})

	const contents = [
		`// generated by @sv-addon/shallot from the upstream examples/${name} wiring; edit the game under src/, not here`,
		demoTransform(source).trimEnd(),
		'',
	].join('\n')

	const modulePath = `${rootRelative}demo.ts`
	return { module: { path: modulePath, contents } }
}
