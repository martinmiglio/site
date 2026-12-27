# AGENTS.md

Context for AI coding agents (and humans). Keep this short — code is the source of truth.

## What this is

Personal site for Martin Miglio. Single app, not a monorepo. Static site on Cloudflare Workers via Alchemy; Blood Web (`blood-web/` + `site/`) renders build-time HTML/SEO/sitemap/robots from `content/site.json`, Tailwind CLI compiles CSS, and the browser runs native HTML/CSS/TypeScript with a small client runtime in `src/blood-site/`.

## Sources of truth (don't restate here — read these)

- Scripts, deps, Node/bun versions → `package.json`
- Lint/format config → `.oxlintrc.json`, `.oxfmtrc.json`
- Git hooks → `lefthook.yml`
- App infra (stages, domains, runtime) → `alchemy.run.ts`
- CI deploy credentials → `stacks/github.ts`
- Deploy/CI behavior → `.github/workflows/`
- Content data → `content/site.json`
- Blood toolchain pin → `.blood-version`
- Blood Web packages and site build package → `blood-web/`, `site/`

## Opinions

- **Use `bun` + `bunx`.** Don't reach for `npm`/`pnpm`/`yarn`/`npx`.
- **`oxlint` + `oxfmt` only.** Don't reach for biome, prettier, or eslint.
- **Blood files are not ox\* files.** `site/` and `blood-web/` are excluded from oxfmt/oxlint; compile them with Blood.
- **No committed build artifacts.** `.build/` and `dist/` are scratch; no wasm outputs are tracked.
- **No commit co-author trailers.** Don't add Claude/Anthropic authorship.
- **Don't bypass hooks (`--no-verify`)** unless explicitly asked.

## Dev & deploys

- Local dev is `bun run dev` (build once, then serve `dist/client` on `http://127.0.0.1:4173`). `bun run dev:cf` runs under Alchemy with the Worker runtime.
- `bun run build` runs `scripts/build.ts` (`prepare` markdown mirrors + resume PDF, Tailwind CLI CSS, Bun client bundle, Blood compile/render). It needs the pinned Blood toolchain (`blood` on `PATH` or `BLOOD`), `BLOOD_CC` clang, and the uv-synced resume env; steps are independently runnable via `bun run scripts/build.ts <step>` / `--skip-<step>`.
- `bun run verify:dist` checks the built `dist/client` contract (SEO/head, assets, sitemap, robots, copied public files, no Vite/wasm artifacts).
- Deploys are CI-driven: `master` → `production`, PRs → `pr-<N>` previews (auto-destroyed on close).
- Custom hostnames are opt-in via `WEBSITE_DOMAIN` and `WEBSITE_REDIRECTS` (production only) — and ignored unless `ALLOW_CUSTOM_DOMAINS=1`. Previews stay on `workers.dev`.
- `bunx alchemy deploy --stage <stage>` is the manual escape hatch; production is CI-owned.

## Editing this doc

**Sharpen existing rules, don't append.** Add a new rule only when it's orthogonal to every existing one _and_ names a trap that code/configs can't express. Describe current state, never history or diffs (no "replaced", "migrated", "don't add back" — that rots the moment the old thing is forgotten). Terse and strong beats thorough and soft. Applies to all agent docs in this repo.
