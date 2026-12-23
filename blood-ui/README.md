# Blood markup renderer

Build-time HTML/SEO/sitemap renderer for the static site. The `blood-ui/markup`
package uses a clean-room compile-time template engine
(`@derive(blood_ui.Template)` + `@blood_ui.html(...)`) to render every page,
head/SEO tag, icon, JSON-LD block and `sitemap.xml`. Its output is written to
`dist/client` by the Vite plugin; the browser receives ordinary static HTML,
CSS and JavaScript. The wasm module is **build-only** and is never served.

## Files

- `blood-ui/markup/package.blood` — Blood package `blood_ui_markup` (`caps: []`,
  `toolchain: "0.0.19"`, no host imports).
- `blood-ui/markup/src/html.blood` — escaping, route and output helpers.
- `blood-ui/markup/src/template.blood`, `template_scan.blood` — compile-time
  template engine and HTML context scanner.
- `blood-ui/markup/src/markup*.blood` — view-model structs, icons, declarative
  templates and renderer exports (`render_document`, `render_sitemap`).
- `blood-ui/markup/src/*_tests.blood` — scanner, template and markup tests.
- `blood-ui/markup.wasm` — committed build-only wasm artifact.
- `blood-ui/source.sha256` — source manifest checked by `blood:check`.
- `blood-ui/build.sh`, `build-ci.sh` — Blood v0.0.19 + LLVM 23 build scripts.
- `blood-ui/check.ts` — verifies artifact presence, wasm validity, ABI and source
  manifest.
- `blood-ui/compile-fail/*.blood`, `check-compile-fail.sh` — compile-fail
  diagnostics coverage for the template deriver.

## Build

```sh
BLOOD_SRC=/path/to/blood-v0.0.19 bun run build:blood-ui
```

The build script loads the `blood-ui/markup` package, emits a release `cdylib`
to `blood-ui/markup.wasm`, and rewrites `blood-ui/source.sha256`. Blood wasm
rebuilds are not guaranteed byte-for-byte reproducible; commit the regenerated
`markup.wasm` and `source.sha256` together with any Blood source change.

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

The markup suite has 37 tests. On a host without x86-64-v3, set
`BLOOD_CPU=generic` for native test compilation.

## Artifact and ABI

`blood-ui/markup.wasm` (Blood v0.0.19, release `cdylib`):

| Artifact               |                    Raw |              Gzip -9 |
| ---------------------- | ---------------------: | -------------------: |
| `blood-ui/markup.wasm` | 221,348 B (~216.2 KiB) | 67,557 B (~66.0 KiB) |

SHA-256:
`79897ea994cff058e3ea2c3a5f8592f14aff817254c7948b7f38daf840163d3c`.

The module has no imports and exports `memory`, `__wasm_call_ctors`,
`blood_alloc`, `blood_free`, `__blood_last_trap_ptr`, `render_document` and
`render_sitemap` (see `src/blood-site/render.ts` for the exact signatures).
`render_document(path, css_href, script_src, site_url, data_json, out) -> u32`
returns bytes written, or `0` on unknown path, bad JSON/UTF-8 or overflow.
`render_sitemap(site_url, out) -> u32` renders `/`, `/about` and `/cv`.
