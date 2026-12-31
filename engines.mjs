import {findLocalAgy} from './local-agy.mjs'
import {execFile,spawn} from 'node:child_process'
import {access} from 'node:fs/promises'
import {readFileSync} from 'node:fs'
import {homedir,tmpdir} from 'node:os'
import {join,dirname} from 'node:path'
import {prepareWorkspace} from './workspace.mjs'
import {fileURLToPath} from 'node:url'
import {promisify} from 'node:util'
import {names,seatSettings,agyModels,defaultGPT} from './web/meeting.mjs'
import {counters} from './web/usage.mjs'

const exec = promisify(execFile)
const base = fileURLToPath(new URL('.',import.meta.url))
const local = join(homedir(),'AppData','Local')
const win = process.env.SystemRoot || 'C:\\Windows'
const system = name=>join(win,'System32',name)
const ps = system('WindowsPowerShell\\v1.0\\powershell.exe')
const quiet = {windowsHide:true,timeout:9000,maxBuffer:16384,cwd:tmpdir()}

// Resolve once per server launch, from the same local catalog as the CLI.
export function latestAstra(models){
  const selected=models.filter(m=>m.visibility==='list'&&/^gpt-\d+(?:\.\d+)?-astra$/.test(m.slug))
    .sort((a,b)=>b.slug.split('-')[1].localeCompare(a.slug.split('-')[1],'en',{numeric:true}))[0]
  if(!selected)return defaultGPT
  const levels=defaultGPT.levels.filter(level=>selected.supported_reasoning_levels?.some(l=>l.effort===level))
  if(!levels.length||!levels.includes(selected.default_reasoning_level))return defaultGPT
  const fast=selected.service_tiers?.find(t=>t.name==='Fast')
  return {id:selected.slug,name:'GPT-'+selected.slug.split('-')[1]+' Astra',levels,base:selected.default_reasoning_level,
    speed:fast?.description?.match(/^(\d+(?:\.\d+)?)x speed/i)?.[1]||''}
}
export const gptProfile=(()=>{
  try{
    const file=join(process.env.CODEX_HOME||join(homedir(),'.codex'),'models_cache.json')
    return latestAstra(JSON.parse(readFileSync(file,'utf8')).models)
  }catch{return defaultGPT}
})()

export function agentEnv(id) {
  const env={...process.env}
  // Limit this option to CLI processes started by the room, including login checks.
  if(id==='agy') env.AGY_CLI_DISABLE_AUTO_UPDATE='true'
  for(const key of Object.keys(env)) if(key.startsWith('CODEX_THREAD_')||key==='CODEX_CI'||key==='CODEX_INTERNAL_ORIGINATOR_OVERRIDE') delete env[key]
  return env
}

export async function findAgent(id) {
  if(id==='agy')return findLocalAgy()
  const candidates = []
  try {
    const {stdout} = await exec(system('where.exe'),['$PATH:'+id+'.exe'],quiet)
    candidates.push(...stdout.trim().split(/\r?\n/))
  } catch {}
  if(id==='codex'){
    if (!candidates.length) {
      try {
        const {stdout} = await exec(ps,['-NoProfile','-NonInteractive','-Command',
          '(Get-AppxPackage -Name OpenAI.Codex | Select-Object -First 1).InstallLocation'],quiet)
        if(stdout.trim()) candidates.push(join(stdout.trim(),'app','resources','codex.exe'))
      } catch {}
    }
    candidates.push(join(local,'Microsoft','WindowsApps','codex.exe'))
  }
  for (const candidate of candidates) {
    if (!candidate || !candidate.toLowerCase().endsWith('\\'+id+'.exe')) continue
    try { await access(candidate); return candidate } catch {}
  }
  return null
}

