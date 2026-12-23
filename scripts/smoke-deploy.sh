#!/usr/bin/env bash
# Smoke-test a deployed site (preview or production).
#
# Usage: bash scripts/smoke-deploy.sh <base-url> preview|production
#
# The whole check set is retried because a fresh Cloudflare deploy can take a
# moment to replace cached responses for every path.
set -euo pipefail

base="${1%/}"
mode="${2:-preview}"

case "$mode" in
  preview | production) ;;
  *)
    echo "usage: $0 <base-url> preview|production" >&2
    exit 2
    ;;
esac

fail() {
  echo "::error::$*" >&2
  exit 1
}

run_checks() {
  set -euo pipefail
  local tmp headers body
  tmp="$(mktemp -d)"
  trap 'rm -rf "${tmp:-}"' EXIT
  headers="$tmp/headers"
  body="$tmp/body"

  request() {
    local name="$1" expected="$2"; shift 2
    local attempt code
    for attempt in $(seq 1 15); do
      code=$(curl -sS --max-time 20 -o "$body" -D "$headers" -w '%{http_code}' "$@" || true)
      if [[ "$code" == "$expected" ]]; then
        echo "ok: $name ($code)"
        return 0
      fi
      sleep 2
    done
    cat "$headers" >&2 || true
    fail "$name: expected HTTP $expected, got ${code:-curl-error}"
  }
  request_any() {
    local name="$1" allowed="$2"; shift 2
    local attempt code
    for attempt in $(seq 1 15); do
      code=$(curl -sS --max-time 20 -o "$body" -D "$headers" -w '%{http_code}' "$@" || true)
      if [[ " $allowed " == *" $code "* ]]; then
        echo "ok: $name ($code)"
        return 0
      fi
      sleep 2
    done
    cat "$headers" >&2 || true
    fail "$name: expected one of [$allowed], got ${code:-curl-error}"
  }
  request_head() {
    local name="$1" expected="$2"; shift 2
    local attempt code
    for attempt in $(seq 1 15); do
      code=$(curl -sS --max-time 20 --head -o /dev/null -D "$headers" -w '%{http_code}' "$@" || true)
      if [[ "$code" == "$expected" ]]; then
        echo "ok: $name ($code)"
        return 0
      fi
      sleep 2
    done
    cat "$headers" >&2 || true
    fail "$name: expected HTTP $expected, got ${code:-curl-error}"
  }
  header_value() {
    { grep -i "^$1:" "$headers" | tail -n1 | cut -d: -f2- | tr -d '\r' | sed 's/^[[:space:]]*//'; } || true
  }
  assert_header_contains() {
    local name="$1" needle="$2" value
    value="$(header_value "$name")"
    if [[ "${value,,}" != *"${needle,,}"* ]]; then
      fail "header $name: expected to contain '$needle', got '$value'"
    fi
    echo "ok: $name: $value"
  }
  assert_header_equals() {
    local name="$1" expected="$2" value
    value="$(header_value "$name")"
    if [[ "${value,,}" != "${expected,,}" ]]; then
      fail "header $name: expected '$expected', got '$value'"
    fi
    echo "ok: $name: $value"
  }
  body_bytes() { wc -c <"$body" | tr -d ' '; }

  for path in / /about /cv; do
    request "GET $path" 200 "$base$path"
    grep -qi '<!doctype html' "$body" || fail "GET $path: expected HTML"
    assert_header_contains "Content-Type" "text/html"
    assert_header_contains "Content-Security-Policy" "default-src 'self'"
    assert_header_contains "Content-Security-Policy" "'wasm-unsafe-eval'"
    assert_header_equals "X-Content-Type-Options" "nosniff"
    assert_header_contains "Referrer-Policy" "strict-origin-when-cross-origin"
    assert_header_contains "Permissions-Policy" "camera=()"
    assert_header_equals "X-Frame-Options" "DENY"
    assert_header_contains "Strict-Transport-Security" "max-age=31536000"
    if [[ "$mode" == "preview" ]]; then
      assert_header_contains "X-Robots-Tag" "noindex"
    elif grep -qi '^x-robots-tag:' "$headers"; then
      fail "GET $path: production must not send X-Robots-Tag"
    fi
  done

  # `/404` is the prerendered 404 asset; accept either asset 200 or not-found 404.
  request_any "GET /404" "404 200" "$base/404"
  grep -q 'text-9xl' "$body" || fail "GET /404: expected the rendered 404 page"
  request "GET /nope" 404 "$base/nope"
  grep -q 'text-9xl' "$body" || fail "GET /nope: expected the rendered 404 page"
  assert_header_contains "Content-Security-Policy" "default-src 'self'"

  request "GET /blood-ui/ui.wasm" 200 "$base/blood-ui/ui.wasm"
  assert_header_contains "Content-Type" "application/wasm"
  assert_header_contains "Cache-Control" "max-age=0"
  assert_header_contains "Cache-Control" "must-revalidate"
  assert_header_equals "X-Content-Type-Options" "nosniff"

  request "GET /blood/surface.wasm" 200 "$base/blood/surface.wasm"
  assert_header_contains "Content-Type" "application/wasm"
  assert_header_contains "Cache-Control" "must-revalidate"

  request "GET /blood/host.js" 200 "$base/blood/host.js"
  assert_header_contains "Content-Type" "javascript"
  assert_header_contains "Cache-Control" "must-revalidate"

  request "GET /og-video.mp4" 200 "$base/og-video.mp4"
  assert_header_contains "Content-Type" "video/mp4"
  assert_header_contains "Accept-Ranges" "bytes"
  assert_header_contains "Cache-Control" "max-age=86400"
  local mp4_size
  mp4_size="$(header_value "Content-Length")"
  [[ "$mp4_size" =~ ^[0-9]+$ ]] && ((mp4_size > 0)) || fail "GET /og-video.mp4: bad Content-Length '$mp4_size'"
  [[ "$(body_bytes)" == "$mp4_size" ]] || fail "GET /og-video.mp4: body $(body_bytes) bytes, Content-Length $mp4_size"

  request_head "HEAD /og-video.mp4" 200 "$base/og-video.mp4"
  assert_header_equals "Content-Length" "$mp4_size"
  assert_header_contains "Accept-Ranges" "bytes"

  request "GET /og-video.mp4 Range 0-3" 206 -H "Range: bytes=0-3" "$base/og-video.mp4"
  assert_header_equals "Content-Range" "bytes 0-3/$mp4_size"
  assert_header_equals "Content-Length" "4"
  [[ "$(body_bytes)" == "4" ]] || fail "GET /og-video.mp4 Range 0-3: body $(body_bytes) bytes"

  request "GET /og-video.mp4 Range suffix" 206 -H "Range: bytes=-3" "$base/og-video.mp4"
  assert_header_contains "Content-Range" "bytes "
  assert_header_equals "Content-Length" "3"

  request "GET /og-video.mp4 Range 416" 416 -H "Range: bytes=999999999-" "$base/og-video.mp4"
  assert_header_equals "Content-Range" "bytes */$mp4_size"
  assert_header_equals "Content-Length" "0"

  request "POST /og-video.mp4" 405 -X POST "$base/og-video.mp4"
  assert_header_contains "Allow" "GET, HEAD"
  assert_header_equals "Content-Type" "text/plain; charset=utf-8"
  assert_header_equals "X-Content-Type-Options" "nosniff"
  assert_header_contains "Content-Security-Policy" "default-src 'none'"

  request "GET /og-video.mp4?v1 Range 0-3" 206 -H "Range: bytes=0-3" "$base/og-video.mp4?v1"
  assert_header_equals "Content-Range" "bytes 0-3/$mp4_size"
  assert_header_equals "Content-Length" "4"
}

for attempt in $(seq 1 15); do
  if (run_checks); then
    exit 0
  fi
  echo "smoke attempt $attempt failed; retrying in 2s" >&2
  sleep 2
done
fail "smoke checks failed after 15 attempts"
