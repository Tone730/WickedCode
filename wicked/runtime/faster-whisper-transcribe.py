import json
import sys
from faster_whisper import WhisperModel

if len(sys.argv) != 6:
    raise SystemExit("Expected input path, model, language, compute type, and device.")

audio_path, model_size, language, compute_type, device = sys.argv[1:6]
model = WhisperModel(model_size, device=device, compute_type=compute_type)
segments, info = model.transcribe(
    audio_path,
    language=language or None,
    word_timestamps=True,
    vad_filter=True,
)
words = []
for segment in segments:
    for word in segment.words or []:
        if len(words) >= 100000:
            raise RuntimeError("Transcript exceeds 100000 words.")
        words.append({
            "word": word.word,
            "start": word.start,
            "end": word.end,
        })

print(
    "WICKED_TRANSCRIPT_JSON:"
    + json.dumps(
        {"language": info.language, "words": words},
        ensure_ascii=False,
        allow_nan=False,
    )
)
