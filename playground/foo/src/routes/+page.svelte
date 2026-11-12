<script lang="ts" module>
	import { page } from '$app/state'
	import { runApp, shallotDark, type Plugin } from '@dylanebert/shallot'

	// Eagerly imports AppPlugin from all matching app.ts files
	const plugins = import.meta.glob<Plugin>('#lib/shallot/games/*/app.ts', {
		base: '../lib/shallot/games',
		eager: true,
		import: 'AppPlugin',
	})

	const games = Object.entries(plugins).map(([key, plugin]) => ({
		name: key.split('/')[1],
		plugin,
	}))
</script>

<form action="/">
	<select name="game">
		{#each games as { name } (name)}
			<option value={name}>{name}</option>
		{/each}
	</select>
	<button>go</button>
</form>

<canvas id="canvas"></canvas>
<div
	data-shallot-bootstrap
	data-state="loading"
	role="status"
	{@attach (bootstrap) => {
		const gameName = page.url.searchParams.get('game')
		const { plugin } = games.find((g) => g.name === gameName) ?? games[0]

		const app = runApp({ plugins: [plugin], loading: shallotDark({ bootstrap }) })
		return () => app.then((a) => a.dispose())
	}}
>
	Loading…
</div>

<style>
	:global {
		body,
		body * {
			user-select: none;
			-webkit-user-select: none;
			-webkit-tap-highlight-color: transparent;
			-webkit-touch-callout: none;
			-webkit-user-drag: none;
			cursor: default;
		}

		* {
			box-sizing: border-box;
			margin: 0;
		}

		html,
		body,
		canvas {
			width: 100%;
			height: 100%;
		}

		body {
			overflow: hidden;
			background: #141210;
		}
	}

	canvas {
		width: 100%;
		height: 100%;
		display: block;
	}

	[data-shallot-bootstrap] {
		position: fixed;
		inset: 0;
		display: grid;
		place-items: center;
		background: #1c1917;
		color: #f0e6d6;
		font:
			400 13px/20px 'IBM Plex Sans',
			system-ui,
			sans-serif;
	}
</style>
