import { FFmpeg } from '@ffmpeg/ffmpeg'
import { fetchFile, toBlobURL } from '@ffmpeg/util'
import { buildVideoFilter, type EffectId } from './effects'

/** Must match CDN build used at runtime. */
const CORE_VERSION = '0.12.10'
const CORE_BASE = `https://cdn.jsdelivr.net/npm/@ffmpeg/core@${CORE_VERSION}/dist/esm`

const OUT = 'retro-tv-out.mp4'

/** Virtual FS path for bundled TTF (written before each encode). */
export const FONT_FS = 'font.ttf'

let singleton: FFmpeg | null = null
let loadPromise: Promise<FFmpeg> | null = null

export async function getFFmpeg(
  onLoadProgress?: (ratio: number) => void,
): Promise<FFmpeg> {
  if (singleton?.loaded) return singleton
  if (loadPromise) return loadPromise

  loadPromise = (async () => {
    const ffmpeg = new FFmpeg()
    ffmpeg.on('log', ({ message }) => {
      if (import.meta.env.DEV) console.debug('[ffmpeg]', message)
    })

    // Progress mode can hit "body stream already read" when CDN/stream handling
    // conflicts with @ffmpeg/util's downloadWithProgress fallback.
    const coreURL = await toBlobURL(
      `${CORE_BASE}/ffmpeg-core.js`,
      'text/javascript',
      false,
    )
    onLoadProgress?.(0.5)
    const wasmURL = await toBlobURL(
      `${CORE_BASE}/ffmpeg-core.wasm`,
      'application/wasm',
      false,
    )
    onLoadProgress?.(1)

    await ffmpeg.load({ coreURL, wasmURL })
    singleton = ffmpeg
    return ffmpeg
  })()

  return loadPromise
}

export type TrimSegment = {
  startSec: number
  durationSec: number
}

export async function encodeRetroVideo(
  ffmpeg: FFmpeg,
  input: File,
  trim: TrimSegment,
  effectId: EffectId,
  onEncodeProgress: (ratio: number) => void,
): Promise<Blob> {
  const ext = input.name.includes('.')
    ? input.name.split('.').pop()!.toLowerCase()
    : 'mp4'
  const safeExt = /^[a-z0-9]+$/i.test(ext) ? ext : 'mp4'
  const inName = `input.${safeExt}`

  await ffmpeg.writeFile(inName, await fetchFile(input))
  await ffmpeg.writeFile(FONT_FS, await fetchFile('/fonts/RobotoMono-Regular.ttf'))

  const onProg = ({ progress }: { progress: number }) =>
    onEncodeProgress(progress)
  ffmpeg.on('progress', onProg)

  try {
    const code = await ffmpeg.exec(
      [
        '-ss',
        String(trim.startSec),
        '-i',
        inName,
        '-t',
        String(trim.durationSec),
        '-vf',
        buildVideoFilter(effectId),
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-crf',
        '23',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        OUT,
      ],
      -1,
    )
    if (code !== 0) {
      throw new Error(`Encoding finished with code ${code}`)
    }

    const data = await ffmpeg.readFile(OUT)
    const buf = new Uint8Array(data as Uint8Array)
    return new Blob([buf], { type: 'video/mp4' })
  } finally {
    ffmpeg.off('progress', onProg)
    await ffmpeg.deleteFile(inName).catch(() => {})
    await ffmpeg.deleteFile(FONT_FS).catch(() => {})
    await ffmpeg.deleteFile(OUT).catch(() => {})
  }
}
