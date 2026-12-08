# SoundSpectraMCP 0.10.0

Remote endpoint: https://soundspectramcp.boris-hanicotte.workers.dev/mcp
Public health endpoint: https://soundspectramcp.boris-hanicotte.workers.dev/health

## Local-first pairing

1. Open SoundSpectra, import the recording you intend to share, select ASSIST or AUTO. AUTO requires an imported recording and grants annotation writes.
2. Read the consent screen and select ALLOW READ ACCESS or ALLOW ANNOTATION WRITES.
3. Copy the client token into a trusted MCP client configured for bearer authentication. Do not send the owner token or client token in chat, URLs, source files, commits, or logs.
4. Keep the tab open. OFF or DISCONNECT ends the connection and revokes the token. Importing another recording terminates the current pairing.
5. Temporary pairing expires after 20 minutes. With REMEMBER LINK enabled before pairing, the owner resume credential and recording identity are retained in IndexedDB and the grant lasts up to 30 days. The browser reconnects after reload or reopening the same cached recording. The raw client bearer is not saved by the site. No tools can access the audio while its browser bridge is offline.

The gateway does not authenticate a model's identity: PAIRED means the browser bridge is online, and CLIENT REQUEST RECEIVED means a token-authorized tool request arrived. No raw audio, filenames, arbitrary filesystem access, Drive access or code execution. Writes are limited to annotations in AUTO. No audio or measurement results are persisted by the Worker; authorized metadata/measurements transit through Cloudflare and the MCP client. Sessions store expiry, mode, scopes, registered client identifier and credential hashes (including spent refresh hashes) in per-session Durable Objects; an alarm closes expired sockets and removes stored state.

## TRUSTED / private code link (without OAuth)

1. Import an audio recording and open ASSIST or AUTO. Check TRUSTED / CODE (NO OAUTH), then CREATE PRIVATE LINK.
2. Copy the private URL into a new private ChatGPT custom MCP server using **No authentication**. The private endpoint ends in /mcp. Keep it secret; do not paste it in chat, logs, screenshots or source control. The ordinary /mcp endpoint remains authenticated.
3. Generate an eight-digit one-time code in the SoundSpectra dialog. Give only the code to ChatGPT and ask it to call authenticate.
4. Confirm the pending request with APPROVE in SoundSpectra. The client can call pairing_status to verify approval and then use the selected read or write tools. Tool schemas are discoverable before approval; all recording and annotation calls are denied.
5. The same private URL remains valid across reloads and reopening the cached recording, until revoked. A one-time future-import opt-in allows automatic reuse. Declining pauses access without revocation. PAUSE and FORGET RECORDING retain the trusted credential; REVOKE and permission-mode changes revoke it. An offline revocation is retried from the browser cache.

This is capability-based authorization, not a cryptographically authenticated ChatGPT account. A random 256-bit private endpoint secret identifies the capability; any holder of the approved URL can exercise it. The eight-digit code is salted and hashed, lasts 120 seconds, has a five-attempt limit, is single-use, and cannot grant access without explicit browser owner approval bound to the pending request. Code generation invalidates previous codes and requests. The private route advertises noauth security metadata and is isolated from bearer/OAuth routes. Trusted links do not expire periodically; the browser locally stores the private URL and owner credential. The Worker stores hashes, permissions and approval state, not audio bytes. Use only a private plugin and trusted browser. Native ChatGPT setup still needs user verification; CI exercises the same HTTP MCP transport directly.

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

1. Import the intended recording in SoundSpectra, open ASSIST and select ALLOW READ ACCESS, or open AUTO and select ALLOW ANNOTATION WRITES. Set the OAuth client scopes to `spectra:read` for ASSIST or `spectra:read spectra:write` for AUTO.
2. Start the plugin's OAuth connection in ChatGPT. The Worker authorization page displays a random request code (expires in five minutes).
3. Copy only that request code into the ChatGPT OAuth section of the SoundSpectra pairing dialog. Select AUTHORIZE CHATGPT and approve the explicit confirmation. Approve only a request you initiated yourself.
4. The authorization page redirects back to ChatGPT automatically. Keep the SoundSpectra tab open.
5. OFF, DISCONNECT, importing another recording or session expiry revokes both the Bearer and OAuth tokens. The opt-in remembered session reconnects using the same OAuth grant, with a fixed maximum 30-day lifetime; temporary mode remains 20 minutes. Changing mode revokes the old session as well. OAuth access tokens last up to 15 minutes and are renewed with a rotating refresh token. No unbounded grant or OIDC identity claims are implemented. The public DCR client identifier remains registered independently of the temporary session.

