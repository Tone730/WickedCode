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
