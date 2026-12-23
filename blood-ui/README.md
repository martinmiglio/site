# Blood UI runtime and markup renderer

Blood WASM module for the static site. It owns the build-time document markup —
HTML shell, head/SEO tags, inline SVG icons and sitemap XML
(`blood-ui/src/markup*.blood` and `blood-ui/src/html.blood`) — and the runtime
contact-menu/client-route state machine (`blood-ui/src/ui.blood`). A thin TS
adapter (`src/blood-site/render.ts`) marshals UTF-8 slices and the site-data
JSON across the wasm ABI, while a small dependency-free JS bridge
(`src/blood-site/runtime.ts`, bundled from `src/blood-site/client.ts`) performs
the DOM, history, fetch, timer and focus mechanics. There is no React or
TanStack runtime.

## Files

- `blood-ui/package.blood` — Blood package `blood_ui` (`caps: []`, std only).
- `blood-ui/src/html.blood` — HTML/attribute escaping, site URL normalization,
  exact page-path parsing and output-slice writing.
- `blood-ui/src/template.blood` — compile-time HTML template engine:
  `blood_ui.Template`/`blood_ui.html` traits, `Html`/`SafeHtml` writer,
  escaping/URL helpers and the `derive_template` deriver.
- `blood-ui/src/template_scan.blood` — pure template tokenizer/scanner and HTML
  context annotator used at compile time and by native tests.
- `blood-ui/src/template_tests.blood` — scanner and template render tests.
- `blood-ui/src/markup_data.blood` — `@derive(std.Json)` view-model structs for
  the site-data JSON.
- `blood-ui/src/markup_icons.blood` — `@derive(blood_ui.Template)` Lucide and
  brand SVG icon templates plus helpers returning `SafeHtml`.
- `blood-ui/src/markup_templates.blood` — declarative `@derive(blood_ui.Template)`
  markup structs for the document shell, head/SEO tags, background, shared
  partials (social links, contact menu, nav links, sticky buttons, date ranges,
  badges, highlights), CV cards, home/about/CV/404 pages and sitemap XML.
- `blood-ui/src/markup.blood` — site-data view preparation (bools, `SafeHtml`
  fragments and nested template structs), sitemap XML location escaping and the
  `render_document`/`render_sitemap` exports.
- `blood-ui/src/markup_tests.blood` — escaping, route, normalization, icon and
  unsafe-URL tests plus full document and sitemap render tests.
- `blood-ui/src/ui.blood` — state machine, exports and `env.dom_*` imports.
- `blood-ui/src/ui_tests.blood` — pure `route_of` tests.
- `blood-ui/build.sh` — loads the package into a temp store and builds
  `public/blood-ui/ui.wasm` (release `cdylib`, `wasm32-unknown-unknown`).
- `blood-ui/build-ci.sh` — native x86-64-v3 wrapper; accepts `BLOOD_SRC` like
  `blood/build-ci.sh`, defaults `BLOOD_CC=/usr/bin/clang-23` and
  `BLOOD_WASM_LD=$here/wasm-ld.sh`.
- `blood-ui/wasm-ld.sh` — calls `wasm-ld-23 "$@" --allow-undefined` so the
  unresolved `env.dom_*` symbols become WebAssembly imports. Override with
  `WASM_LD` if LLVM 23 is installed elsewhere.
- `public/blood-ui/ui.wasm` — committed build artifact.

## Compile-time HTML templates

`blood_ui.Template` is our minimal compile-time template system: a struct's
`@blood_ui.html(...)` attribute holds template text, `derive_template` scans it
at compile time, validates every hole against the struct's fields and emits
`impl blood_ui.Template for Struct { fn render(v, mut out) { ... } }`.

```blood
@derive(blood_ui.Template)
@blood_ui.html("""
<ul>{#each items as item}<li title="{item.name}">{item.name}</li>{/each}</ul>
""")
priv struct ItemList {
    items: Vec<Item>
}

let html: blood_ui.SafeHtml = blood_ui.render(ItemList { items })
```

Template syntax:

- `{path}` — a root field, `#each` binder, or dotted field chain (`a.b.c`).
- `{#each path as name}...{/each}` — loops over `Vec<T>`, arrays and slices
  (`View` is unwrapped); loops nest.
- `{#if path}...{:else}...{/if}` and `{#if !path}` — `path` must be `bool`;
  blocks are allowed in element text, inside quoted attribute values and in a
  tag's attribute area (e.g. `class="x {#if active}a{:else}b{/if}"`).
- `{{` and `}}` — literal braces. Any other unmatched `{`/`}` is refused.
- Multi-line `"""..."""` (newlines/indentation preserved) and raw `r#"..."#`
  strings both work. Block strings still interpolate `$`, so use raw strings
  when template text contains `$`.

