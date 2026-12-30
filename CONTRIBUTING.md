# 开发与构建

建议先以空白浏览器配置运行，避免测试内容进入日常会议。用虚构的对话和文件复现问题，请勿提交本机路径、登录信息、聊天导出或额度截图。

## 测试

- `npm test` 运行 Node.js 测试。自动化测试使用临时工作区和模拟模型，无需登录。CI 在 Windows 和 Node.js 24 上执行相同命令。
- 可选界面演示需要 Playwright 和 Chrome。若本机开发环境已有 Playwright，运行 `node scripts/demo.mjs`。该脚本会在 `docs/images` 更新两张截图，验证模拟回复和刷新后的记录。它不会使用日常浏览器配置。
- 修改授权、附件、自动讨论或恢复逻辑时，请提供相应的行为测试。改动 CLI 参数时，说明测试的 CLI 版本、模型及已知限制。

## Windows x64 安装包

在已审查的源码树中使用 PowerShell 7 和 Windows 自带的 .NET Framework 4.x C# 编译器。脚本只复制明确列出的运行文件。无需网络，无需管理员权限。默认读取 PATH 中的 node.exe。运行应用可用其他兼容版本的 Node.js，构建安装包要求使用与仓库内许可文件匹配且 SHA-256 已核对的 Node.js v26.15.1 Windows x64 运行时。

```powershell
npm test
npm run build:windows
.\scripts\test-installer.ps1
```

也可以直接执行 `.\scripts\build-windows.ps1 -NodeExe 'C:\Program Files\nodejs\node.exe'`。脚本将生成的安装包和独立构建目录放在 `dist` 中。测试脚本会从本机刚构建的 ZIP 加载安装程序，调用解包方法，不启动 GUI。只对自己构建的可信安装包运行该测试。

## 发布检查

1. 核对授权、项目名、版本、更新记录和第三方说明。替换运行时时同步核实来源、许可证及构建脚本中的两个校验值。
2. 用 `git status --short` 和 `git diff --cached` 检查跟踪文件及隐私。确认没有模型、个人数据、临时文件、账号、登录凭据、真实会议截图或安装程序。
3. 从审核后的提交导出源码。使用全新目录重新运行测试和构建。对发布资产计算 SHA-256，记录实际验证的环境和未测试的功能。
4. 发布资产包括安装 ZIP、可选源码 ZIP 和 SHA256SUMS.txt。上传前再次检查，勿把整个工作目录或 `dist` 当作发布包。
