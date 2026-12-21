# Wicked730 family integration

Wicked Code integrates the public companion repository [Tone730/Wicked730](https://github.com/Tone730/Wicked730) as an optional model family. This is an integration of the model presets, role prompts, and planned learning architecture—not a claim that new foundation weights have been trained.

## Family presets

| Member | Role | Published base | Suggested local tag | Approximate Q4 size | Default context in Wicked Code |
|---|---|---|---|---:|---:|
| Wicked730 | Coding and tool use | Huihui Qwen3-Coder-30B-A3B abliterated | `huihui_ai/qwen3-coder-abliterated:30b-a3b-instruct-q4_K_M` | 18.7 GB GGUF | 32K |
| Wicked730-Deep | Reasoning and research | Huihui DeepSeek-R1-Distill-Qwen-32B abliterated | `huihui_ai/deepseek-r1-abliterated:32b` | ~20 GB | 32K |
| Wicked730-Vision | Vision and documents | Huihui Qwen2.5-VL-7B abliterated | `huihui_ai/qwen2.5-vl-abliterated:7b` | ~6 GB estimate | 32K |

The family is represented in the Model Hub catalog with exact model IDs, context guidance, size estimates, and hardware caveats. Three specialist agent profiles are staged with the installer. The model IDs are suggestions, not proof that a model is installed or downloadable from every backend.

## Hardware guidance

The 30B and 32B models are optional high-memory downloads. They are not suitable defaults for the project's 12 GB VRAM / 16 GB RAM target. The 14B Deep fallback is listed by the source project at roughly 9 GB, but must be tested with the actual quantization and context size. Wicked730-Vision 7B is the first family member to test on that desktop target; begin at 32K context and verify actual VRAM/RAM use.

The upstream Qwen3-Coder GGUF publisher lists Q4_K_M at about 18.7 GB. Direct GGUF installation is intentionally not enabled until a specific artifact revision and SHA-256 can be pinned. The vision GGUF path also needs an end-to-end multimodal projector/image-input test. Ollama tags are listed as optional provider identifiers.

## Learning architecture worth adopting

The source project separates low-cost learning from weight training:

1. Persona, task prompts, and few-shot examples.
2. Curated knowledge packs and retrieval.
3. Versioned, privacy-filtered datasets and preference pairs.
4. Optional LoRA refreshes behind an evaluation gate and explicit approval.

Wicked Code should reuse its existing memory, agent observations, model hub, and local inference services rather than launch a second uncontrolled background daemon. External teacher calls must be opt-in, budget-limited, privacy-labelled, and synthetic-only by default. Personal chats, code, vault contents, credentials, and files must not be sent to anonymous teachers.

The source repository describes the family as v0.0.6 and explicitly says no model weights have been trained in that repository yet. Treat the current models as published open-weight derivatives plus persona/configuration and learning infrastructure. Do not advertise trained Wicked730 weights until an actual training run, evaluation report, artifact hash, and release are available.

## Follow-up integration phases

- [x] Add the three family members to the Model Hub catalog.
- [x] Expose model IDs, size, context, license, and hardware metadata to Model Hub consumers.
- [x] Add Code, Deep, and Vision specialist agent profiles.
- [ ] Add guided Ollama Modelfile creation and verified GGUF install flows.
- [ ] Port selected knowledge packs with source attribution and local indexing.
- [ ] Adapt the event schema and filtered learning queue to Wicked Code's existing observation store.
- [ ] Add a controllable learning dashboard with pause/resume, budget caps, privacy review, and eval-gated training.
- [ ] Add family council/task routing only after provider and image/tool-call compatibility tests pass.

## Source

- [Wicked730 repository](https://github.com/Tone730/Wicked730)
- [Wicked730 model family and co-learning design](https://github.com/Tone730/Wicked730/blob/main/docs/family.md)
- [Wicked730 learning system](https://github.com/Tone730/Wicked730/blob/main/docs/learning-system.md)
- [Qwen3-Coder abliterated model](https://huggingface.co/huihui-ai/Huihui-Qwen3-Coder-30B-A3B-Instruct-abliterated)
- [Qwen3-Coder GGUF quantizations](https://huggingface.co/mradermacher/Huihui-Qwen3-Coder-30B-A3B-Instruct-abliterated-GGUF)
- [Qwen2.5-VL abliterated model](https://huggingface.co/huihui-ai/Qwen2.5-VL-7B-Instruct-abliterated)
