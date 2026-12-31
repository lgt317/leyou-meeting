// Only numeric counters and these labels may leave the meter. Never store
// account identifiers, balances, prompts, provider events or private thread IDs.
const count=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e11
const stages=['speak','summary','plan','work','revise','audit','minutes','handoff','assess','compare','call']
export function counters(id,raw){
  if(!raw||!count(raw.input_tokens)||!count(raw.output_tokens))return
  const cached=id==='codex'?raw.cached_input_tokens:raw.cache_read_tokens
  const input=raw.input_tokens+(id==='agy'&&count(cached)?cached:0)
  const thinking=id==='codex'?raw.reasoning_output_tokens:raw.thinking_tokens
  // Gemini reports uncached input separately. If the cache field is missing,
  // its true input denominator is unknown.
  if(id==='agy'&&!count(cached)||!count(input)||count(cached)&&cached>input)return
  return {input,output:raw.output_tokens,...(count(cached)?{cached}:{}),
    ...(count(thinking)&&thinking<=raw.output_tokens?{thinking}:{})}
}
export function perCall(total,previous,resumed){
  if(!total||resumed&&!previous)return
  if(!resumed)return total
  const out={}
  for(const key of ['input','output','cached','thinking']){
    if(!count(total[key])||!count(previous[key]))continue
    const n=total[key]-previous[key]
    if(n<0)return
    out[key]=n
  }
  if(!count(out.input)||!count(out.output)||out.cached>out.input||out.thinking>out.output)return
  return out
}
export function publicUsage(items){
  if(!Array.isArray(items)||!items.length||items.length>5000)return
  const clean=[]
  for(const e of items){
    if(!e||!['codex','agy'].includes(e.id)||!stages.includes(e.stage))return
    const row={id:e.id,stage:e.stage}
    if(e.input!==undefined||e.output!==undefined||e.cached!==undefined||e.thinking!==undefined){
      if(!count(e.input)||!count(e.output))return
      row.input=e.input;row.output=e.output
      for(const k of ['cached','thinking'])if(e[k]!==undefined){
        if(!count(e[k])||e[k]>(k==='cached'?e.input:e.output))return
        row[k]=e[k]
      }
    }
    if(e.group!==undefined){
      if(!['codex','gemini','claude'].includes(e.group)||(e.id==='codex')!==(e.group==='codex'))return
      row.group=e.group
    }
    if(e.disabled===true)row.disabled=true
    if(e.interrupted===true)row.interrupted=true
    if(e.windows!==undefined){
      if(!Array.isArray(e.windows)||e.windows.length>6||!row.group)return
      row.windows=[]
      for(const w of e.windows){
        if(!Number.isInteger(w?.minutes)||w.minutes<1||w.minutes>1e6||row.windows.some(v=>v.minutes===w.minutes))return
        const item={minutes:w.minutes}
        if(w.state==='reset'||w.state==='rise')item.state=w.state
        else if(Number.isFinite(w.delta)&&w.delta>=0&&w.delta<=100)item.delta=w.delta
        else return
        row.windows.push(item)
      }
    }
    clean.push(row)
  }
  return clean
}

export function totals(entries){
  let input=0,output=0,cached=0,comparable=0,known=0,cacheKnown=0
  const windows=new Map()
  for(const e of entries){
    if(count(e.input)){
      input+=e.input;output+=e.output;known++
      if(count(e.cached)){cached+=e.cached;comparable+=e.input;cacheKnown++}
    }
    for(const w of e.windows||[]){
      const key=e.group+'/'+w.minutes
      if(!windows.has(key))windows.set(key,{group:e.group,minutes:w.minutes,delta:0,samples:0,reset:0,rise:0})
      const q=windows.get(key)
      if(w.state)q[w.state]++
      else {q.delta+=w.delta;q.samples++}
    }
  }
  return {input,output,total:input+output,cached,known,cacheKnown,count:entries.length,
    rate:comparable?cached/comparable:null,
    windows:[...windows.values()].sort((a,b)=>a.minutes-b.minutes)}
}
