from dataclasses import dataclass
from math import dist, floor, pi

import numpy as np
import pyroomacoustics as pra
from scipy import fft, signal

from .settings import BANDS, WALLS, DirectivitySettings, SimulationSettings, StftSettings

PATTERNS = {
    "subcardioid": pra.directivities.SubCardioid,
    "cardioid": pra.directivities.Cardioid,
    "hypercardioid": pra.directivities.HyperCardioid,
    "figure8": pra.directivities.FigureEight,
}
ABSORPTION_PRESETS = pra.parameters.materials_absorption_table
SCATTERING_PRESETS = pra.parameters.materials_scattering_table


@dataclass(frozen=True)
class Rir:
    samples: np.ndarray
    sample_rate: int
    direct_time: float
    filter_delay: float
    sound_speed: float

    def waveform(self):
        if self.samples.size <= 6000:
            indices = np.arange(self.samples.size)
        else:
            # Preserve the extrema in each bucket, in time order.
            edges = np.linspace(0, self.samples.size, 3001, dtype=int)
            indices = []
            for start, end in zip(edges[:-1], edges[1:]):
                bucket = self.samples[start:end]
                indices.extend(sorted({start + int(bucket.argmin()), start + int(bucket.argmax())}))
            indices = np.array(indices)
        return {
            "time": (indices / self.sample_rate).tolist(),
            "amplitude": self.samples[indices].tolist(),
        }


def material_value(value, presets):
    if isinstance(value, list):
        return {"coeffs": value, "center_freqs": list(BANDS)}
    if isinstance(value, str) and value not in presets:
        raise ValueError(f"Unknown material preset: {value}.")
    return value


def directivity(settings: DirectivitySettings):
    if settings.pattern == "omni":
        if settings.gain == 1:
            return None
        return pra.directivities.Omnidirectional(gain=settings.gain)
    orientation = pra.directivities.DirectionVector(
        azimuth=settings.azimuth, colatitude=90 - settings.elevation, degrees=True
    )
    return PATTERNS[settings.pattern](orientation, gain=settings.gain)


def compute_rir(settings: SimulationSettings) -> Rir:
    materials = {}
    for name in WALLS:
        wall = (settings.walls or {}).get(name, settings.material)
        materials[name] = pra.Material(
            energy_absorption=material_value(wall.absorption, ABSORPTION_PRESETS),
            scattering=material_value(wall.scattering, SCATTERING_PRESETS),
        )

    room = pra.ShoeBox(
        settings.dimensions,
        fs=settings.sample_rate,
        max_order=settings.max_order,
        materials=materials,
        temperature=settings.temperature,
        humidity=settings.humidity,
        air_absorption=settings.air_absorption and settings.air_coefficients is None,
        use_rand_ism=settings.use_rand_ism,
        max_rand_disp=settings.max_rand_disp,
        min_phase=settings.min_phase,
    )
    if settings.sound_speed is not None:
        room.set_sound_speed(settings.sound_speed)
    if settings.air_absorption and settings.air_coefficients is not None:
        room.set_air_absorption(coefficients=settings.air_coefficients, center_freqs=list(BANDS))
    if settings.ray_tracing:
        ray_options = settings.ray.model_dump()
        if settings.ray.n_rays is None:
            radius = settings.ray.receiver_radius
            bin_duration = floor(settings.sample_rate * settings.ray.hist_bin_size) / settings.sample_rate
            n_rays = max(1, int(20 * room.get_volume() / (pi * radius**2 * room.c * bin_duration)))
            if n_rays > 100_000:
                raise ValueError("Automatic ray count exceeds 100,000. Enter a ray count or increase the receiver radius.")
            ray_options["n_rays"] = n_rays
        room.set_ray_tracing(**ray_options)
    if settings.use_rand_ism or settings.ray_tracing:
        pra.random.seed(settings.seed)

    # A zero directivity gain produces a silent channel. Use unit gain for the
    # simulation and apply both scalar gains to the accumulated response.
    source = settings.source_directivity
    listener = settings.listener_directivity
    room.add_source(settings.source, directivity=directivity(source.model_copy(update={"gain": 1})))
    room.add_microphone(settings.listener, directivity=directivity(listener.model_copy(update={"gain": 1})))
    filter_enabled = pra.constants.get("rir_hpf_enable")
    filter_cutoff = pra.constants.get("rir_hpf_fc")
    try:
        pra.constants.set("rir_hpf_enable", settings.highpass)
        pra.constants.set("rir_hpf_fc", settings.highpass_cutoff)
        room.compute_rir()
    finally:
        pra.constants.set("rir_hpf_enable", filter_enabled)
        pra.constants.set("rir_hpf_fc", filter_cutoff)
    samples = np.asarray(room.rir[0][0], dtype=np.float64) * (source.gain * listener.gain)
    if samples.size == 0 or not np.all(np.isfinite(samples)):
        raise ValueError("The simulation did not produce a finite impulse response.")
    return Rir(
        samples=samples,
        sample_rate=room.fs,
        direct_time=dist(settings.source, settings.listener) / room.c,
        filter_delay=(pra.constants.get("frac_delay_length") // 2) / room.fs,
        sound_speed=room.c,
    )


def spectrogram(rir: Rir, settings: StftSettings):
    length = settings.window_length
    half_window = length // 2
    # Center the first window at t=0 and align every center to the requested hop.
    padded = np.pad(rir.samples, (half_window, length - half_window - 1))
    frame_count = (rir.samples.size - 1) // settings.hop_length + 1
    frequency = fft.rfftfreq(settings.fft_size, 1 / rir.sample_rate)
    # Bound the response size while keeping the requested FFT and frame alignment.
    display_count = min(frame_count, 1200, 300_000 // frequency.size)
    centers = np.linspace(0, frame_count - 1, display_count, dtype=int) * settings.hop_length
    window = signal.get_window(settings.window, length, fftbins=True)
    frames = np.lib.stride_tricks.sliding_window_view(padded, length)[centers]
    magnitude = np.abs(fft.rfft(frames * window, n=settings.fft_size, axis=-1)).T
    db = 20 * np.log10(np.maximum(magnitude / window.sum(), 1e-12))
    return {
        "time": (centers / rir.sample_rate).tolist(),
        "frequency": frequency.tolist(),
        "db": db.round(3).tolist(),
        "frames": frame_count,
    }
