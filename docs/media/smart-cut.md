# Smart cut suggestions

Wicked Code adds an OpenRoll-inspired local smart-cut foundation. It parses FFmpeg `silencedetect` output and converts detected quiet intervals into suggested keep-ranges with configurable speech-preserving handles and minimum clip/gap thresholds.

- Source files are never modified or deleted.
- Suggestions are deterministic and can be reviewed before timeline edits.
- Detection itself is expected to run locally through FFmpeg; this helper only parses detector output and computes proposed segments.
- Word-level filler-word detection and local speech-to-text alignment are available as optional workflows.

This is an independent implementation based on the publicly described OpenRoll feature set, not copied OpenRoll source. OpenRoll is GPL-3.0-or-later; review its licence and third-party notices before copying or adapting any of its code.

Reference: https://github.com/noah-thing/openroll


## Media Studio integration

Media Studio includes a Smart Cut panel. Paste the source's FFmpeg `silencedetect` log, set leading/trailing padding and minimum kept-segment length, then analyze to review proposed keep-ranges. The **Add montage track** action creates a separate video track that references the same source with compressed timeline positions and original source offsets. Existing tracks and source files are not rewritten or deleted. Review track alignment and audio synchronization before rendering.

The Media Studio panel retains a manual-log fallback. The agent tool `wicked_smart_cut_detect` can also run FFmpeg locally, parse the detector output, and return suggested keep-segments. It routes execution through Wicked Operator's command policy and OpenCode's native command-approval flow; the source remains unchanged. It requires FFmpeg and FFprobe on PATH and a source file inside the selected workspace. The duration is automatically read with FFprobe when `durationSeconds` is omitted; the parser prefers container duration and falls back to the longest reported stream duration when necessary. Callers may still provide a known duration to skip that probe. Each inspection/analysis command goes through Wicked Operator policy and the host's native command-approval flow. Filler-word detection and speech-to-text alignment are not implemented.


The Media Studio panel also exposes the silence-gap merge threshold (default 0.08 seconds), allowing near-adjacent detected pauses to be treated as one silence interval.


## Local FFmpeg detector command

The runtime exposes `createSmartCutAnalysisPlan(inputPath, options)` to build a shell-free FFmpeg argument vector for silence scanning. Defaults are -35 dB and 0.35 seconds. The planner validates the source path and detector thresholds, returns the executable, argv, purpose, and expected stderr output stream, but does not spawn a process itself. The `wicked_smart_cut_detect` agent tool optionally obtains duration with the existing FFprobe metadata plan/parser, then executes this argument vector through the approved Operator route, collects FFmpeg output, and returns silence intervals and keep-segments. Other integrations should pass the array directly to a process API with shell execution disabled. Never concatenate untrusted paths into shell commands.


## Transcript-based filler-word suggestions

The runtime also exposes `createFillerWordCutPlan(durationSeconds, words, options)` for word-level speech-to-text output. It recognizes a conservative default vocabulary (`um`, `uh`, `erm`, `er`, `ah`), supports a caller-supplied vocabulary, adds small configurable handles, merges nearby detections, and returns both cut suggestions and complementary keep-ranges with duration totals. It validates every timestamp and caps transcript entries. The helper does not perform speech recognition, modify media, or apply edits; connect it to a local or remote ASR provider that returns word-level timestamps, then review the suggestions before creating timeline edits. Common words such as “like” are intentionally excluded by default to avoid deleting legitimate speech.


## Media Studio transcript workflow

Media Studio's transcript Smart Cut panel accepts Whisper/faster-whisper verbose JSON containing word-level timestamps (`words` or `segments[].words`, with `word`/`text`, `start`, and `end`). Analyze the transcript to review each proposed filler-word cut and the total removed/kept duration, then add a separate montage track referencing the existing source. Segment-only transcripts are rejected because they do not provide word-level precision. The panel accepts either pasted transcripts or the output of the local `wicked_smart_cut_transcribe` agent tool. Existing tracks and source media are preserved.


## Local speech recognition

