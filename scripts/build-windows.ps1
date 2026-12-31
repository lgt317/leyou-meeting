param([string]$NodeExe = (Get-Command node.exe -ErrorAction Stop).Source)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$NodeExe = (Resolve-Path -LiteralPath $NodeExe).Path
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
Add-Type -AssemblyName System.IO.Compression.FileSystem
Add-Type -AssemblyName System.IO.Compression
function Assert-ArtifactHash([string]$file, [string]$expected) {
    if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $expected) {
        throw "Unexpected file hash. Check the Node.js x64 v26.15.1 runtime and notices before packaging. $file"
    }
}
Assert-ArtifactHash $NodeExe 'B1ACE379282A421FDD144E7B4B6870BEC23DABA268F8919E3405B307D7C5500E'
Assert-ArtifactHash (Join-Path $root 'desktop\Node-LICENSE.txt') '1566D3E45EF9276DDBF693D9EB7E4FA60D25261C13F9FEEBB800158294D88CC8'
$version = (Get-Content -Raw -LiteralPath (Join-Path $root 'package.json') -Encoding UTF8 | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Invalid version' }
$dist = Join-Path $root 'dist'
$work = Join-Path $dist ([guid]::NewGuid().ToString('N'))
$stage = Join-Path $work 'app'
$setup = Join-Path $work 'setup'
New-Item -ItemType Directory -Path $stage,$setup -Force | Out-Null
function Copy-RuntimeFile([string]$source, [string]$relative) {
    $path = Join-Path $stage $relative
    New-Item -ItemType Directory -Path (Split-Path $path -Parent) -Force | Out-Null
    Copy-Item -LiteralPath $source -Destination $path
}
function New-RoomZip([string]$folder, [string]$file) {
    [IO.Compression.ZipFile]::CreateFromDirectory($folder,$file,[IO.Compression.CompressionLevel]::Optimal,$false,[Text.Encoding]::UTF8)
}
# Never include the entire working tree, local data, virtual environments or downloaded models.
$files = @(
    'archive.mjs','codex-chats.mjs','documents.mjs','engines.mjs','local-agy.mjs','login.mjs',
    'meter.mjs','project.mjs','smart-projects.mjs','studio-space.mjs','creation.mjs','pictures.mjs','python-path.mjs','recovery.mjs','server.mjs','sessions.mjs',
    'voice.mjs','workspace.mjs','extract-document.py','requirements-docs.txt','requirements-voice.txt',
    'web/app.mjs','web/balances.mjs','web/call-mic.js','web/call.mjs','web/discussion.mjs',
    'web/index.html','web/library.mjs','web/mark.svg','web/favicon.svg','web/meeting.mjs','web/meter-view.mjs',
    'web/studio.mjs','web/style.css','web/table.svg','web/tasks.mjs','web/usage.mjs','web/voice.mjs',
    'voice-v1/voice-in.py','voice-v1/voice-neural.py','voice-v1/voice-out.ps1','voice-v1/voice-words.txt',
    'README.md','README.en.md','SECURITY.md','docs/VOICE.md','THIRD_PARTY_NOTICES.md','LICENSE','NOTICE.md',
    'CONTRIBUTING.md','CHANGELOG.md','docs/images/demo.gif','docs/images/home.png','docs/images/discussion.png',
    'docs/images/cover.png','docs/images/download.png','docs/images/download-en.png'
)
foreach ($relative in $files) { Copy-RuntimeFile (Join-Path $root $relative) $relative }
Copy-RuntimeFile $NodeExe 'bin\node.exe'
Copy-RuntimeFile (Join-Path $root 'desktop\Node-LICENSE.txt') 'bin\Node-LICENSE.txt'
$icon = Join-Path $root 'desktop\leyou.ico'
Copy-RuntimeFile $icon 'desktop\leyou-v120.ico'
$flags = @('/nologo','/target:winexe','/platform:x64','/optimize+','/codepage:65001','/utf8output',
    '/r:System.Windows.Forms.dll','/r:System.Drawing.dll','/r:Microsoft.CSharp.dll',"/win32icon:$icon")
& $compiler @flags "/out:$stage\乐游会议室.exe" (Join-Path $root 'desktop\Launcher.cs')
if ($LASTEXITCODE -ne 0) { throw 'Launcher compilation failed' }
$payload = Join-Path $work 'payload.zip'
New-RoomZip $stage $payload
& $compiler @flags '/r:System.IO.Compression.dll' "/resource:$payload,Room.package" "/out:$setup\Leyou-Meeting-Setup.exe" (Join-Path $root 'desktop\RoomSetup.cs')
if ($LASTEXITCODE -ne 0) { throw 'Installer compilation failed' }
$zip = "leyou-meeting-$version-windows-x64.zip"
New-RoomZip $setup (Join-Path $work $zip)
Copy-Item -LiteralPath (Join-Path $work $zip) -Destination (Join-Path $dist $zip) -Force
Write-Output "Build folder: $work"
Get-FileHash -LiteralPath (Join-Path $dist $zip) -Algorithm SHA256 | Format-List
