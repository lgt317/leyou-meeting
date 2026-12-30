import {pythonPath} from './python-path.mjs'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {voices,demo,previewRate} from './web/voice.mjs'
import {readFile} from 'node:fs/promises'

const here=fileURLToPath(new URL('./voice-v1/',import.meta.url))
const maxBytes=16000*2*90
const male='Microsoft Kangkang',females=['Microsoft Yaoyao','Microsoft Huihui']

// One job at a time per local engine. Keep the model warm between questions,
// then release it. Neither the audio nor the text goes on the command line.
function worker(command,args,message,timeout){
  let child,current,idle
  const queue=[]
  function close(){
    clearTimeout(idle)
    const old=child
    child=null
    old?.kill()
  }
  function finish(value,err){
    if(!current)return
    const job=current
    current=null
    clearTimeout(job.timer)
    job.signal?.removeEventListener('abort',job.abort)
    if(err)job.reject(new Error(err))
    else job.resolve(value)
    next()
  }
  function launch(){
    const proc=child=spawn(command,args,{cwd:here,windowsHide:true,stdio:['pipe','pipe','ignore']})
    const fail=()=>{if(proc===child){close();finish(null,message)}}
    proc.once('error',fail)
    proc.once('exit',fail)
    proc.stdin.on('error',fail)
    proc.stdout.on('error',fail)
    createInterface({input:proc.stdout,crlfDelay:Infinity}).on('line',line=>{
      if(proc!==child||!current)return
      let result
      try{result=JSON.parse(line)}catch{return fail()}
      finish(result,result?.error?message:null)
    })
  }
  function next(){
    if(current)return
    clearTimeout(idle)
    if(!queue.length){
      if(child)idle=setTimeout(close,180000).unref()
      return
    }
    current=queue.shift()
    if(current.signal?.aborted)return finish(null,'已取消。')
    current.abort=()=>{close();finish(null,'已取消。')}
    current.signal?.addEventListener('abort',current.abort,{once:true})
    current.timer=setTimeout(()=>{close();finish(null,'本机语音处理超时，请稍后重试。')},timeout)
    try{
      if(!child)launch()
      child.stdin.write(JSON.stringify(current.data)+'\n')
    }catch{close();finish(null,message)}
  }
  return {
    get load(){return queue.length+Number(!!current)},
    warm(){
      if(current||queue.length)return
      if(!child)launch()
      next()
    },
    request(data,signal){
      if(queue.length>=4)return Promise.reject(new Error('语音服务正忙，请稍后重试。'))
      return new Promise((resolve,reject)=>{queue.push({data,signal,resolve,reject});next()})
    },
    dispose(){
      for(const job of queue.splice(0))job.reject(new Error('服务已关闭。'))
      close()
      finish(null,'服务已关闭。')
    }
  }
}

export function normalizeDictation(text){
  return text.trim().replace(/会议计要/g,'会议纪要')
    .replace(/([一-龥]),/g,'$1，').replace(/([一-龥])\?/g,'$1？')
    .replace(/^(G\s*P\s*T|Ger?mini|(?:员工)?[一二]号)\s*(?:[,，:：。！!]\s*|(?=请|帮我|你能|麻烦|能否))/i,
      (_,word)=>(/^g/i.test(word)?(/mini/i.test(word)?'Gemini':'GPT'):word)+'，')
}

