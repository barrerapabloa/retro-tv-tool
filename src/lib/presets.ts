import type { EffectId } from './effects'

/** Preview framing (CSS only; export is still source aspect). */
export type FrameMode = 'original' | 'four_three' | 'wide'

export type VideoPreset = {
  id: string
  name: string
  blurb: string
  effectId: EffectId
  frameMode?: FrameMode
  /** Suggested export segment length from t=0 when applied (clamped). */
  trimHintSec?: number
}

export const VIDEO_PRESETS: VideoPreset[] = [
  {
    id: 'late_night',
    name: 'Late night cable',
    blurb: 'VHS drift, 4:3 safe',
    effectId: 'vhs',
    frameMode: 'four_three',
    trimHintSec: 90,
  },
  {
    id: 'security_cam',
    name: 'Security cam',
    blurb: 'Night-vision mood',
    effectId: 'night_vision',
    frameMode: 'original',
    trimHintSec: 60,
  },
  {
    id: 'handycam',
    name: 'Handycam 2003',
    blurb: 'Chunky pixels, 4:3',
    effectId: 'pixel_arcade',
    frameMode: 'four_three',
    trimHintSec: 120,
  },
  {
    id: 'broadcast',
    name: 'Broadcast booth',
    blurb: 'Clean CRT + scanlines',
    effectId: 'retro_tv',
    frameMode: 'wide',
    trimHintSec: 45,
  },
  {
    id: 'archive',
    name: 'Archive print',
    blurb: 'Sepia + vignette',
    effectId: 'sepia',
    frameMode: 'four_three',
    trimHintSec: 90,
  },
]