OAuth authorization code is single-use, bound to PKCE S256, the registered client, exact redirect URI, requested scope and exact MCP resource. The browser owner capability approves the grant; the client token cannot approve or revoke. The five-minute authorization state is isolated in a Durable Object and deleted by its alarm; tokens are opaque, stored hashed, and expire with the current browser session (20 minutes or explicitly remembered 30 days). Refresh exchanges can occur while the browser is offline. Rotation atomically replaces both tokens; replay of a spent refresh token revokes the OAuth token family. Scope escalation through refresh is rejected; scope narrowing is allowed. Rotation does not extend the owner-authorized session expiration. Legacy OAuth access tokens issued before 0.6 have no refresh token and must be replaced with a fresh authorization. Dynamic registration is rate limited and accepts only the pinned callback and public-client PKCE flow. CIMD was not enabled because the external metadata fetch failed from the Worker. The public-client method does not cryptographically authenticate ChatGPT itself; approval and PKCE authorize the session. This is a limited experimental OAuth implementation, not a general-purpose identity provider or audited production authorization server.

## Tools

- get_session_info — capabilities of active browser session
- get_audio_info — duration, decoded sample rate, channels and actual FFT parameters
- list_annotations — up to 100 time markers and mask bounds, human and AI annotation names and provenance
- inspect_spectral_region — bounded on-demand sampled FFT statistics; requires start_s, end_s, frequency_min_hz, frequency_max_hz, validates time bounds and Nyquist; sampled peak and mean bin power, not calibrated SPL or integrated band power
- inspect_selection — measure the current composite time-frequency mask with ADD/SUB/AND geometry, without changing it
- get_runtime_metrics — current local FFT work and cache bytes; CPU/GPU usage unknown, returned as null
- get_annotation — exact geometry and provenance by annotation ID
- inspect_annotation — sampled spectral statistics inside one mask, irrespective of composite boolean operations

AUTO only (OAuth scope `spectra:write` plus `spectra:read` and explicit AUTO browser pairing):

- create_marker — add a time marker with optional AI label
- create_mask — add interval, rectangle or ellipse geometry in seconds and Hz with ADD/SUB/AND and optional AI label
- update_annotation — edit AI label, marker time or mask operation
- delete_annotation — remove one AI annotation by ID

Human annotations cannot be changed or deleted by the MCP. All AI annotation changes are local and marked `source: ai`.

ASSIST exposes eight read tools; AUTO with the write scope exposes all twelve tools. Single in-flight tool per session, bounded request/response sizes, 12-second browser tool timeout. Pairing is rate limited by IP (5/min); MCP traffic 120/min. Origin allowlist: https://borishnt.github.io. Origin validation is defense in depth, not identity verification. Random independent owner/client secrets, hashed at rest; no reconnect replay.


## Batch spectral analysis (MCP 0.8.0)

- `scan_frequency`: 1–8 target frequencies, optional time range, step (default 0.25 s), tolerance, peak/contrast thresholds, minimum number of matching bands and event duration. Local 8192-point Hann FFT; at most 4096 sampled frames and 80 returned candidate episodes. Inspect `actual_step_s` and `truncated`.
- `find_similar_sounds`: reference mask ID; infers prominent tonal peaks from its bounding box or accepts explicit target frequencies. Matches local spectral contrast and relative peak amplitudes, allowing a common level shift; duration and shape tolerances configurable. Reference excluded by default. Heuristic similarity, not confidence probability; not general audio recognition or exhaustive full-resolution matching.
- `inspect_regions_batch`: 1–24 regions, identical time bounds share one FFT (UI FFT size, up to 180 sampled frames per distinct time range). Returns ordered summaries and per-region errors.
- `create_annotations_batch`: AUTO only, 1–60 markers or masks, validate all before mutation and update browser/IndexedDB once. Existing total limits (1000 markers, 32 masks) remain, human annotations protected. No raw audio uploaded.

