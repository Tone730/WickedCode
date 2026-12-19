# Venice, Abliterator, and local abliterated models

## Provider distinctions

Wicked Code tracks three separate options; they are not interchangeable:

1. **Venice AI hosted API** — OpenAI-compatible API at `https://api.venice.ai/api/v1`. It publishes a changing catalog of text, code, image, video, audio, embedding, and other models. Discover models from `GET /models` and roles/traits from `GET /models/traits`; do not freeze model IDs in the UI. The `most_uncensored` and `default_code` traits are resolved by Venice and can change. Read each model's capability flags and privacy tier before offering tools or vision. Web search is enabled through `venice_parameters`.
2. **Abliterator hosted API** — separate provider at `https://abliterator.ai/v1` (OpenAI Chat Completions) and `https://abliterator.ai` (Anthropic Messages). The published model IDs are `deepseek-v4.1-flash-abliterated` and `kimi-k3.1-pro-abliterated`. Credentials use `ABLITERATOR_API_KEY`. This is prepaid metered usage; show model, token estimate, and estimated cost/credit before paid cloud requests.
3. **OBLITERATUS local research toolkit** — separate AGPL-3.0 Python application at `https://github.com/elder-plinius/OBLITERATUS`. It studies refusal directions, activation steering, and model-weight interventions. It is not the same as the hosted Abliterator API. Do not bundle or import it into Wicked Code without a separate AGPL compliance review. Prefer an optional process/CLI integration and make the user choose the source model, method, output directory, and resource budget.

## Implementation in Wicked Code

- `wicked/runtime/venice-provider.ts` defines the official endpoint and auth contract, parses live model catalog metadata and trait mappings, and normalizes per-model capabilities and privacy tiers.
- `wicked/runtime/venice-provider.test.ts` covers malformed catalogs, duplicate IDs, capability differences, and trait resolution.
- `wicked/runtime/abliterator-provider.ts` records the two published hosted model choices, OpenAI/Anthropic endpoints, environment-variable name, context metadata, and metered billing classification.
- `wicked/runtime/abliterator-provider.test.ts` covers the provider contract and known model IDs.
- The developer-tool catalog includes Venice, hosted Abliterator, and OBLITERATUS as distinct entries.

These modules are capability/configuration foundations, not yet live network adapters. The next integration work is secure credential storage, provider registration in the actual Model Hub, model refresh, streaming/tool-call compatibility tests, usage reporting, and explicit consent for cloud data transfer.

## Model discovery and safety metadata

Venice documents an OpenAI-compatible API and a dynamic catalog. The UI should refresh catalog and trait metadata at runtime and cache only with a freshness timestamp. Never infer a model's privacy or tool/vision support from its marketing name. Display at least:

- provider and model ID;
- privacy tier (Private, Anonymized, TEE, E2EE, or Unknown);
- context and output limits when supplied;
- tool calling, reasoning, code, vision, and web-search flags;
- current input/output price when supplied;
- last catalog refresh and provider status.

A missing capability flag means **unknown/unsupported**, not true. If model metadata is missing, do not enable tool calling or send images by assumption.

## Candidate open-weight families

Use the live Hugging Face catalog and exact model card/revision rather than a hard-coded "uncensored" list. Candidate families seen in the current abliterated catalog include Qwen abliterated variants, DeepSeek V4 Flash variants, and OBLITERATUS-published checkpoints. Their parameter counts, quantizations, architecture support, licenses, and provenance differ. The 12 GB VRAM / 16 GB RAM target should prioritize small quantized models; large MoE and frontier-scale checkpoints are hosted/server candidates, not desktop recommendations.

Before installation, verify the exact repository, immutable revision, file size, SHA-256, license, architecture, quantization, tokenizer, context metadata, and source provenance. Treat third-party modified weights as untrusted artifacts and run them in an isolated runtime. Do not silently replace a baseline model.

## REA — Reverse Engineer Anything

The intended REA is the MIT-licensed agent toolchain at `https://github.com/morluto/rea` / `https://rea.tools`, not a generic label for binary reversing. I also inspected `isTurn/REA`; it is a fork whose repository metadata points back to `morluto/rea`, so Wicked Code's integration guidance uses the upstream project's official package and release instructions.

REA offers a local MCP/CLI and an agent skill for evidence-led analysis across shipped native binaries, JavaScript/Electron packages, .NET assemblies, Android packages, firmware, browser applications, recorded network traffic, and runtime behavior. Its result model emphasizes source-linked Evidence, coverage, and explicit unknowns/limitations.

Wicked Code's catalog now includes REA plus complementary tools:

- Ghidra: static analysis, disassembly, decompilation, graphing, and scripting.
- Rizin and Cutter: command-line and GUI reverse engineering.
- angr: symbolic execution, CFG recovery, and program analysis.
- Frida: authorized runtime instrumentation.
- Binwalk: firmware and embedded-file inspection.
- JADX and Apktool: Android package/code/resource analysis.
- ILSpy: managed .NET decompilation.

REA itself is not vendored. `wicked/runtime/rea-mcp-profile.ts` now defines the pinned `rea-agents@7.1.0` launch argv, validates absolute local workspaces, parses Node versions, and enforces the upstream Node.js engine range `^22.23.4 || ^24.22.1 || >=26.12.1`; its unit tests cover version boundaries and unsafe workspace input. This is a launch-profile/preflight foundation only: it does not install packages, spawn the process, connect an MCP transport, or install the skill. The next step is an optional REA MCP connection manager: discover an existing `rea` executable or let the user review an install plan; register the official local server; expose tool inventory/health; and install or update the official `reverse-engineer-anything` skill with backup and diff. Do not overwrite an existing agent configuration or automatically install native engines. REA's setup does not install every native provider; engine prerequisites remain separately managed.

### REA workflow design

1. User selects a local artifact, app, capture, or explicitly authorized target.
2. Wicked Code hashes the source and records its path, type, size, and provenance.
3. REA chooses the target-specific static/runtime workflow and returns Evidence, coverage, and limitations.
4. The agent builds a traceable explanation or implementation plan; every claim links back to Evidence.
5. Reconstructed code is written into a separate workspace, then compiled and tested against observed behavior.
6. Preserve the original artifact and reports; never run unknown binaries on the host by default.

Default to read-only inspection. Attaching to processes, injecting instrumentation, patching binaries, extracting firmware, capturing traffic, or executing reconstructed code requires explicit target selection and approval. Use only software, devices, accounts, and network traffic the user owns or is authorized to inspect. Do not use this integration to bypass licensing, DRM, authentication, or access controls.

## References

- Venice API: https://venice.ai/venice-api
- Venice API docs: https://github.com/veniceai/api-docs
- Venice model catalog: https://docs.venice.ai/models/text
- Abliterator API: https://abliterator.ai/
- Abliterator quickstart: https://abliterator.ai/docs/quickstart
- OBLITERATUS: https://github.com/elder-plinius/OBLITERATUS
- Hugging Face abliterated catalog: https://huggingface.co/models?other=abliterated
- REA: https://github.com/morluto/rea
- Ghidra: https://github.com/NationalSecurityAgency/ghidra
- Rizin: https://github.com/rizinorg/rizin
- Cutter: https://github.com/rizinorg/cutter
- angr: https://github.com/angr/angr
- Frida: https://github.com/frida/frida
- Binwalk: https://github.com/ReFirmLabs/binwalk
- JADX: https://github.com/skylot/jadx
- Apktool: https://github.com/iBotPeaches/Apktool
- ILSpy: https://github.com/icsharpcode/ILSpy
