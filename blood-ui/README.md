# Blood markup renderer

Build-time HTML/SEO/sitemap renderer for the static site. The `blood-ui/markup`
package uses a clean-room compile-time template engine
(`@derive(blood_ui.Template)` + `@blood_ui.html(...)`) to render every page,
head/SEO tag, icon, JSON-LD block and `sitemap.xml` directly from the raw
content JSON in `content/site.json` (including resume grouping and month/year
label formatting). Its output is written to `dist/client` by the Vite plugin;
the browser receives ordinary static HTML, CSS and JavaScript. The wasm module
is **build-only** and is never served.

## Files

- `blood-ui/markup/package.blood` — Blood package `blood_ui_markup` (`caps: []`,
  `toolchain: "0.0.19"`, no host imports).
- `blood-ui/markup/src/html.blood` — escaping, route and output helpers.
- `blood-ui/markup/src/template.blood`, `template_scan.blood` — compile-time
  template engine and HTML context scanner.
- `blood-ui/markup/src/markup*.blood` — view-model structs, icons, declarative
  templates and renderer exports (`render_document`, `render_sitemap`).
- `blood-ui/markup/src/*_tests.blood` — scanner, template and markup tests.
- `blood-ui/markup.wasm` — generated build-only wasm artifact (gitignored, never
  served).
- `blood-ui/build.sh`, `build-ci.sh` — Blood v0.0.19 + LLVM 23 build scripts.
- `blood-ui/check.ts` — verifies artifact presence, wasm validity and ABI.
- `blood-ui/compile-fail/*.blood`, `check-compile-fail.sh` — compile-fail
  diagnostics coverage for the template deriver.

## Build

```sh
BLOOD_SRC=/path/to/blood-v0.0.19 bun run build:blood-ui
```

The build script loads the `blood-ui/markup` package and emits a release
`cdylib` to `blood-ui/markup.wasm` (gitignored). CI/deploy ARM runners install
the pinned Blood toolchain + LLVM 23 through `.github/actions/setup-blood`,
cache the toolchain and generated wasm by source hash, and build before
`blood:check`/Vite. For local builds, run `bun run build:blood-ui` once (or
after Blood source changes) before `bun run build`/`bun run test`.

## Tests

```sh
# from blood-ui/markup/
blood --db "$TMP_DB" load .
blood --db "$TMP_DB" check .
blood --db "$TMP_DB" lint .
blood --db "$TMP_DB" test .

# compile-fail template diagnostics
BLOOD=/path/to/blood bash blood-ui/check-compile-fail.sh
```

The markup suite has 33 tests. On a host without x86-64-v3, set
`BLOOD_CPU=generic` for native test compilation.

## Artifact and ABI

`blood-ui/markup.wasm` is generated (not committed; Blood v0.0.19 release
`cdylib`, roughly ~230 KB raw / ~70 KB gzip). Its exact size varies with the
pinned toolchain/source.

The module has no imports and exports `memory`, `__wasm_call_ctors`,
`blood_alloc`, `blood_free`, `__blood_last_trap_ptr`, `render_document` and
`render_sitemap` (see `src/blood-site/render.ts` for the exact signatures).
`render_document(path, css_href, script_src, site_url, data_json, out) -> u32`
returns bytes written, or `0` on unknown path, bad JSON/UTF-8 or overflow.
`render_sitemap(site_url, out) -> u32` renders `/`, `/about` and `/cv`.