Allowed hole types: `str` (HTML-escaped in text, attribute-escaped in quoted
attributes), `u64`/`i64` (decimal), `SafeHtml` (element text only, written
raw), and nested structs deriving `blood_ui.Template` (element text only,
rendered through their `Template` impl). `bool` holes are refused (use
`{#if}`), collections are refused (use `{#each}`), and `Option`, floats, `u32`
and non-template structs are refused at compile time.

Context rules:

- Holes in element text use `text` (`& < >` escaped).
- Holes in quoted attribute values use `attr_text` (`& < > " '` escaped).
- Whole-value URL attributes (`href`, `xlink:href`, `src`, `action`,
  `formaction`, `poster`, `cite`, `data`) use `attr_url`: `http`, `https`,
  `mailto` and relative/hash/query URLs are allowed; any other scheme is
  replaced with `about:invalid#blocked`, then attribute-escaped.
- A URL attribute mixing static text and holes (`href="/u/{slug}"`) uses
  `attr_url_part`: the hole is RFC 3986 unreserved-percent-encoded, then
  attribute-escaped.
- Holes are refused in tag/attribute names, unquoted attribute values, `on*`
  attributes, `style`, `srcdoc`, `srcset`/`imagesrcset`, HTML comments, and
  inside `<script>`/`<style>`. Blocks must start and end in the same HTML
  context; a block or branch that changes context is refused.
- `<!--` inside `<script>` is refused (inline script-data escaped states are not
  modeled; use external `src` scripts).
- Static markup is trusted (no full tag-balance validation). Literal braces in
  static text or inside `<script>`/`<style>`/comments must be written `{{`/`}}`.

Runtime API (namespace `blood_ui`):

- `render<T: blood_ui.Template>(v: T) -> blood_ui.SafeHtml`
- `SafeHtml.as_str(v) -> view str`, `SafeHtml.into_str(move v) -> str`,
  `SafeHtml.raw_trusted(move s: str) -> SafeHtml`
- Writer functions taking `mut out: Html`: `raw_markup`, `text`, `attr_text`,
  `attr_url`, `attr_url_part`, `u64`, `i64`, `safe` (used by derived code;
  `Html.new()` is available for manual writers).
- `@derive(blood_ui.html)` is refused directly: `blood_ui.html` is only the
  attribute marker for `@blood_ui.html(...)` on `@derive(blood_ui.Template)`.

Limits: no generics in template structs, no `{#with}`, no `Option`/float holes,
no dynamic attribute names/values beyond holes and blocks, and no partials
beyond nested `Template` fields. The URL scheme check applies when a URL
attribute's value is exactly one hole; mixed URL values are treated as encoded
URL parts. Missing/malformed `@blood_ui.html` text and every bad hole/block
refuse at compile time with a `derive_attr` diagnostic.

Site markup uses this engine for every document, page, partial and sitemap
(`markup_templates.blood`, `markup_icons.blood`). `markup.blood` only prepares
view fields — precomputed bool flags (`is_home`, `is_detail`, `is_not_found`,
`show_canonical`, `has_css`, `has_script`, `has_highlights`), pre-rendered
`SafeHtml` fragments (including the homepage VideoObject JSON-LD) and nested
template structs — so the rendered HTML remains byte-identical to the
hand-built markup. Dynamic `href`/`src` values pass
through `attr_url`: `http`, `https`, `mailto` and relative URLs render
unchanged, while other schemes in site data become `about:invalid#blocked`.
Sitemap `<loc>` text is XML-escaped before being passed as `SafeHtml`.

## Toolchain

Pinned to **Blood v0.0.19** with its sealed std-store and **LLVM 23**
(`clang-23`, `wasm-ld-23`), same as `blood/README.md`. The compiler binary needs
an x86-64-v3 CPU; older hosts run it under QEMU (see below). Do not set
`BLOOD_STD_STORE=0`: the package uses `std` from the compiler's std-store.

## Build

Native x86-64-v3 host / CI:

```sh
BLOOD_SRC=/tmp/blood-src-v0.0.19 bash blood-ui/build-ci.sh
```

Underlying commands (`blood-ui/build.sh`):

```sh
cd blood-ui
blood --db "$TMP_DB" load .
blood --db "$TMP_DB" build blood_ui --emit cdylib --target wasm32-unknown-unknown \
  -o ../public/blood-ui/ui.wasm
```

QEMU workaround used on this machine (matches `blood/README.md`):

