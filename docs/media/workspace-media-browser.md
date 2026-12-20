# Media Studio workspace media browser

Media Studio includes a local workspace browser and a file-picker import flow for bringing source assets into the selected Operator workspace.

- Choose **Import media from computer** to open the native multi-file picker.
- Up to 30 files can be selected per batch. Operator applies its incoming-file classification and enforces 250 MiB per file and 500 MiB per batch limits.
- Imported files are copied into `.wicked/attachments` with collision-resistant names; the original files remain unchanged.
- After import, Media Studio opens the attachment folder so supported files can be selected immediately.
- Choose **Browse workspace root** to list assets already in the selected workspace.
- Open folders to navigate; **Up one folder** returns to the parent.
- Supported video and image files populate the visual source field.
- Supported audio files populate the voiceover source field and enable the voiceover stem.
- The browser lists at most 500 entries per folder and filters to common media extensions.
- Selecting an existing workspace file stores a workspace-relative path only. It does not copy, upload, transcode, or modify that source file.
- The Operator workspace must already be selected. Workspace listing is bounded to that root; downstream preview and Smart Cut operations independently enforce workspace confinement.

Supported extensions:
- Video: MP4, MOV, MKV, WebM, AVI, M4V
- Audio: MP3, WAV, M4A, AAC, FLAC, OGG, OPUS
- Images and animation: GIF, PNG, JPG, JPEG, WebP

The browser is a path-selection aid, not a media decoder. Actual preview support depends on the local renderer and media format. Use FFprobe/FFmpeg through the approved Operator workflow for inspection and rendering.
