# martinmiglio.dev

My personal site. Live at [martinmiglio.dev](https://martinmiglio.dev).

TanStack Start on Cloudflare Workers via Alchemy.

## Deployments

All deploys run in GitHub Actions with a scoped Cloudflare API token.

| Stage        | Trigger          | Domain                                 |
| ------------ | ---------------- | -------------------------------------- |
| `production` | push to `master` | `martinmiglio.dev`                     |
| `pr-<N>`     | open/sync PR     | `pr-<N>.preview-site.martinmiglio.dev` |

Workflows live in `.github/workflows/`. Preview stages are torn down when the PR closes.

Custom hostnames are planned but gated until the DNS handoff: production is
`martinmiglio.dev` (with `www` 301-ing to the apex) and previews are
`pr-<N>.preview-site.martinmiglio.dev`, but until `ALLOW_CUSTOM_DOMAINS=1` is set
every deploy stays on `workers.dev`.

## Local dev

```bash
bun install
bun run dev
```

Infra is [`alchemy.run.ts`](./alchemy.run.ts); the CI token is provisioned by
[`stacks/github.ts`](./stacks/github.ts). For agent/contributor context see
[`AGENTS.md`](./AGENTS.md).
