// Account snapshots stay in this tab, separate from recorded meeting deltas.
const ids=['codex','agy']
const pad=n=>String(n).padStart(2,'0')
const clock=d=>pad(d.getHours())+':'+pad(d.getMinutes())
const title=minutes=>({300:'5 小时',1440:'日额度',10080:'周额度'})[minutes]||
  (minutes%60===0?minutes/60+' 小时':minutes+' 分钟')
export function resetLabel(timestamp,now=new Date()){
  if(!timestamp)return '重置时间未知'
  const d=new Date(timestamp)
  if(!Number.isFinite(d.getTime()))return '重置时间未知'
  if(d<=now)return '等待更新'
  const tomorrow=new Date(now)
  tomorrow.setDate(now.getDate()+1)
  const day=d.toDateString()===now.toDateString()?'今天':d.toDateString()===tomorrow.toDateString()?'明天':
    (d.getMonth()+1)+'/'+d.getDate()
  return day+' '+clock(d)+' 重置'
}
function percent(n){
  if(n>0&&n<0.1)return '<0.1%'
  if(n<100&&n>99.9)return '>99.9%'
  return Number(n.toFixed(1))+'%'
}
function line(minutes,w,now){
  const name=title(minutes)
  if(!w)return '<span class="balanceMissing">'+name+' · 未提供</span>'
  const expired=w.reset&&w.reset<=now.getTime()
  const value=expired?'—':percent(w.remaining)
  const label=resetLabel(w.reset,now)
  const tone=expired?'expired':w.remaining<=10?'low':w.remaining<=25?'warn':''
  return '<span class="balanceRow '+tone+'"><span class="balanceCaption"><span>'+name+
    '</span><strong>'+(expired?'':'剩 ')+value.replace('<','&lt;')+'</strong><span>'+label+'</span></span>'+
    (expired?'':'<progress aria-label="'+name+'剩余额度" max="100" value="'+w.remaining+'"></progress>')+'</span>'
}
export function setupBalances({$,api,enabled,model}){
  const cache=new Map(),loading=new Set(),failures=new Set(),checked=new Map()
  let status={},agyGroup='gemini',timer
  const group=id=>id==='codex'?'codex':agyGroup
  const canRead=id=>status[id]?.signed===true
  const visible=()=>!document.hidden&&$('#rail').getClientRects().length>0
  const refreshButton=$('#refreshQuota')
  function draw(){
    const now=new Date()
    let wake=0
    for(const id of ids){
      const k=group(id),node=$('#balance-'+id),data=cache.get(k)
      const failed=failures.has(k),busy=loading.has(k)
      node.title=''
      if(!canRead(id)){
        node.textContent=status[id]?'登录后可查看额度':''
        continue
      }
      if(!data){
        node.textContent=busy?'正在查询剩余额度…':failed?'额度暂不可用，点击刷新':'点击刷新查看剩余额度'
        continue
      }
      const when=clock(new Date(data.at))
      const defaults=id==='codex'?[]:[300,10080]
      const minutes=[...new Set([...defaults,...data.windows.map(w=>w.minutes)])].sort((a,b)=>a-b)
      const rows=minutes.map(m=>line(m,data.windows.find(w=>w.minutes===m),now))
      const old=failed||!enabled()||now-data.at>=300000
      const hint=(failed?'刷新失败 · ':'')+'截至 '+when
      node.innerHTML=rows.join('')+(old?'<span class="balanceStale">'+hint+'</span>':'')
      node.title='剩余额度 · '+hint+'，重置时间按本机时区显示'
      for(const w of data.windows)if(w.reset>now&&(!wake||w.reset<wake))wake=w.reset
      if(!old&&(!wake||data.at+300000<wake))wake=data.at+300000
    }
    refreshButton.disabled=loading.size>0||!ids.some(canRead)
    refreshButton.setAttribute('aria-busy',String(loading.size>0))
    clearTimeout(timer)
    if(wake){
      const midnight=new Date(now)
      midnight.setHours(24,0,0,0)
      timer=setTimeout(()=>{draw();if(visible()&&enabled())for(const id of ids){
        const d=cache.get(group(id))
        if(d?.windows.some(w=>w.reset&&w.reset<=Date.now()&&w.reset>d.at))void load(id,true)
      }},Math.max(300,Math.min(+midnight,wake)-Date.now()+150))
    }
  }
  function update(data,failedGroup){
    if(!data&&failedGroup){
      failures.add(failedGroup)
      draw()
      return
    }
    if(!data?.windows?.length||cache.get(data.group)?.at>data.at)return
    cache.set(data.group,data)
    checked.set(data.group,data.at)
    failures.delete(data.group)
    draw()
  }
  async function load(id,force=false){
    const k=group(id)
    if(!canRead(id)||loading.has(k))return
    const expired=cache.get(k)?.windows.some(w=>w.reset&&w.reset<=Date.now()&&w.reset>cache.get(k).at)
    if(!force&&!expired&&Date.now()-(checked.get(k)||0)<300000)return
    loading.add(k)
    draw()
    try{
      const {balance}=await api('/quota-current',{group:k,force})
      if(!canRead(id))return
      if(balance)update(balance)
      else failures.add(k)
    }catch{failures.add(k)}
    finally{loading.delete(k);if(failures.has(k))checked.set(k,Date.now());draw()}
  }
  function refresh(force=false){
    if(force||enabled()&&visible())for(const id of ids)void load(id,force)
    draw()
  }
  function connect(next,force=false){
    status=next
    for(const k of ['codex','gemini','claude']){
      if(!canRead(k==='codex'?'codex':'agy')){
        cache.delete(k);failures.delete(k);checked.delete(k)
      }
    }
    refresh(force&&enabled())
  }
  function switchModel(){
    const next=model()?.startsWith('claude-')?'claude':'gemini'
    if(agyGroup!==next){agyGroup=next;refresh()}
  }
  window.addEventListener('focus',()=>refresh())
  matchMedia('(max-width:860px)').addEventListener('change',()=>refresh())
  document.addEventListener('visibilitychange',()=>refresh())
  document.addEventListener('change',event=>{if(event.target.id==='quotaEnabled')refresh()})
  return {connect,update,refresh,switchModel}
}
