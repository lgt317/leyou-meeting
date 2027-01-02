# Test a trusted, locally built package. No installation or desktop changes.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$version = (Get-Content -LiteralPath "$root\package.json" -Raw -Encoding UTF8 | ConvertFrom-Json).version
$zip = Join-Path $root "dist\leyou-meeting-$version-windows-x64.zip"
$temp = Join-Path $root ("dist\check-"+[guid]::NewGuid().ToString('N'))
$sample = Join-Path $temp 'room'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::ExtractToDirectory($zip,$temp)
$assembly = [Reflection.Assembly]::LoadFile((Join-Path $temp 'Leyou-Meeting-Setup.exe'))
$extract = $assembly.GetType('RoomSetup').GetMethod('Extract',[Reflection.BindingFlags]'Static,NonPublic')
$extract.Invoke($null,@($sample.PSObject.BaseObject,'主持甲',[Action[int]]{param($percent)}))
foreach ($file in 'LICENSE','NOTICE.md','THIRD_PARTY_NOTICES.md') {
    $original = (Get-FileHash -LiteralPath (Join-Path $root $file)).Hash
    if ((Get-FileHash -LiteralPath (Join-Path $sample $file)).Hash -ne $original) {
        throw "Packaged notice differs from source: $file"
    }
}
foreach ($file in 'web/index.html','web/meeting.mjs','recovery.mjs') {
    $content = Get-Content -LiteralPath (Join-Path $sample $file) -Raw -Encoding UTF8
    if (!$content.Contains('主持甲') -or $content.Contains('小乐')) { throw "Nickname check failed in $file" }
}
foreach ($file in '乐游会议室.exe','bin/Node-LICENSE.txt','project.mjs','smart-projects.mjs','studio-space.mjs','voice-v1/voice-in.py','python-path.mjs','docs/VOICE.md','desktop/leyou-v120.ico','web/favicon.svg') {
    if (!(Test-Path -LiteralPath (Join-Path $sample $file))) { throw "Missing $file" }
}
if ((Get-FileHash -LiteralPath "$sample\bin\node.exe").Hash -ne 'B1ACE379282A421FDD144E7B4B6870BEC23DABA268F8919E3405B307D7C5500E') {
    throw 'Node.js runtime mismatch'
}
$launcher = [Reflection.Assembly]::Load([IO.File]::ReadAllBytes("$sample\乐游会议室.exe")).GetType('Launcher')
$expected = @{ TaskbarTitle = 'leyou'; RoomMarker = 'LeyouMeetingPublicDesktop_17846_Window'; Title = '乐游会议室 · Leyou Meeting' }
foreach ($key in $expected.Keys) {
    if ($launcher.GetField($key,[Reflection.BindingFlags]'Static,NonPublic').GetRawConstantValue() -cne $expected[$key]) {
        throw "Unexpected launcher setting: $key"
    }
}
$oldHome = $env:CODEX_HOME
Push-Location -LiteralPath $sample
try {
    $env:CODEX_HOME = Join-Path $temp 'empty'
    & '.\bin\node.exe' --input-type=module -e "import {createRoom} from './server.mjs';const s=createRoom({runner:async()=>''});s.listen(0,'127.0.0.1',async()=>{try{const u='http://127.0.0.1:'+s.address().port;const id=await (await fetch(u+'/ping')).json();const html=await (await fetch(u)).text();if(id.app!=='leyou-meeting-v120'||!html.includes('主持甲'))throw Error('Unexpected app');console.log(id.app)}finally{s.stopRoom()}})"
    if ($LASTEXITCODE -ne 0) { throw 'Packaged service failed' }
} finally {
    $env:CODEX_HOME = $oldHome
    Pop-Location
}
Write-Output "Verified packaged service in $sample"
