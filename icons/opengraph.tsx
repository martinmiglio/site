import fonts from './fonts'
import {
  BANDS,
  CANVAS,
  CARD_HEIGHT,
  CARD_WIDTH,
  COLUMNS,
  COLUMN_GAP,
  CROP_WIDTH,
  CROP_X,
  GAP_SCALE,
  ACCENT,
  INK,
  MUTED,
  STAGE_HEIGHT,
  STAGE_TOP,
  STAGE_WIDTH,
  TONE_STOPS,
  type Tone
} from './og-card'
import type { Icon } from './types'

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
        width: CARD_WIDTH,
        height: CARD_HEIGHT,
        fonts
      }
    }
  ],
  element: (
    <div
      style={{
        width: CARD_WIDTH,
        height: CARD_HEIGHT,
        display: 'flex',
        flexDirection: 'row',
        backgroundColor: CANVAS,
        fontFamily: '"Golos Text Regular"'
      }}
    >
      {/* Copy, anchored to the same left rail as the site */}
      <div
        style={{
          width: CROP_X,
          height: CARD_HEIGHT,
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
              color: ACCENT,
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
          width: CROP_WIDTH,
          height: CARD_HEIGHT,
          display: 'flex',
          position: 'relative',
          overflow: 'hidden'
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: CROP_WIDTH - STAGE_WIDTH,
            top: STAGE_TOP,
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