// These Windows voices leave ~0.5–0.6 s between sentences. Shorten only
// sustained near-silence in their mono PCM output, leaving commas and speech intact.
function paceSpeech(audio,rate){
  const wav=Buffer.from(audio,'base64')
  const pos=wav.indexOf('data'),start=pos+8
  if(pos<36||start>wav.length||wav.readUInt16LE(20)!==1||wav.readUInt16LE(22)!==1||
    wav.readUInt32LE(24)!==16000||wav.readUInt16LE(34)!==16||
    wav.readUInt32LE(pos+4)!==wav.length-start||(wav.length-start)%2)return audio
  const samples=new Int16Array(wav.buffer,wav.byteOffset+start,(wav.length-start)/2)
  const keep=Math.round(16000*0.36/rate),half=Math.floor(keep/2)
  let last=0,write=0
  for(let i=0;i<=samples.length;i++){
    if(i<samples.length&&Math.abs(samples[i])<36)continue
    if(i-last>keep){
      samples.copyWithin(write,last,last+half)
      write+=half
      last=i-keep+half
    }
    if(last<i){samples.copyWithin(write,last,i);write+=i-last}
    if(i<samples.length)samples[write++]=samples[i]
    last=i+1
  }
  wav.writeUInt32LE(write*2,pos+4)
  wav.writeUInt32LE(start+write*2-8,4)
  return wav.subarray(0,start+write*2).toString('base64')
}

export function createVoiceService(){
  const python=pythonPath()
  const neural=[0,1].map(()=>worker(python,['-I','-B','-X','utf8','-u',join(here,'voice-neural.py')],
    '本机自然声暂时不可用，请在「语音」中切换到 Windows 音色。',75000))
  const tts=worker(join(process.env.SystemRoot||'C:\\Windows','System32/WindowsPowerShell/v1.0/powershell.exe'),
    ['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',join(here,'voice-out.ps1')],
    '未能使用所选中文声音，请在语音设置中检查本机音色。',20000)
  const asr=worker(python,
    ['-I','-B','-X','utf8','-u',join(here,'voice-in.py')],'本机听写未就绪，请检查 Python、识别组件和离线模型。',90000)
  return {
    warm(){for(const engine of neural)engine.warm()},
    async warmMic(){
      if(!asr.load)await asr.request({warm:true})
    },
    async read({id,text,voice,rate=1}={},signal){
      const choice=['codex','agy'].includes(id)&&voices[id].find(v=>v.voice===voice)
      if(!['codex','agy'].includes(id)||typeof text!=='string'||!text.trim()||text.length>360||
        !Number.isFinite(rate)||rate<0.7||rate>1.6||(voice!==undefined&&!choice))
        throw new TypeError('请检查播报内容、声音和语速。')
      if(choice?.speaker){
        const {speaker}=choice
        if(rate===previewRate&&text===demo[id]){
          const file=await readFile(join(here,'bin','previews',speaker+'.wav')).catch(()=>null)
          if(file)return {voice,audio:file.toString('base64')}
        }
        if(text.length>100)throw new TypeError('请将自然声按句分段。')
        const engine=neural[0].load<=neural[1].load?neural[0]:neural[1]
        const {audio}=await engine.request({text,speaker,rate},signal)
        if(!audio)throw new Error('本机自然声没有生成可播报的音频。')
        return {voice,audio}
      }
      const result=await tts.request({text,gender:id==='codex'?'Male':'Female',
        voice:voice??(id==='codex'?male:females[0]),rate},signal)
      if(!result.audio)throw new Error('未能生成本机语音。')
      return {...result,audio:paceSpeech(result.audio,rate)}
    },
    async input({pcm,call}={},signal){
      if(typeof pcm!=='string'||pcm.length%4||pcm.length>maxBytes*4/3||!/^[A-Za-z0-9+/]+={0,2}$/.test(pcm))
        throw new TypeError('语音格式有误或录音超过 90 秒。')
      const bytes=Buffer.from(pcm,'base64')
      if(bytes.length<9600||bytes.length%2)throw new TypeError('录音太短，请再说一遍。')
      const result=await asr.request({pcm,call:call===true},signal)
      const text=normalizeDictation(result.text||'')
      if(!text)throw new Error('没有听清，请靠近麦克风再试一次。')
      return {text}
    },
    dispose(){tts.dispose();asr.dispose();for(const engine of neural)engine.dispose()}
  }
}