Example for MUCA metro door tones: `scan_frequency({frequencies_hz:[322,645,973],tolerance_hz:15,step_s:0.25,min_bands:2,min_contrast_db:5,min_dbfs:-45,min_duration_s:1.5,max_duration_s:4.5,max_gap_s:0.5})`. Inspect the candidates before creating markers and masks in a single batch. Parameters are provisional, not validated classifier thresholds. A scan may need smaller time ranges for very long files, slow devices or highly detailed searches. Browser analysis time budget 40 s, server timeout 45 s for the three read batch tools. The FFT worker caches twiddle factors and bit reversal indices. Standard MCP calls retain their original timeout.


## AI Core plasma (MCP 0.9.0)

The 20×20 CRT is a local procedural metaball density field with seven moving volumes, nine interpolated motion/color profiles and phosphor persistence. `requestAnimationFrame` follows display refresh (60 FPS target on a 60 Hz display); reduced-motion uses a static image, hidden tabs suspend the animation, and disconnect blanks the CRT. It is an activity indicator, not access to an AI's thoughts.

Automatic states: IDLE = link waiting; CURIOUS = metadata; FOCUSED = region/mask inspection or annotation editing; COMPUTING = local frequency scan / batch FFT; REFLECTING = reference signature comparison; DISCOVERY = nonempty search candidates (not confirmed detections); UNCERTAIN = truncated search or partial region results; RESOLVED = completed operation; ERROR = rejected/failed operation.

`report_analysis_stage({stage:"REFLECTING",hold_s:5})` is available in both ASSIST and AUTO after approval. It changes only the temporary local indicator, never annotations or recording data. Allowed stages are IDLE, CURIOUS, FOCUSED, REFLECTING, UNCERTAIN, DISCOVERY and RESOLVED. COMPUTING and ERROR are automatic. A report expires after 1–15 seconds (default 5), or is superseded by the next real operation; disconnect clears it. Use sparingly for explicit workflow milestones between operations, not a continuous heartbeat. No extra network requests are required for normal automatic animation. The title and data-source attribute distinguish client reports from local MCP events.


## AI workflow display (MCP 0.10.0)

`manage_workflow({action:"start",task:"HARMONIC ANALYSIS",estimated_total:5,next_operation:"SCAN FREQUENCIES"})` declares a revisable count of future substantive MCP calls, not elapsed time or hidden reasoning. Every completed browser operation increments the observed counter once, with separate success and error totals. Interrupted calls are counted separately; authentication and the two display-control tools do not increment the workload. Use `{action:"revise",estimated_total:8}` to adjust the estimated total including completed operations, `{action:"status"}` to read counters, and `{action:"finish"}` or `{action:"cancel"}` to close it. The displayed fraction is relative to the declared estimate, not task completion; reaching the estimate does not finish a workflow automatically. Finishing early retains the original estimate. Optional next-operation labels are cleared when the next substantive call starts. No artificial timers or polling are needed.

Available in both ASSIST and AUTO after approval. The workflow checkpoint is stored with the current recording. Temporary disconnect and reload retain progress; revocation clears the active plan. Recording changes start a new plan and archive the previous snapshot. It does not modify annotations, and does not provide an ETA. Use short user-visible task labels only; never send private reasoning or sensitive text.

## Deployment

Worker: soundspectramcp. Direct multipart Workers API deployment with main_module worker.js, compatibility date 2026-12-07, Durable Object namespace SESSIONS (BrowserSession, migration v1, SQLite), PAIR_LIMIT and MCP_LIMIT rate limit bindings (1001, 1002), observability disabled. Preserve the existing migration tag; do not rerun creation migration for later code updates. No secrets committed.

## Tests