```sh
docker run --rm \
  -v /home/martin/.blood:/blood:ro \
  -v /tmp/opencode/blood-src:/blood-src \
  -v /home/martin/Projects/worktrees/martin-site/blood-minimal-site:/work \
  blood-runner-llvm23 bash -lc '
set -e
ulimit -c 0
printf "%s\n" "#!/bin/sh" "exec qemu-x86_64-static -cpu Haswell,-hle,-rtm /blood/toolchains/v0.0.19/blood \"\$@\"" > /usr/local/bin/blood
chmod +x /usr/local/bin/blood
cd /work
BLOOD=/usr/local/bin/blood BLOOD_SRC=/blood-src bash blood-ui/build-ci.sh
'
docker run --rm \
  -v /home/martin/Projects/worktrees/martin-site/blood-minimal-site:/work \
  blood-runner-llvm23 chown -R 1000:1000 /work/public/blood-ui
```

## Check, lint and test

```sh
cd blood-ui
blood --db "$TMP_DB" load .
blood --db "$TMP_DB" check .
blood --db "$TMP_DB" lint .
blood --db "$TMP_DB" test .
```

On a host without x86-64-v3 (AVX2), set `BLOOD_CPU=generic` for native test
compilation so the test binary runs on the host CPU.

## Artifact size

`public/blood-ui/ui.wasm` (Blood v0.0.19, release `cdylib`):

| Artifact                                                         |                    Raw |              Gzip -9 |
| ---------------------------------------------------------------- | ---------------------: | -------------------: |
| `public/blood-ui/ui.wasm`                                        | 238,402 B (~232.8 KiB) | 71,878 B (~70.2 KiB) |
| Built JS entry (`dist/client/assets/client-*.js`, not committed) |                ~7.5 KB |              ~2.9 KB |

SHA-256 of the committed `public/blood-ui/ui.wasm`:
`210df94aff8b2506ba138b77235c9a398092c692548b7b75aa74290926cddf4c`.

Rebuilds are not guaranteed byte-for-byte reproducible; commit the regenerated
`ui.wasm` with any source change.

## Wasm ABI

Imports (module `env`, supplied by `src/blood-site/runtime.ts`):

| Import                                             | Blood signature   | JS behavior                                                                                                                                                                                        |
| -------------------------------------------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dom_init(route)`                                  | `(u32)`           | Sync shell to route (`0` home, `1` about, `2` cv), reset contact closed, focus `#reading-main` on detail                                                                                           |
| `dom_contact(open)`                                | `(u32)`           | Open/close `#contact-menu` (`data-state`, `aria-expanded`, `hidden`, `--radix-collapsible-content-height`, `animate-slide-in-1..5`)                                                                |
| `dom_contact_hide()`                               | `()`              | Set `hidden` on `#contact-content` after the close timer                                                                                                                                           |
| `dom_route_leaving(leaving)`                       | `(u32)`           | Set/remove `data-leaving="true"` on `#route-content`                                                                                                                                               |
| `dom_apply_route(path, focus)`                     | `([u8], u32)`     | Fetch/parse `path`, replace `#route-content`, sync head/meta/canonical, nav active state, `#home-left`, `#capsules-bg`, scroll `#reading-main` top; focus `0` none, `1` reading-main, `2` wordmark |
| `dom_push_state(path)` / `dom_replace_state(path)` | `([u8])`          | `history.pushState` / `replaceState`                                                                                                                                                               |
| `dom_schedule(kind, ms, token)`                    | `(u32, u32, u32)` | JS timeout that calls back `timer(handle, kind, token)`; Blood ignores stale tokens                                                                                                                |
| `dom_reduced_motion()`                             | `() -> u32`       | `prefers-reduced-motion: reduce` check                                                                                                                                                             |
| `dom_reload()`                                     | `()`              | Full-page reload fallback                                                                                                                                                                          |

Slices cross as `(ptr: i32, len: i32)` UTF-8 bytes in wasm memory; the bridge
allocates via `blood_alloc`/`blood_free` and decodes immediately. Exported
`mut [u8]` output slices cross as `(ptr, capacity)`.

Exports:

