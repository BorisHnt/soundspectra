# SoundSpectra

Local-first acoustic analysis console. Public prototype, no raw audio uploads. GitHub Pages frontend and authenticated SoundSpectraMCP Cloudflare gateway.

## Long recordings

The former 10-minute / 100 MiB import limits have been removed. Standard little-endian RIFF PCM WAV (8/16/24/32-bit integer or 32/64-bit float, up to 32 channels) uses random-access file slices; it does not allocate the entire decoded PCM recording. RF64 and unsupported WAV encodings are not implemented. Compressed formats such as M4A and MP3 use the browser's native decoder, subject to codec compatibility and available RAM.

FFT workers request at most 32 windows at a time (1 MiB Float32 channel-1 transfer at FFT 8192). The overview retains at most 900 sampled time columns; a narrow MCP region request performs a separate bounded FFT of up to 180 sampled columns. The overview waveform is a sampled envelope, not an exhaustive peak measurement. Zoom recomputes up to 900 windows in the visible time span; it is still sampled on long recordings. Neither zoom nor a region request implies full-resolution continuous STFT. Measured time spacing is reported separately from the nominal 10 ms hop.

For standard Bearer/OAuth sessions, replacing the recording revokes access. Trusted links can be explicitly authorized once for future imports while connected. See [MCP configuration](apps/mcp/README.md).

## Selection workspace 0.2

Time marker, interval, rectangle, ellipse, polygon (click vertices, Enter to finish), lasso, brush and erase are local tools. ADD/SUB/AND apply ordered boolean operations to a time-frequency mask; EDIT MASK changes the operation or removes it. MEASURE computes a sampled FFT inside the composite mask (not an integrated SPL measurement). Export JSON schema 2 includes geometry and the most recent measurement. Up to 32 operations and 128 points per path. The MCP can read mask bounds and measure the composite mask without altering it. CPU/GPU utilization is unavailable in the browser; real DSP activity, cache and transport indicators are reported instead. AUTO can create and edit AI annotations with separate explicit authorization. Human annotations remain protected.

## Local cache and remembered link (0.3)

The last imported audio Blob and the associated markers, masks, last measurement, playback position and display/FFT settings are stored in IndexedDB. FFT previews are recomputed after restore. SESSION > FORGET RECORDING clears the current local recording and pauses trusted access (standard links are revoked). Browser quota, private browsing and eviction may limit persistence. The cache is not encrypted by SoundSpectra and is scoped to the browser origin (shared with other paths under that origin).

REMEMBER LINK opts into a fixed, revocable 30-day authorization. The owner resume credential is cached locally with the recording ID (not the raw client bearer). The same OAuth grant remains valid across browser WebSocket reconnects; short-lived access tokens are renewed through rotating refresh tokens. Audio tools cannot run while the browser is offline. Replacing the recording revokes the link; first attaching a recording to an empty paired session requires explicit consent. Temporary pairing remains available for 20 minutes. OAuth access tokens last up to 15 minutes; the refresh grant cannot extend the 20-minute or remembered 30-day authorization.

## AUTO and OAuth (0.4 / MCP 0.6.0)

Choose ASSIST for read-only access or AUTO to authorize annotation writes for the currently imported recording. Changing mode revokes the prior pairing. For OAuth clients, request `spectra:read` for ASSIST or `spectra:read spectra:write` for AUTO. A read-only OAuth grant cannot be upgraded by refresh. The AI can add markers, interval/rectangle/ellipse masks, change their labels, marker times or boolean operations, and delete AI-created annotations. Human annotations are protected. The AI can inspect exact geometry and measure a single mask as well as a composite selection. AUTO is permission for interactive MCP calls, not an unattended background agent.

## TRUSTED / private code link (MCP 0.7.0)

Choose ASSIST or AUTO, check TRUSTED / CODE (NO OAUTH), then CREATE PRIVATE LINK. Copy its secret URL into a private ChatGPT custom MCP plugin configured with No authentication. Do not send the URL to a chat or commit it. The URL is a randomly generated 256-bit bearer capability (not a verified ChatGPT identity). The server exposes tool schemas before approval, but blocks every recording/annotation tool until a one-use eight-digit code has been submitted and the browser owner approves the pending request. Codes last two minutes and permit five incorrect attempts. Regenerating a code invalidates any prior request. The private link persists across reloads without OAuth refresh or a periodic expiration. Opt in once to sharing future imports while connected; declining pauses the link and imports locally. PAUSE and SESSION > FORGET RECORDING suspend trusted access without revocation. REVOKE or switching permission mode revokes the link. If offline, revocation is retried when the browser returns. Anyone holding an approved private URL has its granted permissions, so use a private plugin and a trusted browser only. OAuth and temporary Bearer modes remain available.

Both human and AI annotation names are visible to authorized MCP clients in ASSIST and AUTO. Human annotations remain protected against remote modification or deletion.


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

## Status

Design based on Penpot V2 refined petrol. No dataset or credentials in this public repository.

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