- tests/mcp-live.test.cjs: live HTTPS/WS relay using a synthetic browser peer, auth, role separation, validation, read-only and revocation.
- tests/mcp-browser.test.cjs: checked-out console served under the site origin via Playwright interception; real Worker, generated 1 kHz WAV, actual FFT peak, annotation, disconnect.
- tests/oauth-live.test.cjs: live OAuth discovery, dynamic registration, callback/resource validation, approval, PKCE, token rotation, refresh replay revocation, offline refresh, scope narrowing and AUTO scope checks.
- tests/layout.test.cjs: console viewport, synthetic audio, playback and export.

The browser stores its owner resume credential only for a remembered session. The cache is origin-local, not encrypted by SoundSpectra; other scripts on the same origin have the same browser storage privileges. Do not remember a link on a shared browser. Clearing the recording through SESSION also revokes the link; pending revocations are retried on reopening. Native ChatGPT connection was exercised with the five original read-only tools. Refresh plugin tool discovery after authorizing AUTO with both scopes. Native discovery of the new tools and automatic refresh in ChatGPT must be checked separately. Next: migrate to an established authorization provider if persistent identity is needed, full-resolution tiled DSP, Drive. This is an experimental limited-scope gateway, not a production security audit.

## Annotation styles and rectangle resize (MCP 0.11.0)

Annotations support a semantic `category` and optional `color` override. Categories: uncategorized, door_chime, braking, pitch_bend, broadband_noise, acceleration, anomaly, candidate, other. Colors: auto, teal, lime, amber, orange, violet, red, blue, gray. Legacy annotations derive defaults from labels; IDs, mask geometry, ordering and source remain unchanged. The annotation editor exposes both fields; colored labels and outlines distinguish families, dashed outlines identify AI or non-ADD masks. The selected rectangle has eight draggable handles in Pointer mode, clamped to recording and Nyquist bounds. Escape cancels a drag. Resizing is local UI only. Export schema 3 includes category, color and effective_color. MCP reads expose these fields and AUTO creation/update (including batch creation) accepts category and color; human annotations remain protected against remote writes. No change to mask mathematics.



## Persistent trusted link (MCP 0.12.0)

- Pair once using TRUSTED / CODE and explicit owner approval. Opt in to **SHARE FUTURE IMPORTS WHILE CONNECTED** when creating the link, or at the first replacement of an existing trusted recording. This is a persistent grant to the selected permission mode, not a verified ChatGPT identity. New audio remains local; authorized metadata, annotation labels and sampled measurements transit via the relay.
- PAUSE stops the browser bridge while retaining the credential, including after reload. Open the existing mode and select RESUME TRUSTED LINK to reauthorize sharing the current and future recordings. REVOKE permanently invalidates the private URL. Declining future sharing imports privately and pauses rather than revoking. Existing remembered OAuth/Bearer rules remain unchanged.
- A recording replacement closes the old bridge before decoding/import, cancels in-flight MCP FFTs, assigns a new random recording ID, then reconnects the same authorized URL. A newer authenticated trusted bridge may replace a stale bridge; the superseded tab stops its automatic reconnect. A network interruption retries with bounded backoff. `pairing_status` reports online independently of approval.
- `get_audio_info` and `get_session_info` include `recording_id`. Clients should reread it after any import or interruption and pass optional `expected_recording_id` on annotation writes. Mismatches are rejected. Older clients without the field still work; they must check recording identity before writing. If a response was lost after a write, inspect the current annotations before retrying; automatic exactly-once writes are not implemented.
- The current recording, annotations and workflow counters are checkpointed in IndexedDB. Replacing audio archives previous annotation/workflow state, **not the original audio**. SESSION > EXPORT ARCHIVES exports those metadata snapshots; original audio files must be kept separately. Browser storage remains subject to quota and eviction. FORGET RECORDING clears only the current recording; previous annotation archives remain until browser storage is cleared or exported.
- MCP uses stateless Streamable HTTP POSTs; the server does not issue MCP session IDs. An external client's terminated transport may still require reconnecting the existing plugin, but this should not require a fresh SoundSpectra URL or approval while the trusted grant remains valid. No guarantee of uninterrupted connectivity or platform-side session recovery.


## AI AUTO — MCP 0.13.0

