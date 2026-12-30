# Leyou Meeting · 乐游会议室

[简体中文](README.md) · [Data and permissions](SECURITY.md) · [Notices](THIRD_PARTY_NOTICES.md)

Host a meeting with two AI participants on Windows. Ask GPT and Gemini for independent answers, follow up with one participant, then ask the other to challenge the minutes. Branch a conversation, assign a task with review rounds, star important turns, and export decisions to Markdown.

![Side-by-side discussion with simulated responses](docs/images/discussion.png)

The UI is in Simplified Chinese. The screenshots and [walkthrough](docs/images/demo.gif) use synthetic replies. This independent project is not affiliated with OpenAI or Google.

## Quick start

Use Windows 10 or 11 x64, Chrome or Edge, and your own signed-in CLI tools. GPT uses `codex.exe` and Gemini uses `agy.exe`. The app does not distribute either CLI. Features and available models depend on your CLI versions and accounts.

**Desktop.** If available, download `leyou-meeting-1.0.0-windows-x64.zip` from Releases, verify it against `SHA256SUMS.txt`, extract the unsigned installer and run `Leyou-Meeting-Setup.exe`. Choose a host nickname. The installer includes Node.js. Use the tray menu to select a trusted `agy.exe` or sign in. Closing the window leaves the service running. Click the tray icon to reopen or select 大退 to stop it.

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
