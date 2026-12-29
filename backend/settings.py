from math import dist
from typing import Annotated, Literal, NamedTuple

from pydantic import BaseModel, ConfigDict, Field, model_validator

AXES = ("x", "y", "z")
WALLS = ("west", "east", "south", "north", "floor", "ceiling")
BANDS = (125, 250, 500, 1000, 2000, 4000)


class Bounds(NamedTuple):
    minimum: float
    maximum: float


DIMENSIONS = Bounds(0.5, 50)
SAMPLE_RATE = Bounds(8000, 96000)
MAX_ORDER = Bounds(-1, 40)
Coefficient = Annotated[float, Field(ge=0, le=1)]
Octaves = Annotated[list[Coefficient], Field(min_length=len(BANDS), max_length=len(BANDS))]
MaterialValue = Coefficient | Octaves | Annotated[str, Field(min_length=1, max_length=120)]
DirectivityPattern = Literal["omni", "subcardioid", "cardioid", "hypercardioid", "figure8"]


class Settings(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class MaterialSettings(Settings):
    absorption: MaterialValue = 0.2
    scattering: MaterialValue = 0.0


class DirectivitySettings(Settings):
    pattern: DirectivityPattern = "omni"
    azimuth: float = Field(0, ge=-180, le=180)
    elevation: float = Field(0, ge=-90, le=90)
    gain: float = Field(1, ge=0, le=10)


class RaySettings(Settings):
    n_rays: int | None = Field(None, ge=1, le=100_000)
    receiver_radius: float = Field(0.5, ge=0.01, le=2)
    energy_thres: float = Field(1e-7, ge=1e-12, le=1)
    time_thres: float = Field(2, ge=0.01, le=10)
    hist_bin_size: float = Field(0.004, ge=0.001, le=0.1)
    receiver_n_directions: int = Field(720, ge=1, le=720)


class SimulationSettings(Settings):
    dimensions: tuple[float, float, float] = (6.0, 5.0, 3.0)
    source: tuple[float, float, float] = (1.5, 1.5, 1.5)
    listener: tuple[float, float, float] = (4.5, 3.5, 1.5)
    sample_rate: int = Field(48000, ge=SAMPLE_RATE.minimum, le=SAMPLE_RATE.maximum)
    max_order: int = Field(30, ge=MAX_ORDER.minimum, le=MAX_ORDER.maximum)
    material: MaterialSettings = Field(default_factory=MaterialSettings)
    walls: dict[Literal["west", "east", "south", "north", "floor", "ceiling"], MaterialSettings] | None = None
    temperature: float | None = Field(None, ge=-20, le=50)
    humidity: float | None = Field(None, ge=0, le=100)
    sound_speed: float | None = Field(None, ge=300, le=380)
    air_absorption: bool = False
    air_coefficients: Octaves | None = None
    use_rand_ism: bool = False
    max_rand_disp: float = Field(0.08, ge=0, le=0.5)
    min_phase: bool = False
    highpass: bool = True
    highpass_cutoff: float = Field(10, ge=1, le=1000)
    ray_tracing: bool = False
    ray: RaySettings = Field(default_factory=RaySettings)
    seed: int | None = Field(None, ge=0, le=2**32 - 1)
    source_directivity: DirectivitySettings = Field(default_factory=DirectivitySettings)
    listener_directivity: DirectivitySettings = Field(default_factory=DirectivitySettings)

    @model_validator(mode="after")
    def validate_geometry_and_ray_budget(self):
        for axis, size, source, listener in zip(AXES, self.dimensions, self.source, self.listener):
            if not DIMENSIONS.minimum <= size <= DIMENSIONS.maximum:
                raise ValueError(f"Room {axis.upper()} must be between 0.5 and 50 m.")
            if not 0 < source < size or not 0 < listener < size:
                raise ValueError(f"Source and listener {axis.upper()} must be strictly inside the room (0–{size:g} m).")
        if dist(self.source, self.listener) < 0.01:
            raise ValueError("Source and listener must be at least 0.01 m apart.")
        if self.max_order == -1 and not self.ray_tracing:
            raise ValueError('Order −1 requires ray tracing.')
        if self.ray_tracing:
            if self.ray.hist_bin_size > self.ray.time_thres:
                raise ValueError("Histogram bin size must not exceed ray travel time.")
            if self.listener_directivity.pattern != "omni" and (
                self.ray.receiver_n_directions * self.ray.time_thres / self.ray.hist_bin_size > 500_000
            ):
                raise ValueError("For directional ray tracing, decrease travel time/directions or increase the histogram bin size.")
        return self


class StftSettings(Settings):
    fft_size: int = Field(1024, ge=32, le=16384)
    window_length: int = Field(1024, ge=8, le=16384)
    hop_length: int = Field(256, ge=1, le=16384)
    window: Literal["hann", "hamming", "blackman", "blackmanharris", "flattop", "bartlett", "boxcar"] = "hann"

    @model_validator(mode="after")
    def validate_lengths(self):
        if self.hop_length > self.window_length or self.window_length > self.fft_size:
            raise ValueError("Use hop length ≤ window length ≤ FFT size.")
        return self
