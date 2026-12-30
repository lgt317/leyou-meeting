"""Local Kokoro v1.1-zh synthesizer. Input/output are UTF-8 JSON lines."""
import base64
import io
import json
import os
from pathlib import Path
import re
import sys
import wave

def no_network(event, _):
    if event in {"socket.connect", "socket.getaddrinfo", "socket.sendto", "urllib.Request"}:
        raise PermissionError("offline voice worker")

sys.addaudithook(no_network)
root = Path(__file__).resolve().parent
os.chdir(root)
sys.path.insert(0, str(root / "bin/tts"))
import numpy as np
import sherpa_onnx as sherpa

def build():
    folder = "bin/kokoro-int8-multi-lang-v1_1/"
    kokoro = sherpa.OfflineTtsKokoroModelConfig(
        model=folder+"model.int8.onnx", voices=folder+"voices.bin",
        tokens=folder+"tokens.txt", data_dir=folder+"espeak-ng-data",
        lexicon=folder+"lexicon-us-en.txt,"+folder+"lexicon-zh.txt,voice-words.txt")
    model = sherpa.OfflineTtsModelConfig(kokoro=kokoro, num_threads=3, provider="cpu")
    config = sherpa.OfflineTtsConfig(
        model=model, silence_scale=0.17,
        rule_fsts=",".join(folder+name+"-zh.fst" for name in ("phone","date","number")))
    return sherpa.OfflineTts(config)

def spoken(text):
    # Only the spoken copy changes. Keep useful units and clock times which
    # would otherwise lose their symbols or turn into unrelated numbers.
    text = re.sub(r"[\u200b-\u200d\ufe0f“”‘’「」『』《》【】\"]", "", text)
    text = re.sub(r"[（(]", "，", text)
    text = re.sub(r"[）)]", "，", text)
    text = re.sub(r"[—…]+", "，", text)
    text = re.sub(r"(?<!\d)([01]?\d|2[0-3])[:：]([0-5]\d)(?![\d:：])",
                  lambda m: str(int(m[1]))+"点"+(m[2]+"分" if m[2]!="00" else "整"), text)
    text = re.sub(r"(?<=\d),(?=\d{3}(?:\D|$))", "", text)
    text = re.sub(r"(\d+(?:\.\d+)?)\s*[%％]", r"百分之\1", text)
    text = re.sub(r"[¥￥](\d+(?:\.\d+)?)(?![\d.元])", r"\1元", text)
    text = re.sub(r"(?i)(?<![a-z])h\s*5(?![a-z0-9])", " H 五 ", text)
    text = re.sub(r"(?i)(?<![a-z0-9])([23])d(?![a-z])", r" \1 D ", text)
    text = re.sub(r"(?i)(?<![a-z])(chat\s*)?g\s*p\s*t(?![a-z])",
                  lambda m: " Chat G P T " if m[1] else " G P T ", text)
    text = re.sub(r"(?i)(?<![a-z])gemini(?![a-z])", " Gemini ", text)
    text = re.sub(r"(?<![a-zA-Z])(?:CEO|AI|API|CLI|QR|ID|PPT|PDF|USB|UI|UX|CPU|GPU|HTML|CSS|JS|VR|AR|OCR|URL|VIP|BGM|NFC|APP)(?![a-zA-Z])",
                  lambda m: " "+" ".join(m.group())+" ", text)
    text = re.sub(r"\s+", " ", text)
    text = re.sub(r"\s+([，。！？、；：])",r"\1",text).strip()
    return re.sub(r"[，、]+(?=[，。！？、；：])", "", text).lstrip("，")

def finish_phrase(data, hz, text, rate):
    # Trim padding at the outside only. Preserve breaths and unvoiced
    # consonants, even when the preceding vowel is much louder.
    level = np.abs(data)
    peak = level.max()
    if peak < 0.001:
        raise ValueError("no speech")
    voiced = np.flatnonzero(level > peak * 0.004)
    start = max(0, voiced[0] - int(hz*0.032))
    end = voiced[-1]+1
    pause = 0.24 if text.endswith(("。", ".", "？", "?", "！", "!")) else (
        0.17 if text.endswith(("；", ";", "：", ":")) else
        0.115 if text.endswith(("，", ",", "、")) else 0.055)
    tail = round(pause*hz/rate)
    data = data[start:end+tail].copy()
    # Use speech level for consistent loudness between clauses and speakers,
    # with peak headroom and a gain ceiling for very quiet passages.
    rms = np.sqrt(np.mean(np.square(data[:end-start])))
    data *= min(29400/peak, 3800/rms, 64000)
    fade = min(int(hz*0.004), len(data)//2)
    if fade:
        ramp = np.linspace(0, 1, fade)
        data[:fade] *= ramp
        data[-fade:] *= ramp[::-1]
    return np.pad(data.astype("<i2"), (0, end-start+tail-len(data)))

def synthesize(tts, text, speaker, rate):
    if not 3 <= speaker < tts.num_speakers or not 0.7 <= rate <= 1.6:
        raise ValueError("invalid voice")
    text = spoken(text)
    # The client already finds sentence boundaries. Let the model hear the
    # full clause, including its punctuation, instead of resetting at commas.
    config = sherpa.GenerationConfig()
    config.sid = speaker
    config.speed = rate * (0.975 if text.endswith(("？", "?")) else 1.0)
    config.extra = {"min_words_in_sentence":"48", "max_words_in_sentence":"64"}
    result = tts.generate(text, config)
    data = np.asarray(result.samples, dtype=np.float32)
    if not data.size or not np.all(np.isfinite(data)):
        raise ValueError("no audio")
    pcm = finish_phrase(data, result.sample_rate, text, rate)
    with io.BytesIO() as buf:
        with wave.open(buf,"wb") as wav:
            wav.setparams((1,2,result.sample_rate,0,"NONE","NONE"))
            wav.writeframes(pcm.tobytes())
        return buf.getvalue()

if __name__ == "__main__":
    engine = build()
    for line in sys.stdin:
        try:
            item = json.loads(line)
            data = synthesize(engine, item["text"], item["speaker"], item["rate"])
            result = {"audio":base64.b64encode(data).decode("ascii")}
        except Exception:
            result = {"error":"synthesis"}
        print(json.dumps(result),flush=True)
