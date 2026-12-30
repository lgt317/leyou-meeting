"""Offline dictation worker. Receives mono 16 kHz PCM16, never a file name."""
import base64
import ctypes
import json
import os
from pathlib import Path
import sys

os.environ.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1")
room = Path(__file__).resolve().parent
libraries = os.environ.get("LEYOU_ASR_LIBS")
if libraries:
    sys.path.insert(0, libraries)
elif (room / "bin/asr").is_dir():
    sys.path.insert(0, str(room / "bin/asr"))
def load():
    from faster_whisper import WhisperModel
    model = room / "bin/whisper-small"
    for name in ("model.bin", "config.json", "tokenizer.json"):
        if not (Path(model) / name).is_file():
            raise FileNotFoundError(name)
    return WhisperModel(str(model), device="cpu", compute_type="int8", cpu_threads=6, local_files_only=True)

def simplified(text):
    if sys.platform != "win32" or not text:
        return text
    buf = ctypes.create_unicode_buffer(2 * len(text) + 1)
    if ctypes.windll.kernel32.LCMapStringW(0x0804, 0x02000000, text, -1, buf, len(buf)):
        return buf.value
    return text

def recognize(model, raw, call=False):
    import numpy as np
    samples = np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768
    if not 4800 <= len(samples) <= 1440000 or np.abs(samples).max() < 0.006:
        return ""
    segments, _ = model.transcribe(
        samples, language="zh", beam_size=3, temperature=0, condition_on_previous_text=False,
        vad_filter=True, vad_parameters=dict(min_silence_duration_ms=500, speech_pad_ms=320),
        initial_prompt="乐游会议室，主持人，GPT，Gemini，会议纪要，方案评审，委派任务。"
    )
    chunks = list(segments)
    # An uncertain fragment in hands-free mode must not turn into a
    # different question by silently dropping a name or a negation.
    if call and any(s.no_speech_prob >= 0.6 or s.avg_logprob <= -0.9 for s in chunks):
        return ""
    text = "".join(s.text.strip() for s in chunks if s.no_speech_prob < 0.8 and s.avg_logprob > -1.1)
    return simplified(text)

if __name__ == "__main__":
    engine = None
    for line in sys.stdin:
        try:
            item = json.loads(line)
            if engine is None:
                engine = load()
            if item.get("warm") is True:
                print('{"ready":true}', flush=True)
                continue
            raw = base64.b64decode(item["pcm"], validate=True)
            result = {"text": recognize(engine, raw, item.get("call") is True)}
        except Exception:
            result = {"error": "asr" if engine else "model"}
        print(json.dumps(result), flush=True)
