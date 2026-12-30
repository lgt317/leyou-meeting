# 可选本机语音 / Optional local voice

基础版没有语音模型。语音通话按「听写 → 模型文字回复 → 本机朗读」轮流进行，会有等待时间。模型请求仍需网络，并使用账号额度。

1. 使用 Python 3.12 x64。在源码根目录或桌面安装目录 `%LOCALAPPDATA%\Programs\LeyouMeetingPublic` 放置虚拟环境。已有 `.venv` 时跳过第一行。

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-voice.txt
.\.venv\Scripts\python.exe -c "import faster_whisper, sherpa_onnx, numpy"
```

2. 依照各自许可从原发布者获取 [faster-whisper-small](https://huggingface.co/Systran/faster-whisper-small) 和 [sherpa-onnx 的 Kokoro 多语模型](https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models)。需要完整模型目录，保留其他配套文件。下载量较大，程序不会自动下载。以下为程序检查的目录结构。

```text
voice-v1/bin/
  whisper-small/
    config.json  model.bin  tokenizer.json
  kokoro-int8-multi-lang-v1_1/
    model.int8.onnx  voices.bin  tokens.txt
    espeak-ng-data/
    lexicon-us-en.txt  lexicon-zh.txt
    date-zh.fst  number-zh.fst  phone-zh.fst
```

3. 大退后重新启动，进入「语音」试听两个席位，再允许麦克风权限并测试听写。若仍显示「语音包」，检查是否多解压了一层文件夹。若组件加载失败，检查 Python 导入结果和模型版本。可以通过环境变量 `LEYOU_PYTHON` 指定另一个受信任解释器的绝对路径。

Local speech uses the Python environment above and both model directories. Install the dependencies and full model files separately, restart the service and allow microphone access. Only speech recognition and playback are local. The selected provider still receives the transcribed question.
