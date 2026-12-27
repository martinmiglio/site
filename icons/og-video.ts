/**
 * og:video — the social card's capsule field as a 3 s seamless loop.
 *
 * Frames are drawn with Canvas2D (@napi-rs/canvas, already a dev dependency)
 * and piped as raw RGBA into ffmpeg, which encodes 1200x630 H.264/yuv420p with
 * `+faststart`. Mirrors icons/opengraph.tsx through the shared ./og-card
 * constants, so the poster and the video cannot drift.
 *
 * Usage:
 *   bun run og:video                     # public/og-video.mp4, CRF 18
 *   bun run og:video --crf 20
 *   bun run og:video --still --t 0.6     # dist/og-video-still.png
 */
import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { createCanvas, GlobalFonts, type SKRSContext2D } from '@napi-rs/canvas'
import {
  CANVAS,
  CARD_HEIGHT,
  CARD_WIDTH,
  COLUMNS,
  COLUMN_GAP,
  COLUMN_WIDTH,
  CROP_WIDTH,
  CROP_X,
  GAP_SCALE,
  ACCENT,
  INK,
  MUTED,
  STAGE_HEIGHT,
  STAGE_TOP,
  TONE_STOPS,
  type Tone
} from './og-card'

const FPS = 30
const DURATION = 3 // loop period == clip length
const FRAMES = FPS * DURATION
const TAU = Math.PI * 2
const ROOT = resolve(import.meta.dirname, '..')

const args = process.argv.slice(2)
const arg = (name: string, fallback: number) => {
  const index = args.indexOf(name)
  return index >= 0 ? Number(args[index + 1]) : fallback
}
const SCALE = arg('--scale', 2)
const CRF = arg('--crf', 18)
const OUT_INDEX = args.indexOf('--out')
const OUT = resolve(OUT_INDEX >= 0 ? args[OUT_INDEX + 1] : `${ROOT}/public/og-video.mp4`)

GlobalFonts.registerFromPath(join(ROOT, 'icons/assets/GolosText-Regular.ttf'), 'Golos Text')
GlobalFonts.registerFromPath(join(ROOT, 'icons/assets/GolosText-Bold.ttf'), 'Golos Text')

const paintCapsule = (ctx: SKRSContext2D, x: number, y: number, height: number, tone: Tone) => {
  if (height <= 1) return
  ctx.beginPath()
  ctx.roundRect(x, y, COLUMN_WIDTH, height, COLUMN_WIDTH / 2)
  const gradient = ctx.createLinearGradient(0, y, 0, y + height)
  for (const [offset, color] of TONE_STOPS[tone]) gradient.addColorStop(offset / 100, color)
  ctx.fillStyle = gradient
  ctx.fill()
}

const drawScene = (ctx: SKRSContext2D, t: number) => {
  ctx.fillStyle = CANVAS
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT)

  const u = t / DURATION
  const drift = 4 * Math.sin(TAU * u)

  ctx.save()
  ctx.beginPath()
  ctx.rect(CROP_X, 0, CROP_WIDTH, CARD_HEIGHT)
  ctx.clip()

  for (const [index, column] of COLUMNS.entries()) {
    const x = CROP_X + index * (COLUMN_WIDTH + COLUMN_GAP)
    const wave = Math.sin(TAU * u + column.phase)
    const gapY = column.setpointY + column.amp * wave
    const gapH = column.gapSize * (1 + 0.28 * Math.sin(TAU * u + column.phase + 1.2))
    const gapPx = gapH * GAP_SCALE * STAGE_HEIGHT
    const gapCenter = STAGE_TOP + gapY * STAGE_HEIGHT + drift

    const topHeight = gapCenter - gapPx / 2 - STAGE_TOP
    const bottomY = gapCenter + gapPx / 2
    const bottomHeight = STAGE_TOP + STAGE_HEIGHT - bottomY

    paintCapsule(ctx, x, STAGE_TOP, topHeight, column.tone)
    paintCapsule(ctx, x, bottomY, bottomHeight, column.tone)
  }
  ctx.restore()

  // Copy, anchored to the same left rail and baselines as the Satori card.
  ctx.save()
  ctx.textBaseline = 'alphabetic'

  ctx.letterSpacing = '-1.8px'
  ctx.fillStyle = INK
  ctx.font = 'bold 80px "Golos Text"'
  ctx.fillText('Martin Miglio', 88, 300)

  ctx.letterSpacing = '-0.4px'
  ctx.fillStyle = ACCENT
  ctx.font = 'normal 48px "Golos Text"'
  ctx.fillText('Product Engineer', 88, 380)

  ctx.letterSpacing = '0.4px'
  ctx.globalAlpha = 0.72
  ctx.fillStyle = MUTED
  ctx.font = 'normal 24px "Golos Text"'
  ctx.fillText('martinmiglio.dev', 88, 558)
  ctx.restore()
}

const canvas = createCanvas(CARD_WIDTH * SCALE, CARD_HEIGHT * SCALE)
const ctx = canvas.getContext('2d')
ctx.scale(SCALE, SCALE)

if (args.includes('--still')) {
  const still = resolve(`${ROOT}/dist/og-video-still.png`)
  await mkdir(dirname(still), { recursive: true })
  drawScene(ctx, arg('--t', 0.6))
  await writeFile(still, await canvas.encode('png'))
  console.log(`still: ${still} (${SCALE}x)`)
  process.exit(0)
}

await mkdir(dirname(OUT), { recursive: true })

const ffmpeg = spawn(
  'ffmpeg',
  [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-f',
    'rawvideo',
    '-pix_fmt',
    'rgba',
    '-s',
    `${CARD_WIDTH * SCALE}x${CARD_HEIGHT * SCALE}`,
    '-r',
    String(FPS),
    '-i',
    '-',
    '-vf',
    `scale=${CARD_WIDTH}:${CARD_HEIGHT}:flags=lanczos:out_color_matrix=bt709`,
    '-colorspace',
    'bt709',
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709',
    '-c:v',
    'libx264',
    '-profile:v',
    'main',
    '-level:v',
    '4.0',
    '-pix_fmt',
    'yuv420p',
    '-crf',
    String(CRF),
    '-preset',
    'slow',
    '-g',
    String(FPS),
    '-movflags',
    '+faststart',
    '-an',
    OUT
  ],
  { stdio: ['pipe', 'inherit', 'inherit'] }
)

const exitCode = new Promise<number | null>((resolve) => ffmpeg.on('close', resolve))

ffmpeg.on('error', (error) => {
  console.error(`ffmpeg failed to start: ${error.message}`)
  process.exit(1)
})

const writeFrame = (frame: Uint8ClampedArray) =>
  new Promise<void>((resolve, reject) => {
    ffmpeg.stdin.write(frame, (error) => (error ? reject(error) : resolve()))
  })

const started = performance.now()
for (let i = 0; i < FRAMES; i++) {
  drawScene(ctx, i / FPS)
  const { data } = ctx.getImageData(0, 0, CARD_WIDTH * SCALE, CARD_HEIGHT * SCALE)
  await writeFrame(data)
  if (i % 15 === 0) console.log(`  frame ${i}/${FRAMES} (${Math.round((i / FRAMES) * 100)}%)`)
}
ffmpeg.stdin.end()

const code = await exitCode
const elapsed = ((performance.now() - started) / 1000).toFixed(2)
if (code !== 0) {
  console.error(`ffmpeg exited ${code}`)
  process.exit(1)
}
console.log(`done: ${OUT} in ${elapsed}s (${SCALE}x, ${FRAMES} frames, CRF ${CRF})`)
