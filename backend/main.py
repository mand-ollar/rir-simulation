from collections import OrderedDict
from io import BytesIO
from pathlib import Path
from threading import Lock
from uuid import UUID, uuid4

import numpy as np
from fastapi import FastAPI, HTTPException, Response
from fastapi.staticfiles import StaticFiles
from scipy.io import wavfile

from .engine import ABSORPTION_PRESETS, SCATTERING_PRESETS, Rir, compute_rir, spectrogram
from .settings import BANDS, WALLS, RaySettings, SimulationSettings, StftSettings

app = FastAPI(title="RIR Workbench")
simulation_lock = Lock()
cache_lock = Lock()
cache: OrderedDict[UUID, Rir] = OrderedDict()


def get_rir(result_id: UUID) -> Rir:
    with cache_lock:
        result = cache.get(result_id)
        if result is None:
            raise HTTPException(404, "This RIR has expired. Run the simulation again.")
        cache.move_to_end(result_id)
        return result


@app.get("/api/settings")
def settings():
    return {
        "simulation": SimulationSettings(
            max_order=3, ray_tracing=True, ray=RaySettings(n_rays=24_000), seed=42,
        ),
        "stft": StftSettings(),
        "bands": BANDS,
        "walls": WALLS,
        "presets": {"absorption": ABSORPTION_PRESETS, "scattering": SCATTERING_PRESETS},
    }


@app.post("/api/simulations")
def simulate(settings: SimulationSettings):
    try:
        # pyroomacoustics uses process-wide random state for the ISM and ray tracer.
        with simulation_lock:
            rir = compute_rir(settings)
    except (ValueError, RuntimeError) as error:
        raise HTTPException(422, str(error)) from error

    result_id = uuid4()
    with cache_lock:
        cache[result_id] = rir
        if len(cache) > 16:
            cache.popitem(last=False)

    return {
        "id": result_id,
        "sample_rate": rir.sample_rate,
        "samples": rir.samples.size,
        "duration": rir.samples.size / rir.sample_rate,
        "direct_time": rir.direct_time,
        "filter_delay": rir.filter_delay,
        "sound_speed": rir.sound_speed,
        "peak": float(np.max(np.abs(rir.samples))),
        "waveform": rir.waveform(),
    }


@app.post("/api/simulations/{result_id}/stft")
def analyze(result_id: UUID, settings: StftSettings):
    return spectrogram(get_rir(result_id), settings)


@app.get("/api/simulations/{result_id}/audio")
def audio(result_id: UUID, playback: bool = False):
    rir = get_rir(result_id)
    output = BytesIO()
    if playback:
        peak = np.max(np.abs(rir.samples))
        normalized = rir.samples / peak if peak else rir.samples
        wavfile.write(output, rir.sample_rate, np.rint(normalized * 29490).astype(np.int16))
        return Response(output.getvalue(), media_type="audio/wav")
    wavfile.write(output, rir.sample_rate, rir.samples.astype(np.float32))
    return Response(
        output.getvalue(),
        media_type="audio/wav",
        headers={"Content-Disposition": 'attachment; filename="room-impulse-response.wav"'},
    )


frontend = Path(__file__).resolve().parents[1] / "frontend" / "dist"
if frontend.is_dir():
    app.mount("/", StaticFiles(directory=frontend, html=True), name="frontend")
