# martinmiglio.dev

My personal site. Live at [martinmiglio.dev](https://martinmiglio.dev).

Static site on Cloudflare Workers via Alchemy. Page HTML, head/SEO tags,
icons and `sitemap.xml` are rendered at build time by a Blood wasm template
renderer (`blood-ui/`) from the language-agnostic content in
[`content/site.json`](./content/site.json); the browser runs native HTML, CSS
and a small TypeScript client for navigation, contact menu and the CSS capsule
background. The `/og-video.mp4` Range planner is also a Blood wasm module
behind a thin Cloudflare Worker shim. See
[`blood-ui/README.md`](./blood-ui/README.md) and
[`blood-worker/README.md`](./blood-worker/README.md).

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

Infra is [`alchemy.run.ts`](./alchemy.run.ts); the CI token is provisioned by
[`stacks/github.ts`](./stacks/github.ts). For agent/contributor context see
[`AGENTS.md`](./AGENTS.md).
