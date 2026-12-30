const names={codex:'GPT',agy:'Gemini'}
export const demo={
  codex:'我觉得，咱们先做五张样卡吧。明天带到现场，看看大家怎么用。',
  agy:'好啊，我再补充一点。要是扫码就得注册，你还愿意继续吗？'
}
export const voices={
  codex:[
    {voice:'Kokoro-80',label:'温润',speaker:80},
    {voice:'Kokoro-69',label:'清朗',speaker:69},
    {voice:'Kokoro-92',label:'沉稳',speaker:92},
    {voice:'Kokoro-60',label:'明快',speaker:60},
    {voice:'Microsoft Kangkang',label:'康康'}
  ],
  agy:[
    {voice:'Kokoro-10',label:'柔和',speaker:10},
    {voice:'Kokoro-5',label:'温和',speaker:5},
    {voice:'Kokoro-53',label:'轻快',speaker:53},
    {voice:'Kokoro-42',label:'明亮',speaker:42},
    {voice:'Microsoft Yaoyao',label:'瑶瑶'},
    {voice:'Microsoft Huihui',label:'慧慧'}
  ]
}
const prefKey='leyou-meeting.voice'
const rates=[0.85,1,1.04,1.08,1.2,1.4]
export const previewRate=1.04
function preferences(){
  let p
  try{p=JSON.parse(localStorage.getItem(prefKey))}catch{}
  const selected=id=>voices[id].find(v=>v.voice===p?.[id])?.voice||voices[id][0].voice
  return {auto:p?.auto===true,rate:rates.includes(p?.rate)?p.rate:previewRate,
    codex:selected('codex'),agy:selected('agy')}
}

// Keep intonation across commas. Break long sentences at a clause, or at
// a word boundary as a last resort. Leave the closing quote with its sentence.
let segmenter
function phrases(text){
  const parts=[]
  const sentence=/[。！？!?；;…]+[。！？!?…”」』）)】"’]*|\.(?=\s|$)/g
  const clause=/[，、：—](?!\d)|[,](?!\d)|(?<!\d):/g
  for(let start=0;start<text.length;){
    const head=text.slice(start,start+42)
    const limit=parts.length?32:23
    const end=sentence.exec(head)
    let n=end?sentence.lastIndex:text.length-start
    sentence.lastIndex=0
    if(n>limit){
      const cuts=Array.from(head.matchAll(clause),m=>m.index+1)
        .filter(i=>i>=8&&i<=limit&&n-i>=6)
      if(cuts.length)n=cuts.at(-1)
      else if(n>36){
        if(Intl.Segmenter)segmenter??=new Intl.Segmenter('zh',{granularity:'word'})
        const words=segmenter?Array.from(segmenter.segment(head),s=>s.index):[]
        n=words.filter(i=>i>=8&&i<=limit&&!/^[，。！？：；、,!?;…%％”」』）]/.test(head.slice(i))).at(-1)||limit
        if(/[\uD800-\uDBFF]/.test(head[n-1]))n--
      }
    }
    const part=text.slice(start,start+n)
    if(/[\p{L}\p{N}]/u.test(part))parts.push(part)
    else if(parts.length&&parts.at(-1).length+part.length<=40)parts[parts.length-1]+=part
    start+=n
  }
  return parts
}

