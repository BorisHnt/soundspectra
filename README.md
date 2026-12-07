# SoundSpectra

Local-first acoustic analysis console. Public prototype, no raw audio uploads. GitHub Pages frontend and authenticated SoundSpectraMCP Cloudflare gateway.

## Long recordings

The former 10-minute / 100 MiB import limits have been removed. Standard little-endian RIFF PCM WAV (8/16/24/32-bit integer or 32/64-bit float, up to 32 channels) uses random-access file slices; it does not allocate the entire decoded PCM recording. RF64 and unsupported WAV encodings are not implemented. Compressed formats such as M4A and MP3 use the browser's native decoder, subject to codec compatibility and available RAM.

FFT workers request at most 32 windows at a time (1 MiB Float32 channel-1 transfer at FFT 8192). The overview retains at most 900 sampled time columns; a narrow MCP region request performs a separate bounded FFT of up to 180 sampled columns. The overview waveform is a sampled envelope, not an exhaustive peak measurement. Neither zoom nor a region request implies full-resolution continuous STFT for long recordings. Measured time spacing is reported separately from the nominal 10 ms hop.

The paired MCP client may read a first imported recording only after an explicit confirmation; replacing an existing recording revokes the existing session. See [MCP configuration](apps/mcp/README.md).

## Status

Design based on Penpot V2 refined petrol. No dataset or credentials in this public repository.
