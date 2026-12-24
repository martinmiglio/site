# AGENTS.md

Context for AI coding agents (and humans). Keep this short — code is the source of truth.

## What this is

Personal site for Martin Miglio. Single app, not a monorepo. Minimal Blood-driven static site (Blood WASM-rendered static HTML, Vite + Tailwind CSS, Blood WASM DOM runtime and canvas background) on Cloudflare Workers via Alchemy.

## Sources of truth (don't restate here — read these)

- Scripts, deps, Node/bun versions → `package.json`
- Lint/format config → `.oxlintrc.json`, `.oxfmtrc.json`
- Git hooks → `lefthook.yml`
- App infra (stages, domains, runtime) → `alchemy.run.ts`
- CI deploy credentials → `stacks/github.ts`
- Deploy/CI behavior → `.github/workflows/`
- Blood toolchain pin → `.blood-version`
- Blood background/UI runtime/markup/worker toolchain, artifacts, checksum manifests, and ABI → `blood/README.md`, `blood-ui/README.md`, `blood-worker/README.md`

## Opinions

- **Use `bun` + `bunx`.** Don't reach for `npm`/`pnpm`/`yarn`/`npx`.
- **`oxlint` + `oxfmt` only.** Don't reach for biome, prettier, or eslint.
- **No commit co-author trailers.** Don't add Claude/Anthropic authorship.
- **Don't bypass hooks (`--no-verify`)** unless explicitly asked.

## Dev & deploys

- Local dev is `bun run dev` (portless + vite). `bun run dev:cf` runs under Alchemy with the Worker runtime.
- Deploys are CI-driven: `master` → `production`, PRs → `pr-<N>` previews (auto-destroyed on close).
- Custom hostnames are opt-in via `WEBSITE_DOMAIN` and `WEBSITE_REDIRECTS` (production only) — and ignored unless `ALLOW_CUSTOM_DOMAINS=1`. Previews stay on `workers.dev`.
- `bunx alchemy deploy --stage <stage>` is the manual escape hatch; production is CI-owned.
- Blood wasm artifacts are committed and wasm is not byte-reproducible: rebuild the affected package (which updates its `*.sha256` source manifest and `blood/artifacts.sha256`) and commit sources, artifacts, and manifests together. `.stage/` is scratch only.

## Editing this doc

**Sharpen existing rules, don't append.** Add a new rule only when it's orthogonal to every existing one _and_ names a trap that code/configs can't express. Describe current state, never history or diffs (no "replaced", "migrated", "don't add back" — that rots the moment the old thing is forgotten). Terse and strong beats thorough and soft. Applies to all agent docs in this repo.