| Export            | Signature                                                                                               | Meaning                                                                                                                                                                                                                                                                         |
| ----------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `render_document` | `(path: [u8], css_href: [u8], script_src: [u8], site_url: [u8], data_json: [u8], mut out: [u8]) -> u32` | Render the full UTF-8 HTML document for `/`, `/about`, `/cv` or `/404` into `out`; returns bytes written, or `0` on unknown path, JSON decode failure or output overflow. Empty `css_href`/`script_src` omit the stylesheet/client script; `/blood/host.js` is always included. |
| `render_sitemap`  | `(site_url: [u8], mut out: [u8]) -> u32`                                                                | Render sitemap XML for `/`, `/about` and `/cv` into `out`; returns bytes written, or `0` on output overflow.                                                                                                                                                                    |
| `mount`           | `(path: [u8], shell: u32) -> u64`                                                                       | Create hot-boxed state; returns opaque handle (`0` on failure). `shell=0` on 404/no reading pane.                                                                                                                                                                               |
| `click`           | `(handle: u64, kind: u32, flags: u32, path: [u8]) -> u32`                                               | `kind`: `1` wordmark, `2` internal nav, `3` left-pane; `flags & 1` = replace navigation. Returns `1` when the click was handled (JS calls `preventDefault`).                                                                                                                    |
| `contact_toggle`  | `(handle: u64) -> u32`                                                                                  | Toggle contact; schedules 350 ms hide timer on close (300 ms CSS animation + margin).                                                                                                                                                                                           |
| `key`             | `(handle: u64, code: u32) -> u32`                                                                       | `code=1` Escape: closes contact if open (without navigating home), else closes detail route.                                                                                                                                                                                    |
| `timer`           | `(handle: u64, kind: u32, token: u32) -> u32`                                                           | `kind=1` route close (140 ms), `kind=2` contact hide (350 ms); stale tokens are ignored.                                                                                                                                                                                        |
| `popstate`        | `(handle: u64, path: [u8]) -> u32`                                                                      | Update route and apply DOM after browser back/forward.                                                                                                                                                                                                                          |
| `unmount`         | `(handle: u64) -> u32`                                                                                  | Drop boxed state.                                                                                                                                                                                                                                                               |

In JavaScript the build-time exports take flat numeric arguments:
`render_document(pathPtr, pathLen, cssPtr, cssLen, scriptPtr, scriptLen, sitePtr, siteLen, dataPtr, dataLen, outPtr, outLen) -> u32`
and `render_sitemap(sitePtr, siteLen, outPtr, outLen) -> u32` (all `u32` as
signed JS Numbers; `>>> 0`). The TS adapter (`src/blood-site/render.ts`)
allocates slices via `blood_alloc`, passes `out` as `(ptr, capacity)` and
retries with a larger buffer when the export returns `0`.

## Markup data JSON

`src/blood-site/site-data.ts` builds one JSON object decoded by
`blood-ui/src/markup_data.blood`:

- `name`, `location`, `location_link`, `summary`
- `education[]`: `school`, `degree`, `start_label`, `end_label`
- `work_groups[]`: `company`, `link`, `badges[]`, `roles[]`
  (`title`, `start_label`, `end_label`, `highlights[]`)
- `skills[]`: `label`, `details`
- `projects[]`: `title`, `href`, `tech_stack[]`, `description`
- `social[]`: `name`, `link`, `icon` (`mail|linkedin|instagram|bluesky`)

Dates arrive pre-formatted as labels; Blood escapes every dynamic text and
attribute value while building the markup. Tailwind class literals stay in the
`.blood` sources so the CSS scanner picks them up.

Runtime exports also include `memory`, `__wasm_call_ctors`, `blood_alloc`,
`blood_free` and `__blood_last_trap_ptr`.

## DOM contract

The runtime reads/writes the static markup emitted by Blood's `render_document`
export (`blood-ui/src/markup.blood`), which the build-time adapter
`src/blood-site/render.ts` writes into each page:

- `#capsules-bg[data-nav-state="home|detail"]` (`md:z-20` toggled on detail);
  `#blood-surface > canvas#blood-back` and `/blood/host.js` stay untouched.
- `#home-left` swaps between home
  `flex w-1/2 cursor-default flex-col justify-center px-8 py-16 print:hidden`
  and detail
  `hidden w-1/2 cursor-default flex-col justify-center px-8 py-16 print:hidden h-full md:flex md:h-dvh md:justify-start`.
- `a#wordmark[href="/"]` and `a[data-nav-link]` (`data-nav-link="/about|/cv"`);
  active link gets `text-theme-500` + `aria-current="page"`, inactive gets
  `text-theme-700`. Mobile back links add `data-nav-replace="true"`.
- `#contact-menu[data-state="open|closed"]` is the direct parent of
  `#contact-content.collapsible-content.overflow-hidden`; `#contact-toggle`
  carries `aria-expanded`.
- `#reading-main` (scroll container) wraps
  `#route-content.route-content.min-h-full[data-route="/|/about|/cv"]`. Route
  changes replace the `#route-content` node to restart `routeContentIn`.
- 404 pages have no shell; `mount(..., 0)` makes the runtime a clean no-op and
  links stay normal anchors.

The bridge uses delegated listeners, no inline handlers and no `eval`, so it is
CSP-friendly; a future CSP needs `'wasm-unsafe-eval'` and `'self'` for the wasm
and script fetches.
