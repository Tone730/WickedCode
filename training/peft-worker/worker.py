#!/usr/bin/env python3
"""Offline, single-request PEFT LoRA worker for Wicked Code.

The host must provision the Python environment and a pinned local checkpoint.
This worker never downloads models or installs packages.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import platform
import re
import shutil
import sys
import tempfile
import time
import uuid
from pathlib import Path
from typing import Any

PROTOCOL_VERSION = 1
MAX_INPUT_BYTES = 8 * 1024 * 1024
MAX_EXAMPLES = 2000
MAX_TEXT_CHARS = 16000
MAX_SEQUENCE_LENGTH = 512
ID_RE = re.compile(r"^[a-z0-9][a-z0-9._-]{0,127}$", re.I)
SECRET_RE = re.compile(
    r"-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----|"
    r"\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{16,})\b|"
    r"\b(?:api[_-]?key|private[_-]?key|access[_-]?token|password|passwd|client[_-]?secret)\s*[:=]\s*\S{8,}",
    re.I,
)
EMAIL_RE = re.compile(r"\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b", re.I)
LOCAL_PATH_RE = re.compile(r"(?:[A-Z]:\\Users\\|/Users/)[^\\/\s]+", re.I)


def emit_progress(phase: str, completed: int, total: int, message: str) -> None:
    if phase not in ("loading", "training", "evaluating", "saving"):
        return
    value = {"phase": phase, "completedSteps": max(0, int(completed)),
             "totalSteps": max(0, int(total)), "message": str(message)[:160]}
    sys.stderr.write("WICKED_TRAINING_PROGRESS:" + json.dumps(value, separators=(",", ":")) + "\\n")
    sys.stderr.flush()

def emit(value: dict[str, Any]) -> None:
    sys.stdout.write(json.dumps(value, separators=(",", ":"), ensure_ascii=False) + "\n")
    sys.stdout.flush()


def load_dependencies():
    try:
        import torch
        import transformers
        import peft
        import safetensors
    except Exception as exc:
        raise RuntimeError(
            "Missing or incompatible local training dependencies. Follow "
            "training/peft-worker/README.md; no packages are installed automatically."
        ) from exc
    return torch, transformers, peft, safetensors


def detect_device(torch):
    if torch.cuda.is_available():
        # ROCm builds expose the HIP runtime through the CUDA-compatible API.
        if getattr(torch.version, "hip", None):
            return "amd", torch.cuda.get_device_name(0), int(torch.cuda.get_device_properties(0).total_memory)
        return "nvidia", torch.cuda.get_device_name(0), int(torch.cuda.get_device_properties(0).total_memory)
    return "cpu", platform.processor() or platform.machine(), 0


def probe(args) -> dict[str, Any]:
    try:
        import psutil
        ram_mib = int(psutil.virtual_memory().available / (1024 * 1024))
    except Exception:
        ram_mib = 0
    try:
        torch, _, _, _ = load_dependencies()
    except Exception as exc:
        return {"type": "readiness", "readiness": {
            "backend": "pytorch-peft", "device": "cpu", "ready": False,
            "availableRamMiB": ram_mib, "requiredRamMiB": 0,
            "availableVramMiB": 0, "requiredVramMiB": 0, "reason": str(exc),
        }}
    device, device_name, vram = detect_device(torch)
    # Conservative floor for the frozen base model plus activations and OS.
    # CUDA/ROCm use ordinary LoRA (not bitsandbytes); CPU needs substantially
    # more RAM and is intentionally not advertised on small-memory systems.
    required_vram = 8 * 1024 if device in ("amd", "nvidia") else 0
    required_ram = 6 * 1024 if device != "cpu" else 24 * 1024
    checkpoint_ok = Path(args.checkpoint_dir).is_dir() and (Path(args.checkpoint_dir) / "config.json").is_file()
    runtime_ok = (device in ("amd", "nvidia") and vram >= required_vram) or (
        device == "cpu" and ram_mib >= required_ram
    )
    ready = bool(checkpoint_ok and runtime_ok and ram_mib >= 4 * 1024)
    reason = None
    if not checkpoint_ok:
        reason = "Pinned local training checkpoint is missing or incomplete."
    elif not runtime_ok:
        reason = "Detected device does not meet the conservative memory floor for this training profile."
    elif ram_mib < 4 * 1024:
        reason = "Less than 4 GiB of available system RAM."
    return {"type": "readiness", "readiness": {
        "backend": "pytorch-peft", "device": device, "ready": ready,
        "availableRamMiB": ram_mib, "requiredRamMiB": required_ram,
        "availableVramMiB": vram, "requiredVramMiB": required_vram,
        "reason": reason or f"Ready on {device_name}.",
    }}


def validate_examples(examples):
    if not isinstance(examples, list) or len(examples) < 20 or len(examples) > MAX_EXAMPLES:
        raise ValueError("Training requires between 20 and 2000 approved examples.")
    seen = set()
    safe = []
    for item in examples:
        if not isinstance(item, dict):
            continue
        ident, prompt, expected = item.get("id"), item.get("prompt"), item.get("expected")
        source = item.get("source")
        quality = item.get("qualityScore")
        if not isinstance(quality, (int, float)) or isinstance(quality, bool) or not 0.85 <= quality <= 1:
            continue
        if not isinstance(ident, str) or not ID_RE.fullmatch(ident):
            continue
        if not isinstance(prompt, str) or not isinstance(expected, str):
            continue
        if not (0 < len(prompt) <= MAX_TEXT_CHARS and 0 < len(expected) <= MAX_TEXT_CHARS):
            continue
        if SECRET_RE.search(prompt) or SECRET_RE.search(expected) or EMAIL_RE.search(prompt + expected):
            continue
        if LOCAL_PATH_RE.search(prompt) or LOCAL_PATH_RE.search(expected):
            continue
        if source == "raw-user-content":
            continue
        if source == "user-contributed-consented" and item.get("consented") is not True:
            continue
        if source not in ("approved-synthetic", "user-contributed-consented"):
            continue
        digest = hashlib.sha256((prompt + "\0" + expected).encode("utf-8")).hexdigest()
        if digest in seen:
            continue
        seen.add(digest)
        safe.append((prompt, expected))
    if len(safe) < 20:
        raise ValueError("Fewer than 20 examples passed the worker's independent safety checks.")
    return safe


def train(args, envelope):
    torch, transformers, peft, _ = load_dependencies()
    from torch.utils.data import Dataset
    from transformers import AutoModelForCausalLM, AutoTokenizer, Trainer, TrainingArguments
    from peft import LoraConfig, TaskType, get_peft_model

    checkpoint = Path(args.checkpoint_dir).resolve(strict=True)
    root = Path(args.artifact_root).resolve(strict=True)
    requested_root = Path(envelope.get("artifactRoot", "")).resolve(strict=True)
    if requested_root != root:
        raise ValueError("Request artifact root does not match the worker's configured root.")
    if not (checkpoint / "config.json").is_file():
        raise ValueError("Pinned checkpoint directory is incomplete.")
    examples = validate_examples(envelope.get("examples"))
    emit_progress("loading", 0, 0, "Loading pinned tokenizer and base model")\n    emit_progress("loading", 0, 0, "Loading pinned tokenizer and base model")
    tokenizer = AutoTokenizer.from_pretrained(str(checkpoint), local_files_only=True, trust_remote_code=False)
    if tokenizer.pad_token is None:
        tokenizer.pad_token = tokenizer.eos_token
    device, _, _ = detect_device(torch)
    dtype = torch.float32 if device == "cpu" else (
        torch.bfloat16 if device == "amd" and torch.cuda.is_bf16_supported() else torch.float16
    )
    model = AutoModelForCausalLM.from_pretrained(
        str(checkpoint), local_files_only=True, trust_remote_code=False,
        torch_dtype=dtype, low_cpu_mem_usage=True,
    )
    model.config.use_cache = False
    model.gradient_checkpointing_enable()
    model = get_peft_model(model, LoraConfig(
        task_type=TaskType.CAUSAL_LM, r=8, lora_alpha=16, lora_dropout=0.05,
        target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"],
        bias="none",
    ))

    class EncodedDataset(Dataset):
        def __init__(self, rows):
            self.rows = []
            for prompt, expected in rows:
                prefix = tokenizer(prompt, add_special_tokens=True, truncation=True, max_length=MAX_SEQUENCE_LENGTH // 2)
                suffix = tokenizer(expected + (tokenizer.eos_token or ""), add_special_tokens=False,
                                   truncation=True, max_length=MAX_SEQUENCE_LENGTH // 2)
                ids = prefix["input_ids"] + suffix["input_ids"]
                labels = [-100] * len(prefix["input_ids"]) + suffix["input_ids"]
                ids = ids[:MAX_SEQUENCE_LENGTH]
                labels = labels[:MAX_SEQUENCE_LENGTH]
                if not any(x != -100 for x in labels):
                    continue
                pad = MAX_SEQUENCE_LENGTH - len(ids)
                self.rows.append({
                    "input_ids": torch.tensor(ids + [tokenizer.pad_token_id] * pad, dtype=torch.long),
                    "attention_mask": torch.tensor([1] * len(ids) + [0] * pad, dtype=torch.long),
                    "labels": torch.tensor(labels + [-100] * pad, dtype=torch.long),
                })
        def __len__(self):
            return len(self.rows)
        def __getitem__(self, index):
            return self.rows[index]

    # Deterministic split; the pipeline still runs its own held-out promotion benchmark.
    split = max(2, len(examples) // 10)
    train_rows, eval_rows = examples[split:], examples[:split]
    training_data, evaluation_data = EncodedDataset(train_rows), EncodedDataset(eval_rows)
    if len(training_data) < 2 or len(evaluation_data) < 2:
        raise ValueError("Not enough tokenizable examples for a train/evaluation split.")

    started = int(time.time() * 1000)
    adapter_id = "student-" + uuid.uuid4().hex
    staging = Path(tempfile.mkdtemp(prefix=".wicked-training-", dir=str(root)))
    final_dir = root / adapter_id
    try:
        training_args = TrainingArguments(
            output_dir=str(staging / "trainer-state"),
            per_device_train_batch_size=1, per_device_eval_batch_size=1,
            gradient_accumulation_steps=4, num_train_epochs=1,
            learning_rate=2e-4, logging_steps=5, eval_strategy="epoch",
            save_strategy="no", report_to=[], fp16=(device == "nvidia"),
            bf16=(device == "amd" and dtype == torch.bfloat16),
            gradient_checkpointing=True, dataloader_num_workers=0,
            optim="adamw_torch", remove_unused_columns=False,
        )
        trainer = Trainer(model=model, args=training_args, train_dataset=training_data,
                          eval_dataset=evaluation_data, tokenizer=tokenizer)

        from transformers import TrainerCallback
        class WickedProgressCallback(TrainerCallback):
            def on_train_begin(self, args, state, control, **kwargs):
                emit_progress("training", 0, int(state.max_steps or 0), "Training student adapter")
            def on_step_end(self, args, state, control, **kwargs):
                emit_progress("training", int(state.global_step), int(state.max_steps or 0), "Training student adapter")
            def on_evaluate(self, args, state, control, **kwargs):
                emit_progress("evaluating", int(state.global_step), int(state.max_steps or 0), "Evaluating training split")

        trainer.add_callback(WickedProgressCallback())
        trainer.train()
        emit_progress("evaluating", int(trainer.state.global_step), int(trainer.state.max_steps or 0), "Finalizing training evaluation")
        metrics = trainer.evaluate()
        emit_progress("saving", int(trainer.state.global_step), int(trainer.state.max_steps or 0), "Saving verified adapter artifact")
        eval_loss = float(metrics.get("eval_loss", float("nan")))
        if not torch.isfinite(torch.tensor(eval_loss)).item() or eval_loss < 0:
            raise RuntimeError("Trainer returned invalid evaluation loss.")
        # A bounded normalized validation score; final promotion uses a separate benchmark.
        score = 1.0 / (1.0 + eval_loss)
        adapter_dir = staging / "adapter"
        model.save_pretrained(str(adapter_dir), safe_serialization=True)
        tokenizer.save_pretrained(str(adapter_dir))
        artifact = adapter_dir / "adapter_model.safetensors"
        if not artifact.is_file() or artifact.stat().st_size <= 0 or artifact.stat().st_size > 4 * 1024**3:
            raise RuntimeError("PEFT did not produce a bounded Safetensors adapter.")
        digest = hashlib.sha256()
        with artifact.open("rb") as stream:
            for chunk in iter(lambda: stream.read(1024 * 1024), b""):
                digest.update(chunk)
        size = artifact.stat().st_size
        completed = int(time.time() * 1000)
        manifest = {
            "schemaVersion": 1, "adapterId": adapter_id, "format": "peft-safetensors",
            "baseModel": {
                "catalogId": args.catalog_id, "repository": args.repository, "revision": args.revision,
            },
            "artifact": {"path": "adapter_model.safetensors", "sha256": digest.hexdigest(), "sizeBytes": size},
            "training": {"backend": "pytorch-peft", "backendVersion": transformers.__version__,
                         "startedAt": started, "completedAt": completed},
            "evaluation": {"benchmarkId": "worker-validation-v1", "score": score,
                           "sampleCount": len(evaluation_data), "passedAt": completed},
            "createdAt": completed,
        }
        (adapter_dir / "manifest.json").write_text(json.dumps(manifest, separators=(",", ":")), encoding="utf-8")
        os.replace(adapter_dir, final_dir)
        return {"type": "trained", "adapter": {
            "id": adapter_id, "artifactPath": adapter_id + "/adapter_model.safetensors",
            "sha256": digest.hexdigest(), "createdAt": completed, "manifest": manifest,
        }}
    finally:
        shutil.rmtree(staging, ignore_errors=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--checkpoint-dir", required=True)
    parser.add_argument("--artifact-root", required=True)
    parser.add_argument("--catalog-id", required=True)
    parser.add_argument("--repository", required=True)
    parser.add_argument("--revision", required=True)
    args = parser.parse_args()
    if not ID_RE.fullmatch(args.catalog_id) or not re.fullmatch(r"[A-Za-z0-9._-]+/[A-Za-z0-9._-]+", args.repository) or not re.fullmatch(r"[a-f0-9]{40}", args.revision):
        raise ValueError("Training checkpoint identity must use a valid catalog ID, repository, and immutable 40-character revision.")
    os.environ.update({
        "HF_HUB_OFFLINE": "1", "TRANSFORMERS_OFFLINE": "1",
        "HF_HUB_DISABLE_TELEMETRY": "1", "TOKENIZERS_PARALLELISM": "false",
    })
    raw = sys.stdin.buffer.read(MAX_INPUT_BYTES + 1)
    if len(raw) > MAX_INPUT_BYTES:
        raise ValueError("Worker request exceeds the 8 MiB protocol limit.")
    envelope = json.loads(raw.decode("utf-8"))
    if not isinstance(envelope, dict) or envelope.get("protocolVersion") != PROTOCOL_VERSION:
        raise ValueError("Unsupported training worker protocol.")
    action = envelope.get("action")
    if action == "probe":
        emit(probe(args))
    elif action == "train":
        emit(train(args, envelope))
    else:
        raise ValueError("Unsupported worker action.")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        # Keep stdout reserved for the single protocol response.
        sys.stderr.write(f"wicked-peft-worker: {type(exc).__name__}: {exc}\n")
        sys.stderr.flush()
        sys.exit(2)
