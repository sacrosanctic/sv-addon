# [sv](https://svelte.dev/docs/cli/overview) community add-on: [@sv-addon/editable](https://github.com/sacrosanctic/sv-addon/tree/main/packages/editable)

> [!IMPORTANT]
> Svelte maintainers have not reviewed community add-ons for malicious code! Use at your discretion.

## Usage

To install the add-on, run:

```shell
npx sv add @sv-addon/editable
```

## What you get

Integrates [Editable](https://github.com/michael/editable): replaces the scaffolded project with the Editable site — content schema, components, page editor, SQLite backend and data scripts — and adds its dependencies. Create a fresh project with `sv create` first; the template takes over `src/`.

Requires Node.js 24 or later (26 recommended). Set `ADMIN_PASSWORD` and `LANGUAGES` in the generated `.env`, then `pnpm dev` and press `Ctrl+E` to edit the site on the page. The [Editable manual](https://github.com/michael/editable#readme) explains everything else.

## Options

### `deploy`

Choose how the site will be deployed — writes the matching deployment files
and scripts (default `none`):

```shell
npx sv add @sv-addon/editable=deploy:fly
```

- `fly` — `fly.toml`, `Dockerfile`, `.dockerignore` for [Fly.io](https://fly.io)
- `vps` — `Dockerfile`, `docker-compose.yml`, `scripts/vps-deploy.sh` and
  `scripts/install-litestream.sh`, plus the `vps:*` and `litestream:install`
  scripts in `package.json`
- `vercel` — `vercel.json`; the site builds statically there via `VERCEL=1`
- `docker` — `Dockerfile`, `docker-compose.yml`, `.dockerignore` for any
  Docker-capable host
