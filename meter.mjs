import {execFile,spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {promisify} from 'node:util'
import {tmpdir} from 'node:os'
import {randomUUID} from 'node:crypto'
import {agentEnv,findAgent} from './engines.mjs'
import {perCall,publicUsage} from './web/usage.mjs'

const exec=promisify(execFile)
const timeout=15000
const valid=n=>Number.isFinite(n)&&n>=0&&n<=100
export function quotaWindows(group,data){
  if(group==='codex'){
    const r=data?.rateLimitsByLimitId?.codex??data?.rateLimits
    return [r?.primary,r?.secondary].filter(w=>valid(w?.usedPercent)&&Number.isInteger(w.windowDurationMins)&&w.windowDurationMins>0)
      .map(w=>({minutes:w.windowDurationMins,used:w.usedPercent,reset:Number.isFinite(w.resetsAt)&&w.resetsAt>0?w.resetsAt*1000:null}))
  }
  const pattern=group==='claude'?/Claude/i:/Gemini/i
  const g=data?.command?.data?.groups?.find(g=>pattern.test(g.description))
  return (g?.buckets||[]).map(b=>({
    minutes:({weekly:10080,'5h':300,daily:1440})[b.window],
    used:typeof b.remaining_fraction==='number'?(1-b.remaining_fraction)*100:NaN,
    reset:Date.parse(b.reset_time)||null
  })).filter(w=>Number.isInteger(w.minutes)&&valid(w.used))
}
export function windowChanges(before,after){
  const result=[]
  for(const w of before||[]){
    const next=after?.find(v=>v.minutes===w.minutes)
    if(!next||!w.reset||!next.reset)continue
    const delta=Number((next.used-w.used).toFixed(7))
    const measure=next.reset!==w.reset?{state:'reset'}:delta<0?{state:'rise'}:{delta}
    result.push({minutes:w.minutes,...measure})
  }
  return result
}
// A local read-only RPC. No model request and no account details are persisted.
async function readCodex(file,opts){
  return new Promise((resolve,reject)=>{
    const child=spawn(file,['app-server','--listen','stdio://'],{...opts,stdio:'pipe'})
    let done=false
    const send=obj=>child.stdin.write(JSON.stringify(obj)+'\n')
    const finish=data=>{
      if(done)return
      done=true;clearTimeout(timer)
      child.stdin.end()
      if(child.exitCode===null)child.kill()
      if(data)resolve(data)
      else reject(new Error('No quota sample'))
    }
    const timer=setTimeout(()=>finish(),timeout)
    child.on('error',()=>finish())
    child.stdin.on('error',()=>finish())
    child.on('close',()=>finish())
    child.stderr.resume()
    createInterface({input:child.stdout}).on('line',line=>{
      if(done)return
      let ev
      try{ev=JSON.parse(line)}catch{return}
      if(ev.id===1&&ev.result){
        send({method:'initialized'})
        send({id:2,method:'account/rateLimits/read',params:{}})
      }else if(ev.id===2)finish(ev.result)
      else if(ev.error)finish()
    })
    send({id:1,method:'initialize',params:{clientInfo:{name:'leyou_meter',title:'Leyou Meeting',version:'1.0'}}})
  })
}
export async function readQuota(id,group,signal){
  const file=await findAgent(id)
  if(!file||signal.aborted)return
  const opts={windowsHide:true,cwd:tmpdir(),env:agentEnv(id),signal}
  const data=id==='codex'?await readCodex(file,opts):
    JSON.parse((await exec(file,['usage','--json'],{...opts,timeout,maxBuffer:1e6})).stdout)
  return quotaWindows(group,data)
}

export function createMeter(probe){
  const recent=new Map(),pending=new Map(),receipts=new Map()
  // Sidebar snapshots are memory-only. Never use the longer display cache
  // to compute a turn's before/after difference.
  const snapshots=new Map(),queries=new Map()
  function query(id,group,signal){
    if(queries.has(group))return queries.get(group)
    const request=Promise.resolve().then(()=>probe(id,group,signal)).then(value=>{
      if(!value?.length||signal.aborted)return
      const windows=value.filter(w=>Number.isInteger(w.minutes)&&w.minutes>0&&valid(w.used))
        .map(w=>({minutes:w.minutes,remaining:Number((100-w.used).toFixed(6)),reset:Number.isFinite(w.reset)&&w.reset>0?w.reset:null}))
        .sort((a,b)=>a.minutes-b.minutes)
      if(!windows.length)return
      snapshots.set(group,{group,at:Date.now(),windows})
      return value
    }).catch(()=>undefined).finally(()=>queries.delete(group))
    queries.set(group,request)
    return request
  }
  async function balance(group,force=false){
    if(!probe||!['codex','gemini','claude'].includes(group))return null
    const last=snapshots.get(group),now=Date.now()
    if(!force&&last&&!queries.has(group)&&now-last.at<300000&&
      last.windows.every(w=>!w.reset||w.reset>now))return last
    const value=await query(group==='codex'?'codex':'agy',group,new AbortController().signal)
    return value?snapshots.get(group):null
  }
  async function sample(id,group,signal,before){
    if(!probe||signal.aborted)return
    if(before&&pending.has(group))await pending.get(group)
    const last=recent.get(group)
    if(last&&last.expires>Date.now()&&(before||!last.value)){
      if(last.value)recent.delete(group)
      return last.value
    }
    // A manual lookup that began mid-turn cannot serve as the final reading.
    if(!before&&queries.has(group))await queries.get(group)
    const value=await query(id,group,signal)
    if(!value?.length){
      if(!signal.aborted)recent.set(group,{expires:Date.now()+60000})
      return
    }
    // Only back-to-back calls can share a boundary sample.
    if(!before)recent.set(group,{value,expires:Date.now()+3000})
    return value
  }
  async function measure({id,stage,settings,signal,enabled,prior},run){
    const group=id==='codex'?'codex':settings.model?.startsWith('claude-')?'claude':'gemini'
    if(!enabled&&pending.has(group))await pending.get(group)
    const before=enabled?await sample(id,group,signal,true):null
    if(!enabled)recent.delete(group)
    signal.throwIfAborted()
    let result
    try{result=await run()}catch(e){
      if((probe||e.counters)&&!signal.aborted)e.meter=publicUsage([{id,stage,group,interrupted:true,...perCall(e.counters,prior?.counters,!!prior)}])?.[0]
      throw e
    }
    const counters=result?.counters
    if(!probe&&!counters)return {result}
    const entry={id,stage,group,...perCall(counters,prior?.counters,!!prior),...(enabled?{}:{disabled:true})}
    const meter=publicUsage([entry])?.[0]
    if(before&&meter&&!signal.aborted){
      // The response is ready. Finish the slower account read in the background.
      // A following request in the same group waits for this boundary, never
      // sampling the second turn's consumption as part of the first.
      const ref=randomUUID()
      const read=sample(id,group,new AbortController().signal,false)
      pending.set(group,read)
      const receipt=read.then(after=>({windows:windowChanges(before,after),balance:after?snapshots.get(group):null})).catch(()=>({windows:[],balance:null})).finally(()=>{
        if(pending.get(group)===read)pending.delete(group)
      })
      receipts.set(ref,receipt)
      setTimeout(()=>receipts.delete(ref),180000).unref()
      meter.ref=ref
    }
    return {result,meter}
  }
  measure.receipt=ref=>receipts.get(ref)
  measure.balance=balance
  return measure
}
