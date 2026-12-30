# One local WinRT synthesizer. Commands are UTF-8 JSON lines on stdin, never PS code or SSML.
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$engine = [Windows.Media.SpeechSynthesis.SpeechSynthesizer,Windows.Media.SpeechSynthesis,ContentType=WindowsRuntime]::new()
$streamType = [Windows.Media.SpeechSynthesis.SpeechSynthesisStream,Windows.Media.SpeechSynthesis,ContentType=WindowsRuntime]
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetGenericArguments().Count -eq 1 -and
    $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation' + [char]96 + '1'
} | Select-Object -First 1
$wait = $asTask.MakeGenericMethod($streamType)
$voices = @([Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | Where-Object { $_.Language -eq 'zh-CN' })
while ($null -ne ($line = [Console]::ReadLine())) {
    try {
        $req = ConvertFrom-Json -InputObject $line
        if ($req.list) {
            $result = @{voices=@($voices | ForEach-Object { @{name=$_.DisplayName;gender=$_.Gender.ToString()} })}
        } else {
            $voice = $voices | Where-Object { $_.DisplayName -eq $req.voice -and $_.Gender.ToString() -eq $req.gender } | Select-Object -First 1
            if (!$voice) { throw 'voice unavailable' }
            $engine.Voice = $voice
            $engine.Options.SpeakingRate = [double]$req.rate
            $op = $engine.SynthesizeTextToStreamAsync($req.text)
            $stream = $wait.Invoke($null,@($op)).GetAwaiter().GetResult()
            $audio = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($stream)
            $mem = [IO.MemoryStream]::new()
            try {
                $audio.CopyTo($mem)
                $result = @{audio=[Convert]::ToBase64String($mem.ToArray());voice=$engine.Voice.DisplayName}
            } finally { $mem.Dispose();$audio.Dispose();$stream.Dispose() }
        }
    } catch { $result = @{error=$_.Exception.Message} }
    [Console]::WriteLine((ConvertTo-Json -Compress -Depth 3 -InputObject $result))
}
$engine.Dispose()