// Read prose, skipping code blocks, markup and link destinations.
export function speechChunks(source,natural=false){
  const text=source.replace(/^[ \t]*([~\x60]{3,})[^\n]*\n[\s\S]*?(?:^[ \t]*\1[ \t]*$|(?![\s\S]))/gm,'\n')
    .replace(/!\[[^\]]*\]\([^)]+\)/g,'').replace(/\[([^\]]+)\]\([^)]+\)/g,'$1')
    .replace(/https?:\/\/[^\s，。！？、；）]+/gi,'')
    .split(/\r?\n/).map(line=>line.trim().replace(/^(?:#{1,6}\s+|[-+*]\s+|>\s*)/,'')
      .replace(/^(\d+)[.)]\s+/,'$1、').replace(/[*\x60~#_]/g,'').replace(/\s*\|\s*/g,'，')
      .replace(/^[，\s]+|[，\s]+$/g,'').trim())
    .filter(line=>/[\p{L}\p{N}]/u.test(line))
    .map(line=>/[.。？！!?；;，,：:…][”」』）)"’]*$/.test(line)?line:line+'。').join('')
  if(natural)return phrases(text)
  const parts=[]
  let remaining=text
  const size=175,min=60
  while(remaining.length>size){
    const end=remaining.slice(0,size)
    let i=Math.max(...['。','！','？','；','!','?'].map(ch=>end.lastIndexOf(ch)))+1
    if(i<min)i=Math.max(...['，',',','、','：',' '].map(ch=>end.lastIndexOf(ch)))+1
    if(i<min)i=size
    if(/[\uD800-\uDBFF]/.test(remaining[i-1]))i--
    parts.push(remaining.slice(0,i))
    remaining=remaining.slice(i)
  }
  if(remaining)parts.push(remaining)
  return parts
}

async function encodeAudio(blob){
  const decoder=new OfflineAudioContext(1,1,16000)
  const buffer=await decoder.decodeAudioData(await blob.arrayBuffer())
  const channel=buffer.getChannelData(0)
  if(channel.length<4800)throw new Error('录音太短，请再说一遍。')
  const pcm=new Int16Array(Math.min(channel.length,16000*90))
  for(let i=0;i<pcm.length;i++)pcm[i]=Math.round(32767*Math.min(1,Math.max(-1,channel[i])))
  const bytes=new Uint8Array(pcm.buffer)
  let binary=''
  for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384))
  return btoa(binary)
}

export function setupVoice({api,panel,icon,toast,changed,insert}){
  const $=s=>document.querySelector(s)
  const prefs=preferences(),mic=$('#mic'),settings=$('#voiceSettings')
  const bar=$('#voiceBar'),pause=$('#voicePause'),finish=$('#micFinish'),stop=$('#voiceStop')
  let context,current,capture,press
  const queue=[]
  const replay=new Map()
  let cachedSeconds=0
  function draw(){
    const recording=capture?.state==='recording',preview=current?.preview
    const label=capture?({permission:'正在请求麦克风权限',recording:'正在聆听',processing:'正在本机转文字…'})[capture.state]:
      current?names[current.id]+(current.paused?' · 已暂停':current.playing?' · 播报中':' · 准备播报…'):''
    settings.classList.toggle('enabled',prefs.auto)
    settings.title='语音设置 · 自动播报已'+(prefs.auto?'开启':'关闭')
    settings.querySelector('span').textContent=prefs.auto?'自动播报':'语音'
    mic.setAttribute('aria-pressed',String(!!capture))
    mic.title=capture?'结束语音输入':'本机语音输入，按住说话或点一下开始'
    bar.hidden=!label||!!preview||!!current?.phone
    bar.classList.toggle('listening',!!capture)
    $('#voiceStatus').textContent=label+(!capture&&queue.length?' · 还有 '+queue.length+' 条':'')
    if(!recording)$('#micTime').textContent=''
    finish.hidden=!recording
    stop.textContent=capture?'取消':'停止'
    pause.hidden=!current?.playing
    pause.textContent=current?.paused?'继续':'暂停'
    for(const b of document.querySelectorAll('[data-preview]')){
      const active=preview&&current.id===b.dataset.preview
      b.innerHTML=icon(active?'square':'volume')+(active?(current.playing?'停止':'准备中'):'试听')
      b.title=active?'停止试听':'试听此音色'
    }
    const pair=$('#previewPair')
    if(pair)pair.innerHTML=icon(current?.pair?'square':'volume')+(current?.pair?'停止试听':'试听对话')
    changed()
  }
  function report(msg){
    const target=$('dialog[open] #voiceError')
    if(target)target.textContent=msg
    else toast(msg)
  }
  function unlock(){
    if(!window.AudioContext)return
    context??=new AudioContext()
    if(context.state==='suspended'&&!current?.paused)void context.resume().catch(()=>{})
  }
  function stopReading(){
    for(const next of queue){next.ctrl.abort();next.phone?.done(false)}
    queue.length=0
    const job=current
    current=null
    if(job){
      job.ctrl.abort()
      job.phone?.done(false)
      for(const source of job.sources)source.stop()
      draw()
    }
  }
  let lastWarm=0
  function warm(id,force=false){
    if((!force&&!prefs.auto)||!prefs[id]?.startsWith('Kokoro-')||Date.now()-lastWarm<3000)return
    lastWarm=Date.now()
    void api('/voice-warm',{}).catch(()=>{})
  }
  function primeNext(){
    const next=queue[0]
    if(!next?.natural||next.first||!current?.lastPlaying)return
    next.first=prepare(next,next.parts[0]).catch(error=>({error}))
  }
  async function prepare(job,text){
    const {voice,rate}=job
    const key=JSON.stringify([voice,rate,text])
    if(replay.has(key))return replay.get(key)
    const {audio}=await api('/voice-read',{id:job.id,voice,rate,text},job.ctrl.signal)
    const bytes=Uint8Array.from(atob(audio),c=>c.charCodeAt(0))
    const sound=await context.decodeAudioData(bytes.buffer)
    if(!job.ctrl.signal.aborted&&job.natural&&!replay.has(key)){
      replay.set(key,sound)
      cachedSeconds+=sound.duration
      while(cachedSeconds>120&&replay.size){
        const first=replay.keys().next().value
        cachedSeconds-=replay.get(first).duration
        replay.delete(first)
      }
    }
    return sound
  }
  function schedule(job,sound,when){
    const source=context.createBufferSource()
    source.buffer=sound
    source.connect(context.destination)
    job.sources.add(source)
    const ended=new Promise(resolve=>{
      source.onended=()=>{source.disconnect();job.sources.delete(source);resolve()}
    })
    const start=Math.max(context.currentTime,when)
    source.start(start)
    return {ended,end:start+sound.duration}
  }
  async function playNext(){
    if(current||capture||!queue.length)return
    const job=current=queue.shift()
    job.phone?.stage('loading')
    draw()
    try{
      unlock()
      if(!context)throw new Error('当前浏览器不支持语音播放。')
      const load=text=>prepare(job,text).catch(error=>({error}))
      const depth=job.natural?2:1
      const pending=job.parts.slice(0,depth).map((part,i)=>i===0&&job.first?job.first:load(part))
      let previous
      for(let i=0;i<job.parts.length;i++){
        const sound=await pending.shift()
        if(current!==job)return
        if(sound.error)throw sound.error
        if(!job.paused&&context.state!=='running')throw new Error('浏览器尚未允许播放，请点击回答旁的「朗读」。')
        // Queue one buffer ahead on the audio clock. Waiting for onended
        // before starting the next one adds a gap when the UI thread is busy.
        const playing=schedule(job,sound,previous?.end??0)
        if(!i)job.phone?.stage('playing')
        job.playing=true
        job.lastPlaying=i===job.parts.length-1
        if(job.lastPlaying)primeNext()
        draw()
        if(i+depth<job.parts.length)pending.push(load(job.parts[i+depth]))
        if(previous)await previous.ended
        previous=playing
        if(current!==job)return
      }
      await previous.ended
      job.phone?.done(true)
    }catch(e){
      job.phone?.done(false)
      if(current===job)report(e.message)
    }finally{
      if(current===job){
        for(const source of job.sources)source.stop()
        job.ctrl.abort()
        current=null
        draw()
        void playNext()
      }
    }
  }
  function read(id,text,auto=false,preview=false,pair=false,phone=null){
    if(auto&&!prefs.auto)return
    if(capture){
      if(!auto)report('请先完成或取消语音输入。')
      return
    }
    const voice=prefs[id],natural=voice.startsWith('Kokoro-'),rate=prefs.rate
    const parts=preview&&natural&&rate===previewRate?[text]:speechChunks(text,natural)
    if(!parts.length){phone?.done(false);if(!auto)report('没有可朗读的正文。');return}
    if(!auto&&!pair&&!phone)stopReading()
    queue.push({id,parts,preview,pair,phone,voice,natural,rate,ctrl:new AbortController(),sources:new Set()})
    primeNext()
    draw()
    void playNext()
  }
  pause.onclick=async()=>{
    const job=current
    if(!job?.playing)return
    job.paused=!job.paused
    draw()
    try{if(job.paused)await context.suspend();else await context.resume()}
    catch{stopReading();report('播放已中断，请重新点击朗读。')}
  }
  function save(){
    try{localStorage.setItem(prefKey,JSON.stringify(prefs))}
    catch{report('浏览器未能保存语音设置，本次选择仍然有效。')}
    draw()
  }
  function speakerRow(id){
    const male=id==='codex',gender=male?'男声':'女声'
    const items=natural=>voices[id].filter(v=>!!v.speaker===natural).map(v=>
      '<option value="'+v.voice+'">'+v.label+' · '+gender+'</option>').join('')
    return '<div class="speaker"><span class="face '+id+'">'+(male?'01':'02')+'</span><b>'+names[id]+'</b>'+
      '<select aria-label="'+names[id]+' '+gender+'" id="'+(male?'maleVoice':'femaleVoice')+'" data-speaker="'+id+'">'+
      '<optgroup label="Kokoro 本机自然声">'+items(true)+'</optgroup><optgroup label="Windows 系统音">'+items(false)+'</optgroup></select>'+
      '<button class="small" data-preview="'+id+'">试听</button></div>'
  }
  settings.onclick=()=>{
    if(capture)return report('请先完成或取消语音输入。')
    stopReading()
    panel('语音设置','<section id="voicePrefs">'+
      '<label class="autoRead"><span><b>自动播报新回答</b><small>只读已公开的内容，两位依次发言。</small></span>'+
      '<input id="autoRead" type="checkbox" role="switch"></label>'+
      speakerRow('codex')+speakerRow('agy')+
      '<div class="voicePair"><button class="small" id="previewPair"></button>'+
      '<button class="link" id="recommendPair">使用推荐搭配</button></div>'+
      '<small class="voiceInfo">推荐 GPT「温润」和 Gemini「柔和」。声音在本机合成，首次朗读需要几秒。</small>'+
      '<label for="voiceRate"><b>播报语速</b></label><div id="voiceRate" role="group" aria-label="播报语速">'+
      rates.map(rate=>'<button data-rate="'+rate+'">'+rate+'×</button>').join('')+'</div>'+
      '<div class="voiceNote"><b>本机语音输入</b><small>点麦克风开始，再点一次结束，也可按住说话。每次最长 90 秒，转成文字后由你确认发送。录音不会写入会议记录。</small></div>'+
      '<small id="voiceError" role="alert"></small></section>')
    $('#actions button').textContent='完成'
    $('#autoRead').checked=prefs.auto
    $('#autoRead').onchange=e=>{prefs.auto=e.target.checked;if(prefs.auto){unlock();warm('codex');warm('agy')}else stopReading();save()}
    for(const select of document.querySelectorAll('[data-speaker]')){
      const id=select.dataset.speaker
      select.value=prefs[id]
      select.onchange=()=>{stopReading();prefs[id]=select.value;save()}
    }
    const ratesUI=()=>{for(const b of document.querySelectorAll('[data-rate]'))b.setAttribute('aria-pressed',String(+b.dataset.rate===prefs.rate))}
    $('#recommendPair').onclick=()=>{
      stopReading()
      $('#voiceError').textContent=''
      for(const select of document.querySelectorAll('[data-speaker]')){
        const id=select.dataset.speaker
        select.value=prefs[id]=voices[id][0].voice
      }
      save()
    }
    $('#previewPair').onclick=()=>{
      const wasPair=current?.pair
      $('#voiceError').textContent=''
      stopReading()
      if(!wasPair)for(const id of ['codex','agy'])read(id,demo[id],false,true,true)
    }
    ratesUI()
    $('#voiceRate').onclick=e=>{
      if(!e.target.dataset.rate)return
      stopReading()
      prefs.rate=+e.target.dataset.rate
      ratesUI();save()
    }
    for(const b of document.querySelectorAll('[data-preview]'))b.onclick=()=>{
      const id=b.dataset.preview
      $('#voiceError').textContent=''
      if(current?.preview&&current.id===id)stopReading()
      else read(id,demo[id],false,true)
    }
    $('dialog').addEventListener('close',()=>{if(current?.preview)stopReading()},{once:true})
    draw()
  }

  function release(rec){
    clearInterval(rec.timer)
    rec.stream?.getTracks().forEach(track=>track.stop())
  }
  function cancel(){
    const rec=capture
    capture=null
    press=null
    if(rec){
      rec.ctrl.abort()
      if(rec.recorder?.state==='recording')rec.recorder.stop()
      release(rec)
      draw()
    }
  }
  async function transcribe(rec){
    if(capture!==rec)return
    release(rec)
    try{
      if(!rec.parts.length)throw new Error('没有录到声音，请重试。')
      const pcm=await encodeAudio(new Blob(rec.parts,{type:rec.recorder.mimeType}))
      if(capture!==rec)return
      const {text}=await api('/voice-input',{pcm},rec.ctrl.signal)
      if(capture!==rec)return
      capture=null
      insert(text)
    }catch(e){
      if(capture===rec)report(e.name==='EncodingError'?'录音过短或无法读取，请重试。':e.message)
    }finally{
      if(capture===rec)capture=null
      draw()
    }
  }
  function complete(){
    if(capture?.state!=='recording')return
    const rec=capture
    rec.state='processing'
    rec.recorder.stop()
    release(rec)
    draw()
  }
  async function record(){
    if(capture||mic.disabled)return
    if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder||!window.OfflineAudioContext)
      return report('当前浏览器无法录音，请使用本机 Chrome 或 Edge。')
    stopReading()
    const rec=capture={state:'permission',ctrl:new AbortController(),parts:[]}
    draw()
    try{
      rec.stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}})
      if(capture!==rec)return release(rec)
      const recorder=rec.recorder=new MediaRecorder(rec.stream)
      recorder.ondataavailable=e=>{if(e.data.size)rec.parts.push(e.data)}
      recorder.onerror=()=>{if(capture===rec){cancel();report('录音中断，请检查麦克风。')}}
      recorder.onstop=()=>void transcribe(rec)
      rec.stream.getAudioTracks()[0].onended=()=>{if(capture===rec)complete()}
      recorder.start(500)
      rec.state='recording'
      rec.start=performance.now()
      const tick=()=>{
        const seconds=Math.floor((performance.now()-rec.start)/1000)
        $('#micTime').textContent=seconds+' / 90 秒'
        if(seconds>=90)complete()
      }
      rec.timer=setInterval(tick,200)
      tick();draw()
    }catch(e){
      if(capture!==rec)return
      cancel()
      report(e.name==='NotAllowedError'?'请在浏览器地址栏的网站设置中允许麦克风。':
        e.name==='NotFoundError'?'没有找到麦克风，请检查设备连接。':'麦克风未能启动，请检查设备权限或占用情况。')
    }
  }
  function toggleMic(){
    if(!capture)void record()
    else if(capture.state==='recording')complete()
    else if(capture.state==='permission')cancel()
  }
  mic.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0||mic.disabled)return
    mic.setPointerCapture(e.pointerId)
    press={id:e.pointerId,at:performance.now(),start:!capture}
    toggleMic()
  }
  mic.onpointerup=e=>{
    if(press?.id!==e.pointerId)return
    const held=press.start&&performance.now()-press.at>=400
    press=null
    if(held){
      if(capture?.state==='permission')cancel()
      else complete()
    }
  }
  mic.onpointercancel=e=>{if(press?.id===e.pointerId)cancel()}
  mic.onlostpointercapture=e=>{if(press?.id===e.pointerId)cancel()}
  mic.oncontextmenu=e=>e.preventDefault()
  mic.onclick=e=>{if(!e.detail)toggleMic()}
  finish.onclick=complete
  stop.onclick=()=>capture?cancel():stopReading()
  function reset(){cancel();stopReading()}
  window.addEventListener('pagehide',reset)
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&capture&&capture.state!=='processing')cancel()
  })
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!$('dialog').open)reset()
    else if(prefs.auto&&e.key==='Enter')unlock()
  })
  document.addEventListener('click',()=>{if(prefs.auto)unlock()},true)
  settings.classList.toggle('enabled',prefs.auto)
  settings.querySelector('span').textContent=prefs.auto?'自动播报':'语音'
  settings.title='语音设置 · 自动播报已'+(prefs.auto?'开启':'关闭')
  return {read,warm,unlock,stopReading,
    speakCall(id,text,stage){
      if(capture)return Promise.resolve(false)
      return new Promise(done=>read(id,text,false,false,false,{stage,done}))
    },
    reset(){reset();replay.clear();cachedSeconds=0},get listening(){return !!capture}}
}
