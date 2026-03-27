/** Virtual FS font path (must match ffmpeg writeFile name). */
const FONT_FS = 'font.ttf'

function osdFilters(): string {
  return [
    `drawtext=fontfile=${FONT_FS}:text='PLAY':x=28:y=28:fontsize=36:fontcolor=white@0.92:shadowcolor=black@0.8:shadowx=2:shadowy=2`,
    `drawtext=fontfile=${FONT_FS}:text='%{pts\\:hms}':x=w-tw-28:y=28:fontsize=36:fontcolor=white@0.92:shadowcolor=black@0.8:shadowx=2:shadowy=2`,
    `drawtext=fontfile=${FONT_FS}:text='CH 03':x=28:y=72:fontsize=22:fontcolor=white@0.65:shadowcolor=black@0.6:shadowx=1:shadowy=1`,
  ].join(',')
}

const SCAN =
  "geq=lum='p(X,Y)*(0.87+0.13*mod(Y\\,2))':cb='p(X,Y)':cr='p(X,Y)'"

export type EffectId =
  | 'retro_tv'
  | 'vhs'
  | 'crt_phosphor'
  | 'film_bw'
  | 'sepia'
  | 'night_vision'
  | 'pixel_arcade'
  | 'warm_glow'

export type EffectDef = {
  id: EffectId
  label: string
  blurb: string
}

export const VIDEO_EFFECTS: EffectDef[] = [
  { id: 'retro_tv', label: 'Retro TV', blurb: 'Scanlines + mild grain' },
  { id: 'vhs', label: 'VHS', blurb: 'Noise, softness, vignette' },
  { id: 'crt_phosphor', label: 'CRT Green', blurb: 'Phosphor tint + lines' },
  { id: 'film_bw', label: 'Film B&W', blurb: 'Mono + grain' },
  { id: 'sepia', label: 'Sepia', blurb: 'Aged photo' },
  { id: 'night_vision', label: 'Night HUD', blurb: 'Green glow' },
  { id: 'pixel_arcade', label: '8-bit', blurb: 'Pixel blocks + lines' },
  { id: 'warm_glow', label: 'Warm Glow', blurb: 'Vignette + warm grade' },
]

function baseFilter(id: EffectId): string {
  switch (id) {
    case 'retro_tv':
      return [
        'eq=contrast=1.06:brightness=0.02',
        'noise=alls=2:allf=t+u',
        SCAN,
      ].join(',')
    case 'vhs':
      return [
        'eq=contrast=1.08:brightness=0.04',
        'noise=alls=14:allf=t+u',
        'vignette=PI/4',
        SCAN,
      ].join(',')
    case 'crt_phosphor':
      return [
        'eq=contrast=1.1:brightness=0.02',
        'colorbalance=gm=0.18:gs=0.1',
        SCAN,
      ].join(',')
    case 'film_bw':
      return ['hue=s=0', 'noise=alls=4:allf=t+u', SCAN].join(',')
    case 'sepia':
      return [
        'colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131',
        'vignette=PI/5',
      ].join(',')
    case 'night_vision':
      return [
        'eq=contrast=1.12:brightness=0.12:gamma=1.08',
        'hue=h=70:s=0.75',
        'colorbalance=gm=0.25:gs=0.12',
        'noise=alls=3:allf=t+u',
      ].join(',')
    case 'pixel_arcade':
      return [
        'scale=iw/4:ih/4:flags=neighbor',
        'scale=iw*4:ih*4:flags=neighbor',
        'eq=contrast=1.1:brightness=0.02',
        SCAN,
      ].join(',')
    case 'warm_glow':
      return [
        'vignette=PI/4',
        'eq=contrast=1.05:brightness=0.04:saturation=0.92',
        'colorbalance=rm=0.1:gm=-0.05',
      ].join(',')
    default:
      return baseFilter('retro_tv')
  }
}

export function buildVideoFilter(effectId: string): string {
  const valid = VIDEO_EFFECTS.some((e) => e.id === effectId)
  const id = (valid ? effectId : 'retro_tv') as EffectId
  return `${baseFilter(id)},${osdFilters()}`
}
