# SoundSpectraMCP 0.4.0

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

Set the environment variable privately before launching Codex (Bash: `read -rs -p 'SoundSpectra token: ' SOUNDSPECTRA_MCP_TOKEN; export SOUNDSPECTRA_MCP_TOKEN; echo`). Do not put the value in config.toml. Re-launch/reconnect when the token expires. ChatGPT can use the separate OAuth pairing flow below. Do not disable auth or put a token in the URL as a workaround.

## ChatGPT plugin (OAuth / DCR)

Configure a custom MCP plugin with server URL `https://soundspectramcp.boris-hanicotte.workers.dev/mcp`, OAuth authentication and DCR (dynamic client registration), public-client authentication method `none`. No client secret. The registration endpoint is `/register`, which accepts only the exact ChatGPT callback `https://chatgpt.com/connector_platform_oauth_redirect`. RFC 9728 metadata: `/.well-known/oauth-protected-resource/mcp`; RFC 8414 metadata: `/.well-known/oauth-authorization-server`.

1. Import the intended recording in SoundSpectra, open ASSIST and select ALLOW READ ACCESS.
2. Start the plugin's OAuth connection in ChatGPT. The Worker authorization page displays a random request code (expires in five minutes).
3. Copy only that request code into the ChatGPT OAuth section of the SoundSpectra ASSIST dialog. Select AUTHORIZE CHATGPT and approve the explicit confirmation. Approve only a request you initiated yourself.
4. The authorization page redirects back to ChatGPT automatically. Keep the SoundSpectra tab open.
5. OFF, DISCONNECT, importing another recording or session expiry revokes both the temporary Bearer and OAuth tokens. Reauthorize for a new session. No refresh token, permanent account link or OIDC identity claims are implemented. The public DCR client identifier remains registered independently of the temporary session.

OAuth authorization code is single-use, bound to PKCE S256, the registered client, exact redirect URI, scope `spectra:read` and exact MCP resource. The browser owner capability approves the grant; the client token cannot approve or revoke. The five-minute authorization state is isolated in a Durable Object and deleted by its alarm; tokens are opaque, stored hashed, and expire with the current 20-minute browser session. Dynamic registration is rate limited and accepts only the pinned callback and public-client PKCE flow. CIMD was not enabled because the external metadata fetch failed from the Worker. The public-client method does not cryptographically authenticate ChatGPT itself; approval and PKCE authorize the session. This is a limited experimental OAuth implementation, not a general-purpose identity provider or audited production authorization server.

## Tools

- get_session_info — capabilities of active browser session
- get_audio_info — duration, decoded sample rate, channels and actual FFT parameters
- list_annotations — up to 100 time markers and mask bounds, no user free text
- inspect_spectral_region — bounded on-demand sampled FFT statistics; requires start_s, end_s, frequency_min_hz, frequency_max_hz, validates time bounds and Nyquist; sampled peak and mean bin power, not calibrated SPL or integrated band power
- inspect_selection — measure the current composite time-frequency mask with ADD/SUB/AND geometry, without changing it
- get_runtime_metrics — current local FFT work and cache bytes; CPU/GPU usage unknown, returned as null

Only reading is supported. Single in-flight tool per session, bounded request/response sizes, 12-second browser tool timeout. Pairing is rate limited by IP (5/min); MCP traffic 120/min. Origin allowlist: https://borishnt.github.io. Origin validation is defense in depth, not identity verification. Random independent owner/client secrets, hashed at rest; no reconnect replay.

## Deployment

Worker: soundspectramcp. Direct multipart Workers API deployment with main_module worker.js, compatibility date 2026-12-07, Durable Object namespace SESSIONS (BrowserSession, migration v1, SQLite), PAIR_LIMIT and MCP_LIMIT rate limit bindings (1001, 1002), observability disabled. Preserve the existing migration tag; do not rerun creation migration for later code updates. No secrets committed.

## Tests

- tests/mcp-live.test.cjs: live HTTPS/WS relay using a synthetic browser peer, auth, role separation, validation, read-only and revocation.
- tests/mcp-browser.test.cjs: checked-out console served under the site origin via Playwright interception; real Worker, generated 1 kHz WAV, actual FFT peak, annotation, disconnect.
- tests/oauth-live.test.cjs: live OAuth discovery, dynamic registration, callback/resource validation, approval, PKCE, replay prevention and revocation.
- tests/layout.test.cjs: console viewport, synthetic audio, playback and export.

Native ChatGPT connection was exercised with the five original read-only tools. Refresh plugin tool discovery for the sixth tool. Next: migrate to an established authorization provider if persistent identity is needed, optional ASSIST writes with explicit approval, full-resolution tiled DSP, Drive. This is an experimental limited-scope gateway, not a production security audit.
