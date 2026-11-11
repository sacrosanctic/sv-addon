# [sv](https://svelte.dev/docs/cli/overview) community add-on: [@sv-addon/shallot](https://github.com/sacrosanctic/sv-addon/tree/main/packages/shallot)

> [!IMPORTANT]
> Svelte maintainers have not reviewed community add-ons for malicious code! Use at your discretion.

## Usage

To install the add-on, run:

```shell
npx sv add @sv-addon/shallot
```

## What you get

Integrates [Shallot](https://github.com/dylanebert/shallot), a WebGPU game engine for TypeScript: adds `@dylanebert/shallot`, wires its Vite plugin ahead of `sveltekit()`, and turns the root page into shallot's own SvelteKit game page — a canvas plus a bootstrap element driving the `shallotDark` loading screen via an attachment (`{@attach}`).

The engine takes over the page: the scaffolded `+page.svelte` is replaced and the scaffold favicon is overwritten with shallot's icon. On projects with an existing game page, the add-on leaves it untouched — resolve via git.

Shallot's sources are TypeScript 7. Where `svelte-check` is installed, the add-on adds the `@typescript/native` (npm alias to `typescript@7`) dev dependency, appends `--tsgo` to `svelte-check` scripts, and configures svelte-check's `contentMappers` (TypeScript 7 checks `.svelte` files through it). It also adds the `webgpu` types shallot imports for its node runtime path.

## Options

- `example` (default `none`): which shallot example to add as a demo — `none` keeps the plain scaffold (a game-select form over the `src/lib/shallot/games/*/app.ts` glob, ready for your own games).

Selecting an example copies it from the published `@dylanebert/shallot` package (so the demo always matches the installed engine version) into `src/routes/demo/shallot/examples/<name>/`, colocated with the `/demo/shallot` route that runs it (linked from the floating `DemoLinks` post-it the add-on adds to the root layout). The example's own wiring is transplanted into a generated `demo.ts`; edit the game under `examples/<name>/src/`, not the generated module.

Examples are TypeScript-first: on JavaScript projects they still build (Vite transpiles), but expect TS-style sources.

Not offered (revisit when shallot's example wiring changes):

- `embedded-scene` — embeds the scene into a custom DOM host instead of the standard canvas shell
- `multiplayer` / `rooms` — expect the multiplayer Bun server, not a plain SvelteKit demo route
- `gltf` — loads its model corpus relative to the page URL (`document.baseURI`), which breaks on a nested demo route
- `physics` — upstream type errors in its `Hud.svelte` (stale scene comparisons) break `svelte-check`
