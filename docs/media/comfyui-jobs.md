# ComfyUI job dashboard data limits

Wicked Code normalizes ComfyUI queue and history responses before presenting them in the media-job dashboard.

- At most 500 running entries and 500 pending entries are retained from one queue response.
- At most 500 history jobs are retained from one history response.
- At most 200 recognized output assets are retained per job.
- Queue and history prompt IDs longer than 200 characters are ignored.
- ComfyUI API response bodies are streamed with a 25 MB maximum before JSON parsing.
- Model discovery inspects at most 20000 node types and 100000 input definitions, returns at most 2000 selectors, and scans at most 2000 raw choices per selector while exposing no more than 500 unique choices.
- Recognized model families include checkpoints, LoRAs, VAEs, ControlNets, upscalers, embeddings, CLIP/CLIP Vision, UNets, style models, IP-Adapter, motion models, hypernetworks, and GLIGEN.
- The model catalog browser shows at most 100 selectors and 50 choice labels per selector at once; workflow editing exposes at most 100 model inputs.
- Workflow submission requests are limited to 5 MB of serialized JSON, measured in UTF-8 bytes.
- Malformed queue rows and unsafe or unsupported output paths are ignored; queue/history truncation is reported in warnings.

Recognized assets are exposed as relative ComfyUI `/view` paths with URL-encoded filename, subfolder, and output type. Filenames and subfolders are checked to prevent traversal and path separator injection. These checks constrain the generated view path; they do not establish that an output file is trustworthy.

The limits keep unusually large or malformed local ComfyUI responses from expanding memory use and dashboard data without bound. They are display/normalization limits and do not delete jobs or files from ComfyUI.