The agent tool `wicked_smart_cut_transcribe` can generate word-level timestamps using Faster-Whisper on the local machine. Install the `uv` Python runner. Wicked Code invokes a fixed built-in transcription command through `uv run --with faster-whisper`, which creates or reuses an isolated cached environment for the optional dependency. The tool supports tiny, base, small, medium, large-v3, and distil-large-v3 models; CPU int8 is the default, while CUDA/float16 can be selected when the local environment supports it. The first run may download the Faster-Whisper package and model weights from their configured package/model sources. Audio inference runs locally; the tool does not upload media. It requires the media file to be inside the active workspace and uses Wicked Operator plus OpenCode's native command approval. The tool returns a `{ words: [{ word, start, end }] }` transcript shape accepted by Media Studio's transcript parser. This optional dependency is not bundled with Wicked Code.

## Local word-level transcription

The agent tool `wicked_smart_cut_transcribe` runs Faster-Whisper locally and returns a `transcript.words` array with word text and start/end timestamps. It does not upload media. The media path must resolve to a file inside the active workspace, and execution uses Wicked Operator's command policy plus the host's native command approval.

The tool invokes `uv run --with faster-whisper`, so install `uv` and ensure it is on PATH. `uv` provisions the Python environment and package; the first invocation may also download model weights. Available model choices are `tiny`, `base`, `small` (default), `medium`, `large-v3`, and `distil-large-v3`. You can optionally specify a language code, compute type (`int8`, `float16`, `int8_float16`, or `float32`), and device (`auto`, `cpu`, or `cuda`). CPU with `int8` is the conservative default.

Example request to the Wicked agent:

```text
Run wicked_smart_cut_transcribe on media/interview.mp4 using model small, language en, device cpu, and computeType int8. Return the transcript JSON.
```

Paste the returned `transcript` object into Media Studio's word-level transcript JSON field, analyze the suggested filler-word cuts, and review them before adding a separate montage track. The filler vocabulary is editable as a comma-separated list (default: `um, uh, erm, er, ah`), so teams can tune suggestions for a speaker, language, or editing style. The tool currently returns transcript data to the agent; it does not directly populate the Media Studio field.

After analyzing a transcript, Media Studio also provides case-insensitive word search (up to 50 matches). Selecting a match moves the timeline playhead to that word's source timestamp, making it easier to review context before accepting filler-word cuts.

## Transcript-to-caption export

Media Studio can export the same word-level Whisper/faster-whisper JSON as a plain-text transcript (`.txt`) with optional per-word source timestamps, as well as WebVTT (`.vtt`) and SubRip (`.srt`) caption sidecars. Plain-text output is sorted by source time and sanitized to keep each word on one line.  It groups words into readable cues (eight words or five seconds by default), orders cues by timestamp, escapes cue markup, and offers an in-panel preview before downloading. This creates a sidecar caption file; it does not mux captions into the source video or alter the timeline automatically.
Media Studio also exports SubRip (`.srt`) using numbered cues and comma-separated millisecond timestamps, alongside WebVTT. Both are sidecar files with in-panel previews; neither modifies or muxes the source media. Caption grouping is configurable across WebVTT, SubRip, and ASS: set the maximum words per cue (1–30), maximum cue duration (0.5–15 seconds), maximum characters per cue (10–120), a synchronization offset (-30 to +30 seconds), and whether sentence punctuation ends a cue. Defaults remain eight words, five seconds, 42 characters, zero offset, and punctuation breaks enabled. A single word longer than the character budget is kept intact rather than split. Negative offsets move captions earlier; cues that end before time zero are omitted and partially overlapping cues are clipped to zero. Optional speaker labels can be included in WebVTT, SubRip, and ASS exports; when enabled, captions split at speaker changes and prefix each cue with the validated speaker name. Speaker labels remain disabled by default for compatibility with unlabeled transcripts. The runtime speaker manager can list each speaker in first-appearance order with word counts and time ranges, rename a speaker across the full transcript, or merge two speaker identities. These operations are immutable and can be used by future reusable speaker-profile controls.


## Styled ASS subtitle export

Media Studio can also export Advanced SubStation Alpha (`.ass`) subtitles from the same word-level transcript input. The generated script includes a readable default Arial style, white text, dark outline/shadow, and bottom-center alignment. ASS text is escaped to prevent transcript content from becoming override tags. The export is a local subtitle file; it does not burn subtitles into the source video.

ASS style controls let editors choose a font family, font size, and one of nine screen positions (bottom/middle/top × left/center/right). Font names and numeric style settings are validated before script generation; invalid values are reported in the panel. The runtime formatter also accepts bounded outline, shadow, and vertical-margin options for integrations that need finer control.


