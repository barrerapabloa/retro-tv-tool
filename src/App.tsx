import { useCallback, useEffect, useRef, useState } from 'react'
import { encodeRetroVideo, getFFmpeg } from './lib/ffmpeg'
import {
  VIDEO_EFFECTS,
  type EffectId,
} from './lib/effects'
import {
  VIDEO_PRESETS,
  type FrameMode,
  type VideoPreset,
} from './lib/presets'
import './App.css'

const MAX_FILE_MB = 320
const MAX_EXPORT_SEGMENT_SEC = 600
const MIN_SEGMENT_SEC = 0.5

type CompareMode = 'off' | 'split' | 'slider'


function formatHms(totalSec: number): string {
  const sec = Math.max(0, totalSec)
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = Math.floor(sec % 60)
  return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':')
}

function shortName(name: string, max = 28): string {
  if (name.length <= max) return name
  return `${name.slice(0, max - 1)}…`
}

function clampTrim(
  duration: number,
  start: number,
  end: number,
): { start: number; end: number } {
  if (!Number.isFinite(duration) || duration <= 0) {
    return { start: 0, end: MIN_SEGMENT_SEC }
  }
  let s = Math.max(0, Math.min(start, duration - MIN_SEGMENT_SEC))
  let e = Math.max(s + MIN_SEGMENT_SEC, Math.min(end, duration))
  if (e - s > MAX_EXPORT_SEGMENT_SEC) {
    e = s + MAX_EXPORT_SEGMENT_SEC
  }
  if (e > duration) e = duration
  if (e - s < MIN_SEGMENT_SEC) {
    s = Math.max(0, e - MIN_SEGMENT_SEC)
  }
  return { start: s, end: e }
}

