/**
 * Shared geometry and palette for the social card and its animated twin.
 *
 * `icons/opengraph.tsx` renders the static PNG through Satori; `icons/og-video.ts`
 * renders the MP4 loop with Canvas2D. Both read the palette and geometry below,
 * so the two stay visually consistent (the video animates the capsule gaps, so
 * frame zero is close to — not identical to — the poster).
 */

export const CARD_WIDTH = 1200
export const CARD_HEIGHT = 630

export const CANVAS = '#E8E8E8'
export const INK = '#32352C'
export const GREEN = '#00A824'
export const MUTED = '#31651F'

/**
 * Capsule tones mirrored from CapsulesBackground (index.css). Offsets are
 * percentages, matching the Satori `linear-gradient` in the card.
 */
export const TONE_STOPS = {
  light: [
    [0, '#f4f6f2'],
    [50, '#eceee8'],
    [100, '#e1e3dd']
  ],
  mid: [
    [0, '#f4f6f2'],
    [50, '#d5e6c5'],
    [100, '#eceee8']
  ],
  deep: [
    [0, '#bdd4a8'],
    [45, '#37cf34'],
    [80, '#89d471'],
    [100, '#f4f6f2']
  ],
  accent: [
    [0, '#f4f6f2'],
    [45, '#b2e299'],
    [70, '#37cf34'],
    [100, '#eceee8']
  ]
} as const

export type Tone = keyof typeof TONE_STOPS

export interface Column {
  /** Vertical centre of the gap, as a fraction of the stage height. */
  setpointY: number
  /** Gap size, as a fraction of the stage height before `GAP_SCALE`. */
  gapSize: number
  tone: Tone
  /** Phase offset (radians) for the video's sine drift; the card ignores it. */
  phase: number
  /** Drift amplitude, as a fraction of the stage height; the card ignores it. */
  amp: number
}

// Setpoints, gaps and tones taken from the live desktop column set.
export const COLUMNS: Column[] = [
  { setpointY: 0.28, gapSize: 0.05, tone: 'light', phase: 0.0, amp: 0.02 },
  { setpointY: 0.62, gapSize: 0.07, tone: 'mid', phase: 1.7, amp: 0.028 },
  { setpointY: 0.38, gapSize: 0.06, tone: 'deep', phase: 3.2, amp: 0.024 },
  { setpointY: 0.55, gapSize: 0.08, tone: 'accent', phase: 4.6, amp: 0.03 },
  { setpointY: 0.42, gapSize: 0.05, tone: 'light', phase: 0.9, amp: 0.02 },
  { setpointY: 0.7, gapSize: 0.07, tone: 'mid', phase: 2.5, amp: 0.026 },
  { setpointY: 0.33, gapSize: 0.06, tone: 'accent', phase: 5.5, amp: 0.028 }
]

/** Left edge of the capsule crop, and its width on the card. */
export const CROP_X = 680
export const CROP_WIDTH = 520

// The stage bleeds past the top, bottom and right edges like the live background.
export const STAGE_TOP = -52
export const STAGE_WIDTH = 564
export const STAGE_HEIGHT = 734
export const COLUMN_GAP = 10
export const COLUMN_WIDTH = (STAGE_WIDTH - COLUMN_GAP * (COLUMNS.length - 1)) / COLUMNS.length
export const GAP_SCALE = 0.65

// Satori's gradient patterns rasterise as a flat first stop, so the card's
// capsules are built from solid bands sampled off the same stops.
export const BANDS = 96
