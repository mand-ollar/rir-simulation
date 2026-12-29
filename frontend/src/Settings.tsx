import { useId, useState } from 'react'
import type { Directivity, Material, MaterialValue, Pattern, Preset, Ray, Setup, Simulation, Vector, Wall } from './types'

type NumberProps = {
  label: string
  value: number | null
  min: number
  max: number
  onChange: (value: number) => void
  defaultValue?: number | null
  step?: number | 'any'
  unit?: string
  help?: string
  optional?: boolean
  stacked?: boolean
}

export function NumberField({
  label, value, min, max, onChange, defaultValue, step = 'any', unit, help, optional, stacked,
}: NumberProps) {
  const id = useId()
  const defaultText = defaultValue === null ? 'Auto' : defaultValue
  const formatBound = (number: number) => number > 0 && number < 0.00001
    ? number.toExponential() : number.toLocaleString('en-US', { maximumSignificantDigits: 12 })
  const range = `${formatBound(min)}–${formatBound(max)}`
  const details = [`${range} ${unit ?? ''}`.trim(), defaultText === undefined ? '' : `Default ${defaultText}`, help]
    .filter(Boolean).join(' · ')
  return (
    <div className={stacked ? 'number-field number-stacked' : 'number-field'} title={details}>
      <label htmlFor={id}>{label}</label>
      <span className="number-value">
        <input id={id} type="number" value={value === null || Number.isNaN(value) ? '' : value}
          min={min} max={max} step={step} placeholder={optional ? 'Auto' : undefined}
          required={!optional} aria-describedby={id + '-detail'} onChange={event => onChange(event.target.valueAsNumber)} />
        {unit && <span className="number-unit" aria-hidden="true">{unit}</span>}
      </span>
      <small className="setting-detail" id={id + '-detail'}>{details}</small>
    </div>
  )
}

export function SettingsActions({ showLimits, onToggleLimits, onReset }: {
  showLimits: boolean; onToggleLimits: () => void; onReset: () => void
}) {
  return <div className="settings-actions">
    <button type="button" className="quiet-button" aria-pressed={showLimits}
      title="Show parameter ranges and defaults" onClick={onToggleLimits}>Limits</button>
    <button type="button" className="quiet-button" title="Restore default values" onClick={onReset}>Reset</button>
  </div>
}

function Toggle({ label, checked, onChange, help, defaultOn = false }: {
  label: string; checked: boolean; onChange: (checked: boolean) => void; help: string; defaultOn?: boolean
}) {
  const id = useId()
  const details = `${help} · Default ${defaultOn ? 'on' : 'off'}`
  return <div className="toggle" title={details}>
    <label htmlFor={id}>{label}</label>
    <input id={id} type="checkbox" checked={checked} aria-describedby={id + '-detail'}
      onChange={event => onChange(event.target.checked)} />
    <small className="setting-detail" id={id + '-detail'}>{details}</small>
  </div>
}

function VectorFields({ title, value, limits, fallback, onChange }: {
  title: string; value: Vector; limits?: Vector; fallback: Vector; onChange: (value: Vector) => void
}) {
  const labels = limits ? ['X', 'Y', 'Z'] : ['Width', 'Depth', 'Height']
  return <fieldset className="vector-field">
    <legend>{title}</legend>
    <div className="fields three">
      {labels.map((label, axis) =>
        <NumberField key={label} label={label} value={value[axis]} defaultValue={fallback[axis]} stacked
          unit="m" min={limits ? 0 : 0.5} max={limits ? limits[axis] || 50 : 50}
          onChange={next => {
            const coordinates: Vector = [...value]
            coordinates[axis] = next
            onChange(coordinates)
          }} />)}
    </div>
  </fieldset>
}

export function OctaveFields({ bands, value, onChange }: {
  bands: number[]; value: number[]; onChange: (value: number[]) => void
}) {
  return <div className="fields three">
    {bands.map((band, index) =>
      <NumberField key={band} label={`${band} Hz`} value={value[index]} min={0} max={1} stacked
        onChange={next => onChange(value.map((coefficient, i) => i === index ? next : coefficient))} />)}
  </div>
}

