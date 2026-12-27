# Vendored Blood Web

Source: <https://github.com/anomalyco/blood-web>
Commit: `47e0104` (dev branch, Dec 2026)
Blood compatibility pin: `0.0.23` (upstream README at this commit is built with Blood 0.0.23)
License: MIT (see `LICENSE`)

Copied from the upstream checkout:

- `pkg/web` → `blood-web/pkg/web`
- `pkg/web_build` → `blood-web/pkg/web_build`
- `LICENSE` → `blood-web/LICENSE`

The upstream `js/` runtime and examples are intentionally not vendored: the
site renders Tier 0 static pages and ships its own TypeScript client module.

## Local patches

- `pkg/web/doc.blood`: added `Head.raw_head: Vec<str>`, the
  `Head.add_raw_head(html)` helper, and verbatim emission of each entry in
  `render_head` after JSON-LD and before the theme-init script. This lets the
  site emit the Umami analytics `<script>` tags without loosening the rest of
  the head builder.
