# SoundSpectraMCP 0.2.0

Remote endpoint: https://soundspectramcp.boris-hanicotte.workers.dev/mcp
Public health endpoint: https://soundspectramcp.boris-hanicotte.workers.dev/health

## Local-first pairing

1. Open SoundSpectra, import the recording you intend to share, select ASSIST.
2. Read the consent screen and select ALLOW READ ACCESS.
3. Copy the client token into a trusted MCP client configured for bearer authentication. Do not send the owner token or client token in chat, URLs, source files, commits, or logs.
4. Keep the tab open. OFF or DISCONNECT ends the connection and revokes the token. Importing another recording terminates the current pairing.
5. The token expires after 20 minutes. Pair again for a new session.

The gateway does not authenticate a model's identity: PAIRED means the browser bridge is online, and CLIENT REQUEST RECEIVED means a token-authorized tool request arrived. No raw audio, filenames, arbitrary filesystem access, Drive access, writes, or code execution. No audio or measurement results are persisted by the Worker; authorized metadata/measurements transit through Cloudflare and the MCP client. Sessions store only expiry and credential hashes in per-session Durable Objects; an alarm closes expired sockets and removes stored state.

## Codex / bearer-capable clients

For a compatible Codex CLI configuration:

```toml
[mcp_servers.soundspectra]
url = "https://soundspectramcp.boris-hanicotte.workers.dev/mcp"
bearer_token_env_var = "SOUNDSPECTRA_MCP_TOKEN"
```

Set the environment variable privately before launching Codex (Bash: `read -rs -p 'SoundSpectra token: ' SOUNDSPECTRA_MCP_TOKEN; export SOUNDSPECTRA_MCP_TOKEN; echo`). Do not put the value in config.toml. Re-launch/reconnect when the token expires. Native ChatGPT custom plugin connection requires the OAuth authorization flow; it is not implemented in this prototype. Do not disable auth or put a token in the URL as a workaround.

## Tools

- get_session_info — capabilities of active browser session
- get_audio_info — duration, decoded sample rate, channels and actual FFT parameters
- list_annotations — up to 100 time markers, no user free text
- inspect_spectral_region — bounded preview statistics; requires start_s, end_s, frequency_min_hz, frequency_max_hz, validates time bounds and Nyquist; sampled peak and mean bin power, not calibrated SPL or integrated band power
- get_runtime_metrics — current local FFT work and cache bytes; CPU/GPU usage unknown, returned as null

Only reading is supported. Single in-flight tool per session, bounded request/response sizes, 12-second browser tool timeout. Pairing is rate limited by IP (5/min); MCP traffic 120/min. Origin allowlist: https://borishnt.github.io. Origin validation is defense in depth, not identity verification. Random independent owner/client secrets, hashed at rest; no reconnect replay.

## Deployment

Worker: soundspectramcp. Direct multipart Workers API deployment with main_module worker.js, compatibility date 2026-12-07, Durable Object namespace SESSIONS (BrowserSession, migration v1, SQLite), PAIR_LIMIT and MCP_LIMIT rate limit bindings (1001, 1002), observability disabled. Preserve the existing migration tag; do not rerun creation migration for later code updates. No secrets committed.

## Tests

- tests/mcp-live.test.cjs: live HTTPS/WS relay using a synthetic browser peer, auth, role separation, validation, read-only and revocation.
- tests/mcp-browser.test.cjs: checked-out console served under the site origin via Playwright interception; real Worker, generated 1 kHz WAV, actual FFT peak, annotation, disconnect.
- tests/layout.test.cjs: console viewport, synthetic audio, playback and export.

Next: OAuth 2.1 / PKCE using a supported authorization-server implementation, client compatibility tests, optional ASSIST writes with explicit approval, operation telemetry, full-resolution tiled DSP, Drive. This is an experimental limited-scope gateway, not a production security audit.