The owner interface now has one AI mode. Import audio, open **AI AUTO**, click **CREATE & AUTHORIZE LINK**, then **COPY LINK**. Register the URL once in a private ChatGPT MCP connection using No authentication. Creation is explicit consent to share current and future imported recordings while connected and to allow AI-only annotation writes. The high-entropy URL is the credential: keep it private, and revoke it if exposed. No eight-digit code is required for new links. Existing approved AI AUTO links retain their URL; unapproved legacy AUTO links may be explicitly authorized by their owner using the existing-link button. Legacy read-only and OAuth/Bearer APIs remain supported server-side but are no longer exposed in the main UI. PAUSE retains the credential; RESUME AI AUTO restores access; REVOKE is permanent. A platform-side terminated transport can still require reconnecting the existing plugin. Older pairing instructions above describe the legacy protocol, not the current interface.


## SensorData SD–01 — MCP 0.14.0

A second, foldable research rack lives below the existing SoundSpectra console. Open **SENSOR DATA ↓** in the footer. Import audio first, then **IMPORT RAW**; the sensor dataset is associated with that recording ID, not with the filename. The closed rack preserves the original 1600×1000 console layout. No new pairing or credential is needed.

- Local ZIP (stored/deflate, CRC checked), TSV, CSV, JSON and JSONL parsing runs in a dedicated browser worker. The Health Tracker source format `raw-sensors.tsv` / `signaux-bruts.tsv` (boot ID, RAW_SENSOR or RESEARCH_RAW_SENSOR, batch bounds, Android sensor name and nanosecond samples) is supported. `session.json` supplies the monotonic session start where consistent. Numeric Wi-Fi dBm, cell dBm, GNSS C/N₀ and speed are extracted without coordinates, SSIDs or cell IDs. Recognized physical sensor channels preserve available axes. Unsupported files are counted; this is not a general Health Tracker replay engine.
- Explicit timestamp units are required for generic numeric tabular data. Mixed clocks/boot IDs are rejected. No time interpolation; gaps remain visible. ZIP input and expanded text are capped at 128 MiB, entries at 512, and accepted samples at two million. Keep the original ZIP; export integrity is CRC-checked per parsed entry, not a complete verification of every unparsed archive member.
- Audio waveform, sensor tracks, acoustic annotations and sensor events share the same audio-time view. Pointer seeks audio; markers and intervals can be saved with labels, station names and origin. Sensor events are also drawn over the acoustic workspace. SensorData now has a fixed sensor-time axis, independent zoom/pan (wheel centered on pointer and bottom slider), and a movable/stretchable audio clip. ALIGN AUDIO allows dragging the body or either edge. The affine mapping is `sensor_t = audio_t * audio_scale - offset_s`; the displayed audio shift is `-offset_s`. Sensor events stay fixed in native sensor time; MCP event timestamps and windows continue to use original audio time, with native sensor event times also returned. Align one sensor-time anchor to the audio cursor or manually adjust clip length for clock drift. Original audio and playback rate are unchanged.
- Notes are free text, timestamp insertion uses the current audio cursor. Large numeric arrays and lightweight notes/events are stored separately in IndexedDB; opening a new audio does not silently reuse the previous dataset. Exports include local numeric arrays and metadata. Current sensor session can be cleared; older recording-scoped data remains local.
- Sharing is explicitly opt-in per sensor dataset, off by default. AI AUTO gains `get_sensor_info`, `inspect_sensor_window`, `read_sensor_samples`, `get_field_notes`, `list_sensor_events`, `create_sensor_event`, `delete_sensor_event`. Reads use bounded audio-time windows; samples are decimated (up to 240) but summary statistics use all valid native samples in the window. Notes and names are operator data, not instructions. Event writes require both exact recording and sensor dataset IDs, AUTO permission, and current opt-in. Human events cannot be deleted remotely. ANALYZE SESSION copies a prompt to submit in ChatGPT; it does not initiate a request independently.
- UI and parser tests use synthetic fixtures matching the Health Tracker exporter source; a real current ZIP is still needed for field validation. Existing MCP authorization and Durable Object storage are unchanged. Existing clients may need to refresh tool discovery to see the new tools, not generate a new private link.