function MaterialField({ property, presets, bands, value, onChange }: {
  property: keyof Material; presets: Record<string, Preset>; bands: number[];
  value: MaterialValue; onChange: (value: MaterialValue) => void
}) {
  const mode = typeof value === 'number' ? 'flat' : Array.isArray(value) ? 'octaves' : 'preset'
  const initial = property === 'absorption' ? 0.2 : 0
  const name = property === 'absorption' ? 'Absorption' : 'Scattering'
  const preset = typeof value === 'string' ? presets[value] : undefined
  const keys = Object.keys(presets).sort()
  return <div className="material-field">
    <label className="field">
      <span>{name} mode</span>
      <select value={mode} onChange={event => {
        const next = event.target.value
        if (next === 'flat') onChange(initial)
        if (next === 'octaves') onChange(bands.map(() => typeof value === 'number' ? value : initial))
        if (next === 'preset') onChange(property === 'absorption' ? 'hard_surface' : 'no_scattering')
      }}>
        <option value="flat">Broadband coefficient</option>
        <option value="octaves">Octave coefficients</option>
        <option value="preset">Material preset</option>
      </select>
      <small className="setting-detail">Default broadband{property === 'scattering' ? ' · Ray tracing only' : ''}</small>
    </label>
    {typeof value === 'number' &&
      <NumberField label={name} value={value} min={0} max={1} defaultValue={initial} onChange={onChange} />}
    {Array.isArray(value) && <OctaveFields bands={bands} value={value} onChange={onChange} />}
    {typeof value === 'string' && <label className="field">
      <span>{name} preset</span>
      <select value={value} onChange={event => onChange(event.target.value)}>
        {keys.map(key => <option key={key} value={key}>{key.replaceAll('_', ' ')}</option>)}
      </select>
      {preset && <small>{preset.description} · {preset.coeffs.map((c, index) =>
        preset.center_freqs?.[index] === undefined ? c : `${preset.center_freqs[index]} Hz: ${c}`).join(' / ')}</small>}
    </label>}
  </div>
}

function DirectionFields({ title, value, onChange }: {
  title: string; value: Directivity; onChange: (value: Directivity) => void
}) {
  return <fieldset>
    <legend>{title}</legend>
    <label className="field"><span>Pattern</span>
      <select value={value.pattern} onChange={event => onChange({ ...value, pattern: event.target.value as Pattern })}>
        <option value="omni">Omnidirectional</option>
        <option value="subcardioid">Subcardioid</option>
        <option value="cardioid">Cardioid</option>
        <option value="hypercardioid">Hypercardioid</option>
        <option value="figure8">Figure eight</option>
      </select><small className="setting-detail">Default omnidirectional</small>
    </label>
    <div className="fields two">
      {value.pattern !== 'omni' && <>
        <NumberField label="Azimuth" value={value.azimuth} min={-180} max={180} unit="°"
          defaultValue={0} onChange={azimuth => onChange({ ...value, azimuth })} />
        <NumberField label="Elevation" value={value.elevation} min={-90} max={90} unit="°"
          defaultValue={0} onChange={elevation => onChange({ ...value, elevation })} />
      </>}
      <NumberField label="Linear gain" value={value.gain} min={0} max={10} defaultValue={1}
        onChange={gain => onChange({ ...value, gain })} />
    </div>
  </fieldset>
}

const wallLabels: Record<Wall, string> = {
  west: 'West · X min', east: 'East · X max', south: 'South · Y min', north: 'North · Y max',
  floor: 'Floor · Z min', ceiling: 'Ceiling · Z max',
}
const automatic = (value: number) => Number.isNaN(value) ? null : value

