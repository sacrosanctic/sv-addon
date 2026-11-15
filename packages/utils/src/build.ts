// Build-time only: sucrase here must never be reachable from the runtime entry,
// as addon bundles are the final artifact (sv loads them directly, no tree-shaking pass).
import fs from 'node:fs'
import path from 'node:path'

import { transform } from 'sucrase'

import type { TemplateFile, Type } from './template.ts'

const isNodeError = (error: unknown): error is NodeJS.ErrnoException =>
	error instanceof Error && 'code' in error

const stripTypescript = (content: string): string => {
	let { code } = transform(content, {
		transforms: ['typescript'],
		disableESTransforms: true,
	})

	code = code.replace(/import (.+?) from ['"](.+?)\.ts['"]/g, 'import $1 from "$2.js"')
	// worker entry points referenced by URL, which vite resolves statically
	code = code.replace(/new URL\((['"])([^'"]+?)\.ts\1/g, 'new URL($1$2.js$1')
	// import.meta.glob patterns must match the renamed .js files
	code = code.replace(/(\*\*\/\*)\.ts(['"])/g, '$1.js$2')

	return code
}

const stripJsdoc = (content: string): string => {
	return content
		.replace(/ \/\*\*\*\//g, '')
		.replace(
			/\/\*\*([\s\S]+?)(@[\s\S]+?)?\*\/([\s\n]+)/g,
			(match, description: string, _tags: string, whitespace: string) => {
				if (/^\s+(\*\s*)?$/.test(description)) {
					return ''
				}
				return `/**${description.replace(/\* $/, '')}*/${whitespace}`
			},
		)
}

const stripMarkupTypescript = (contents: string): string => {
	// snippet parameters can carry TypeScript annotations in markup,
	// outside of script blocks
	let next = contents.replace(
		/\{#snippet\s+[\w-]+\s*\(([\s\S]*?)\)\}/g,
		(match, params: string) => {
			if (!params.includes(':')) return match
			const { code } = transform(`function _(${params}) {}`, {
				transforms: ['typescript'],
				disableESTransforms: true,
			})
			const stripped = code.slice(code.indexOf('(') + 1, code.lastIndexOf(')'))
			return match.replace(params, stripped)
		},
	)

	// `value as Type` casts inside brace expressions
	next = next.replace(/(\{[^{}]*?)\s+as\s+([A-Za-z_$][\w$]*(?:\.[\w$]+)*)\s*(\})/g, '$1$3')

	return next
}

const stripSvelteTypescript = (contents: string): string => {
	return contents.replace(
		/<script([^>]+)>([\s\S]+?)<\/script>/g,
		(_match, attrs: string, typescript: string) => {
			const imports: string[] = []
			const importPattern = /import (.+?) from/g
			let importMatch: RegExpExecArray | null
			while ((importMatch = importPattern.exec(typescript))) {
				const wordPattern = /[a-z_$][a-z0-9_$]*/gi
				let wordMatch: RegExpExecArray | null
				while ((wordMatch = wordPattern.exec(importMatch[1]))) {
					imports.push(wordMatch[0])
				}
			}

			const suffix = `\n${imports.join(',')}`
			const transformed = transform(typescript + suffix, {
				transforms: ['typescript'],
				disableESTransforms: true,
			}).code.slice(0, -suffix.length)

			const stripped = transformed.trim().replace(/^(.)/gm, '\t$1')

			return `<script${attrs.replace(' lang="ts"', '')}>\n${stripped}\n</script>`
		},
	)
}

const BINARY_PATTERN =
	/\.(woff2?|ttf|otf|eot|png|jpe?g|gif|webp|avif|ico|mp4|webm|mp3|wav|ogg|pdf|zip|wasm)$/i

export const generateTemplate = (templateDir: string, outputDir: string): void => {
	try {
		fs.mkdirSync(outputDir, { recursive: true })
	} catch (error) {
		if (!isNodeError(error) || error.code !== 'EEXIST') throw error
	}

	const types: Record<Type, TemplateFile[]> = {
		typescript: [],
		checkjs: [],
		none: [],
	}

	for (const entry of fs.readdirSync(templateDir, { recursive: true, withFileTypes: true })) {
		if (!entry.isFile() || entry.name === '.gitkeep') continue

		const fullPath = path.join(entry.parentPath, entry.name)
		const name = path.relative(templateDir, fullPath).replace(/\\/g, '/')
		const raw = fs.readFileSync(fullPath)

		if (BINARY_PATTERN.test(name)) {
			const contents = raw.toString('base64')
			const file = { name, contents, encoding: 'base64' as const }
			types.typescript.push(file)
			types.checkjs.push(file)
			types.none.push(file)
			continue
		}

		const contents = raw.toString('utf-8')

		if (name.endsWith('.d.ts')) {
			if (name.endsWith('app.d.ts')) {
				types.checkjs.push({ name, contents })
			}
			types.typescript.push({ name, contents })
			continue
		}

		if (name.endsWith('.ts')) {
			// the migration loader and files key on `.ts` filenames (glob,
			// validation regex, id slicing) — keep them TypeScript in every
			// variant, vite compiles them regardless of the project's language
			if (name.includes('migrations/') || name.endsWith('migrations.ts')) {
				const contents = stripJsdoc(raw.toString('utf-8'))
				const file = { name, contents }
				types.typescript.push(file)
				types.checkjs.push(file)
				types.none.push(file)
				continue
			}

			const js = stripTypescript(contents)
			const jsName = name.replace(/\.ts$/, '.js')

			types.typescript.push({ name, contents: stripJsdoc(contents) })
			types.checkjs.push({ name: jsName, contents: js })
			types.none.push({ name: jsName, contents: stripJsdoc(js) })
			continue
		}

		if (name.endsWith('.svelte')) {
			const jsContents = stripMarkupTypescript(stripSvelteTypescript(contents))

			types.typescript.push({ name, contents: stripJsdoc(contents) })
			types.checkjs.push({ name, contents: jsContents })
			types.none.push({ name, contents: stripJsdoc(jsContents) })
			continue
		}

		types.typescript.push({ name, contents })
		types.checkjs.push({ name, contents })
		types.none.push({ name, contents })
	}

	for (const [language, files] of Object.entries(types) as [Type, TemplateFile[]][]) {
		fs.writeFileSync(path.join(outputDir, `${language}.json`), JSON.stringify(files, null, '\t'))
	}
}
