import fonts from './fonts'
import type { Icon } from './types'

const CANVAS = '#E8E8E8'
const INK = '#32352C'
const GREEN = '#00A824'
const MUTED = '#31651F'

// Capsule tones mirrored from CapsulesBackground (index.css).
const TONE_STOPS = {
  light: [
    [0, '#f4f6f2'],
    [45, '#e8eae3'],
    [100, '#d8dad3']
  ],
  mid: [
    [0, '#f4f6f2'],
    [50, '#cfe3bc'],
    [100, '#eaece5']
  ],
  deep: [
    [0, '#b4cd9d'],
    [45, '#25c922'],
    [80, '#7bce5f'],
    [100, '#f4f6f2']
  ],
  accent: [
    [0, '#f4f6f2'],
    [45, '#a6dd8a'],
    [70, '#25c922'],
    [100, '#eaece5']
  ]
} as const

type Tone = keyof typeof TONE_STOPS

// Setpoints, gaps and tones taken from the live desktop column set.
const COLUMNS: { setpointY: number; gapSize: number; tone: Tone }[] = [
  { setpointY: 0.28, gapSize: 0.05, tone: 'light' },
  { setpointY: 0.62, gapSize: 0.07, tone: 'mid' },
  { setpointY: 0.38, gapSize: 0.06, tone: 'deep' },
  { setpointY: 0.55, gapSize: 0.08, tone: 'accent' },
  { setpointY: 0.42, gapSize: 0.05, tone: 'light' },
  { setpointY: 0.7, gapSize: 0.07, tone: 'mid' },
  { setpointY: 0.33, gapSize: 0.06, tone: 'accent' }
]

// The stage bleeds past the top and bottom edges like the live background.
const STAGE_HEIGHT = 734
const GAP_SCALE = 0.65
const COLUMN_GAP = 10
// Satori's gradient patterns rasterise as a flat first stop, so the capsule
// gradients are built from solid bands sampled off the same stops.
const BANDS = 96

const hex = (value: string) => [1, 3, 5].map((i) => Number.parseInt(value.slice(i, i + 2), 16))

const sampleTone = (tone: Tone, t: number) => {
  const stops = TONE_STOPS[tone]
  const upper = stops.findIndex(([offset]) => offset >= t * 100)
  const [to, toColor] = stops[Math.max(upper, 1)]
  const [from, fromColor] = stops[Math.max(upper - 1, 0)]
  const mix = to === from ? 0 : (t * 100 - from) / (to - from)
  const a = hex(fromColor)
  const b = hex(toColor)
  return `#${a
    .map((channel, i) =>
      Math.round(channel + (b[i] - channel) * mix)
        .toString(16)
        .padStart(2, '0')
    )
    .join('')}`
}

const bands = (tone: Tone) =>
  Array.from({ length: BANDS }, (_, index) => sampleTone(tone, (index + 0.5) / BANDS))

const pills = COLUMNS.map(({ setpointY, gapSize, tone }) => {
  const top = Math.round((setpointY - (gapSize * GAP_SCALE) / 2) * STAGE_HEIGHT)
  const bottom = Math.round((1 - setpointY - (gapSize * GAP_SCALE) / 2) * STAGE_HEIGHT)
  return { tone, top, bottom }
})

const capsule = (height: number, tone: Tone) => (
  <div
    style={{
      display: 'flex',
      flexDirection: 'column',
      width: '100%',
      height,
      borderRadius: 9999,
      overflow: 'hidden'
    }}
  >
    {bands(tone).map((color, index) => (
      <div
        key={index}
        style={{
          display: 'flex',
          flexGrow: 1,
          flexBasis: 0,
          backgroundColor: color
        }}
      />
    ))}
  </div>
)

export default {
  targets: [
    {
      name: 'opengraph.png',
      fileType: 'png',
      options: {
        width: 1200,
        height: 630,
        fonts
      }
    }
  ],
  element: (
    <div
      style={{
        width: 1200,
        height: 630,
        display: 'flex',
        flexDirection: 'row',
        backgroundColor: CANVAS,
        fontFamily: '"Golos Text Regular"'
      }}
    >
      {/* Copy, anchored to the same left rail as the site */}
      <div
        style={{
          width: 680,
          height: 630,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          paddingLeft: 88,
          paddingRight: 60,
          boxSizing: 'border-box',
          position: 'relative'
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div
            style={{
              display: 'flex',
              width: 56,
              height: 8,
              borderRadius: 9999,
              backgroundColor: GREEN,
              marginBottom: 32
            }}
          />
          <div
            style={{
              display: 'flex',
              fontFamily: '"Golos Text Bold"',
              fontSize: 80,
              lineHeight: 1,
              letterSpacing: -1.8,
              color: INK
            }}
          >
            Martin Miglio
          </div>
          <div
            style={{
              display: 'flex',
              fontSize: 48,
              lineHeight: 1.1,
              letterSpacing: -0.4,
              color: GREEN,
              marginTop: 22
            }}
          >
            Product Engineer
          </div>
        </div>

        <div
          style={{
            position: 'absolute',
            left: 88,
            bottom: 64,
            display: 'flex',
            fontSize: 24,
            letterSpacing: 0.4,
            color: MUTED,
            opacity: 0.72
          }}
        >
          martinmiglio.dev
        </div>
      </div>

      {/* Capsule field, cropped by the card edge */}
      <div
        style={{
          width: 520,
          height: 630,
          display: 'flex',
          position: 'relative',
          overflow: 'hidden'
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: -44,
            top: -52,
            height: STAGE_HEIGHT,
            display: 'flex',
            flexDirection: 'row',
            gap: COLUMN_GAP
          }}
        >
          {pills.map(({ top, bottom, tone }, index) => (
            <div
              key={index}
              style={{
                display: 'flex',
                flexDirection: 'column',
                flexGrow: 1,
                flexBasis: 0,
                justifyContent: 'space-between',
                height: '100%'
              }}
            >
              {capsule(top, tone)}
              {capsule(bottom, tone)}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
} satisfies Icon
