import {addressQuestion,chatRequest,names} from './meeting.mjs'

const targets={codex:'只问 GPT',agy:'只问 Gemini',both:'问两位'}
const options=Object.entries(targets).map(([value,label])=>'<option value="'+value+'">'+label+'</option>').join('')
const plain=text=>text.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')

export function callIntent(text,fallback){
  const command=plain(text)
  if(/^(?:挂断|挂断电话|挂断通话|结束通话|结束语音通话)$/.test(command))return {command:'end'}
  if(/^(?:静音|关闭麦克风|麦克风静音)$/.test(command))return {command:'mute'}
  if(!command||/^(?:取消|取消发送|重新说|停一下|嗯+|啊+|谢谢观看|感谢观看|感谢收看|请订阅|乐游会议室主持人gptgemini.*)$/.test(command))return {command:'skip'}
  const question=text.trim().replace(/^(?:两位|你们俩|二位)[，,。：:！!\s]+/,'')
  if(question!==text.trim())return {mode:'both',question}
  const normal=question.replace(/^(?:@|＠)?(G\s*P\s*T|Ger?mini|(?:员工)?[一二12]号)(?:[。！!，,：:\s]+|(?=请|帮|你|咱|我|能|给|说|先|来|麻烦|$))/i,
    (_,word)=>(/mini/i.test(word)||/[二2]号/.test(word)?'Gemini':'GPT')+'，')
  const target=addressQuestion(normal,fallback)
  if(!plain(target.body))return {command:'skip'}
  if(chatRequest(normal,target.mode))return {command:'picker'}
  return {mode:target.mode,question:normal}
}

// 20 ms PCM frames. Retain the start of the first syllable, tolerate a breath
// in mid-sentence, and reject isolated clicks before invoking local ASR.
export function detector(){
  let frames=[],noise=.002,score=0,active=false,quiet=0,voiced=0
  function take(){
    const data=voiced>=11?frames.slice(0,frames.length-Math.max(0,quiet-16)):null
    frames=[];score=quiet=voiced=0;active=false
    return data
  }
  return {take,push(frame,interrupt=false){
    let sum=0
    for(const v of frame)sum+=v*v
    const rms=Math.sqrt(sum/frame.length)/32768
    const threshold=Math.max(interrupt ? .022 : .009,noise*(interrupt?4:3))
    const loud=rms>threshold*(active ? .65 : 1)
    frames.push(frame)
    if(!active){
      if(frames.length>26)frames.shift()
      if(!loud)noise=Math.min(.012,.95*noise+.05*rms)
      score=loud?score+1:Math.max(0,score-1)
      if(score>=(interrupt?12:6)){
        active=true;voiced=score
        return {rms,start:true}
      }
    }else{
      if(loud){quiet=0;voiced++}else quiet++
      if(frames.length>=4250){take();return {rms,limit:true}}
      if(quiet>=55)return {rms,complete:true,data:take()}
    }
    return {rms}
  }}
}

function pcm64(frames){
  let binary=''
  for(const frame of frames)binary+=String.fromCharCode(...new Uint8Array(frame.buffer))
  return btoa(binary)
}

