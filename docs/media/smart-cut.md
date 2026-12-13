# Smart cut suggestions

Wicked Code adds an OpenRoll-inspired local smart-cut foundation. It parses FFmpeg `silencedetect` output and converts detected quiet intervals into suggested keep-ranges with configurable speech-preserving handles and minimum clip/gap thresholds.

- Source files are never modified or deleted.
- Suggestions are deterministic and can be reviewed before timeline edits.
- Detection itself is expected to run locally through FFmpeg; this helper only parses detector output and computes proposed segments.
- Filler-word detection and speech-to-text alignment are separate future integrations and are not claimed as implemented.

This is an independent implementation based on the publicly described OpenRoll feature set, not copied OpenRoll source. OpenRoll is GPL-3.0-or-later; review its licence and third-party notices before copying or adapting any of its code.

Reference: https://github.com/noah-thing/openroll