export async function status(id) {
  const file = await findAgent(id)
  if(!file) return {installed:false,message:id==='agy'?'缺少 agy.exe':'待接入'}
  if(id==='agy') {
    try {
      await exec(file,['login','--status'],{...quiet,env:agentEnv(id)})
      return {installed:true,message:'已登录',signed:true}
    } catch(e) {
      if (/keyring.*access is denied|拒绝访问/i.test(String(e.stdout)+e.stderr)) return {installed:true,message:'凭据受限'}
      if (/not signed in|not logged in|unauthenticated|please sign in/i.test(String(e.stdout)+e.stderr)) return {installed:true,message:'待登录',signed:false}
    }
  } else {
    try {
      const {stdout,stderr}=await exec(file,['login','status'],{...quiet,env:agentEnv(id)})
      if(!/not logged in/i.test(stdout+stderr)&&/logged in/i.test(stdout+stderr)) return {installed:true,message:'已登录',signed:true}
    } catch(e) {
      if (/not logged in/i.test(String(e.stdout)+e.stderr)) return {installed:true,message:'待登录',signed:false}
    }
  }
  return {installed:true,message:'已检测到工具'}
}

export function parseAgyCatalog(list,info){
  const variants=new Set(list.split(/\r?\n/).map(row=>row.trim().split(/\s/)[0]))
  const result=JSON.parse(info)
  const current=result.command?.data
  if(result.command?.name!=='model'||result.num_turns!==0||!current?.id)throw new Error('无法读取默认模型。')
  const available={}
  let model
  for(const [key,entry] of Object.entries(agyModels)){
    const levels=entry.levels.filter(level=>variants.has(key+'-'+level))
    if(entry.levels.length?!levels.length:!variants.has(key))continue
    available[key]=levels
    if(current.id===key||levels.some(level=>current.id===key+'-'+level))model=key
  }
  if(!model||(available[model].length&&!available[model].includes(current.effort)))throw new Error('当前默认模型未收录。')
  return {model,effort:current.effort||null,available}
}

let readingCatalog
export function agyCatalog(){
  if(!readingCatalog)readingCatalog=(async()=>{
    const file=await findAgent('agy')
    if(!file)throw new Error('未接入二号。')
    const options={...quiet,env:agentEnv('agy'),timeout:30000,maxBuffer:65536}
    const [list,info]=await Promise.all([
      exec(file,['models'],options),
      exec(file,['-p','/model','--mode','plan','--sandbox','--output-format','json'],options)
    ])
    return parseAgyCatalog(list.stdout,info.stdout)
  })().finally(()=>{readingCatalog=null})
  return readingCatalog
}

export const validId=value=>typeof value==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)

export function requestSpec(id,prompt,settings,cwd,threadId,ephemeral=false,pictures=[],project=null) {
  if(project&&(threadId||ephemeral||!cwd||typeof project.online!=='boolean'||(id!=='codex'&&project.online)))throw new Error('项目执行权限无效。')
  const selected=seatSettings(id,settings)
  if(!selected) throw new Error('请检查员工和思考设置。')
  if(threadId!==undefined&&!validId(threadId))throw new Error('会话编号无效。')
  if(id==='codex'){
    const effort=selected.effort==='default'?gptProfile.base:selected.effort
    if(!gptProfile.levels.includes(effort))throw new Error('当前 GPT 模型不支持此强度，请重新选择。')
    const attachments=pictures.flatMap(path=>['--image',path])
    // --trust needs the user's trust database. Pin both controls independently
    // so a desktop preference cannot override the choice in this meeting.
    return {
      args:['exec',...(gptProfile.id?['--model',gptProfile.id]:[]),'--effort',effort,...(threadId?[]:['--service-tier',selected.fast?'fast':'default']),
        ...(project?['--ephemeral','--ignore-user-config','--cd',cwd]:ephemeral?['--ephemeral','--ignore-user-config']:cwd?['--cd',cwd,'--trust']:[]),
        '--sandbox',project?'workspace-write':'read-only','--skip-git-repo-check',
        // Isolated exec ignores user config. Prefer the desktop MXC backend where available,
        // keeping the same workspace-write boundary and the meeting's explicit network setting.
        ...(project&&process.platform==='win32'?['-c','windows.sandbox="elevated"','-c','features.prefer_mxc=true']:[]),
        ...(project?['-c','sandbox_workspace_write.network_access='+project.online]:[]),
        ...(threadId?[]:['--no-read-memories',...(effort==='ultra'?[]:['--no-subagents'])]),
        ...(!threadId?attachments:[]),'--web-search',project?.online?'live':'disabled','--json',...(threadId?['resume',...attachments,threadId]:[]),'-'],
      input:prompt+'\n'
    }
  }
  const args=selected.effort==='default'?[]:['--effort',selected.effort]
  if(selected.model) args.unshift('--model',selected.model)
  if(threadId)args.push('--conversation',threadId)
  if(cwd){
    const parent=dirname(cwd)
    const timed=/[\\/]\d{4}-\d{2}-\d{2}[\\/]\d\d-\d\d-\d\d(?:-\d+)?$/.test(cwd)
    args.push('--settings',JSON.stringify({trustedWorkspaces:project||ephemeral?[cwd]:timed?[dirname(parent),parent,cwd]:[parent,cwd]}))
  }
  return {args:[...args,'--input-format','stream-json','--output-format','stream-json','--mode',project?'accept-edits':'plan','--disable-slash-commands','--sandbox','--print-timeout','300s'],
    input:JSON.stringify({event:'user',message:{content:prompt}})+'\n'}
}

