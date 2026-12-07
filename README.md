# SoundSpectra

Local-first acoustic analysis console. Public prototype, no raw audio uploads. GitHub Pages frontend and authenticated SoundSpectraMCP Cloudflare gateway.

## Long recordings

The former 10-minute / 100 MiB import limits have been removed. Standard little-endian RIFF PCM WAV (8/16/24/32-bit integer or 32/64-bit float, up to 32 channels) uses random-access file slices; it does not allocate the entire decoded PCM recording. RF64 and unsupported WAV encodings are not implemented. Compressed formats such as M4A and MP3 use the browser's native decoder, subject to codec compatibility and available RAM.

FFT workers request at most 32 windows at a time (1 MiB Float32 channel-1 transfer at FFT 8192). The overview retains at most 900 sampled time columns; a narrow MCP region request performs a separate bounded FFT of up to 180 sampled columns. The overview waveform is a sampled envelope, not an exhaustive peak measurement. Zoom recomputes up to 900 windows in the visible time span; it is still sampled on long recordings. Neither zoom nor a region request implies full-resolution continuous STFT. Measured time spacing is reported separately from the nominal 10 ms hop.

The paired MCP client may read a first imported recording only after an explicit confirmation; replacing an existing recording revokes the existing session. See [MCP configuration](apps/mcp/README.md).

## Selection workspace 0.2

Time marker, interval, rectangle, ellipse, polygon (click vertices, Enter to finish), lasso, brush and erase are local tools. ADD/SUB/AND apply ordered boolean operations to a time-frequency mask; EDIT MASK changes the operation or removes it. MEASURE computes a sampled FFT inside the composite mask (not an integrated SPL measurement). Export JSON schema 2 includes geometry and the most recent measurement. Up to 32 operations and 128 points per path. The MCP can read mask bounds and measure the composite mask without altering it. CPU/GPU utilization is unavailable in the browser; real DSP activity, cache and transport indicators are reported instead. AUTO remains off pending a separate write-authorization design.

## Local cache and remembered link (0.3)

The last imported audio Blob and the associated markers, masks, last measurement, playback position and display/FFT settings are stored in IndexedDB. FFT previews are recomputed after restore. SESSION > FORGET RECORDING clears the local recording and revokes the associated MCP link. Browser quota, private browsing and eviction may limit persistence. The cache is not encrypted by SoundSpectra and is scoped to the browser origin (shared with other paths under that origin).

REMEMBER LINK opts into a fixed, revocable 30-day authorization. The owner resume credential is cached locally with the recording ID (not the raw client bearer). The same OAuth access token remains valid across browser WebSocket reconnects until expiry or revocation; audio tools cannot run while the browser is offline. Replacing the recording revokes the link; first attaching a recording to an empty paired session requires explicit consent. Temporary pairing remains available for 20 minutes. There is no unlimited or automatic OAuth refresh grant.

## Status

Design based on Penpot V2 refined petrol. No dataset or credentials in this public repository.
