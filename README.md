# RIR Workbench

A local workbench for simulating a mono room impulse response (RIR) and inspecting its waveform and STFT. It uses Pyroomacoustics 0.11.1, FastAPI, React and Plotly.

## Run locally

Requires Python 3.12 or 3.13, [uv](https://docs.astral.sh/uv/), and Node.js 20.19+ on the 20.x line or 22.12+.

```sh
uv sync --python 3.12
npm --prefix frontend ci
npm --prefix frontend run build
uv run uvicorn backend.main:app --host 127.0.0.1
```

Open [http://127.0.0.1:8000](http://127.0.0.1:8000). The page runs a hybrid simulation on load with ISM order 3, 24,000 rays and seed 42. FastAPI serves the built app and exposes [interactive API documentation](http://127.0.0.1:8000/docs).

For frontend development, keep the backend running and use `npm --prefix frontend run dev`. Vite prints the local address and proxies API calls to port 8000.

## Simulation and exports

- The shoebox uses meters with three editable dimensions, one source and one listener. Both positions must be strictly inside the room and at least 1 cm apart.
- Basic settings cover sample rate, image-source order and broadband wall absorption. Advanced settings include per-wall absorption and scattering, material presets and editable octave coefficients, temperature, humidity, sound speed, air absorption, randomized ISM, ray tracing, minimum-phase processing, the RIR high-pass filter, analytic source/listener directivity, and a random seed.
- Reflection order 0 keeps the direct ISM path. With ray tracing enabled, order 3 is a starting point for the hybrid model, and order −1 uses rays alone. Hybrid mode reduces sweeping echoes from high-order reflections in the default shoebox. Scattering affects the ray tracer. See the [Pyroomacoustics room reference](https://pyroomacoustics.readthedocs.io/en/pypi-release/pyroomacoustics.room.html) for library behavior.
- UI fields show defaults, units and bounds. Bounds including 50 m per axis, reflection order 40 and 100,000 rays are workbench resource limits. Directional ray tracing also limits the product of receiver directions and time bins. Simulation settings are validated on the server.
- The downloaded mono IEEE float32 WAV preserves the sample grid and amplitude of the generated RIR to float32 precision. The player uses a separate peak-normalized PCM16 preview. The direct-path metric is distance divided by sound speed. Pyroomacoustics' fractional-delay filter adds latency to the generated waveform.
- Editing FFT size, window length, window type or hop length recomputes only the STFT from the cached RIR. Frames are zero-padded and centered at hop-aligned times starting at zero. Magnitude is `20 log10(abs(FFT) / sum(window))`. Display dynamic range is relative to the displayed peak. For dense analyses, the plot shows a subset of hop-aligned frames.
- The last 16 RIRs are cached in server memory on a least-recently-used basis. Download a WAV to retain it across server restarts.