function failure(id,details) {
  if(id==='codex'&&/sandbox setup required|open sandbox provisioning service|protected Core registration is missing|windows sandbox failed/i.test(details))
    return 'GPT 的本地沙箱未能启动，无法核对文件。请先查看本场工作区中已保存的成果。'
  if (/quota|usage limit|rate.?limit|429|resource_exhausted/i.test(details)) return names[id]+' 的额度暂不可用或请求过于频繁，请稍后重试。'
  if (id==='codex' && /service[_ -]?tier|fast mode|priority tier/i.test(details)) return 'GPT 快速模式不可用。请点击侧栏的 GPT，关闭快速模式后重试。'
  if (/reasoning[_ -]?effort|--effort|effort (level|value|is)|unsupported effort/i.test(details)) return '当前模型不支持所选思考强度。请点击侧栏的 '+names[id]+'，改回「默认」后重试。'
  if(id==='agy'&&/unknown model|invalid model|model.{0,70}(?:not found|unavailable|not available|not supported)|unsupported model/i.test(details)) return '此模型当前不可用，请点击 Gemini 刷新模型列表，重新选择后重试。'
  if (/log.?in|authenticat|sign.?in|oauth|credential|401|unauthorized|not.?logged/i.test(details)) return '请先登录 '+names[id]+'，完成后点「重试」。'
  if (/connection|connect error|network|unreachable|timeout|timed out|fetch failed|proxy|tls/i.test(details)) return '连接 '+names[id]+' 超时或失败，请检查网络后重试。'
  if (/unknown (flag|option)|unexpected argument|invalid (argument|mode)|unrecognized option/i.test(details)) return '当前命令行版本不支持会议参数，请检查组件版本。'
  if (/permission.?denied|access.?denied|forbidden|权限不足|拒绝访问/i.test(details)) return names[id]+' 的请求被拒绝，请检查所用模型或资料的访问权限。'
  return names[id]+' 未返回完整答复，请检查接入与登录，或手动传话。'
}
export function parseReply(id,stdout,stderr='',code=0) {
  return parseTurn(id,stdout,stderr,code).answer
}
export function parseTurn(id,stdout,stderr='',code=0) {
  let message='',details=stderr,completed=false,failed=false,threadId,usage
  let command=false,commandBlocked=false
  for(const line of stdout.split(/\r?\n/)) {
    let e
    try { e=JSON.parse(line) } catch { continue }
    if(!e) continue
    if(id==='codex') {
      if(e.type==='thread.started')threadId=e.thread_id
      if (e.type==='item.completed' && e.item?.type==='agent_message') message=e.item.text
      if (e.type==='turn.completed'){completed=true;usage=counters(id,e.usage)}
      if (e.type==='turn.failed') failed=true
      if (e.type==='error'||e.type==='turn.failed') details+=' '+(e.error?.message||e.message||'')
    } else if(e.event==='init') {
      threadId=e.conversation_id??e.init?.conversation_id
    } else if(e.event==='tool_call'||e.event==='step_update'){
      const step=e.step_update||e,tool=step.tool_info||step.tool_call||step.tool
      if(/^(run_command|bash|powershell)$/i.test(tool?.name||step.tool_name||step.name||'')){
        command=true
        commandBlocked ||= /permission check failed|denied|confirmation required|waiting_for_user/i.test(tool?.error?.message||'')
      }
    } else if(e.event==='result') {
      const result=e.result || {}
      threadId=result.conversation_id??e.conversation_id??threadId
      completed=result.status==='SUCCESS'
      usage=counters(id,result.usage)
      message=result.response
      details+=' '+result.status+' '+JSON.stringify(result.error||'')
    }
  }
  if(code!==0||failed||!completed||typeof message!=='string'||!message.trim()){
    const reason=details+' '+stdout.slice(-3000)
    const denied=/permission check failed for command|denied permission to run command/i.test(details)
    if(id==='agy'&&(commandBlocked||denied||/soft-denying tool confirmation|tool[_ ](?:permission|confirmation)[_ ](?:denied|required)|waiting_for_user/i.test(details)||
      (command&&/denied|blocked|permission required|cancelled/i.test(details)))){
      const error=new Error('Gemini 尝试调用需要确认的工具，后台无法弹窗授权，已停止本次回答。')
      error.code='TOOL_BLOCKED'
      error.commandBlocked=commandBlocked||denied
      if(usage)error.counters=usage
      throw error
    }
    throw new Error(failure(id,reason))
  }
  if(message.length>30000) throw new Error('答复过长，请要求对方精简后重试。')
  return {answer:message.trim(),...(commandBlocked?{commandBlocked:true}:{}),threadId:validId(threadId)?threadId:undefined,...(usage?{counters:usage}:{})}
}

