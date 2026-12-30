![Leyou Meeting · Host a discussion with GPT and Gemini](docs/images/cover.png)

<p align="center">
  <a href="https://github.com/lgt317/leyou-meeting/releases/download/v1.0.0/leyou-meeting-1.0.0-windows-x64.zip"><img src="docs/images/download-en.png" width="270" alt="Download Leyou Meeting v1.0.0 for Windows x64"></a>
</p>
<p align="center">
  <a href="#quick-start">Quick start</a> · <a href="https://github.com/lgt317/leyou-meeting/releases/latest">Latest release</a> · <a href="https://github.com/lgt317/leyou-meeting/releases/download/v1.0.0/SHA256SUMS.txt">SHA-256</a> · <a href="README.md">简体中文</a>
</p>

**Leyou Meeting** brings Codex CLI and Antigravity CLI to the same table on Windows. Ask GPT and Gemini for independent answers, work through a proposal with one, then invite the other to challenge it. You decide what goes into the minutes.

> The UI is in Simplified Chinese. The unsigned Windows x64 installer is about 41 MB. Bring your own CLI accounts and provider quotas.

## Three ways to run a meeting

| Goal | Try this |
| --- | --- |
| Compare independent answers | Choose 同时发言 to see two replies side by side. |
| Challenge a proposal | Ask GPT to summarize the discussion, invite Gemini to review it, then ask both to address the disagreements. |
| Delegate a task | Choose 委派任务. Gemini assigns the work, GPT delivers it and Gemini reviews the result. You can swap roles. |

![Side-by-side discussion with simulated replies](docs/images/demo.gif)

The demo uses simulated replies. [Full-size screenshot](docs/images/discussion.png) · [Notices](THIRD_PARTY_NOTICES.md) · [Feedback](https://github.com/lgt317/leyou-meeting/issues)

## Quick start

Use Windows 10 or 11 x64, Chrome or Edge, and your own signed-in CLI tools. GPT uses `codex.exe` and Gemini uses `agy.exe`. The app does not distribute either CLI. Features and available models depend on your CLI versions and accounts.

**Desktop.** Download the ZIP ending in `windows-x64.zip` from [Releases](https://github.com/lgt317/leyou-meeting/releases/latest), verify it against `SHA256SUMS.txt`, extract the unsigned installer and run `Leyou-Meeting-Setup.exe`. Choose a host nickname. The installer includes Node.js. Use the tray menu to select a trusted `agy.exe` or sign in. Closing the window leaves the service running. Click the tray icon to reopen or select 大退 to stop it.

**Source.** With Node.js 22+ installed, run these commands at the repository root. There are no required npm dependencies.

```powershell
npm test
npm start
```

Open `http://127.0.0.1:17846/`. Use Ctrl+C to stop the server. Run `npm run login:gpt` or `npm run login:gemini` if needed. Start a question with “GPT,” or “Gemini,” to invite a single participant. Later turns can share earlier public replies.

**Optional components.** Images and TXT, Markdown and CSV attachments work without Python. For Office files and text PDFs, create a Python 3.12 virtual environment named `.venv` in the application directory and use its interpreter to install `requirements-docs.txt`. See [voice setup](docs/VOICE.md) for local transcription and speech synthesis. Restart the service after configuration.

## Privacy

The app stores meetings in the browser and writes public records under `%USERPROFILE%\Leyou Meetings`. Both agents share the workspace. Treat files there as visible to both. Model requests go through your provider accounts and may incur charges. Local transcription does not make the model conversation offline. Deleting a meeting in the browser keeps the archived files. Never expose the local service to a network.

## License and branding

The code is available under the [MIT License](LICENSE). Keep the copyright and permission notices. Rights in the Leyou names, logo and app icon are reserved. Use your own branding when releasing a modified product. See the [brand policy](NOTICE.md).

See [build notes](CONTRIBUTING.md) and [security](SECURITY.md).

This independent project is not affiliated with OpenAI or Google.
