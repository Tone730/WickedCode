# Media timeline templates

Wicked Code stores reusable timeline scaffolds separately from saved projects.

## What a template preserves

- Timeline duration.
- Track IDs and track types (video, audio, captions).
- Track ordering.

Templates intentionally do not retain clip records, media source paths, captions, or other project content. This keeps reusable layouts portable and avoids copying private or machine-specific media paths into the template library.

## Workspace workflow

1. Arrange the video, audio, and caption tracks and set the timeline duration.
2. Choose **Save layout template**. Wicked Code saves the track scaffold using the current project title.
3. Choose **Load templates** to refresh the saved template list.
4. Select a template and choose **Apply template** to replace the current editor with its empty track scaffold.
5. Add media clips and save the result as a normal project.

Applying a template replaces the current editor timeline. Save the current work as a project first if it needs to be retained.

The template library is stored in plugin storage and supports up to 30 templates. Individual damaged entries are skipped during loading so healthy templates remain available.


## Portable template sharing

Select a saved template and choose **Export template JSON** to place its portable bundle in the template JSON editor. Copy that text to share it. To import a shared bundle, paste it into the same editor and choose **Import template JSON**. Imported templates are added to the saved template library and selected, but are not applied automatically.

Bundles use schema version 1 and the `wicked-media-timeline-template` kind. Imports validate the format, duration, track count, track types, and unique track IDs before saving. Input is limited to 64 KiB. Bundles contain only template names, duration, and track IDs/types; they never include clip records, captions, or local media paths.


## Built-in starter layouts

Use **Add starter layouts** in the timeline editor to seed a library with three reusable empty layouts:

- **Vertical Short · 60s** — main video, overlay video, voiceover, music, and captions.
- **Quick Tutorial · 90s** — screen recording, camera, narration, music, and captions.
- **Podcast · 120s** — two camera tracks, two voice tracks, music, and captions.

Existing templates with the same names are left untouched, so running the action again does not create duplicates. Starter layouts contain no media clips or local source paths. Applying a layout replaces the current track structure; save the current project first if it should be retained.
