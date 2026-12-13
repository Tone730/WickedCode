# Smart cut suggestions

Wicked Code adds an OpenRoll-inspired local smart-cut foundation. It parses FFmpeg `silencedetect` output and converts detected quiet intervals into suggested keep-ranges with configurable speech-preserving handles and minimum clip/gap thresholds.

- Source files are never modified or deleted.
- Suggestions are deterministic and can be reviewed before timeline edits.
- Detection itself is expected to run locally through FFmpeg; this helper only parses detector output and computes proposed segments.
- Filler-word detection and speech-to-text alignment are separate future integrations and are not claimed as implemented.

This is an independent implementation based on the publicly described OpenRoll feature set, not copied OpenRoll source. OpenRoll is GPL-3.0-or-later; review its licence and third-party notices before copying or adapting any of its code.

Reference: https://github.com/noah-thing/openroll


## Media Studio integration

Media Studio includes a Smart Cut panel. Paste the source's FFmpeg `silencedetect` log, set leading/trailing padding and minimum kept-segment length, then analyze to review proposed keep-ranges. The **Add montage track** action creates a separate video track that references the same source with compressed timeline positions and original source offsets. Existing tracks and source files are not rewritten or deleted. Review track alignment and audio synchronization before rendering.

This is a manual-log workflow: Wicked Code does not yet launch FFmpeg's silence detector automatically, identify filler words, or perform speech-to-text alignment. The silence log must correspond to the configured source duration.


The Media Studio panel also exposes the silence-gap merge threshold (default 0.08 seconds), allowing near-adjacent detected pauses to be treated as one silence interval.
