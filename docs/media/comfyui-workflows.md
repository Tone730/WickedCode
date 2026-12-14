# ComfyUI workflow presets

Wicked Code stores reusable ComfyUI API-format workflow presets separately from generated outputs and model weights. Presets can be exported as a versioned JSON bundle and imported into another installation.

## Portable bundle format

- Format identifier: `wicked-code-comfyui-workflows`.
- Current schema version: `1`.
- Maximum 50 presets per bundle or local preset library.
- Each workflow source is limited to 5 MB, measured in UTF-8 bytes.
- The complete serialized bundle and imported bundle text are limited to 20 MB, measured in UTF-8 bytes.
- Preset IDs must be unique within a bundle; names and timestamps are validated.
- Workflow source must parse as ComfyUI API-format JSON and pass Wicked Code workflow inspection. ComfyUI UI graph exports are not accepted as API workflows.

Import validates the complete bundle before merging. Existing local preset IDs are never overwritten: colliding incoming presets are skipped and reported. An import that would exceed the 50-preset library limit is rejected rather than partially applied.

Bundles contain workflow configuration only. They do not include checkpoints, LoRAs, custom nodes, generated media, credentials, or other ComfyUI installation state. Imported workflows should be reviewed before submission; workflow validation is not a guarantee that third-party custom nodes or remote resources are safe.

The size limits count encoded UTF-8 bytes rather than JavaScript string characters, so multibyte text cannot bypass the configured limits.