## Structured transcript export

Plain-text exports can optionally prefix each word with its speaker label. CSV exports automatically add a `speaker` column when at least one word has a speaker label, leaving existing unlabeled CSV files unchanged. The transcript panel can export a versioned JSON sidecar (`version: 1`, with a `words` array containing each word's text and start/end seconds) for downstream tools and round-trip processing. It also exports a timestamped CSV sidecar with one word per row and the columns `start_seconds`, `end_seconds`, and `text`. Rows are sorted by source timestamp, timestamps are rounded to milliseconds, and text is quoted with embedded quotes escaped for spreadsheet-compatible CSV parsing. Line breaks and tabs inside a word are flattened to spaces. The CSV includes a header even when the transcript is empty; it does not modify the source media.

CSV spreadsheet safety: transcript text beginning with `=`, `+`, `-`, or `@` is prefixed with an apostrophe in the exported cell so spreadsheet applications treat it as text rather than a formula. Detection also accounts for leading byte-order marks and zero-width spaces. Plain-text exports preserve the transcript wording. The source transcript and media remain unchanged.


The JSON sidecar parser accepts the exported `version: 1` schema and validates each word timestamp before returning normalized transcript words. Unknown schema versions and malformed JSON are rejected, so downstream tools can explicitly handle format changes instead of silently misreading a future export.


## Word-level transcript editing

The transcript runtime exposes index-based edit operations for correcting recognized text, adjusting individual word start/end times, and removing unwanted words. Edits are applied to a copy of the transcript, validated as a batch, and rejected if indexes are duplicated or invalid, text is empty/too long, timestamps are invalid, or a removal is combined with field changes. The original transcript remains unchanged. These operations are intended as the safe editing foundation for the Media Studio transcript editor.


## Speaker labels

Word-level transcript entries may include an optional `speaker` label. Whisper-style imports that provide `speaker` or `speaker_id` retain that value, and versioned JSON exports round-trip it. The Media Studio editor can assign, change, or clear a label on each word. Labels are limited to 80 characters and cannot contain line breaks. Speaker labels are metadata only: they do not claim to perform speaker diarization, and the editor does not infer who is speaking.


## Reusable caption style presets

Media Studio includes Clean readable, Short-form bold, Podcast speakers, Minimal top, and Cinematic lower third presets. A preset applies cue grouping, punctuation behavior, speaker-label preference, font, size, subtitle position, outline, shadow, and vertical margin. Every field remains editable after selection; presets are starting points, not locked templates. Presets are local built-ins and do not require a provider account or network request.


### Custom caption presets

Alongside the built-in styles, Media Studio lets you save the current cue and ASS styling settings as a named custom preset. Custom presets are stored in the OpenCode plugin's global settings store, so they persist across sessions on that installation. They can be applied, adjusted, and deleted from the caption editor. The library is capped at 100 custom entries; settings are validated against the editor's supported ranges before saving.

Saved custom presets can also be updated in place after changing their settings. Deleting the currently selected custom preset returns the editor to the built-in Clean readable style.

## Reusable speaker profiles

Media Studio can save a profile for each transcript speaker ID. Profiles contain an editable display name, optional role/description, accent color, and voice-production notes. They are stored in the plugin's global settings store and remain separate from transcript words: creating, editing, importing, or deleting a profile never renames or rewrites diarization IDs. These notes are metadata only and do not synthesize, clone, or identify a voice.

Profiles can be exported and imported as a versioned JSON sidecar (`version: 1`, `profiles` array). Import merges by stable speaker ID, replacing matching profiles while preserving unrelated local profiles. The parser validates names, IDs, colors, field lengths, duplicate IDs, and a 200-profile limit; unknown schema versions are rejected. This provides a portable metadata layer for future caption styling and voice-production workflows without coupling profile data to an ASR provider.

Saved speaker profiles can also provide display names during plain-text, WebVTT, SRT, and ASS caption export when speaker labels are enabled. The export resolves labels by stable diarization ID and falls back to the original ID when no profile exists. This is presentation-only: it does not rewrite the underlying transcript or speaker assignments. For ASS exports, each profile's validated six-digit hex accent color is applied to its labeled cue using an inline subtitle color override. Profiles with duplicate display names are left uncolored to avoid assigning one speaker's color to another; malformed colors are rejected. Other caption formats remain unchanged.