function stopProcess(child) {
  if(!child.pid||child.exitCode!==null||child.signalCode!==null) return
  if(process.platform==='win32') {
    execFile(system('taskkill.exe'),['/PID',String(child.pid),'/T','/F'],{windowsHide:true},err=>{
      if(err && child.exitCode===null) child.kill()
    })
  } else child.kill()
}

export async function runAgent(id,prompt,signal,settings,cwd,threadId,ephemeral=false,pictures=[],project=null) {
  const file=await findAgent(id)
  if (!file) throw new Error('未找到 '+names[id]+' 使用的命令行，请先接入或手动传话。')
  cwd??=await prepareWorkspace()
  const spec=requestSpec(id,prompt,settings,cwd,threadId,ephemeral,pictures,project)
  return new Promise((resolve,reject)=>{
      if(signal.aborted) return reject(new Error('本次发言已停止。'))
      const env=agentEnv(id)
      const child=spawn(file,spec.args,{cwd,env,windowsHide:true,shell:false,stdio:'pipe'})
      let out='',err='',reason=''
      const stop=why=>{ if(!reason){reason=why;stopProcess(child)} }
      const cancel=()=>stop('本次发言已停止。')
      const timer=setTimeout(()=>stop('等待超过 5 分钟，请稍后重试。'),305000)
      signal.addEventListener('abort',cancel,{once:true})
      child.stdout.setEncoding('utf8').on('data',chunk=>{
        if (out.length<3000000) out+=chunk
        if (out.length>2800000) stop('工具输出过长，请缩短问题。')
      })
      child.stderr.setEncoding('utf8').on('data',chunk=>{err=(err+chunk).slice(-12000)})
      child.on('error',()=>{reason='无法运行 '+names[id]+'，请检查命令行程序。'})
      child.stdin.on('error',()=>{})
      child.stdin.end(spec.input,'utf8')
      child.once('close',code=>{
        clearTimeout(timer)
        signal.removeEventListener('abort',cancel)
        if (reason) return reject(new Error(reason))
        try {resolve(parseTurn(id,out,err,code))} catch(e) {reject(e)}
      })
  })
}
