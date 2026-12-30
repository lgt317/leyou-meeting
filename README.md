# 乐游会议室 · Leyou Meeting

[English](README.en.md) · [语音配置](docs/VOICE.md) · [数据与安全](SECURITY.md) · [更新记录](CHANGELOG.md)

你主持，GPT 和 Gemini 分坐两侧。先让他俩独立回答同一个问题，或者和一位聊透，再请另一位找漏洞。把不同意见、最终决定和下一步留在同一场会议里。

![双栏讨论演示，左边建议改引导，右边建议先看复访](docs/images/discussion.png)

上图与[操作动图](docs/images/demo.gif)均由本地模拟回答生成。界面为简体中文，项目面向 Windows x64，独立于 OpenAI 和 Google。

## 试开一场会

1. 选择「同时发言」，输入“团队只有一周时间，该优化新手引导，还是增加一个高级功能？”
2. 追问“GPT，给我一个周五就能验收的方案。”这一轮只请 GPT 作答。也能用“一号，”“1号，”“二号，”“2号，”开头。
3. 点「整理纪要」，再点「邀请二号评审」。Gemini 可以质疑或推翻建议。需要双方回应分歧时，再点「交叉印证」。
4. 把有价值的轮次标星，写下定论，导出 Markdown 纪要。要试另一条思路，可以从某一轮开启分支。

还支持自由讨论、辩论、专家身份、任务委派和分轮验收。点击左侧员工可设置思考强度。用量与缓存数据取决于命令行返回的信息，缺失不代表零消耗。

## 安装桌面版

**准备好 Windows 10/11 x64、Chrome 或 Edge，以及已登录的 Codex CLI 和 Antigravity CLI。** 两个席位分别查找 `codex.exe` 和 `agy.exe`。只有桌面客户端时，请确认对应命令行也能使用。可单独使用已接入的席位。

1. 从本项目 GitHub Releases 中选择 `leyou-meeting-1.0.0-windows-x64.zip`。若尚无发布包，可按下节从源码运行。用 PowerShell 的 `Get-FileHash 文件路径 -Algorithm SHA256` 与同版 `SHA256SUMS.txt` 对照。
2. 解压并运行 `Leyou-Meeting-Setup.exe`，填写主持人昵称。该安装包未做代码签名，请核实来源。安装包带有 Node.js，不含账号、第三方命令行或语音模型。
3. 从桌面「乐游会议室 (Leyou Meeting)」打开。若未识别二号，在系统托盘右键选择「指定二号命令行」，选中可信的 `agy.exe`。需要时通过托盘分别登录，回到「接入与使用说明」重新检测。

关闭窗口会保留服务，单击托盘图标可回来。左下角「退出」确认后会停止服务，托盘也可选「大退」。请避免同时从源码和桌面启动同一版本。

## 从源码运行

在 Windows 上使用 Node.js 22 或更新版本。核心服务只使用内置模块，直接在仓库根目录执行以下命令。

```powershell
npm test
npm start
```

也可以直接执行 `node server.mjs --open`，访问 `http://127.0.0.1:17846/`。保持终端开启，按 Ctrl+C 停止。需要登录时运行 `npm run login:gpt` 或 `npm run login:gemini`。源码版使用浏览器，没有托盘。

- CLI 版本和账号权限会影响模型、快速模式、续聊、工具及额度查询。支持的参数见 [engines.mjs](engines.mjs)。未发现可用 Astra 时，GPT 使用 Codex 本机默认模型。切换账号或更新配置后请重启服务。
- 文字、图片、TXT、Markdown 和 CSV 可直接发送。DOCX、XLSX、PPTX 和文字版 PDF 解析需要 Python 3.11 或 3.12。进入程序目录，执行下方命令后重启服务。桌面版的程序目录是 `%LOCALAPPDATA%\Programs\LeyouMeetingPublic`。
- [本地语音](docs/VOICE.md)可选，使用听写、文字问答和朗读的轮流发言方式。

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-docs.txt
```

## 数据去哪了

会议界面使用当前浏览器的本地存储。公开讨论还会按日期写入 `%USERPROFILE%\Leyou Meetings`。当天首场使用日期目录，后续会议使用时间子目录。同场两位成员共用工作区，各自保持会话。清理浏览器后可选择「从本机恢复」找回可用的公开记录。请单独备份重要内容。

问答会通过本机 CLI 发给对应服务并可能产生费用。导入 Codex 历史需要选择并确认。请先阅读[隐私与权限说明](SECURITY.md)，特别是共享目录、删除范围和后续同步规则。

## 许可与品牌

项目代码采用 [MIT 许可证](LICENSE)，可修改、商用和再分发，请保留版权和许可文本。「乐游」系列品牌名称、Logo 和应用图标的相关权利保留。独立发布修改版时，请使用自己的名称和图标。详见[品牌使用说明](NOTICE.md)。

## 开发与发布

[贡献及构建说明](CONTRIBUTING.md) · [第三方说明](THIRD_PARTY_NOTICES.md)

![乐游会议室首页](docs/images/home.png)
