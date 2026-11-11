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

Shallot's sources are TypeScript 7. Where `svelte-check` is installed, the add-on adds the `@typescript/native` (npm alias to `typescript@7`) dev dependency and appends `--tsgo` to `svelte-check` scripts — svelte-check's own dual-version setup, without which `pnpm check` fails on shallot internals.

## Options

- `example` (default `yes`): scaffold the Welcome cube game (`src/routes/welcome.ts`) as a starting point.
