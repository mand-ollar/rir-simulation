export type Vector = [number, number, number]
export type Wall = 'west' | 'east' | 'south' | 'north' | 'floor' | 'ceiling'
export type MaterialValue = number | number[] | string
export type Material = { absorption: MaterialValue; scattering: MaterialValue }
export type Pattern = 'omni' | 'subcardioid' | 'cardioid' | 'hypercardioid' | 'figure8'
export type Directivity = { pattern: Pattern; azimuth: number; elevation: number; gain: number }
export type Ray = {
  n_rays: number | null
  receiver_radius: number
  energy_thres: number
  time_thres: number
  hist_bin_size: number
  receiver_n_directions: number
}
export type Simulation = {
  dimensions: Vector
  source: Vector
  listener: Vector
  sample_rate: number
  max_order: number
  material: Material
  walls: Partial<Record<Wall, Material>> | null
  temperature: number | null
  humidity: number | null
  sound_speed: number | null
  air_absorption: boolean
  air_coefficients: number[] | null
  use_rand_ism: boolean
  max_rand_disp: number
  min_phase: boolean
  highpass: boolean
  highpass_cutoff: number
  ray_tracing: boolean
  ray: Ray
  seed: number | null
  source_directivity: Directivity
  listener_directivity: Directivity
}
export type Stft = {
  fft_size: number
  window_length: number
  hop_length: number
  window: 'hann' | 'hamming' | 'blackman' | 'blackmanharris' | 'flattop' | 'bartlett' | 'boxcar'
}
export type Preset = { description: string; coeffs: number[]; center_freqs?: number[] }
export type Setup = {
  simulation: Simulation
  stft: Stft
  walls: Wall[]
  bands: number[]
  presets: Record<keyof Material, Record<string, Preset>>
}
export type Result = {
  id: string
  sample_rate: number
  samples: number
  duration: number
  direct_time: number
  filter_delay: number
  sound_speed: number
  peak: number
  waveform: { time: number[]; amplitude: number[] }
}
export type Spectrum = { time: number[]; frequency: number[]; db: number[][]; frames: number }