function App() {
  const [file, setFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [trimStart, setTrimStart] = useState(0)
  const [trimEnd, setTrimEnd] = useState(0)
  const [loadPct, setLoadPct] = useState<number | null>(null)
  const [isEncoding, setIsEncoding] = useState(false)
  const [encodeProgress, setEncodeProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [ffmpegReady, setFfmpegReady] = useState(false)
  const videoRef = useRef<HTMLVideoElement>(null)
  const timelineRef = useRef<HTMLDivElement>(null)
  const trimDragRef = useRef<'in' | 'out' | null>(null)

  const [effectId, setEffectId] = useState<EffectId>('retro_tv')
  const [activePresetId, setActivePresetId] = useState<string | null>(null)
  const [frameMode, setFrameMode] = useState<FrameMode>('original')
  const [compareMode, setCompareMode] = useState<CompareMode>('off')
  const [compareSliderPct, setCompareSliderPct] = useState(50)

  const videoMirrorRef = useRef<HTMLVideoElement>(null)
  const compareContainerRef = useRef<HTMLDivElement>(null)
  const compareDragRef = useRef(false)

  const segmentSec = Math.max(0, trimEnd - trimStart)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        await getFFmpeg((r) => {
          if (!cancelled) setLoadPct(Math.round(r * 100))
        })
        if (!cancelled) {
          setFfmpegReady(true)
          setLoadPct(100)
        }
      } catch (e) {
        if (!cancelled) {
          setError(
            e instanceof Error ? e.message : 'Could not load video encoder.',
          )
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  const onPick = useCallback(
    (list: FileList | null) => {
      setError(null)
      const f = list?.[0]
      if (!f) return
      if (!f.type.startsWith('video/')) {
        setError('Please choose a video file.')
        return
      }
      const mb = f.size / (1024 * 1024)
      if (mb > MAX_FILE_MB) {
        setError(`File is too large (max ${MAX_FILE_MB} MB for browser encoding).`)
        return
      }
      if (previewUrl) URL.revokeObjectURL(previewUrl)
      const url = URL.createObjectURL(f)
      setFile(f)
      setPreviewUrl(url)
      setCurrentTime(0)
      setDuration(0)
      setTrimStart(0)
      setTrimEnd(0)
      setPlaying(false)
      setActivePresetId(null)
      setFrameMode('original')
      setCompareMode('off')
    },
    [previewUrl],
  )

  const applyPreset = useCallback(
    (preset: VideoPreset) => {
      setEffectId(preset.effectId)
      setActivePresetId(preset.id)
      setFrameMode(preset.frameMode ?? 'original')
      if (duration > 0 && preset.trimHintSec != null) {
        const end = Math.min(
          duration,
          preset.trimHintSec,
          MAX_EXPORT_SEGMENT_SEC,
        )
        const c = clampTrim(duration, 0, Math.max(end, MIN_SEGMENT_SEC))
        setTrimStart(c.start)
        setTrimEnd(c.end)
        requestAnimationFrame(() => {
          const v = videoRef.current
          const m = videoMirrorRef.current
          if (v) v.currentTime = c.start
          if (m) m.currentTime = c.start
        })
      }
    },
    [duration],
  )

  const onMirrorLoaded = useCallback(() => {
    const m = videoMirrorRef.current
    const p = videoRef.current
    if (!m || !p) return
    m.currentTime = p.currentTime
    if (!p.paused) void m.play().catch(() => {})
  }, [])

  const onVideoMeta = useCallback(() => {
    const el = videoRef.current
    if (!el) return
    const d = el.duration
    if (Number.isFinite(d) && d > 0) {
      setDuration(d)
      const first = Math.min(d, MAX_EXPORT_SEGMENT_SEC)
      const c = clampTrim(d, 0, first)
      setTrimStart(c.start)
      setTrimEnd(c.end)
      el.currentTime = c.start
      const m = videoMirrorRef.current
      if (m) m.currentTime = c.start
    }
  }, [])

  const onTime = useCallback(() => {
    const el = videoRef.current
    if (!el) return
    let t = el.currentTime
    if (t < trimStart) {
      el.currentTime = trimStart
      t = trimStart
    }
    if (t >= trimEnd) {
      el.pause()
      el.currentTime = trimEnd
      t = trimEnd
      if (compareMode !== 'off') {
        const m = videoMirrorRef.current
        if (m) {
          m.pause()
          m.currentTime = trimEnd
        }
      }
    }
    setCurrentTime(t)
    if (compareMode !== 'off') {
      const m = videoMirrorRef.current
      if (m) m.currentTime = t
    }
  }, [trimStart, trimEnd, compareMode])

  const setTrimStartSafe = useCallback(
    (v: number) => {
      const { start, end } = clampTrim(duration, v, trimEnd)
      setTrimStart(start)
      setTrimEnd(end)
    },
    [duration, trimEnd],
  )

  const setTrimEndSafe = useCallback(
    (v: number) => {
      const { start, end } = clampTrim(duration, trimStart, v)
      setTrimStart(start)
      setTrimEnd(end)
    },
    [duration, trimStart],
  )

  const jumpToStart = useCallback(() => {
    const el = videoRef.current
    const m = videoMirrorRef.current
    if (el) {
      el.currentTime = trimStart
      setCurrentTime(trimStart)
    }
    if (m && compareMode !== 'off') m.currentTime = trimStart
  }, [trimStart, compareMode])

  const timeFromClientX = useCallback(
    (clientX: number) => {
      const el = timelineRef.current
      if (!el || duration <= 0) return 0
      const rect = el.getBoundingClientRect()
      const frac = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width))
      return frac * duration
    },
    [duration],
  )

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const mode = trimDragRef.current
      if (!mode) return
      e.preventDefault()
      const t = timeFromClientX(e.clientX)
      if (mode === 'in') setTrimStartSafe(t)
      else setTrimEndSafe(t)
    }
    const onUp = () => {
      trimDragRef.current = null
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [timeFromClientX, setTrimStartSafe, setTrimEndSafe])

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!compareDragRef.current) return
      const el = compareContainerRef.current
      if (!el) return
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      const pct = ((e.clientX - rect.left) / rect.width) * 100
      setCompareSliderPct(Math.max(4, Math.min(96, pct)))
    }
    const onUp = () => {
      compareDragRef.current = false
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [])

  useEffect(() => {
    if (compareMode === 'off' || !previewUrl) return
    const id = requestAnimationFrame(() => {
      const p = videoRef.current
      const m = videoMirrorRef.current
      if (p && m) {
        m.currentTime = p.currentTime
        if (!p.paused) void m.play().catch(() => {})
        else m.pause()
      }
    })
    return () => cancelAnimationFrame(id)
  }, [compareMode, previewUrl, effectId])

  const onDownload = useCallback(async () => {
    if (!file || !ffmpegReady) return
    const dur = trimEnd - trimStart
    if (dur < MIN_SEGMENT_SEC || dur > MAX_EXPORT_SEGMENT_SEC) {
      setError(
        `Adjust trim: export must be between ${MIN_SEGMENT_SEC}s and ${MAX_EXPORT_SEGMENT_SEC}s (${formatHms(dur)} selected).`,
      )
      return
    }
    setError(null)
    setIsEncoding(true)
    setEncodeProgress(0)
    try {
      const ffmpeg = await getFFmpeg()
      const blob = await encodeRetroVideo(
        ffmpeg,
        file,
        { startSec: trimStart, durationSec: dur },
        effectId,
        (r) => setEncodeProgress(Math.round(r * 100)),
      )
      const a = document.createElement('a')
      const href = URL.createObjectURL(blob)
      a.href = href
      a.download = `reel-${effectId}.mp4`
      a.click()
      URL.revokeObjectURL(href)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Encoding failed.')
    } finally {
      setIsEncoding(false)
    }
  }, [file, ffmpegReady, trimStart, trimEnd, effectId])

  const togglePlay = useCallback(() => {
    const el = videoRef.current
    const m = videoMirrorRef.current
    if (!el) return
    if (el.paused) {
      if (el.currentTime < trimStart || el.currentTime >= trimEnd) {
        el.currentTime = trimStart
        if (m) m.currentTime = trimStart
      }
      void el.play()
      if (m && compareMode !== 'off') void m.play().catch(() => {})
      setPlaying(true)
    } else {
      el.pause()
      if (m) m.pause()
      setPlaying(false)
    }
  }, [trimStart, trimEnd, compareMode])

  const canExport =
    Boolean(file) &&
    ffmpegReady &&
    duration > 0 &&
    segmentSec >= MIN_SEGMENT_SEC &&
    segmentSec <= MAX_EXPORT_SEGMENT_SEC &&
    !isEncoding

  const timelinePct = duration > 0 ? (currentTime / duration) * 100 : 0
  const rangeLeftPct = duration > 0 ? (trimStart / duration) * 100 : 0
  const rangeWidthPct =
    duration > 0 ? ((trimEnd - trimStart) / duration) * 100 : 0

  const ledSegments = 12
  const ledActive = Math.min(
    ledSegments,
    Math.ceil((encodeProgress / 100) * ledSegments),
  )

  const frameWrapClass = `frame-wrap frame-wrap--${frameMode}`

  return (
    <div className="app">
      <div className="chassis">
        <span className="chassis-screw chassis-screw-tl" aria-hidden />
        <span className="chassis-screw chassis-screw-tr" aria-hidden />
        <span className="chassis-screw chassis-screw-bl" aria-hidden />
        <span className="chassis-screw chassis-screw-br" aria-hidden />

        <header className="synth-header">
          <div className="brand">
            <span className="brand-title">REEL</span>
            <span className="brand-sub">RG-1 · VIDEO LAB</span>
          </div>
        </header>

        <label className="load-zone" htmlFor="video-file-input">
          <input
            id="video-file-input"
            type="file"
            accept="video/*"
            className="sr-only"
            onChange={(e) => onPick(e.target.files)}
          />
          <span className="load-zone-title">LOAD VIDEO</span>
          <span className="load-zone-sub">
            Choose a clip · max {MAX_FILE_MB} MB · export up to{' '}
            {Math.floor(MAX_EXPORT_SEGMENT_SEC / 60)} min per segment
          </span>
        </label>

        <div className="synth-display" aria-live="polite">
          <div className="display-row">
            <span className="display-label">CLIP</span>
            <span className="display-value">
              {file ? shortName(file.name) : '—'}
            </span>
          </div>
          <div className="display-row">
            <span className="display-label">DUR</span>
            <span className="display-value">
              {duration > 0 ? formatHms(duration) : '—'}
            </span>
            <span className="display-label">T</span>
            <span className="display-value">
              {duration > 0 ? formatHms(currentTime) : '—'}
            </span>
          </div>
          <div className="display-row">
            <span className="display-label">FX</span>
            <span className="display-value">
              {VIDEO_EFFECTS.find((e) => e.id === effectId)?.label ?? '—'}
            </span>
          </div>
          <div className="display-row">
            <span className="display-label">PRE</span>
            <span className="display-value">
              {activePresetId
                ? VIDEO_PRESETS.find((p) => p.id === activePresetId)?.name ??
                  'Custom'
                : 'Custom'}
            </span>
          </div>
          <div className="display-row">
            <span className="display-label">SEG</span>
            <span className="display-value">
              {duration > 0
                ? `${formatHms(trimStart)} → ${formatHms(trimEnd)} (${formatHms(segmentSec)})`
                : '—'}
            </span>
          </div>
        </div>

        <p className="chassis-hint">Local processing · not uploaded</p>

        {loadPct !== null && loadPct < 100 && (
          <p className="status">Loading encoder… {loadPct}%</p>
        )}
        {error && <p className="error">{error}</p>}

        <div className="module module-presets">
          <div className="module-label">LOOK · PRESET</div>
          <div className="preset-grid" role="listbox" aria-label="Video preset">
            {VIDEO_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                role="option"
                aria-selected={activePresetId === p.id}
                className={`preset-chip ${activePresetId === p.id ? 'active' : ''}`}
                onClick={() => applyPreset(p)}
                title={p.blurb}
              >
                <span className="preset-chip-label">{p.name}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="module module-effects">
          <div className="module-label">LOOK · EFFECT</div>
          <div className="effect-grid" role="listbox" aria-label="Video effect">
            {VIDEO_EFFECTS.map((fx) => (
              <button
                key={fx.id}
                type="button"
                role="option"
                aria-selected={effectId === fx.id}
                className={`effect-chip ${effectId === fx.id ? 'active' : ''}`}
                onClick={() => {
                  setEffectId(fx.id)
                  setActivePresetId(null)
                }}
                title={fx.blurb}
              >
                <span className="effect-chip-label">{fx.label}</span>
              </button>
            ))}
          </div>
        </div>



        {previewUrl && (
          <div className="synth-body">
            <div className="module module-screen">
              <div className="module-label">PREVIEW</div>
              <div
                className="compare-row"
                role="group"
                aria-label="Source versus graded preview"
              >
                <span className="compare-row-label">COMPARE</span>
                <button
                  type="button"
                  className={`btn btn-compare ${compareMode === 'off' ? 'active' : ''}`}
                  onClick={() => setCompareMode('off')}
                >
                  Off
                </button>
                <button
                  type="button"
                  className={`btn btn-compare ${compareMode === 'split' ? 'active' : ''}`}
                  onClick={() => setCompareMode('split')}
                >
                  Split
                </button>
                <button
                  type="button"
                  className={`btn btn-compare ${compareMode === 'slider' ? 'active' : ''}`}
                  onClick={() => setCompareMode('slider')}
                >
                  Slider
                </button>
              </div>
              <p className="compare-hint">
                Compare is preview-only; export uses the graded look and trim.
              </p>
              {compareMode === 'off' && (
                <div className="tv-bezel">
                  <div
                    className={`tv-screen-wrap preview-fx preview-fx--${effectId} ${frameWrapClass}`}
                  >
                    <video
                      ref={videoRef}
                      className="tv-video"
                      src={previewUrl}
                      playsInline
                      onLoadedMetadata={onVideoMeta}
                      onTimeUpdate={onTime}
                      onPlay={() => setPlaying(true)}
                      onPause={() => setPlaying(false)}
                      onEnded={() => setPlaying(false)}
                    />
                    <div className="scanlines" aria-hidden="true" />
                    <div className="osd osd-top">
                      <span className="osd-left">
                        {playing ? 'PLAY' : 'PAUSE'}
                      </span>
                      <span className="osd-right">
                        {formatHms(Math.max(0, currentTime - trimStart))}
                      </span>
                    </div>
                    <div className="osd osd-channel">CH 03</div>
                  </div>
                </div>
              )}
              {compareMode === 'split' && (
                <div className="tv-bezel compare-split-bezel">
                  <div className="compare-split">
                    <div className="compare-pane">
                      <span className="compare-pane-label">SOURCE</span>
                      <div className={`tv-screen-wrap ${frameWrapClass}`}>
                        <video
                          ref={videoRef}
                          className="tv-video"
                          src={previewUrl}
                          playsInline
                          onLoadedMetadata={onVideoMeta}
                          onTimeUpdate={onTime}
                          onPlay={() => setPlaying(true)}
                          onPause={() => setPlaying(false)}
                          onEnded={() => setPlaying(false)}
                        />
                      </div>
                    </div>
                    <div className="compare-pane">
                      <span className="compare-pane-label">GRADE</span>
                      <div
                        className={`tv-screen-wrap preview-fx preview-fx--${effectId} ${frameWrapClass}`}
                      >
                        <video
                          ref={videoMirrorRef}
                          className="tv-video"
                          src={previewUrl}
                          playsInline
                          muted
                          onLoadedMetadata={onMirrorLoaded}
                        />
                        <div className="scanlines" aria-hidden="true" />
                        <div className="osd osd-top">
                          <span className="osd-left">
                            {playing ? 'PLAY' : 'PAUSE'}
                          </span>
                          <span className="osd-right">
                            {formatHms(Math.max(0, currentTime - trimStart))}
                          </span>
                        </div>
                        <div className="osd osd-channel">CH 03</div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
              {compareMode === 'slider' && (
                <div className="tv-bezel compare-slider-bezel">
                  <div
                    ref={compareContainerRef}
                    className={`compare-stack ${frameWrapClass}`}
                  >
                    <div className="compare-layer compare-layer--base">
                      <div
                        className={`tv-screen-wrap preview-fx preview-fx--${effectId} ${frameWrapClass}`}
                      >
                        <video
                          ref={videoMirrorRef}
                          className="tv-video"
                          src={previewUrl}
                          playsInline
                          muted
                          onLoadedMetadata={onMirrorLoaded}
                        />
                        <div className="scanlines" aria-hidden="true" />
                        <div className="osd osd-top">
                          <span className="osd-left">
                            {playing ? 'PLAY' : 'PAUSE'}
                          </span>
                          <span className="osd-right">
                            {formatHms(Math.max(0, currentTime - trimStart))}
                          </span>
                        </div>
                        <div className="osd osd-channel">CH 03</div>
                      </div>
                    </div>
                    <div
                      className="compare-layer compare-layer--top"
                      style={{
                        clipPath: `inset(0 ${100 - compareSliderPct}% 0 0)`,
                      }}
                    >
                      <div className={`tv-screen-wrap ${frameWrapClass}`}>
                        <video
                          ref={videoRef}
                          className="tv-video"
                          src={previewUrl}
                          playsInline
                          onLoadedMetadata={onVideoMeta}
                          onTimeUpdate={onTime}
                          onPlay={() => setPlaying(true)}
                          onPause={() => setPlaying(false)}
                          onEnded={() => setPlaying(false)}
                        />
                      </div>
                    </div>
                    <button
                      type="button"
                      className="compare-divider"
                      style={{ left: `${compareSliderPct}%` }}
                      aria-label="Drag to compare source and grade"
                      onPointerDown={(e) => {
                        compareDragRef.current = true
                        e.preventDefault()
                        ;(e.target as HTMLElement).setPointerCapture(
                          e.pointerId,
                        )
                      }}
                    />
                  </div>
                  <label className="compare-slider-rail">
                    <span className="sr-only">Compare position</span>
                    <input
                      type="range"
                      min={4}
                      max={96}
                      step={0.5}
                      value={compareSliderPct}
                      onChange={(e) =>
                        setCompareSliderPct(
                          Number.parseFloat(e.target.value),
                        )
                      }
                    />
                  </label>
                </div>
              )}
            </div>

            <div className="module module-trim">
              <div className="module-label">TRIM · RANGE</div>
              <div
                ref={timelineRef}
                className="timeline"
                role="presentation"
                onClick={(e) => {
                  if ((e.target as HTMLElement).closest('.trim-handle')) return
                  const el = e.currentTarget
                  const rect = el.getBoundingClientRect()
                  const x = e.clientX - rect.left
                  const frac = Math.max(0, Math.min(1, x / rect.width))
                  const t = frac * duration
                  const v = videoRef.current
                  if (v) {
                    const nt = Math.max(trimStart, Math.min(trimEnd, t))
                    v.currentTime = nt
                    if (compareMode !== 'off') {
                      const m = videoMirrorRef.current
                      if (m) m.currentTime = nt
                    }
                  }
                }}
              >
                <div className="timeline-track" />
                <div
                  className="timeline-range"
                  style={{
                    left: `${rangeLeftPct}%`,
                    width: `${rangeWidthPct}%`,
                  }}
                />
                <div
                  className="timeline-playhead"
                  style={{ left: `${timelinePct}%` }}
                />
                <button
                  type="button"
                  className="trim-handle trim-handle-in"
                  style={{ left: `${rangeLeftPct}%` }}
                  aria-label="Trim in point"
                  onPointerDown={(e) => {
                    e.stopPropagation()
                    trimDragRef.current = 'in'
                    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
                  }}
                />
                <button
                  type="button"
                  className="trim-handle trim-handle-out"
                  style={{ left: `calc(${rangeLeftPct}% + ${rangeWidthPct}%)` }}
                  aria-label="Trim out point"
                  onPointerDown={(e) => {
                    e.stopPropagation()
                    trimDragRef.current = 'out'
                    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
                  }}
                />
              </div>
              <div className="trim-sliders">
                <label className="trim-field">
                  <span className="trim-tag">IN</span>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, trimEnd - MIN_SEGMENT_SEC)}
                    step={0.05}
                    value={trimStart}
                    onChange={(e) =>
                      setTrimStartSafe(Number.parseFloat(e.target.value))
                    }
                  />
                  <span className="trim-readout">{formatHms(trimStart)}</span>
                </label>
                <label className="trim-field">
                  <span className="trim-tag">OUT</span>
                  <input
                    type="range"
                    min={trimStart + MIN_SEGMENT_SEC}
                    max={Math.min(duration, trimStart + MAX_EXPORT_SEGMENT_SEC)}
                    step={0.05}
                    value={trimEnd}
                    onChange={(e) =>
                      setTrimEndSafe(Number.parseFloat(e.target.value))
                    }
                  />
                  <span className="trim-readout">{formatHms(trimEnd)}</span>
                </label>
              </div>
              <p className="trim-note">
                Export length: <strong>{formatHms(segmentSec)}</strong> (max{' '}
                {formatHms(MAX_EXPORT_SEGMENT_SEC)})
              </p>
            </div>

            <div className="module module-transport">
              <button type="button" className="btn key" onClick={jumpToStart}>
                ↩ IN
              </button>
              <button type="button" className="btn key" onClick={togglePlay}>
                {playing ? 'PAUSE' : 'PLAY'}
              </button>
              <button
                type="button"
                className="btn btn-accent key"
                disabled={!canExport}
                onClick={() => void onDownload()}
              >
                {isEncoding ? `ENCODE ${encodeProgress}%` : 'EXPORT MP4'}
              </button>
            </div>
          </div>
        )}

        <footer className="synth-footer">
          <div className="footer-left">
            <span className="arp-tag">OUT</span>
            <div className="led-meter" aria-label="Encode progress">
              {Array.from({ length: ledSegments }, (_, i) => (
                <span
                  key={i}
                  className={`led-bar ${i < ledActive && isEncoding ? 'on' : ''}`}
                />
              ))}
            </div>
          </div>
          <p className="footer-note">
            <a
              href="https://github.com/ffmpegwasm/ffmpeg.wasm"
              target="_blank"
              rel="noreferrer"
            >
              FFmpeg.wasm
            </a>{' '}
            (GPL) · not uploaded
          </p>
        </footer>
      </div>
    </div>
  )
}

export default App