export function setupCall({api,voice,panel,icon,toast,changed,mode,send}){
  const $=s=>document.querySelector(s)
  const bar=$('#callBar'),target=$('#callTarget'),floor=$('#callFloor'),mute=$('#callMute')
  target.innerHTML=options
  let session
  function mic(s,on){
    const open=on&&!s.muted&&!!s.node
    if(s.open===open)return
    s.open=open
    if(s.track)s.track.enabled=open
    s.gate++
    s.node?.port.postMessage(open?s.gate:0)
    s.detector=detector()
    bar.style.setProperty('--level','0')
  }
  function draw(s){
    if(s!==session)return
    const answering=s.phase==='answer',muted=s.muted&&!answering
    const label={opening:'正在连接麦克风…',listen:'正在听，请说话',talk:'正在听你说',decode:'正在本机识别…',
      confirm:'即将发送 · '+targets[s.intent?.mode],answer:s.speaker||'等待回答…',rest:'准备继续…'}
    $('#callStatus').textContent=muted?'麦克风已静音':label[s.phase]
    $('#callCaption').textContent=s.caption||''
    $('#callTip').textContent=muted?'取消静音后继续说话':s.muted?'麦克风已静音':
      answering?(s.headset?'直接说话即可打断':'为防回声已暂停收音，点「我来说」可打断'):
      s.phase==='confirm'?'如识别有误，请点「取消发送」':s.note||'停顿约一秒自动识别，开口点名可指定一位'
    bar.dataset.phase=muted?'mute':s.phase
    bar.dataset.seat=s.seat||''
    mute.setAttribute('aria-pressed',String(s.muted))
    mute.disabled=s.phase==='opening'
    mute.innerHTML=icon(s.muted?'micOff':'mic')+(s.muted?'取消静音':'静音')
    target.disabled=!['listen','rest'].includes(s.phase)
    const action={talk:'说完了',decode:'取消识别',confirm:'取消发送',answer:'我来说'}[s.phase]
    floor.hidden=!action
    floor.textContent=action||''
  }
  function cancelTurn(s){
    clearTimeout(s.timer)
    s.work?.abort()
    s.work=null
    s.intent=null
    s.seat=s.speaker=''
    voice.stopReading()
  }
  function listen(s,note='',wait=0){
    if(s!==session)return
    cancelTurn(s)
    s.caption='';s.note=note
    s.phase=wait?'rest':'listen'
    mic(s,!wait)
    draw(s)
    if(wait)s.timer=setTimeout(()=>listen(s,note),wait)
  }
  function end(note){
    const s=session
    if(!s)return
    session=null
    clearInterval(s.tick)
    mic(s,false)
    s.stream?.getTracks().forEach(t=>t.stop())
    s.source?.disconnect()
    if(s.node){s.node.port.onmessage=null;s.node.disconnect();s.node.port.close()}
    if(s.ctx)void s.ctx.close().catch(()=>{})
    cancelTurn(s)
    document.body.classList.remove('in-call')
    bar.hidden=true
    $('#callCaption').textContent=''
    changed()
    if(note)toast(note)
  }
  function toggleMute(s){
    s.muted=!s.muted
    if(s.phase!=='answer')return listen(s)
    mic(s,s.headset)
    draw(s)
  }
  async function dispatch(s,work){
    if(s!==session||s.muted||work.signal.aborted||document.hidden)return
    const {question,mode}=s.intent
    s.phase='answer'
    s.speaker=(mode==='both'?'两位':names[mode])+'正在思考…'
    s.caption='小乐　'+question
    mic(s,s.headset)
    draw(s)
    let note=''
    try{
      await send(question,mode,{signal:work.signal,reply:async(id,text)=>{
        if(work.signal.aborted)return
        if(!text){note=names[id]+' 本轮未能回答，请查看上方提示。';return}
        const ok=await voice.speakCall(id,text,stage=>{
          if(work.signal.aborted)return
          s.seat=id
          s.speaker=names[id]+(stage==='loading'?' · 准备发言…':' · 正在发言')
          s.caption=text
          s.echo=plain(text)
          draw(s)
        })
        if(!ok)note='语音播放未完成，可查看上方文字。'
        if(!work.signal.aborted&&s.seat===id){
          s.speaker='等待另一位回答…'
          s.seat=s.caption=''
          draw(s)
        }
      }})
    }catch(e){note=e.message}
    if(!work.signal.aborted)listen(s,note,380)
  }
  async function transcribe(s,frames){
    if(!frames)return listen(s,'没有听清，请再说一遍。')
    const work=s.work=new AbortController()
    s.phase='decode'
    mic(s,false)
    draw(s)
    try{
      const {text}=await api('/voice-input',{pcm:pcm64(frames),call:true},work.signal)
      if(s!==session||work.signal.aborted||s.muted)return
      const intent=callIntent(text,target.value)
      if(s.interrupted&&plain(text).length>=4&&s.echo?.includes(plain(text)))return listen(s,'可能是播放回声，请再说一遍。')
      if(intent.command==='end')return end('通话已结束。')
      if(intent.command==='mute')return toggleMute(s)
      if(intent.command==='picker')return listen(s,'请挂断后用文字选择要分享的客户端聊天。')
      if(intent.command||!intent.question)return listen(s,'未发送，请继续说。')
      s.intent=intent;s.caption=text;s.phase='confirm'
      draw(s)
      s.timer=setTimeout(()=>void dispatch(s,work),1600)
    }catch(e){if(!work.signal.aborted)listen(s,e.message)}
  }
  function receive(s,{gate,frame}){
    if(session!==s||!s.open||s.gate!==gate||document.hidden)return
    const interrupt=s.phase==='answer'
    const event=s.detector.push(frame,interrupt)
    bar.style.setProperty('--level',String(Math.min(1,event.rms*10)))
    if(event.start){
      if(interrupt)cancelTurn(s)
      s.interrupted=interrupt
      s.phase='talk';s.note='停顿后自动识别，也可以点「说完了」。';s.caption=''
      draw(s)
      for(const id of ['codex','agy'])voice.warm(id,true)
    }else if(event.limit){
      // Never start a new question from the tail of an overlong utterance.
      s.muted=true
      listen(s)
      toast('单次发言超过约 85 秒，未发送。请取消静音后分段说。')
    }
    else if(event.complete)void transcribe(s,event.data)
  }
  async function start(){
    if(session||document.hidden||voice.listening||!mode())return
    const s=session={phase:'opening',headset:$('#callHeadset').checked,gate:0,muted:false}
    target.value=$('#initialTarget').value
    document.body.classList.add('in-call')
    bar.hidden=false
    $('#callTime').textContent='00:00'
    voice.stopReading()
    draw(s);changed()
    try{
      voice.unlock()
      const ctx=s.ctx=new AudioContext({sampleRate:16000})
      await ctx.resume()
      await ctx.audioWorklet.addModule('/call-mic.js')
      if(session!==s)return
      const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:1}})
      if(session!==s){stream.getTracks().forEach(t=>t.stop());return}
      s.stream=stream
      s.track=stream.getAudioTracks()[0]
      s.track.onended=()=>{if(session===s)end('麦克风连接中断，已挂断。')}
      s.node=new AudioWorkletNode(ctx,'call-microphone')
      s.node.onprocessorerror=()=>{if(session===s)end('收音中断，已挂断。')}
      s.node.port.onmessage=e=>receive(s,e.data)
      s.source=ctx.createMediaStreamSource(stream)
      s.source.connect(s.node).connect(ctx.destination)
      // Load the local recognizer while the host speaks the first sentence.
      void api('/call-warm',{}).catch(e=>{if(session===s)end(e.message)})
      const at=performance.now()
      s.tick=setInterval(()=>{
        const seconds=Math.floor((performance.now()-at)/1000)
        $('#callTime').textContent=[Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':')
      },1000)
      listen(s)
    }catch(e){
      if(session===s)end(e.name==='NotAllowedError'?'请允许本机会议室使用麦克风。':'无法接通，请检查麦克风并使用本机 Chrome 或 Edge。')
    }
  }
  $('#callStart').onclick=()=>{
    if(!mode()||session||voice.listening)return
    if(!navigator.mediaDevices?.getUserMedia||!window.AudioWorkletNode)return toast('请在本机 Chrome 或 Edge 打开会议室。')
    panel('语音通话','<section id="callSetup"><label>未点名时<select id="initialTarget">'+options+'</select></label>'+
      '<p>接通后，停顿约一秒会自动识别。转写内容会短暂显示，随后自动发送。说「GPT，……」或「Gemini，……」只问一位。两位回答时会依次播报。</p>'+
      '<label class="callPhones"><input type="checkbox" id="callHeadset">我戴着耳机，允许直接说话打断</label>'+
      '<small>外放时建议关闭此项，点「我来说」即可打断。打断会停止本轮未完成的回答。</small>'+
      '<p>麦克风仅在通话中使用。录音在本机识别，不写入存档。发送的文字与会议上下文会交给对应员工，使用其额度并记入本场会议。草稿和待发图片不会发送。切走标签页或按 Esc 会挂断。</p></section>',
      '接通',()=>{void start()})
    $('#initialTarget').value=Object.hasOwn(targets,mode())?mode():'codex'
  }
  $('#callEnd').onclick=()=>end('通话已结束。')
  mute.onclick=()=>{if(session)toggleMute(session)}
  floor.onclick=()=>{
    const s=session
    if(!s)return
    if(s.phase==='talk')return void transcribe(s,s.detector.take())
    if(s.phase==='answer'){s.muted=false;return listen(s,'现在轮到你说。',200)}
    listen(s,'已取消，没有发送。')
  }
  window.addEventListener('pagehide',()=>end())
  document.addEventListener('visibilitychange',()=>{if(document.hidden)end('页面已切到后台，通话已结束。')})
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('dialog').open)end('通话已结束。')})
  return {end,get active(){return !!session}}
}
