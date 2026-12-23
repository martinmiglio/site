# martinmiglio.dev

My personal site. Live at [martinmiglio.dev](https://martinmiglio.dev).

Minimal Blood-driven static site: build-time HTML rendered by Blood WASM
(`blood-ui/src/markup_templates.blood` + `blood-ui/src/markup.blood`) with CSS
via Vite + Tailwind, a Blood WASM DOM runtime for navigation/contact state, a
Blood WASM canvas capsule background, and a Blood WASM `/og-video.mp4` Range
planner behind a thin Cloudflare Worker shim. Deployed on Cloudflare Workers
via Alchemy. See [`blood/README.md`](./blood/README.md),
[`blood-ui/README.md`](./blood-ui/README.md) and
[`blood-worker/README.md`](./blood-worker/README.md) for the pinned Blood
toolchain and committed wasm artifacts.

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