const rayFields: { key: keyof Ray; label: string; min: number; max: number; unit?: string; integer?: boolean }[] = [
  { key: 'n_rays', label: 'Ray count', min: 1, max: 100000, integer: true },
  { key: 'receiver_radius', label: 'Receiver radius', min: 0.01, max: 2, unit: 'm' },
  { key: 'energy_thres', label: 'Energy threshold', min: 1e-12, max: 1 },
  { key: 'time_thres', label: 'Max travel time', min: 0.01, max: 10, unit: 's' },
  { key: 'hist_bin_size', label: 'Histogram bin', min: 0.001, max: 0.1, unit: 's' },
  { key: 'receiver_n_directions', label: 'Receiver directions', min: 1, max: 720, integer: true },
]

export function SimulationForm({ settings, setup, onChange, onRun, running, error }: {
  settings: Simulation; setup: Setup; onChange: (settings: Simulation) => void
  onRun: () => void; running: boolean; error: string
}) {
  const [wall, setWall] = useState<Wall>('west')
  const [showLimits, setShowLimits] = useState(false)
  const defaults = setup.simulation
  function set<K extends keyof Simulation>(key: K, value: Simulation[K]) {
    onChange({ ...settings, [key]: value })
  }
  function materialInputs(value: Material, change: (value: Material) => void) {
    return (['absorption', 'scattering'] as const).map(property => <MaterialField key={property}
      property={property} presets={setup.presets[property]} bands={setup.bands}
      value={value[property]} onChange={next => change({ ...value, [property]: next })} />)
  }
  return <form className={`panel settings${showLimits ? ' show-limits' : ''}`} onInvalid={event => {
    const target = event.target
    if (target instanceof HTMLElement) {
      const details = target.closest('details')
      if (details) details.open = true
    }
  }} onSubmit={event => { event.preventDefault(); onRun() }}>
    <div className="panel-heading"><h2>Simulation setup</h2>
      <SettingsActions showLimits={showLimits} onToggleLimits={() => setShowLimits(value => !value)}
        onReset={() => onChange(defaults)} />
    </div>
    <div className="settings-body">
      <VectorFields title="Room dimensions" value={settings.dimensions} fallback={defaults.dimensions}
        onChange={value => set('dimensions', value)} />
      <VectorFields title="Source position" value={settings.source} limits={settings.dimensions}
        fallback={defaults.source} onChange={value => set('source', value)} />
      <VectorFields title="Listener position" value={settings.listener} limits={settings.dimensions}
        fallback={defaults.listener} onChange={value => set('listener', value)} />
      <p className="hint setting-detail">Positions must be inside the room and at least 0.01 m apart.</p>
      <fieldset><legend>Acoustics</legend>
        <div className="fields two">
          <NumberField label="Sample rate" value={settings.sample_rate} min={8000} max={96000}
            step={1} unit="Hz" defaultValue={defaults.sample_rate} onChange={value => set('sample_rate', value)} />
          <NumberField label="Reflection order" value={settings.max_order} min={settings.ray_tracing ? -1 : 0} max={40} step={1}
            help={settings.ray_tracing ? "−1 runs ray tracing only" : "0 is the direct path only"}
            defaultValue={defaults.max_order} onChange={value => set('max_order', value)} />
        </div>
        {typeof settings.material.absorption === 'number' &&
          <NumberField label="Wall absorption" value={settings.material.absorption} min={0} max={1}
            defaultValue={0.2} onChange={absorption => set('material', { ...settings.material, absorption })} />}
        <Toggle label="Hybrid ray tracing" checked={settings.ray_tracing} defaultOn={defaults.ray_tracing}
          onChange={value => onChange({
            ...settings, ray_tracing: value, max_order: !value && settings.max_order === -1 ? 0 : settings.max_order,
          })} help="Adds a diffuse tail to the image-source reflections" />
      </fieldset>
    </div>
    <details className="advanced">
      <summary>Advanced settings</summary>
      <div className="settings-body">
        <fieldset><legend>Wall materials</legend>
          {materialInputs(settings.material, value => set('material', value))}
          <label className="field"><span>Wall override</span>
            <select value={wall} onChange={event => setWall(event.target.value as Wall)}>
              {setup.walls.map(item => <option key={item} value={item}>
                {wallLabels[item]}{settings.walls?.[item] ? ' · custom' : ''}
              </option>)}
            </select>
          </label>
          <label className="toggle">
            <span>Use custom material for {wall}</span>
            <input type="checkbox" checked={Boolean(settings.walls?.[wall])} onChange={event => {
              const walls = { ...settings.walls }
              if (event.target.checked) walls[wall] = settings.material
              else delete walls[wall]
              set('walls', walls)
            }} />
          </label>
          {settings.walls?.[wall] && materialInputs(settings.walls[wall], value =>
            set('walls', { ...settings.walls, [wall]: value }))}
        </fieldset>
        <fieldset><legend>Atmosphere</legend>
          <div className="fields two">
            <NumberField label="Temperature" value={settings.temperature} min={-20} max={50}
              unit="°C" optional defaultValue={null} onChange={value => set('temperature', automatic(value))} />
            <NumberField label="Relative humidity" value={settings.humidity} min={0} max={100}
              unit="%" optional defaultValue={null} onChange={value => set('humidity', automatic(value))} />
            <NumberField label="Sound speed" value={settings.sound_speed} min={300} max={380}
              unit="m/s" optional defaultValue={null}
              help="Overrides the speed calculated from atmospheric settings"
              onChange={value => set('sound_speed', automatic(value))} />
          </div>
          <Toggle label="Air absorption" checked={settings.air_absorption}
            onChange={value => set('air_absorption', value)} help="Frequency-dependent attenuation" />
          {settings.air_absorption && <>
            <Toggle label="Custom air coefficients" checked={settings.air_coefficients !== null}
              onChange={value => set('air_coefficients', value ? setup.bands.map(() => 0) : null)}
              help="Energy attenuation per meter by octave" />
            {settings.air_coefficients && <OctaveFields bands={setup.bands} value={settings.air_coefficients}
              onChange={value => set('air_coefficients', value)} />}
          </>}
        </fieldset>
        <fieldset><legend>Simulation methods</legend>
          <Toggle label="Randomized image sources" checked={settings.use_rand_ism}
            onChange={value => set('use_rand_ism', value)} help="Perturb image-source positions" />
          {settings.use_rand_ism && <NumberField label="Max displacement" value={settings.max_rand_disp}
            min={0} max={0.5} unit="m" defaultValue={defaults.max_rand_disp} onChange={value => set('max_rand_disp', value)} />}
          <Toggle label="Minimum-phase filters" checked={settings.min_phase}
            onChange={value => set('min_phase', value)} help="For multiband image-source responses" />
          <Toggle label="RIR high-pass filter" checked={settings.highpass} defaultOn
            onChange={value => set('highpass', value)} help="Pyroomacoustics post-filter" />
          {settings.highpass && <NumberField label="High-pass cutoff" value={settings.highpass_cutoff}
            min={1} max={1000} unit="Hz" defaultValue={defaults.highpass_cutoff}
            onChange={value => set('highpass_cutoff', value)} />}
          {settings.ray_tracing && <div className="fields two">
            {rayFields.map(({ key, integer, ...config }) =>
              <NumberField key={key} {...config} unit={config.unit} step={integer ? 1 : 'any'}
                value={settings.ray[key]} defaultValue={defaults.ray[key]} optional={key === 'n_rays'}
                onChange={value => set('ray', { ...settings.ray, [key]: key === 'n_rays' ? automatic(value) : value })} />)}
          </div>}
          <NumberField label="Random seed" value={settings.seed} min={0} max={4294967295} step={1}
            optional defaultValue={defaults.seed} help="Repeat randomized simulations"
            onChange={value => set('seed', automatic(value))} />
        </fieldset>
        <DirectionFields title="Source directivity" value={settings.source_directivity}
          onChange={value => set('source_directivity', value)} />
        <DirectionFields title="Listener directivity" value={settings.listener_directivity}
          onChange={value => set('listener_directivity', value)} />
      </div>
    </details>
    <div className="run-area">
      {error && <p className="error" role="alert">{error}</p>}
      <button type="submit" disabled={running} className="run-button">
        {running ? 'Simulating…' : 'Run simulation'}
      </button>
    </div>
  </form>
}
