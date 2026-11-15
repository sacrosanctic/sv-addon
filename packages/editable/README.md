# [sv](https://svelte.dev/docs/cli/overview) community add-on starter: `packages/addon-template`

> [!IMPORTANT]
> Svelte maintainers have not reviewed community add-ons for malicious code! Use at your discretion.

## What this is

A minimal but complete starting point for a new community add-on. Clone this
directory to `packages/<your-add-on>` and replace every `TODO`:

- `package.json` — name, description, release tag prefix, repository directory
- `src/index.js` — the add-on itself (`sv` API usage shown as commented examples)
- `src/template/source.json` — where the add-on's template is synced from; the
  `sync-template` script refuses to run while `repo` is the placeholder
- `README.md` — this file, for the published add-on

## Workflow

```sh
## sync src/template/upstream from the repo in source.json
pnpm sync-template

## create a fresh demo project to develop against
pnpm demo-create

## build the add-on and apply it to the demo project
pnpm demo-add

## run the tests
pnpm test
```

See `CONTRIBUTING.md` for the details.
