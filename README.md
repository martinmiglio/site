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
`www.martinmiglio.dev` 301s to the apex.

## Local dev

```bash
bun install
bun run dev
```

Infra is [`alchemy.run.ts`](./alchemy.run.ts); the CI token is provisioned by
[`stacks/github.ts`](./stacks/github.ts). For agent/contributor context see
[`AGENTS.md`](./AGENTS.md).
