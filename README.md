![乐游会议室 · Leyou Meeting — 你来主持，GPT 和 Gemini 同桌讨论](docs/images/cover.png)

<p align="center">
  <a href="https://github.com/lgt317/leyou-meeting/releases/latest"><img src="docs/images/download.png" width="270" alt="下载乐游会议室 Windows x64 安装包"></a>
</p>
<p align="center">
  <a href="#安装桌面版">安装说明</a> · <a href="https://github.com/lgt317/leyou-meeting/releases/latest">最新版本</a> · <a href="https://github.com/lgt317/leyou-meeting/releases/latest/download/SHA256SUMS.txt">SHA-256 校验</a> · <a href="README.en.md">English</a>
</p>

**乐游会议室**让你在一个窗口里指挥两位 AI。让 GPT 起草方案，请 Gemini 挑出漏洞，再让他俩针对分歧各自作答。你来拍板，结论和讨论留在同一份纪要里。

> **下载前请确认**　Windows 10/11 x64，已安装 Chrome 或 Edge。两位成员分别使用你自己的 Codex CLI 和 Antigravity CLI 账号与额度。安装包约 41 MB，未签名。

## 一场会，三种开法

| 你想做什么 | 怎么开 |
| --- | --- |
| 听两份独立意见 | 选「同时发言」，同一个问题，左右两栏对照着看。 |
| 找出方案盲点 | 先单独和 GPT 讨论，点「整理纪要」→「邀请二号评审」→「交叉印证」。 |
| 把任务交出去 | 点「委派任务」，让 Gemini 派工，GPT 执行，Gemini 验收。角色可互换，通过就停。 |

![模拟讨论，两位 AI 分别建议优化新手引导和验证用户复访](docs/images/demo.gif)

演示使用模拟回答。[查看高清对照图](docs/images/discussion.png) · [配置本机语音](docs/VOICE.md) · [数据与安全](SECURITY.md) · [更新记录](CHANGELOG.md)

## 试开一场会

1. 选择「同时发言」，输入“团队只有一周时间，该优化新手引导，还是增加一个高级功能？”
2. 追问“GPT，给我一个周五就能验收的方案。”这一轮只请 GPT 作答。也能用“一号，”“1号，”“二号，”“2号，”开头。
3. 点「整理纪要」，再点「邀请二号评审」。Gemini 可以质疑或推翻建议。需要双方回应分歧时，再点「交叉印证」。
4. 把有价值的轮次标星，写下定论，导出 Markdown 纪要。要试另一条思路，可以从某一轮开启分支。

**引用追问**　选中回答中的一段文字，点击「添加到对话」。输入框上方会显示原文和来源，可以添加多段、查看或移除。输入新问题后再发送。引用会跟随这轮问题保存，点击来源可回看原文。

还支持自由讨论、辩论、专家身份、任务委派和分轮验收。点击左侧员工可设置思考强度。用量与缓存数据取决于命令行返回的信息，缺失不代表零消耗。

## 创作模式与工作区（1.2.0）

1. 点击「创作模式」，直接描述想做的文件。无需选择项目。GPT 和 Gemini 可以并行工作，草稿分别存入本场的「GPT 工作成果」和「Gemini 工作成果」。
2. 在「工作区」查看预览、挑选文件并设为定稿。Gemini 优先用内置工具写入并读回文件。如果后续命令受限，已核验的成果仍可查看。「本机已读回」只确认内容已保存，运行或渲染结果请另行核对。
3. 需要参考现有项目时，打开「高级设置」并选择可信目录。先检查草稿，再点「应用到项目」，确认目标路径和改动。覆盖前会备份原文件。应用到项目后如需推送到 GitHub，使用已配置 HTTPS origin 的干净仓库，勾选准备推送清单，另行确认文件和分支。
4. 想交给其他工具继续做，点击「执行交接单」，检查内容后保存到工作区。交接单可能包含本机路径和讨论内容，分享前请核对。

首次使用 GPT 请完成 Codex 的 Windows 沙箱设置。创作授权仅在本场生效，刷新和重启后保留，点击「关闭」即可撤销。升级前请等待任务结束，备份重要文件，升级后检查旧会议的关联目录。

### 插话和任务队列

有人正在回答时，也可以切换接收人，点击「插话」安排下一轮。空闲成员先开始，忙碌成员按顺序接手。在任务队列中可拖动排序、置顶、修改或取消待执行任务。输入框右下角可以选择 Enter 或 Ctrl + Enter 发送。

## 安装桌面版

**准备好 Windows 10/11 x64、Chrome 或 Edge，以及已登录的 Codex CLI 和 Antigravity CLI。** 两个席位分别查找 `codex.exe` 和 `agy.exe`。只有桌面客户端时，请确认对应命令行也能使用。可单独使用已接入的席位。

1. 打开[正式发布页](https://github.com/lgt317/leyou-meeting/releases/latest)，下载文件名以 `windows-x64.zip` 结尾的安装包。用 PowerShell 的 `Get-FileHash 文件路径 -Algorithm SHA256` 与同版 `SHA256SUMS.txt` 对照。
2. 解压并运行 `Leyou-Meeting-Setup.exe`，填写主持人昵称。该安装包未做代码签名，请核实来源。安装包带有 Node.js，不含账号、第三方命令行或语音模型。
3. 从桌面「乐游会议室 (Leyou Meeting)」打开。若未识别二号，在系统托盘右键选择「指定二号命令行」，选中可信的 `agy.exe`。需要时通过托盘分别登录，回到「接入与使用说明」重新检测。

桌面窗口的任务栏标签和标题栏显示 `leyou`。关闭窗口会保留服务，单击托盘图标可回来。左下角「退出」确认后会停止服务，托盘也可选「大退」。请避免同时从源码和桌面启动同一版本。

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

会议界面使用当前浏览器的本地存储。公开讨论还会按日期写入 `%USERPROFILE%\Leyou Meetings`。新会议按日期和时间分目录，旧会议沿用原目录。同场两位成员共用工作区，各自保持会话。清理浏览器后可选择「从本机恢复」找回可用的公开记录。请单独备份重要内容。

问答会通过本机 CLI 发给对应服务并可能产生费用。导入 Codex 历史需要选择并确认。请先阅读[隐私与权限说明](SECURITY.md)，特别是共享目录、删除范围和后续同步规则。

## 许可与品牌

项目代码采用 [MIT 许可证](LICENSE)，可修改、商用和再分发，请保留版权和许可文本。「乐游」系列品牌名称、Logo 和应用图标的相关权利保留。独立发布修改版时，请使用自己的名称和图标。详见[品牌使用说明](NOTICE.md)。

## 开发与发布

遇到问题或有新的开会方式？欢迎[提交反馈](https://github.com/lgt317/leyou-meeting/issues)，请先隐去聊天记录、凭据和个人目录。

[贡献及构建说明](CONTRIBUTING.md) · [第三方说明](THIRD_PARTY_NOTICES.md) · [乐游主页](https://github.com/lgt317)

本项目由社区独立开发，与 OpenAI 和 Google 无隶属关系。

![乐游会议室首页](docs/images/home.png)
