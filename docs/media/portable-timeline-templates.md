# Portable timeline templates

Wicked Code timeline templates can be exported as standalone JSON bundles and imported into another workspace.

## Bundle format

- Schema version: `1`
- Kind: `wicked-media-timeline-template`
- Name, duration, and ordered track IDs/kinds are preserved.
- Video, audio, and caption track types are supported.
- Clip content, captions, source media paths, and other project-specific data are intentionally excluded.

## Import and export validation

The runtime helpers `exportMediaTimelineTemplate` and `importMediaTimelineTemplate` validate the bundle envelope and layout. Imports reject malformed JSON, unknown schema versions, invalid durations, duplicate or invalid track IDs, unsupported track kinds, and bundles larger than 64 KiB.

Imported data is a clean template draft. Save it through the timeline template library to assign local timestamps and an ID. Applying a template creates empty tracks; it never imports or executes media files.

## Example

```json
{
  "schemaVersion": 1,
  "kind": "wicked-media-timeline-template",
  "name": "Podcast layout",
  "durationSeconds": 90,
  "tracks": [
    { "id": "video", "kind": "video" },
    { "id": "voice", "kind": "audio" },
    { "id": "music", "kind": "audio" },
    { "id": "captions", "kind": "caption" }
  ]
}
```
