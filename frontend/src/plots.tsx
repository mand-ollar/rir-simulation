import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent, ReactNode } from 'react'
import type { Data, Layout, PlotlyHTMLElement } from 'plotly.js'
import type { Result, Simulation, Spectrum } from './types'

type PlotlyModule = typeof import('plotly.js')
type InteractivePlot = PlotlyHTMLElement & {
  _fullLayout?: Layout
  removeListener: (event: 'plotly_relayout', listener: () => void) => void
}
let plotlyModule: Promise<PlotlyModule> | undefined
function loadPlotly() {
  return plotlyModule ??= import('plotly.js-dist-min').then(module => module.default as PlotlyModule)
}

const colors = {
  background: 'rgba(0,0,0,0)',
  grid: '#8a9bb845',
  axis: '#526176',
  source: '#925051',
  listener: '#4e658c',
}

function Plot({ data, layout, name, className = '', onRangeChange }: {
  data: Data[]; layout: Partial<Layout>; name: string; className?: string
  onRangeChange?: (range: [number, number]) => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    const node = host.current
    let current = true
    let observer: ResizeObserver | undefined
    let plotly: PlotlyModule | undefined
    let unsubscribe: (() => void) | undefined
    void loadPlotly().then(async library => {
      if (!current || !node) return
      plotly = library
      const chart = await library.react(node, data, layout, {
        displaylogo: false,
        responsive: true,
        scrollZoom: true,
      })
      if (!current) return
      setError(false)
      if (onRangeChange) {
        // Plotly stores the resolved axis range here, including after autoscale.
        const interactiveChart = chart as InteractivePlot
        const readRange = () => {
          const axis = interactiveChart._fullLayout?.xaxis
          const range = axis?.range
          if (typeof range?.[0] === 'number' && typeof range?.[1] === 'number') {
            onRangeChange([range[0], range[1]])
          }
        }
        readRange()
        chart.on('plotly_relayout', readRange)
        unsubscribe = () => interactiveChart.removeListener('plotly_relayout', readRange)
      }
      observer = new ResizeObserver(() => {
        if (current && node.clientWidth && node.clientHeight) {
          void Promise.resolve(library.Plots.resize(chart as PlotlyHTMLElement)).catch(() => {})
        }
      })
      observer.observe(node)
    }).catch(() => { if (current) setError(true) })
    return () => {
      current = false
      observer?.disconnect()
      unsubscribe?.()
      // react() retains camera/zoom across data updates. Purge on removal only.
      queueMicrotask(() => { if (node && !node.isConnected) plotly?.purge(node) })
    }
  }, [data, layout, onRangeChange])

  return <div className={`plot ${className}`}>
    <div ref={host} aria-label={name} role="img" className="plot-host" />
    {error && <p className="plot-error" role="alert">Could not render {name.toLowerCase()}.</p>}
  </div>
}

const layoutBase: Partial<Layout> = {
  autosize: true,
  paper_bgcolor: colors.background,
  plot_bgcolor: colors.background,
  font: { family: 'system-ui, sans-serif', color: colors.axis, size: 11 },
  hoverlabel: { bgcolor: '#f6f8fc', bordercolor: '#93a2b8', font: { color: '#263247' } },
  showlegend: false,
}
const axisStyle = { gridcolor: colors.grid, zerolinecolor: colors.grid, linecolor: colors.grid, automargin: true }
const ms = (seconds: number) => seconds * 1000

