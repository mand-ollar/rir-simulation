import { useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { api } from './api'
import { RoomPlot, SpectrumPlot, WaveformPlot } from './plots'
import type { ColorScale, FrequencyScale } from './plots'
import { NumberField, SimulationForm } from './Settings'
import type { Result, Setup, Simulation, Spectrum, Stft } from './types'
import './styles.css'

function message(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

function Spectrogram({ result, defaults }: { result: Result | null; defaults: Stft }) {
  const [settings, setSettings] = useState(defaults)
  const [scale, setScale] = useState<FrequencyScale>('linear')
  const [palette, setPalette] = useState<ColorScale>('magma')
  const [range, setRange] = useState(80)
  const [analysis, setAnalysis] = useState<{ id: string; spectrum: Spectrum } | null>(null)
  const [status, setStatus] = useState<{ id: string; error?: string } | null>(null)
  const { fft_size: fft, hop_length: hop, window_length: length } = settings
  const valid = Number.isInteger(fft) && fft >= 32 && fft <= 16384
    && Number.isInteger(length) && length >= 8 && length <= fft
    && Number.isInteger(hop) && hop >= 1 && hop <= length

  useEffect(() => {
    if (!result || !valid) return
    const controller = new AbortController()
    const id = result.id
    const timer = window.setTimeout(() => {
      setStatus({ id })
      void api<Spectrum>(`/simulations/${id}/stft`, settings, controller.signal)
        .then(spectrum => {
          if (controller.signal.aborted) return
          setAnalysis({ id, spectrum })
          setStatus(null)
        }).catch(error => {
          if (!controller.signal.aborted) setStatus({ id, error: message(error) })
        })
    }, 180)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [result, settings, valid])

  const spectrum = analysis && analysis.id === result?.id ? analysis.spectrum : null
  const currentStatus = status?.id === result?.id ? status : null
  return <section className="panel analysis-panel">
    <div className="panel-heading">
      <h2>Spectrogram</h2>
      {currentStatus && !currentStatus.error && <span className="subtle" role="status">Updating…</span>}
    </div>
    <div className="spectrogram-grid">
      <div className="spectrum-content">
        {spectrum && result
          ? <SpectrumPlot spectrum={spectrum} resultId={result.id} scale={scale} palette={palette}
              range={Number.isFinite(range) && range >= 10 && range <= 140 ? range : 80} />
          : <div className="placeholder">{result ? 'Computing STFT…' : 'Run a simulation to view the spectrogram.'}</div>}
        {spectrum && spectrum.frames > spectrum.time.length &&
          <p className="plot-note">Showing {spectrum.time.length.toLocaleString()} of {spectrum.frames.toLocaleString()} hop-aligned frames.</p>}
        {!valid && <p className="error" role="alert">Use hop ≤ window ≤ FFT size and keep each value in range.</p>}
        {currentStatus?.error && <p className="error" role="alert">{currentStatus.error}</p>}
      </div>
      <div className="stft-settings">
        <div className="stft-heading"><h3>STFT settings</h3>
          <button type="button" className="text-button" onClick={() => {
            setSettings(defaults); setPalette('magma'); setRange(80); setScale('linear')
          }}>Reset</button>
        </div>
        <NumberField label="FFT size" value={fft} min={32} max={16384} step={1} unit="samples" defaultValue={defaults.fft_size}
          onChange={fft_size => setSettings({ ...settings, fft_size })} />
        <NumberField label="Window length" value={length} min={8} max={16384} step={1} unit="samples"
          defaultValue={defaults.window_length} onChange={window_length => setSettings({ ...settings, window_length })} />
        <NumberField label="Hop length" value={hop} min={1} max={16384} step={1} unit="samples"
          defaultValue={defaults.hop_length} onChange={hop_length => setSettings({ ...settings, hop_length })} />
        <label className="field"><span>Window</span>
          <select value={settings.window} onChange={event => setSettings({ ...settings, window: event.target.value as Stft['window'] })}>
            <option value="hann">Hann</option><option value="hamming">Hamming</option>
            <option value="blackman">Blackman</option><option value="blackmanharris">Blackman–Harris</option>
            <option value="flattop">Flat top</option><option value="bartlett">Bartlett</option><option value="boxcar">Rectangular</option>
          </select><small>Default Hann</small>
        </label>
        <label className="field"><span>Frequency scale</span>
          <select value={scale} onChange={event => setScale(event.target.value as FrequencyScale)}>
            <option value="linear">Linear</option><option value="log">Logarithmic</option>
          </select><small>Default linear · Log omits DC</small>
        </label>
        <NumberField label="Dynamic range" value={range} min={10} max={140} unit="dB" defaultValue={80} onChange={setRange} />
        <label className="field"><span>Color palette</span>
          <select value={palette} onChange={event => setPalette(event.target.value as ColorScale)}>
            <option value="magma">Magma</option><option value="viridis">Viridis</option><option value="cividis">Cividis</option>
          </select><small>Default Magma · Magnitude in dB</small>
        </label>
      </div>
    </div>
  </section>
}

function ResponsePanel({ result, stale }: { result: Result | null; stale: boolean }) {
  const [audioError, setAudioError] = useState(false)
  const base = result ? `/api/simulations/${result.id}/audio` : ''
  return <section className="panel">
    <div className="panel-heading">
      <h2>Impulse response</h2>
      {result && <a className="download" href={base} download>↓ Download WAV</a>}
    </div>
    {result ? <>
      <div className="metrics">
        <div><span>Duration</span><strong>{(result.duration * 1000).toFixed(1)} <small>ms</small></strong></div>
        <div><span>Sample rate</span><strong>{(result.sample_rate / 1000).toLocaleString()} <small>kHz</small></strong></div>
        <div><span>Samples</span><strong>{result.samples.toLocaleString()}</strong></div>
        <div title={`Geometric travel time at ${result.sound_speed.toFixed(1)} m/s. Pyroomacoustics adds ${(result.filter_delay * 1000).toFixed(3)} ms of fractional-delay filter latency.`}>
          <span>Direct path</span><strong>{(result.direct_time * 1000).toFixed(2)} <small>ms</small></strong>
        </div>
      </div>
      {stale && <p className="plot-note">Showing the previous result. Run the simulation to apply your edits.</p>}
      <WaveformPlot result={result} />
      <div className="audio-row">
        <audio controls preload="metadata" src={base + '?playback=true'} aria-label="Play room impulse response"
          onError={() => setAudioError(true)} />
        <span>Peak-normalized preview<br />Download · 32-bit float</span>
      </div>
      {audioError && <p className="plot-note error" role="alert">Playback is unavailable. Run the simulation again.</p>}
    </> : <div className="placeholder">Run a simulation to generate a mono impulse response.</div>}
  </section>
}

function Workbench({ setup }: { setup: Setup }) {
  const [settings, setSettings] = useState(setup.simulation)
  const [result, setResult] = useState<Result | null>(null)
  const [runSettings, setRunSettings] = useState<Simulation | null>(null)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState('')
  const inFlight = useRef(false)
  const run = useCallback(async (input: Simulation) => {
    if (inFlight.current) return
    inFlight.current = true
    setRunning(true)
    setError('')
    try {
      const response = await api<Result>('/simulations', input)
      setRunSettings(input)
      setResult(response)
    } catch (failure) {
      setError(message(failure))
    } finally {
      inFlight.current = false
      setRunning(false)
    }
  }, [])
  useEffect(() => { void run(setup.simulation) }, [run, setup])
  const distance = Math.hypot(...settings.source.map((value, axis) => value - settings.listener[axis]))
  const validGeometry = settings.dimensions.every(value => value >= 0.5 && value <= 50)
    && [settings.source, settings.listener].every(coords => coords.every((value, axis) => value > 0 && value < settings.dimensions[axis]))
    && distance >= 0.01
  const stale = runSettings !== null && JSON.stringify(settings) !== JSON.stringify(runSettings)
  return <main className="workspace">
    <SimulationForm settings={settings} setup={setup} onChange={setSettings}
      onRun={() => { void run(settings) }} running={running} error={error} />
    <div className="results">
      <section className="panel room-panel">
        <div className="panel-heading">
          <h2>Room geometry</h2>
          <span className="subtle">3D shoebox</span>
        </div>
        <div className="room-key"><span><i className="source-dot" />Source</span>
          <span><i className="listener-dot" />Listener</span>
          {validGeometry && <span className="distance">{distance.toFixed(2)} m apart</span>}
        </div>
        {validGeometry ? <RoomPlot settings={settings} />
          : <div className="room-plot placeholder">Enter valid room dimensions and positions to preview the geometry.</div>}
      </section>
      <ResponsePanel key={result?.id ?? 'empty'} result={result} stale={stale} />
      <Spectrogram result={result} defaults={setup.stft} />
    </div>
  </main>
}

function App() {
  const [setup, setSetup] = useState<Setup | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setError('')
    void api<Setup>('/settings', undefined, controller.signal).then(setSetup).catch(failure => {
      if (!controller.signal.aborted) setError(message(failure))
    })
    return () => controller.abort()
  }, [attempt])
  return <>
    <header className="app-header">
      <div className="brand">
        <span className="brand-icon" aria-hidden="true"><i /><i /><i /><i /><i /></span>
        <div><h1>RIR Workbench</h1><p>Room impulse response simulator</p></div>
      </div>
      <span className="engine-label">Pyroomacoustics</span>
    </header>
    {setup ? <Workbench setup={setup} />
      : <main className="startup" aria-live="polite">{error
        ? <><p className="error">{error}</p><button onClick={() => setAttempt(attempt + 1)}>Retry connection</button></>
        : <p>Connecting to the simulation engine…</p>}</main>}
  </>
}

createRoot(document.getElementById('root')!).render(<App />)
