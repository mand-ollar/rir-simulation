import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'

export type AudioOutput = { volume: number; muted: boolean }

export function AudioPlayer({ source, duration, output, onOutputChange }: {
  source: string
  duration: number
  output: AudioOutput
  onOutputChange: (output: AudioOutput) => void
}) {
  const audio = useRef<HTMLAudioElement>(null)
  const [previewUrl, setPreviewUrl] = useState<string>()
  const [position, setPosition] = useState(0)
  const [playing, setPlaying] = useState(false)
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

  const current = Math.min(position, duration)
  const volume = output.muted ? 0 : output.volume
  const progressStyle = (value: number): CSSProperties => ({ '--range-fill': `${value * 100}%` } as CSSProperties)
  return <div className="audio-player" role="group" aria-label="Room impulse response player">
    <audio ref={audio} preload="metadata" src={previewUrl} hidden
      onLoadedMetadata={() => setCanSeek(true)}
      onPlay={() => setPlaying(true)}
      onPause={() => { setPlaying(false); updatePosition() }}
      onEnded={() => { setPlaying(false); updatePosition() }}
      onSeeked={updatePosition}
      onError={() => { setUnavailable(true); setPlaying(false) }} />
    <div className="player-controls">
      <button type="button" className="player-play" aria-label={playing ? 'Pause' : 'Play'}
        title={playing ? 'Pause' : 'Play'} disabled={!canSeek || unavailable} onClick={togglePlay}>
        <span className={playing ? 'pause-icon' : 'play-icon'} aria-hidden="true" />
      </button>
      <button type="button" className="player-replay" aria-label="Replay from start" title="Replay from start"
        disabled={!canSeek || unavailable} onClick={() => play(true)}>
        <span aria-hidden="true">↺</span>
      </button>
      <div className="player-seek">
        <span className="player-time" aria-hidden="true">{(current * 1000).toFixed(1)} / {(duration * 1000).toFixed(1)} ms</span>
        <input className="player-range" type="range" min={0} max={duration} step={0.0001} value={current}
          style={progressStyle(current / duration)} aria-label="Seek"
          aria-valuetext={`${(current * 1000).toFixed(1)} milliseconds of ${(duration * 1000).toFixed(1)}`}
          disabled={!canSeek || unavailable} onChange={event => {
            if (!audio.current) return
            const time = event.target.valueAsNumber
            audio.current.currentTime = time
            setPosition(time)
          }} />
      </div>
      <div className="player-volume">
        <button type="button" className="player-mute" aria-label={output.muted ? 'Unmute' : 'Mute'}
          onClick={() => onOutputChange({ ...output, muted: !output.muted })}>
          {output.muted ? 'Unmute' : 'Mute'}
        </button>
        <input className="player-range" type="range" min={0} max={1} step={0.01} value={volume}
          style={progressStyle(volume)} aria-label="Volume"
          aria-valuetext={`${Math.round(volume * 100)} percent`} onChange={event =>
            onOutputChange({ volume: event.target.valueAsNumber, muted: false })}
        />
      </div>
    </div>
    <p className="player-note">Peak-normalized preview · 32-bit float WAV export</p>
    {(unavailable || playError) && <p className="error" role="alert">
      {unavailable ? 'Playback is unavailable. Run the simulation again.' : 'Playback could not start. Try playing again.'}
    </p>}
  </div>
}