export function RoomPlot({ settings }: { settings: Simulation }) {
  const data = useMemo<Data[]>(() => {
    const [width, depth, height] = settings.dimensions
    const x = [0, width, width, 0, 0, width, width, 0]
    const y = [0, 0, depth, depth, 0, 0, depth, depth]
    const z = [0, 0, 0, 0, height, height, height, height]
    const edges = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]]
    const line = (values: number[]) => edges.flatMap(([a, b]) => [values[a], values[b], NaN])
    return [
      {
        type: 'mesh3d', x, y, z, i: new Uint32Array([0, 0, 0, 0, 0, 0]), j: new Uint32Array([1, 2, 1, 5, 3, 7]),
        k: new Uint32Array([2, 3, 5, 4, 7, 4]), color: '#879cbb', opacity: 0.23, hoverinfo: 'skip',
      },
      {
        type: 'scatter3d', mode: 'lines', x: line(x), y: line(y), z: line(z),
        line: { color: '#6e819d', width: 3 }, hoverinfo: 'skip',
      },
      {
        type: 'scatter3d', mode: 'lines', x: [settings.source[0], settings.listener[0]],
        y: [settings.source[1], settings.listener[1]], z: [settings.source[2], settings.listener[2]],
        line: { color: '#94777b', width: 2, dash: 'dash' }, hoverinfo: 'skip',
      },
      ...([['Source', settings.source, colors.source], ['Listener', settings.listener, colors.listener]] as const)
        .map(([name, point, color]): Data => ({
          type: 'scatter3d', mode: 'markers', name, x: [point[0]], y: [point[1]], z: [point[2]],
          marker: { size: 7, color, line: { color: '#f8faff', width: 0.8 } },
          hovertemplate: name + '<br>X %{x:.2f} m<br>Y %{y:.2f} m<br>Z %{z:.2f} m<extra></extra>',
        })),
    ]
  }, [settings.dimensions, settings.source, settings.listener])
  const layout = useMemo<Partial<Layout>>(() => ({
    ...layoutBase,
    margin: { l: 0, r: 0, b: 3, t: 0 },
    uirevision: 'room',
    scene: {
      aspectmode: 'data',
      camera: { eye: { x: 1.55, y: 1.65, z: 1.1 } },
      xaxis: { ...axisStyle, title: { text: 'X (m)' }, showbackground: false, nticks: 6 },
      yaxis: { ...axisStyle, title: { text: 'Y (m)' }, showbackground: false, nticks: 6 },
      zaxis: { ...axisStyle, title: { text: 'Z (m)' }, showbackground: false, nticks: 5 },
    },
  }), [])
  return <Plot data={data} layout={layout} name="Interactive room geometry" className="room-plot" />
}

const waveformMargin = { l: 48, r: 17, b: 32, t: 25 }

export function WaveformPlot({ result, position, onSeek, children }: {
  result: Result; position: number; onSeek?: (seconds: number) => void; children: ReactNode
}) {
  const [viewport, setViewport] = useState<[number, number]>([0, ms(result.duration)])
  const seekGesture = useRef<AbortController | null>(null)
  const wave = useRef<HTMLDivElement>(null)
  const data = useMemo<Data[]>(() => [{
    x: result.waveform.time.map(ms), y: result.waveform.amplitude,
    type: 'scatter', mode: 'lines', line: { color: colors.listener, width: 1.15 },
    hovertemplate: '%{x:.3f} ms<br>%{y:.5g}<extra></extra>',
  }], [result])
  const layout = useMemo<Partial<Layout>>(() => ({
    ...layoutBase,
    uirevision: result.id,
    margin: { ...waveformMargin, autoexpand: false },
    xaxis: { ...axisStyle, automargin: false, range: [0, ms(result.duration)], ticksuffix: ' ms', nticks: 6 },
    yaxis: { ...axisStyle, automargin: false, nticks: 5 },
  }), [result.duration, result.id])
  const onRangeChange = useCallback((range: [number, number]) => {
    setViewport(previous => previous[0] === range[0] && previous[1] === range[1] ? previous : range)
  }, [])

  useEffect(() => () => seekGesture.current?.abort(), [])

  function plotOffset(event: { clientX: number; clientY: number }) {
    const bounds = wave.current?.getBoundingClientRect()
    if (!bounds) return
    const { l, r, t, b } = waveformMargin
    const x = event.clientX - bounds.left - l
    const y = event.clientY - bounds.top - t
    const width = bounds.width - l - r
    if (x >= 0 && x <= width && y >= 0 && y <= bounds.height - t - b && width > 0) return x / width
  }

  const [start, end] = viewport
  const playhead = (ms(position) - start) / (end - start)
  function beginSeek(event: PointerEvent<HTMLDivElement>) {
    if (!onSeek || !event.isPrimary || event.button !== 0 || (event.target as Element).closest('.modebar')
      || plotOffset(event) === undefined) return
    const { pointerId, clientX, clientY } = event
    seekGesture.current?.abort()
    const gesture = new AbortController()
    seekGesture.current = gesture
    // Plotly puts a drag surface above the chart until the pointer is released.
    // Capture the release at window level and leave drag-to-zoom to Plotly.
    window.addEventListener('pointerup', release => {
      if (release.pointerId !== pointerId) return
      gesture.abort()
      if (Math.hypot(release.clientX - clientX, release.clientY - clientY) > 5) return
      const offset = plotOffset(release)
      if (offset !== undefined) onSeek((start + offset * (end - start)) / 1000)
    }, { capture: true, signal: gesture.signal })
    window.addEventListener('pointercancel', cancel => {
      if (cancel.pointerId === pointerId) gesture.abort()
    }, { capture: true, signal: gesture.signal })
  }

  return <div ref={wave} className="waveform-timeline" onPointerDownCapture={beginSeek}>
    <Plot data={data} layout={layout} name="Impulse response waveform (amplitude versus time)" className="waveform-plot"
      onRangeChange={onRangeChange} />
    <div className="waveform-markers" aria-hidden="true" style={{
      top: waveformMargin.t, right: waveformMargin.r, bottom: waveformMargin.b, left: waveformMargin.l,
    }}>
      {playhead >= 0 && playhead <= 1 && <i className="waveform-playhead" style={{ left: `${playhead * 100}%` }} />}
    </div>
    {children}
  </div>
}

