# martinmiglio.dev

My personal site. Live at [martinmiglio.dev](https://martinmiglio.dev).

Static site on Cloudflare Workers via Alchemy. Page HTML, head/SEO tags,
icons, `sitemap.xml` and `robots.txt` are rendered at build time by the Blood
Web site package (`site/`, built on vendored `blood-web/` packages) from
[`content/site.json`](./content/site.json); Tailwind CSS is compiled with the
Tailwind CLI and a small TypeScript client in `src/blood-site/` handles
navigation, the contact menu and the CSS capsule background. There is no
Vite/React/TanStack runtime and no committed wasm artifacts.

The Blood toolchain is pinned in [`.blood-version`](./.blood-version) and
installed by `.github/actions/setup-blood`; local builds need `blood` on
`PATH` (or `BLOOD` pointing at it), `clang` (`BLOOD_CC`), and the synced resume
environment (`uv sync --project resume --frozen`).

## Deployments

All deploys run in GitHub Actions with a scoped Cloudflare API token.

| Stage        | Trigger          | Domain                           |
| ------------ | ---------------- | -------------------------------- |
| `production` | push to `master` | `martinmiglio.dev`               |
| `pr-<N>`     | open/sync PR     | `martin-site-pr-<N>.workers.dev` |

Workflows live in `.github/workflows/`. Preview stages deploy to `workers.dev` (instant TLS, no per-PR custom-domain certs) and are torn down when the PR closes. Production uses `martinmiglio.dev` (with `www` 301-ing to the apex) when `ALLOW_CUSTOM_DOMAINS=1` is set.

## Local dev

```bash
bun install
bun run dev
```

`bun run build` runs the build steps in order (`scripts/build.ts prepare`,
`css`, `client`, `blood`), writes the static site to `dist/client`, and
`bun run serve` serves it locally on `http://127.0.0.1:4173` (`PORT`
overrides). `bun run verify:dist` checks the built output; individual build
steps can be run with `bun run scripts/build.ts <step>` or skipped with
`--skip-<step>`.

Infra is [`alchemy.run.ts`](./alchemy.run.ts); the CI token is provisioned by
[`stacks/github.ts`](./stacks/github.ts). For agent/contributor context see
[`AGENTS.md`](./AGENTS.md).
