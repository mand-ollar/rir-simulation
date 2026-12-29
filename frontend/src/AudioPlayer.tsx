import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { WaveformPlot } from './plots'
import type { Result } from './types'

export type AudioOutput = { volume: number; muted: boolean }

export function AudioPlayer({ source, result, output, onOutputChange }: {
  source: string
  result: Result
  output: AudioOutput
  onOutputChange: (output: AudioOutput) => void
}) {
  const { duration } = result
  const audio = useRef<HTMLAudioElement>(null)
  const [previewUrl, setPreviewUrl] = useState<string>()
  const [position, setPosition] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [loop, setLoop] = useState(false)
  const [canSeek, setCanSeek] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  const [playError, setPlayError] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    let url: string | undefined
    // The preview endpoint returns a complete WAV, so use a seekable local media URL.
    void fetch(source, { signal: controller.signal }).then(response => {
      if (!response.ok) throw new Error('Could not load the audio preview.')
      return response.blob()
    }).then(blob => {
      if (controller.signal.aborted) return
      url = URL.createObjectURL(blob)
      setPreviewUrl(url)
    }).catch(() => {
      if (!controller.signal.aborted) setUnavailable(true)
    })
    return () => {
      controller.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [source])

  useEffect(() => {
    if (!audio.current) return
    audio.current.volume = output.volume
    audio.current.muted = output.muted
  }, [output])

  useEffect(() => {
    if (!playing) return
    let frame: number
    function update() {
      if (!audio.current) return
      setPosition(audio.current.currentTime)
      frame = requestAnimationFrame(update)
    }
    frame = requestAnimationFrame(update)
    return () => cancelAnimationFrame(frame)
  }, [playing])

  function play(fromStart = false) {
    const media = audio.current
    if (!media) return
    if (fromStart || media.ended) media.currentTime = 0
    setPlayError(false)
    void media.play().catch(error => {
      if (error.name !== 'AbortError') setPlayError(true)
    })
  }

  function togglePlay() {
    if (audio.current?.paused) play()
    else audio.current?.pause()
  }

  function updatePosition() {
    if (audio.current) setPosition(audio.current.currentTime)
  }

  function seek(seconds: number) {
    if (!audio.current || !canSeek || unavailable) return
    const next = Math.min(duration, Math.max(0, seconds))
    audio.current.currentTime = next
    setPosition(next)
  }

  const current = Math.min(position, duration)
  const ready = canSeek && !unavailable
  const playLabel = playing ? 'Pause' : 'Play'
  const muteLabel = output.muted ? 'Unmute' : 'Mute'
  const volume = output.muted ? 0 : output.volume
  const progressStyle = { '--range-fill': `${volume * 100}%` } as CSSProperties
  return <div className="audio-player" role="group" aria-label="Room impulse response player">
    <audio ref={audio} preload="metadata" src={previewUrl} loop={loop} hidden
      onLoadedMetadata={() => setCanSeek(true)}
      onPlay={() => setPlaying(true)}
      onPause={() => { setPlaying(false); updatePosition() }}
      onEnded={() => { setPlaying(false); updatePosition() }}
      onSeeked={updatePosition}
      onError={() => { setUnavailable(true); setPlaying(false) }} />
    <WaveformPlot result={result} position={current} onSeek={ready ? seek : undefined}>
      <input className="waveform-keyboard-seek" type="range" min={0} max={duration} step={0.001} value={current}
        aria-label="Seek waveform" aria-valuetext={`${(current * 1000).toFixed(1)} milliseconds of ${(duration * 1000).toFixed(1)}`}
        disabled={!ready} onChange={event => seek(event.target.valueAsNumber)} onKeyDown={event => {
          if (event.key === ' ') {
            event.preventDefault()
            if (!event.repeat) togglePlay()
          }
        }} />
    </WaveformPlot>
    <div className="transport">
      <div className="transport-buttons">
        <button type="button" className="transport-button transport-play" aria-label={playLabel}
          title={playLabel} disabled={!ready} onClick={togglePlay}>
          <span className={playing ? 'pause-icon' : 'play-icon'} aria-hidden="true" />
        </button>
        <button type="button" className="transport-button" aria-label="Replay from start" title="Replay from start"
          disabled={!ready} onClick={() => play(true)}>
          <span className="replay-icon" aria-hidden="true" />
        </button>
        <button type="button" className="transport-button" aria-label="Loop playback" title="Loop playback"
          aria-pressed={loop} disabled={!ready} onClick={() => setLoop(value => !value)}>
          <span className="loop-icon" aria-hidden="true">↻</span>
        </button>
      </div>
      <div className="transport-time" aria-hidden="true">
        <strong>{(current * 1000).toFixed(1)}</strong><span> / {(duration * 1000).toFixed(1)} ms</span>
      </div>
      <div className="transport-volume">
        <button type="button" className="transport-button" aria-label={muteLabel} title={`${muteLabel} peak-normalized preview`}
          onClick={() => onOutputChange({ ...output, muted: !output.muted })}>
          <span className={output.muted ? 'speaker-icon muted' : 'speaker-icon'} aria-hidden="true" />
        </button>
        <input className="player-range" type="range" min={0} max={1} step={0.01} value={volume}
          style={progressStyle} aria-label="Volume" aria-valuetext={`${Math.round(volume * 100)} percent`}
          onChange={event => onOutputChange({ volume: event.target.valueAsNumber, muted: false })} />
      </div>
    </div>
    {(unavailable || playError) && <p className="transport-error error" role="alert">
      {unavailable ? 'Playback is unavailable. Run the simulation again.' : 'Playback could not start. Try playing again.'}
    </p>}
  </div>
}