export type FrequencyScale = 'linear' | 'log'
export type ColorScale = 'slate' | 'magma' | 'viridis' | 'cividis'

export const defaultColorScale: ColorScale = 'viridis'

const spectrumColors: Record<ColorScale, string | [number, string][]> = {
  slate: [
    [0, '#f1f4f8'], [0.2, '#dce4f0'], [0.4, '#b0bfd5'],
    [0.6, '#7f94b4'], [0.8, '#50698e'], [1, '#293b58'],
  ],
  magma: [
    [0, '#070612'], [0.2, '#30114c'], [0.4, '#751a62'],
    [0.6, '#c74464'], [0.8, '#f58a66'], [1, '#f9e6a3'],
  ],
  viridis: 'Viridis',
  cividis: 'Cividis',
}

export function SpectrumPlot({ spectrum, scale, palette, range, resultId }: {
  spectrum: Spectrum; scale: FrequencyScale; palette: ColorScale; range: number; resultId: string
}) {
  const data = useMemo<Data[]>(() => {
    const start = scale === 'log' ? 1 : 0
    const z = spectrum.db.slice(start)
    let peak = -240
    for (const row of z) for (const value of row) peak = Math.max(peak, value)
    // Leave a nonzero color scale for an entirely silent response.
    const top = peak > -240 ? peak : 0
    return [{
      type: 'heatmap', x: spectrum.time.map(ms), y: spectrum.frequency.slice(start), z,
      colorscale: spectrumColors[palette],
      zmin: top - range, zmax: top,
      colorbar: { title: { text: 'dB', side: 'right' }, thickness: 10, outlinewidth: 0, len: 0.85 },
      hovertemplate: '%{x:.2f} ms<br>%{y:.1f} Hz<br>%{z:.1f} dB<extra></extra>',
    }]
  }, [spectrum, scale, palette, range])
  const layout = useMemo<Partial<Layout>>(() => ({
    ...layoutBase,
    uirevision: resultId + scale,
    margin: { l: 62, r: 15, b: 43, t: 26 },
    xaxis: { ...axisStyle, title: { text: 'Time (ms)', standoff: 9 } },
    yaxis: { ...axisStyle, type: scale, title: { text: 'Frequency (Hz)', standoff: 8 } },
  }), [resultId, scale])
  return <Plot data={data} layout={layout} name="STFT spectrogram" className="spectrum-plot" />
}
