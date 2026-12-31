// The page and the local server use the same capability check.
const hasSpeech=document.documentElement.dataset.speech==='1'
function setupVoice(options){
  if(hasSpeech)return enableVoice(options)
  document.querySelector('#mic').hidden=true
  document.querySelector('#callStart').hidden=true
  const button=document.querySelector('#voiceSettings')
  button.title='配置本地语音'
  button.querySelector('span').textContent='语音包'
  button.onclick=()=>options.panel('可选语音包',
    '<p>安装后就能用麦克风输入、听两位员工朗读和发起语音通话。</p>'+
    '<p>按程序目录 docs/VOICE.md 配置本地模型和依赖，配置后请退出服务再重新打开。</p>'+
    '<p>不安装也可以进行文字讨论、上传图片和文档。</p>')
  return {reset(){},read(){},warm(){},listening:false}
}
function setupCall(options){
  return hasSpeech?enableCall(options):{active:false,end(){}}
}

import {taskDefaults,maxAudits,depthNames,shortText,stepLabels,workerFor,taskBackground,newTask,nextStep,stepPacket,taskPrompt,acceptStep,
  taskStages,stageSeat,stageEffort,stageLevelName,supportedEffort,taskSeatSettings} from './tasks.mjs'
import {flowName,flowChoices,minutesRound,handoffRound,assessmentRound,comparisonRound,assessmentRule,independentPrompt,withoutRounds} from './meeting.mjs'
import {validImages,maxImages,maxImageBytes,maxBatchBytes,docExtension,validDocuments,maxDocuments,maxDocChars,maxDocBytes,withDocuments} from './meeting.mjs'
import {setupVoice as enableVoice} from './voice.mjs'
import {setupCall as enableCall} from './call.mjs'
import {openLibrary} from './library.mjs'
import {speakerPacket,roleFor} from './discussion.mjs'
import {maxQuestion,limit} from './meeting.mjs'
import {setupStudio} from './studio.mjs'
import {usageLink,showMeter,quotaEnabled} from './meter-view.mjs'
import {setupBalances} from './balances.mjs'
import {ids,names,seats,modes,replyModes,makeRound,minutes,published,promptFor,maxContext,effortLabels,seatSettings,agyModels,defaultGPT,addressQuestion,chatRequest,packetFor,recordTurn,archivePackets} from './meeting.mjs'
const $=s=>document.querySelector(s)
const token=$('meta[name=leyou-meeting]').content
const roomMode=$('meta[name=room-mode]')?.content
const supportsSettings=roomMode==='window'||roomMode==='background'
const supportsModels=$('meta[name=model-picker]')?.content==='1'
const projectVersion=$('meta[name=project]')?.content
const supportsWork=projectVersion==='5',workState=new WeakMap(),works=new WeakMap()
const continuity=$('meta[name=continuity]')?.content==='1'
const gpt=supportsModels?JSON.parse(decodeURIComponent($('meta[name=gpt-profile]').content)):defaultGPT
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const paths={
 grip:'M9 5h.1M15 5h.1M9 12h.1M15 12h.1M9 19h.1M15 19h.1',
 toTop:'M5 4h14M12 21V8m-6 6 6-6 6 6',
 power:'M12 2v10M6.4 5.5a9 9 0 1 0 11.2 0',
 meter:'M4 20V10m6 10V4m6 16v-7m5 7H2',
 outline:'M8 5h13M8 12h13M8 19h13M3 5h.6M3 12h.6M3 19h.6',
 star:'m12 2.5 2.95 6 6.6.96-4.78 4.65 1.13 6.57L12 17.57l-5.9 3.11 1.13-6.57-4.78-4.65 6.6-.96Z',
 checklist:'m3 6 2 2 4-5M12 6h9M3 13l2 2 4-5M12 13h9M4 20h3m5 0h9',
 trash:'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
 phone:'M6 3H4a2 2 0 0 0-2 2c.4 8.8 8.2 16.6 17 17a2 2 0 0 0 2-2v-3l-5-2.5-2.1 2a17 17 0 0 1-6.4-6.4l2-2.1L7 3z',
 micOff:'m3 3 18 18M9 9v3a3 3 0 0 0 4.6 2.5M10 3a3 3 0 0 1 5 2v6M5 11v1a7 7 0 0 0 11.7 5M19 13v-2M12 19v3M9 22h6',
 mic:'M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 11v1a7 7 0 0 0 14 0v-1M12 19v3M9 22h6',
 volume:'M3 9h4l5-5v16l-5-5H3zM16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14',
 square:'M6 6h12v12H6z',
 delegate:'M8 5H5a1 1 0 0 0-1 1v15h16V6a1 1 0 0 0-1-1h-3M8 3h8v4H8zM8 14l3 3 5-6',
 swap:'M3 8h17l-4-4M21 16H4l4 4',
 notes:'M14 2H5a1 1 0 0 0-1 1v18a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V8zM14 2v6h6M8 12h8M8 16h6',
 refresh:'M20 4v6h-6M4 20v-6h6M5 9a7.5 7.5 0 0 1 14-1l1 2M4 14l1 2a7.5 7.5 0 0 0 14-1',
 check:'m5 12 4 4 10-10',
 bolt:'M13.5 2 4 14h7l-.5 8L20 10h-7z',
 auto:'M12 2Q12 12 2 12Q12 12 12 22Q12 12 22 12Q12 12 12 2Z',
 plus:'M12 5v14M5 12h14',arrow:'M5 12h14m-6-6 6 6-6 6',chevron:'m9 6 6 6-6 6',x:'m6 6 12 12M6 18 18 6',
 sidebar:'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1M9 4v16',
 file:'M6 3h8l5 5v13H5V3zM14 3v6h5M9 13h6M9 17h4',download:'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
 history:'M3 10a9 9 0 1 1 2 8M3 5v5h5M12 7v5l3 2',
 hamburger:'M3 5h18M3 12h18M3 19h18',
 chat:'M4 4h16v13H9l-5 4z',edit:'m4 16 13-13 4 4-13 13-5 1zM14 6l4 4',
 group:'M10 12a4 4 0 1 0-.1 0M3 20c0-7 14-7 14 0M16 5a4 4 0 0 1 0 7m1 3q4 0 4 5',
 host:'M12 12a4.3 4.3 0 1 0-.1 0M4 21a8 6 0 0 1 16 0',
 settings:'M10 3h4l.6 2.5 2.4 1.3 2.4-.7 2 3.4L20 11v2l1.4 1.5-2 3.4-2.4-.7-2.4 1.3L14 21h-4l-.6-2.5L7 17.2l-2.4.7-2-3.4L4 13v-2L2.6 9.5l2-3.4 2.4.7 2.4-1.3zM12 15a3 3 0 1 0-.1 0',
 museum:'M2 9 12 3l10 6H2zM5 12v6m5-6v6m4-6v6m5-6v6M3 21h18',
 lens:'M10 17a7 7 0 1 1 .01 0m5-2 6 6',fork:'M12 21v-6L5 8V3m0 0v5m-3-2 3-3 3 3m4 9 7-7V3m-3 3 3-3 3 3',
 hand:'M7 13V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v7a7 7 0 0 1-13 4L2.5 13c-1-2 1-3 2.5-2l2 2',
 copy:'M8 8h12v13H8zM4 16H3V3h12v1',compare:'M3 7h17l-4-4M21 17H4l4 4'
}
const icon=n=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[n]+'"/></svg>'
for(const i of document.querySelectorAll('[data-icon]')) i.outerHTML=icon(i.dataset.icon)
const histories=new Map(), controllers=new Map()
const startedWork=new WeakMap()
let workTimer
function workClock(a){
  const start=startedWork.get(a)
  if(!start)return ''
  if(!workTimer)workTimer=setInterval(()=>{
    const clocks=document.querySelectorAll('time[data-work-start]')
    for(const el of clocks)el.textContent=elapsedWork(Number(el.dataset.workStart))
    if(!clocks.length){clearInterval(workTimer);workTimer=null}
  },1000)
  return '<time data-work-start="'+start+'">'+elapsedWork(start)+'</time>'
}
function elapsedWork(start){
  const s=Math.max(0,Math.floor((Date.now()-start)/1000))
  return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')
}
const scrollPositions=new WeakMap(),viewKey='leyou-meeting.view'
let onHome=false,starsOnly=false,fullScroll=0,peekRound=null
let meeting,db,statuses={},popupAction,timer,saveError=false
const dialog=$('dialog'),draft=$('#draft'),scroller=$('#scroll')
const examples=[
  '想安排一场轻松的周末旅行，只有两天时间。请先问我三个关键问题，再给出两套不同的行程思路。',
  '请帮我审视下面这个方案，指出最容易被忽略的两个问题，并各给出一个低成本的验证办法。\n\n我的方案是：',
  '我正犹豫要选 A 还是 B。请先说明你会用什么标准判断，再给出建议和可能改变结论的条件。\n\nA 方案：\nB 方案：\n我的限制：'
]
function toast(s){$('#toast').textContent=s;$('#toast').classList.add('show');clearTimeout(timer);timer=setTimeout(()=>$('#toast').classList.remove('show'),3600)}
async function api(url,body,signal){
  const res=await fetch(url,{method:body?'POST':'GET',headers:{'x-leyou-meeting':token,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,signal})
    .catch(e=>{throw new Error(e.name==='AbortError'?'已停止。':'本机服务未连接，请重新启动会议室。')})
  const data=await res.json()
  if(!res.ok) throw Object.assign(new Error(data.error),{status:res.status,code:data.code,meter:data.meter})
  return data
}
async function finishReceipt(m,r,ref){
  let windows,balance
  try{
    const result=await api('/quota-result',{ref})
    windows=result.windows
    balance=result.balance
  }catch{}
  balances.update(balance,r.usage?.find(item=>item.ref===ref)?.group)
  if(!histories.has(m.id))return
  const row=m.rounds.find(row=>row.id===r.id)
  const entry=row?.usage?.find(item=>item.ref===ref)
  if(!entry)return
  if(windows?.length)entry.windows=windows
  delete entry.ref
  save(m,row)
  if(meeting===m)$('#usagePanel')?.refresh()
}
async function meteredApi(m,r,url,body,signal){
  const add=entry=>{
    if(!entry)return
    r.usage??=[]
    r.usage.push(entry)
    if(entry.ref)void finishReceipt(m,r,entry.ref)
  }
  try{
    const quotaModel=body.id==='agy'?body.settings?.model||catalog.model:undefined
    const result=await api(url,{...body,quota:quotaEnabled(),quotaModel},signal)
    add(result.meter)
    return result
  }catch(e){
    if(e.meter)add(e.meter)
    else if(signal.aborted)add({id:body.id,stage:body.stage||body.kind||(url==='/chat-step'?'summary':'speak'),interrupted:true})
    throw e
  }
}
function warnDB(){saveError=true;toast('本机存储不可用，请及时导出纪要。');updateComposer()}
async function startup(){
  try{
    // Keep the storage name and origin stable so existing meetings open in place.
    const req=indexedDB.open('leyou-meeting-public',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('meetings',{keyPath:'id'})
    db=await new Promise((ok,fail)=>{req.onsuccess=()=>ok(req.result);req.onerror=fail})
    const read=db.transaction('meetings').objectStore('meetings').getAll()
    const saved=await new Promise((ok,fail)=>{read.onsuccess=()=>ok(read.result);read.onerror=fail})
    for(const m of saved) {
      histories.set(m.id,m)
      if(m.program){m.program.state='paused';m.program.typing=false;m.program.notice='上次讨论已暂停，确认后再继续。'}
      for(const r of m.rounds) for(const a of Object.values(r.answers)){
        if(a.state==='queued'){
          a.state='error';a.error='上次排队未发送，点击重试可重新提交。'
        }else if(a.state==='working'||(r.task&&a.state==='ready')){
          a.state=r.task?'paused':'error'
          a.error=r.task?'任务已中断，确认后继续未完成的步骤。':'上次会话已中断，可以手动重试。'
        }
      }
    }
  }catch{warnDB()}
  let view
  try{view=sessionStorage.getItem(viewKey)}catch{}
  const blank=/^(home|new)(?::([a-f0-9-]{36}))?$/.exec(view)
  if(blank)select(fresh(blank[2]),blank[1]==='home')
  else select(histories.get(view)||sorted()[0]||fresh(),!histories.size)
  // Backfill existing meetings, including interrupted saves from the last visit.
  for(const m of sorted()){
    void archiveMeeting(m)
    for(const r of m.rounds)for(const e of r.usage||[])if(e.ref)void finishReceipt(m,r,e.ref)
  }
  refresh()
}
function sorted(){return [...histories.values()].sort((a,b)=>b.changed-a.changed)}
function fresh(id=crypto.randomUUID()){return {id,title:'新会议',changed:Date.now(),context:'',draft:'',mode:'both',rounds:[]}}
function workspaceRef(m,created){
  const day=new Date(created).toDateString()
  const today=t=>new Date(t).toDateString()===day
  // Existing rounds without a workspace reference still belong to the daily root.
  const prior=m.rounds.find(r=>today(r.created))||m.clearedDays?.find(d=>today(d.created))
  if(prior)return prior.space
  return {id:m.id,later:true}
}
function prepareDraft(m,onlyIfLater=false){
  const created=Date.now(),space=workspaceRef(m,created)
  api('/workspace',{created,space,onlyIfLater}).then(({path})=>{
    if(onlyIfLater&&meeting===m)toast('本场工作区　'+path)
  }).catch(e=>{if(meeting===m)toast(e.message)})
}
const pictureWrites=new Map()
function save(m=meeting,record=false,picturesChanged=false){
  if(!m||(!m.experts&&!m.rounds.length&&!m.draft&&!m.draftImages?.length&&!m.draftDocs?.length&&!m.context&&m.title==='新会议'&&!histories.has(m.id))) return
  if(m===meeting&&!histories.has(m.id)){
    m.started=Date.now()
    if(!m.rounds.length)prepareDraft(m)
    onHome=false
    rememberView(m.id)
    renderHeading()
  }
  const previous=m.recordChanged??m.changed
  m.changed=Date.now()
  if(record)m.recordChanged=Math.max(m.changed,previous+1)
  histories.set(m.id,m)
  if(db)try{
    const tx=db.transaction('meetings','readwrite')
    tx.onabort=warnDB
    tx.objectStore('meetings').put(m)
    if(picturesChanged){
      pictureWrites.set(m,tx)
      const settled=()=>{
        if(pictureWrites.get(m)!==tx)return
        pictureWrites.delete(m)
        if(meeting===m)updateComposer()
      }
      tx.oncomplete=settled
      tx.addEventListener('abort',settled)
    }
    // Submit pending draft writes before a native window close can tear down this page.
    tx.commit()
  }catch{warnDB()}
  if(record)void archiveMeeting(m,record===true?null:record)
}

const records=new WeakMap()
function resumePositions(m,packet){
  const cursors={}
  for(const id of ids){
    const link=m.links?.[id],frame=link?.frame
    if(!frame||frame.context||!packet.rounds.some(r=>r.number===frame.n&&r.answers[id]&&!r.answers[id].manual))continue
    cursors[id]={ticket:link.ticket,n:frame.n,through:link.through,volume:link.volume,
      rows:frame.rows.map(row=>({n:row.n,visible:row.visible,decided:!!row.decision}))}
  }
  return cursors
}
async function archiveMeeting(m,round=null){
  if(!m.rounds.length&&!m.clearedDays?.length)return
  if(!records.has(m))records.set(m,{pending:new Map(),files:new Map(),errors:new Map(),writing:false})
  const state=records.get(m)
  for(const packet of archivePackets(m)){
    const day=new Date(packet.created).toDateString()
    if(!round||day===new Date(round.created).toDateString())state.pending.set(day,packet)
  }
  if(state.writing)return
  state.writing=true
  if(m===meeting)renderRecord()
  while(state.pending.size){
    const [day,packet]=state.pending.entries().next().value
    state.pending.delete(day)
    try{
      const {path}=await api('/archive',{...packet,cursors:resumePositions(m,packet)})
      state.files.set(day,path)
      state.errors.delete(day)
    }catch(e){state.errors.set(day,e.message)}
  }
  state.writing=false
  if(m===meeting)renderRecord()
}
function renderRecord(){
  const button=$('#diskRecord'),state=records.get(meeting)
  button.hidden=!state
  if(!state)return
  const error=state.errors.values().next().value
  const label=state.writing?'保存中':error?'存档失败':'已存至本机'
  button.dataset.state=state.writing?'writing':error?'error':'saved'
  button.disabled=state.writing
  button.title=state.writing?label:error||[...state.files.values()].join('\n')
  button.setAttribute('aria-label',label+(error?'，点击重试':'，查看会议记录路径'))
  button.innerHTML=icon(state.writing?'history':error?'refresh':'check')+'<span>'+label+'</span>'
}
function showRecord(){
  const m=meeting,state=records.get(m)
  const error=state.errors.values().next().value
  panel('会议记录自动存档','<p>提问、已公开的发言和主持人定论会自动更新到本场工作区。跨天讨论按日期分开保存。未公开的回答、草稿和会议资料不写入记录。</p>'+
    (error?'<p role="alert">'+escape(error)+'</p>':'')+
    '<p>Markdown 用于阅读，JSON 用于恢复。清理浏览器数据后，可在「最近会议」旁点击「从本机恢复」。删除单轮会同步更新自动存档。手动修改的文件会保留，删除列表中的整场会议不会删除存档。</p>',
    error?'重新保存':'',error?()=>{void archiveMeeting(m)}:null)
  for(const path of state.files.values())showWorkspace('会议记录文件',Promise.resolve({path}))
}
async function restoreDialog(){
  panel('从本机恢复','<p id="scanRecords">正在扫描乐游会议室的日期和时间文件夹…</p>')
  const loading=$('#scanRecords')
  try{
    const {meetings,skipped}=await api('/archives')
    if(!dialog.open||!loading.isConnected)return
    const available=meetings.filter(item=>!histories.has(item.id))
    const options=meetings.map(item=>{
      const exists=histories.has(item.id)
      return '<label><input type="checkbox" value="'+escape(item.id)+'" '+(exists?'disabled':available.length===1?'checked':'')+'>'+
        '<span><b>'+escape(item.title)+'</b><small>'+escape(item.start)+(item.start===item.end?'':' 至 '+escape(item.end))+' · '+item.count+' 轮</small></span>'+
        (exists?'<em>已在列表</em>':'')+'</label>'
    }).join('')
    const help=!meetings.length?'没有找到可恢复的会议。请检查用户目录下的 Leyou Meetings 文件夹。':
      !available.length?'找到的会议都在最近会议中，无需重复恢复。':'选择要找回的会议。恢复公开问答和定论，已有会议会保留。'
    let saving=false
    panel('从本机恢复','<p>'+help+'</p><div id="restoreList" class="choiceList">'+options+'</div>'+
      '<p id="restoreNotice" role="status">'+(skipped?'已跳过 '+skipped+' 项无法校验或不完整的记录。':'')+
      (available.length?'恢复时不调用模型。后续发言优先续聊，原会话不可用时从公开记录衔接。':'')+'</p>',
      available.length?'恢复所选':'',available.length?()=>{
        const ids=chosen()
        if(!ids.length||saving)return false
        saving=true
        ok.disabled=true
        ok.textContent='正在恢复…'
        restoreSelected(ids).then(items=>{
          if(list.isConnected&&dialog.open){
            dialog.close()
            rememberView(items[0].id)
            select(items[0])
          }else history()
          toast('已恢复 '+items.length+' 场会议，可继续讨论。')
        }).catch(e=>{
          saving=false
          if(list.isConnected){$('#restoreNotice').textContent=e.message;update()}
          else toast(e.message)
        })
        return false
      }:null)
    const list=$('#restoreList'),ok=$('#actions [data-action=ok]')
    const chosen=()=>[...list.querySelectorAll('input:checked:not(:disabled)')].map(el=>el.value)
    function update(){
      const count=chosen().length
      ok.disabled=saving||!count
      ok.textContent=count?'恢复 '+count+' 场会议':'恢复所选'
    }
    if(ok){list.onchange=update;update()}
  }catch(e){if(loading.isConnected)loading.textContent=e.message}
}
async function restoreSelected(ids){
  if(!db)throw new Error('浏览器存储不可用，请检查站点存储权限。')
  const {meetings}=await api('/restore',{ids})
  if(meetings.some(m=>histories.has(m.id)))throw new Error('会议已在列表，请重新扫描。')
  // add, not put: another tab may already have restored or edited the same ID.
  await new Promise((resolve,reject)=>{
    const tx=db.transaction('meetings','readwrite')
    tx.oncomplete=resolve
    tx.onabort=()=>reject(new Error('未写入浏览器。请检查存储空间，或刷新查看会议是否已恢复。'))
    for(const m of meetings)tx.objectStore('meetings').add(m)
  })
  for(const m of meetings){
    histories.set(m.id,m)
    void archiveMeeting(m)
  }
  return meetings
}
function rememberView(view){
  // Each tab can be on the welcome screen or in its own selected meeting.
  try{sessionStorage.setItem(viewKey,view)}catch{}
}
const narrowRail=matchMedia('(max-width: 860px)')
const menuPopup=$('#roomOptions'),menuToggle=$('#roomMenu')
function syncRail(){
  const visible=narrowRail.matches?document.body.classList.contains('show-rail'):!document.body.classList.contains('collapsed')
  const target=$(visible?'.railHeading':'main > header'),tools=$('#windowTools')
  if(target!==tools.parentElement){
    menuPopup.hidePopover()
    if(visible)target.append(tools)
    else target.prepend(tools)
  }
  const toggle=$('#sidebarSwitch')
  toggle.title=visible?'隐藏边栏':'显示边栏'
  toggle.setAttribute('aria-label',toggle.title)
  toggle.setAttribute('aria-expanded',String(visible))
}
function placeMenu(){
  const box=menuToggle.getBoundingClientRect()
  menuPopup.style.left=Math.max(8,Math.min(innerWidth-206,box.right-198))+'px'
  menuPopup.style.top=Math.max(4,Math.min(box.bottom+7,innerHeight-110))+'px'
}
menuPopup.addEventListener('beforetoggle',e=>{
  menuToggle.setAttribute('aria-expanded',String(e.newState==='open'))
  if(e.newState==='open')placeMenu()
})
menuPopup.addEventListener('click',e=>{if(e.target.closest('button'))menuPopup.hidePopover()})
narrowRail.addEventListener('change',syncRail)
window.addEventListener('resize',()=>{if(menuPopup.matches(':popover-open'))placeMenu()})
$('#rail').addEventListener('scroll',()=>{if(menuPopup.matches(':popover-open'))menuPopup.hidePopover()})
function select(m,home=false){
  if(meeting?.program&&meeting!==m)studio.leave(meeting)
  peekRound=null
  if(meeting!==m)call.end()
  if(meeting!==m)voice.reset()
  if(meeting!==m)releasePictures()
  if(meeting)scrollPositions.set(meeting,starsOnly?fullScroll:scroller.scrollTop)
  starsOnly=false
  onHome=home
  // Migrate only the next recipient selection, never past answer visibility.
  if(!Object.hasOwn(replyModes,m.mode))m.mode='both'
  meeting=m;draft.value=m.draft
  if(supportsWork){void reloadWork(m);void findWorks(m)}
  document.body.classList.remove('show-rail')
  syncRail()
  render(true)
  if(scrollPositions.has(m))scroller.scrollTop=scrollPositions.get(m)
}
function showStatus(values,force=false){
  statuses=values
  balances.connect(values,force)
  for(const id of ids){
    const s=statuses[id], el=$('#s-'+id)
    el.textContent=s?.message||'未知'
    el.className=s?.signed?'ok':'wait'
  }
  if(dialog.open&&$('#connection')) connection()
}
let checking
function checkStatus(force=false){
  if(!checking) checking=api('/status').then(values=>showStatus(values,force)).finally(()=>{checking=null})
  return checking
}
async function refresh(force=false){
  try{await checkStatus(force)}catch(e){showStatus({});toast(e.message)}
}
const pendingAnswer=a=>a.state==='working'||a.state==='queued'
let queueView=null
function queueFor(m,id){
  const rank=r=>r.answers[id].queueRank??Number.MAX_SAFE_INTEGER
  return m.rounds.filter(r=>r.answers[id].state==='queued').sort((a,b)=>rank(a)-rank(b))
}
function taskText(r,id){return r.seatQuestions?.[id]??r.question}
function advanceSeat(m,id){
  if(m.rounds.some(r=>r.answers[id].state==='working'))return
  const next=queueFor(m,id)[0]
  if(!next)return
  if(queueView?.m===m&&queueView.id===id&&(queueView.edit===next||queueView.drag))return
  void ask(m,next,id)
}
function moveQueued(m,id,r,index){
  const list=queueFor(m,id),from=list.indexOf(r)
  if(from<0||from===index||index<0||index>=list.length)return
  list.splice(from,1);list.splice(index,0,r)
  list.forEach((row,i)=>row.answers[id].queueRank=i)
  save(m)
  if(meeting===m)render()
}
function cancelQueued(m,r,id){
  const a=r?.answers[id]
  if(a?.state!=='queued')return
  delete a.queueRank
  a.state='error';a.error='已取消排队，未发送。'
  save(m,r)
  advanceSeat(m,id)
  if(m===meeting)render()
}
function editQueued(m,r,id,text){
  if(r.answers[id].state!=='queued')throw new Error('该任务已经离开队列。')
  const target=addressQuestion(text,id)
  if(!target.body)throw new Error('请填写任务内容。')
  if(target.mode!==id)throw new Error('这是 '+names[id]+' 的队列，请移除另一位员工的点名。')
  const value=text.trim()
  if(value===taskText(r,id))return
  // Keep the original common brief when the other seat has started or finished.
  // The public question explicitly records both assignments for disk recovery.
  const split=r.mode==='both'||ids.some(key=>key!==id&&r.answers[key].state!=='away')
  const questions=split?{codex:taskText(r,'codex'),agy:taskText(r,'agy'),[id]:value}:null
  const question=questions?ids.map(key=>'【'+names[key]+' 任务】\n'+questions[key]).join('\n\n'):value
  if(question.length>maxQuestion)throw new Error('本轮各项任务合计不能超过 '+maxQuestion+' 字，请精简后再保存。')
  const draftRound=makeRound({rounds:m.rounds.slice(0,m.rounds.indexOf(r)),context:r.frame?.context||''},value,id)
  speakerPacket(r,id,{brief:draftRound.brief})
  if(questions)r.seatQuestions=questions
  else Object.assign(r,{brief:draftRound.brief,frame:draftRound.frame,omitted:draftRound.omitted})
  r.question=question
  save(m,r)
}
const occupied=(m,id)=>m.rounds.some(r=>pendingAnswer(r.answers[id]))
function busy(m){return !!m.program||uploading.has(m)||ids.some(id=>occupied(m,id))}
// New questions have their own recipients. Only an explicit rewrite can
// replace a running answer, and it keeps that round's original audience.
const pendingMode=new WeakMap()
const ordinary=r=>!r.task&&!r.exchange&&!r.reviewId&&!r.review&&!r.flow&&!r.source&&Object.hasOwn(replyModes,r.mode)
function canDispatch(m){
  if(m.program||call.active||uploading.has(m))return false
  const active=m.rounds.filter(r=>ids.some(id=>pendingAnswer(r.answers[id])))
  return active.length>0&&active.every(ordinary)
}
function dispatchMode(m){
  return pendingMode.get(m)??interruption(m)?.mode??m.mode
}
function dispatchHint(m,mode){
  const targets=mode==='both'?ids:[mode]
  const waiting=targets.filter(id=>occupied(m,id))
  const ready=targets.filter(id=>!waiting.includes(id))
  const who=list=>list.map(id=>names[id]).join(' 和 ')
  return '插话另开一轮，'+[ready.length&&who(ready)+' 立即开始',waiting.length&&who(waiting)+' 忙完自动接上'].filter(Boolean).join('，')+'。'
}
const interjectionMark='\n\n小乐 插话 · '
function interruption(m){
  const r=m.rounds.at(-1)
  if(!r||r.project||m.program||call.active||uploading.has(m)||!ordinary(r)||ids.some(id=>r.answers[id].state==='queued'))return
  const active=ids.filter(id=>r.answers[id].state==='working'&&controllers.has(r.answers[id]))
  if(!active.length)return
  // A later independent invitation to the other seat is itself a solo task.
  const mode=r.mode==='both'||active.length===2?'both':active[0]
  return {r,mode,targets:mode==='both'?ids:[mode],audience:mode==='both'?'GPT 和 Gemini':names[mode]}
}
function interject(m,job){
  const text=draft.value.trim()
  if(!text)return
  if(m.draftImages?.length||m.draftDocs?.length)return toast('补充重答仅支持文字，请点「插话」把附件发到新一轮。')
  const {r,targets}=job
  const line=interjectionMark+quotedText(text,m)
  if(r.question.length+line.length>maxQuestion)return toast('原题和插话合计不能超过 '+maxQuestion+' 字，请精简后再试。')
  const extra=(r.question.includes(interjectionMark)?'':'\n\n【主持人补充】请你结合原题和以下所有插话独立回答。有冲突时以最新补充为准。')+line
  const brief=r.brief+extra
  try{
    for(const id of targets){
      const packet=speakerPacket(r,id,{brief})
      if(packet.brief.length>limit)
        throw new Error('原有资料和插话合计过长，请精简后再试。')
    }
  }catch(e){return toast(e.message)}
  r.question+=line
  if(r.seatQuestions)for(const id of targets)r.seatQuestions[id]+=line
  r.brief=brief
  if(r.frame)r.frame.questionBlock+=extra
  voice.stopReading()
  for(const id of targets){
    const a=r.answers[id]
    controllers.get(a)?.abort()
    // Replace the answer object so late callbacks cannot publish over a new run.
    const previous=published(r,id)?a.text:a.previous
    r.answers[id]={state:'ready',visible:true,...(previous?{previous}:{})}
    if(m.links)delete m.links[id]
  }
  delete m.draftQuotes; m.draft=draft.value=''
  save(m,r)
  const workspace=r.workspace?Promise.resolve({path:r.workspace}):api('/workspace',{created:r.created,space:r.space})
  for(const id of targets)void ask(m,r,id,workspace,undefined,false,null,true)
  draft.focus()
}
function history(){
  const list=sorted()
  $('#history').innerHTML=list.length?list.map(m=>'<button data-open="'+m.id+'" title="'+escape(m.title)+'"'+(m===meeting?' class="active" aria-current="page"':'')+'>'+icon(m.branch?'fork':'chat')+'<span>'+escape(m.title)+'</span>'+(m.program?.state==='paused'?'<b>暂停</b>':busy(m)?'<b>···</b>':'')+'</button>').join(''):'<div class="emptyHistory">还没有会议记录<br>发起讨论后会自动保存在这里</div>'
}
// Only explicitly selected public text can enter the draft. The sent form is
// plain quoted text, shared by the queue, session deltas, archives and exports.
const addSelection=$('#addSelection'),quoteTray=$('#draftQuotes')
let selectedPassage=null
function clearSelectionAction(){
  selectedPassage=null
  addSelection.hidden=true
}
function quoteBlock(q){
  return '\n\n【引用 · 第 '+q.n+' 轮 · '+q.by+'】\n> '+q.text.replace(/\n/g,'\n> ')
}
function quotedText(text,m=meeting){
  return text+(m.draftQuotes||[]).map(quoteBlock).join('')
}
function quoteQuestion(text){
  const parts=text.split(/\n\n(?=【引用 · 第 \d+ 轮 · (?:GPT|Gemini|主持人|定论)】\n> )/)
  return '<div class="question">'+escape(parts.shift())+'</div>'+parts.map(part=>{
    const match=/^【引用 · 第 (\d+) 轮 · (GPT|Gemini|主持人|定论)】\n((?:> [^\n]*(?:\n|$))+)$/.exec(part)
    if(!match)return '<div class="question">'+escape(part)+'</div>'
    return '<blockquote class="sentQuote"><button data-jump-quote="'+match[1]+'" data-by="'+match[2]+'" title="定位原文">'+match[2]+' · 第 '+match[1]+' 轮 ↗</button><div>'+escape(match[3].replace(/^> /gm,''))+'</div></blockquote>'
  }).join('')
}
function drawQuotes(){
  const items=meeting.draftQuotes||[]
  quoteTray.hidden=!items.length
  const html=items.map((q,i)=>'<div class="draftQuote"><button class="quotePeek" data-peek-quote="'+i+'" title="查看完整引用"><b>'+escape(q.by)+' · 第 '+q.n+' 轮</b><span>'+escape(q.text)+'</span></button><button class="bare" data-clear-quote="'+i+'" aria-label="移除第 '+(i+1)+' 条引用">'+icon('x')+'</button></div>').join('')
  if(quoteTray.dataset.count!==String(items.length)||quoteTray._content!==html){
    quoteTray.innerHTML=html
    quoteTray.dataset.count=String(items.length)
    quoteTray._content=html
  }
}
function offerSelection(){
  const sel=window.getSelection()
  if(!meeting||dialog.open||call.active||meeting.program||uploading.has(meeting)||!sel?.rangeCount||sel.isCollapsed)return clearSelectionAction()
  const range=sel.getRangeAt(0)
  const parent=node=>node.nodeType===1?node:node.parentElement
  const el=parent(range.startContainer)?.closest('.answer,.question,.decision,.interjection span,.sentQuote>div')
  const article=el?.closest('#rounds article[data-round]')
  if(!article||!el.contains(range.endContainer)||el.closest('.priorReply'))return clearSelectionAction()
  const n=meeting.rounds.findIndex(r=>r.id===article.dataset.round)+1
  const r=meeting.rounds[n-1]
  if(!r)return clearSelectionAction()
  const id=el.matches('.taskResult')?r.task?.lead:ids.find(k=>el.closest('.seat.'+k))
  if(id&&!published(r,id))return clearSelectionAction()
  const text=range.toString().replace(/\r\n?/g,'\n').trim()
  if(!text)return clearSelectionAction()
  const oldQuote=el.closest('.sentQuote')?.querySelector('[data-jump-quote]')
  const by=oldQuote?.dataset.by||(id?names[id]:el.matches('.decision')?'定论':'主持人')
  const box=scroller.getBoundingClientRect()
  const rect=[...range.getClientRects()].find(rect=>rect.width>0&&rect.bottom>box.top&&rect.top<box.bottom)
  if(!rect)return clearSelectionAction()
  selectedPassage={m:meeting,el,q:{n:oldQuote?Number(oldQuote.dataset.jumpQuote):n,by,text}}
  addSelection.hidden=false
  const w=addSelection.offsetWidth,h=addSelection.offsetHeight
  const x=rect.left+Math.min(75,rect.width/2)-w/2
  const y=rect.top-h-8>=box.top?rect.top-h-8:rect.bottom+8
  addSelection.style.left=Math.max(6,Math.min(innerWidth-w-6,x))+'px'
  addSelection.style.top=Math.max(6,Math.min(innerHeight-h-6,y))+'px'
}
document.addEventListener('selectionchange',offerSelection)
scroller.addEventListener('scroll',clearSelectionAction,{passive:true})
window.addEventListener('resize',clearSelectionAction)
document.addEventListener('pointerdown',event=>{
  if(!addSelection.contains(event.target))clearSelectionAction()
},true)
document.addEventListener('keydown',event=>{if(event.key==='Escape')clearSelectionAction()})
addSelection.addEventListener('pointerdown',event=>event.preventDefault())
addSelection.onclick=()=>{
  const active=selectedPassage
  clearSelectionAction()
  if(!active||!active.el.isConnected||active.m!==meeting||uploading.has(meeting))return
  const {q}=active
  const items=meeting.draftQuotes||[]
  if(items.some(item=>q.n===item.n&&q.by===item.by&&q.text===item.text))return toast('这段文字已在引用中。')
  if(quotedText(draft.value).length+quoteBlock(q).length>=draft.maxLength)return toast('引用和问题合计最多 '+draft.maxLength+' 字，请选短一些。')
  meeting.draftQuotes=[...items,q]
  window.getSelection()?.removeAllRanges()
  save();updateComposer()
  quoteTray.scrollTop=quoteTray.scrollHeight
  draft.focus({preventScroll:true})
}
function jumpQuote(button){
  const n=Number(button.dataset.jumpQuote),by=button.dataset.by
  const text=button.nextElementSibling.textContent
  const normalize=s=>s.replace(/\*\*|^#{1,5} /gm,'').replace(/\s+/g,' ').trim()
  const matches=r=>{
    const id=ids.find(id=>names[id]===by)
    const original=id?(published(r,id)?r.answers[id].text:''):by==='定论'?r.decision:r.question
    return original&&normalize(original).includes(normalize(text))
  }
  const dest=button.closest('article').dataset.round
  const earlier=meeting.rounds.slice(0,meeting.rounds.findIndex(r=>r.id===dest))
  const candidates=earlier.filter(matches)
  const r=earlier[n-1]&&matches(earlier[n-1])?earlier[n-1]:candidates.length===1?candidates[0]:null
  if(!r)return toast('未找到对应原文，已保留引用。')
  starsOnly=false
  peekRound=r.id
  render()
  const article=$('#rounds').children[meeting.rounds.indexOf(r)]
  const selector=by==='主持人'?'.question':by==='定论'?'.decision':'.seat.'+(by==='GPT'?'codex':'agy')+' .answer,.taskResult'
  const target=article.querySelector(selector)||article
  target.scrollIntoView({block:'center',behavior:'smooth'})
  target.animate([{backgroundColor:'#fce9ab'},{backgroundColor:'transparent'}],{duration:2100})
}

function updateComposer(){
  if(!meeting)return
  drawQuotes()
  const pending=busy(meeting)
  $('#delegate').disabled=pending||voice.listening||call.active
  if(!pending)pendingMode.delete(meeting)
  const dispatch=pending&&canDispatch(meeting)
  const job=dispatch&&interruption(meeting)
  const {mode,body,named}=addressQuestion(draft.value,dispatch?dispatchMode(meeting):meeting.mode)
  for(const b of document.querySelectorAll('[data-mode]')){
    b.disabled=uploading.has(meeting)
    b.setAttribute('aria-pressed',b.dataset.mode===mode)
  }
  draft.dataset.normalHint??=draft.placeholder
  draft.placeholder=dispatch?'输入下一轮任务，不会打断当前发言…':workInfo(meeting)?'描述你想创作的图片、文档或原型…':draft.dataset.normalHint
  const images=meeting.draftImages?.length||0,docs=meeting.draftDocs||[]
  const count=images+docs.length,loading=decoding.has(meeting),sending=uploading.has(meeting)
  studio.paint(meeting,pending||loading||voice.listening||call.active)
  const creative=!!workInfo(meeting)
  $('#callStart').disabled=call.active||voice.listening||pending||loading
  $('#voiceSettings').disabled=call.active
  $('#draftImages').setAttribute('aria-busy',String(pictureWrites.has(meeting)||loading||sending))
  $('#send').disabled=loading||voice.listening||(pending&&!dispatch)||(!body&&!count)
  const rewrite=$('#rewrite')
  rewrite.hidden=!job||job.mode!==mode||!!count
  rewrite.disabled=!body||loading||voice.listening
  if(job)rewrite.title='停止第 '+meeting.rounds.length+' 轮，让 '+job.audience+' 结合原题重答，可能额外消耗额度。'
  $('#mic').disabled=sending
  $('#addPicture').disabled=loading||sending||(images>=maxImages&&docs.length>=maxDocuments)
  draft.readOnly=sending
  const chat=!creative&&!count&&!meeting.draftQuotes?.length&&chatRequest(draft.value,meeting.mode)
  const label=sending?'保存附件':loading?'读取附件':dispatch?'插话':pending?'思考中':creative?'开始创作':chat?'查找聊天':named?'只问 '+names[mode]:meeting.rounds.length?'继续讨论':'发起讨论'
  $('#send').innerHTML=label+icon(label==='插话'?'hand':'arrow')
  $('#send').setAttribute('aria-label',label)
  $('#hint').classList.toggle('addressed',!!(named||dispatch))
  $('#hint').textContent=saveError?'保存失败，请尽快导出纪要。':dispatch?dispatchHint(meeting,mode):pictureWrites.has(meeting)&&!pending?'正在保存附件草稿…':count?
    [images&&images+' 张图片',docs.length&&docs.length+' 份文档 · '+docs.reduce((n,d)=>n+d.text.length,0).toLocaleString()+' 字'].filter(Boolean).join('、')+
    ' · 本轮'+(ids.includes(mode)?'只发给 '+names[mode]:'发给 GPT 和 Gemini')+(docs.length?'，点击文档预览正文，原件存至本机。':'，原图随记录存至本机。'):
    chat?'先在本机查找「'+chat.query+'」，确认后才发给 GPT。':named?
    '本轮只发给 '+names[mode]+'。'+(!body?'请继续输入问题。':mode!==meeting.mode?'发送后恢复「'+replyModes[meeting.mode]+'」。':''):({
    both:'两位同时收到议题，答完即公开。',codex:'本轮只发给 GPT。',agy:'本轮只发给 Gemini。'
  })[meeting.mode]+(meeting.rounds.length?' 各自续聊，只补充新的公开内容。':'')
  const notice=$('#projectNotice')
  reflectWork(meeting,loading)
  notice.hidden=creative||pending||loading||sending||call.active||voice.listening||!/(?:只读|联网|写入权限|改(?:动|写|一下)?(?:项目|代码|源文件)|(?:修改|替换|更新|改好|更换|换掉|写入|保存到|应用到|部署|推送|发布).{0,35}(?:网站|项目|源码|代码|文件|目录|图标|logo|github|仓库)|git\s+(?:push|commit)|github)/i.test(body)
  if(creative&&!pending&&!saveError)$('#hint').textContent=(mode==='both'?'两位分别创作':names[mode]+' 负责本轮创作')+' · 作品保存在本场工作区。'
  if(!notice.hidden)notice.querySelector('span').textContent='普通讨论只读。开启创作模式可在本场制作文件。'
  draft.rows=Math.min(6,Math.max(2,draft.value.split('\n').length,Math.ceil(draft.value.length/64)))
}
function renderHeading(){
  $('#usagePanel')?.refresh()
  $('#title').textContent=onHome?'首页':meeting.title
  renderRecord()
  $('.brand').setAttribute('aria-current',onHome?'page':'false')
  $('header [data-action=rename]').hidden=onHome
  $('header [data-action=export]').hidden=onHome
  $('#outlineButton').hidden=!meeting.rounds.length
  const origin=meeting.branch
  $('#origin').hidden=!origin
  if(origin)$('#origin').innerHTML=icon('fork')+'<span>分支来自「'+escape(origin.title)+'」第 '+origin.n+' 轮</span>'+
    (histories.has(origin.id)?'<button class="link" data-open="'+escape(origin.id)+'">返回原会议</button>':'')
  renderStarFilter()
}
function renderStarFilter(){
  const total=meeting.rounds.length,count=meeting.rounds.filter(r=>r.starred).length
  if(!total)starsOnly=false
  const button=$('#starFilter'),label=starsOnly?'查看全部':'只看星标'
  button.hidden=!total
  button.setAttribute('aria-pressed',String(starsOnly))
  button.setAttribute('aria-label',label)
  button.title=label+'（本场共 '+total+' 轮，已标星 '+count+' 轮）'
  button.querySelector('span').textContent=label
  button.querySelector('b').textContent=count||''
  $('#noStars').hidden=!starsOnly||count>0
  $('#batchRounds').hidden=!total||(starsOnly&&!count)
}
function toggleStarFilter(){
  if(!starsOnly&&busy(meeting))return toast('请等本轮结束后再筛选，以免隐藏正在进行的发言。')
  if(!starsOnly)fullScroll=scroller.scrollTop
  starsOnly=!starsOnly
  render()
  scroller.scrollTop=starsOnly?0:fullScroll
}
function render(bottom=false){
  clearSelectionAction()
  const nearBottom=scroller.scrollHeight-scroller.scrollTop-scroller.clientHeight<75
  renderHeading()
  $('#ctxMark').textContent=meeting.context?'已附':''
  $('#welcome').hidden=!!meeting.rounds.length
  $('#rounds').innerHTML=meeting.rounds.map((r,i)=>starsOnly&&!r.starred?'':roundHTML(r,i)).join('')
  drawPictures()
  renderWorkflow()
  history();updateComposer()
  refreshQueues()
  if(bottom) {
    const last=$('#rounds').lastElementChild
    if(last) scroller.scrollTop=last.offsetTop-15
    else scroller.scrollTop=0
  }else if(nearBottom && $('#rounds').lastElementChild?.offsetHeight<scroller.clientHeight) scroller.scrollTop=scroller.scrollHeight
}
function btn(action,label,cls='',id=''){
  return '<button class="'+cls+'" data-action="'+action+'" data-seat="'+id+'">'+label+'</button>'
}
function prose(text){
  return escape(text).split('\n').map(s=>s.replace(/^#{1,5} (.*)$/,'<strong>$1</strong>').replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>')).join('\n')
}
function seatHTML(r,id){
  const a=r.answers[id], number=id==='codex'?'01':'02',label=seats[id]
  const button=(action,text,cls='small')=>btn(action,text,cls,id)
  let content='',extra=''
  if(a.state==='working'){
    content='<div class="center"><div class="thinking">'+(r.flow?.kind==='handoff'?'正在整理执行交接单':r.project?'正在本场工作区创作 '+workClock(a):r.source?'正在总结 '+(a.step||1)+' / '+r.source.steps:r.exchange?'正在准备发言':r.question.includes(interjectionMark)?'正在结合插话重新思考':'独立思考中')+'<span>•••</span></div>'+button('stop','停止')+'</div>'
  }else if(a.state==='queued'){
    const position=queueFor(meeting,id).indexOf(r)+1
    content='<div class="center"><div class="thinking">排队中 · 第 '+position+' 项</div><div class="row">'+button('queue','管理队列')+button('cancelQueued','取消排队','link')+'</div></div>'
  }else if(r.exchange&&a.state!=='done'){
    const waiting=meeting.program?.current===r.id
    content='<div class="center">'+escape(a.error||(waiting?'等待发言':'本轮未发言'))+'</div>'
  }else if(works.has(a)&&(a.state==='unrecorded'||(a.state==='error'&&a.error?.startsWith('SVG 含不支持')))){
    content='<div class="answer">已从本场文件夹找回作品，可直接预览和下载。</div>'+workHTML(a,id)
  }else if(a.state==='unrecorded'){
    content='<div class="center">存档中没有此席位的公开回答</div>'
  }else if(a.state==='away'){
    content=r.project?'<div class="center">本轮由 '+names[r.mode]+' 单独执行</div>':r.source?'<div class="center">原文仅供 GPT 总结<br>下一轮可邀请 Gemini 讨论摘要</div>':
      '<div class="center">本轮未受邀'+button('ask','请'+label+'独立回答'+(r.documents?.length?'（含文档'+(r.images?.length?'和图片':'')+'）':r.images?.length?'（含图片）':''),'secondary')+'</div>'
  }else if(published(r,id)){
    content='<div class="answer">'+prose(a.text)+'</div>'+workHTML(a,id)
    if(publishPlans.has(a))content+=button('reviewPush','核对并推送到 GitHub','secondary')
    const status=a.manual?'手动录入':r.project&&a.sync==='部分完成'?'部分完成':r.project?'创作模式':a.sync
    extra=(status?'<em>'+escape(status)+'</em>':'')+button('read',icon('volume')+'朗读','link')+button('copy',icon('copy')+'复制','link')
  }else if(a.state==='done'){
    content='<div class="center">'+icon('hand')+'已准备好，等你点名'+button('reveal','请'+label+'发言','secondary')+'</div>'
  }else if(r.source){
    content='<div class="center">'+escape(a.error||'上次总结已中断。')+button('repeatSummary','重新选择聊天','secondary')+'</div>'
  }else{
    if(r.project)content='<div class="center">'+escape(a.error||'执行中断')+'<br>请先检查本场工作区中的作品。'+button('projectRetry','放回输入框','secondary')+'</div>'
    else {
    const legacy=id==='agy'&&a.error?.startsWith('Gemini 受到权限限制')
    const textRetry=id==='agy'&&!r.flow&&!r.images?.length&&(legacy||a.toolBlocked)
    const message=legacy?'Gemini 上次未完成回答，可能有工具需要确认。':a.error
    content='<div class="center"><span>'+escape(message||'等待接入')+'</span><div class="row retryActions">'+
      (textRetry?button('askText','仅按讨论重试','secondary'):'')+
      button('ask','重试',textRetry?'link':'secondary')+button('manual','手动传话',textRetry?'link':'secondary')+'</div></div>'
    }
  }
  if(a.previous&&a.state!=='done')content+='<details class="priorReply"><summary>查看插话前的回答</summary><div class="answer">'+prose(a.previous)+'</div></details>'
  const role=roleFor(r,id)
  return '<section class="seat '+id+'"><div class="seatHead"><span class="face '+id+'">'+number+'</span><b>'+names[id]+'</b><div class="space"></div>'+extra+'</div>'+
    (role?'<div class="seatRole">'+escape(role)+'</div>':'')+content+usageLink(r,id,icon)+'</section>'
}
function starButton(r){
  const label=r.starred?'取消星标':'标星'
  return '<button data-action="star" aria-pressed="'+!!r.starred+'" title="'+label+'" aria-label="'+label+'">'+
    icon('star')+'<span>'+(r.starred?'已标星':'标星')+'</span></button>'
}

function setStars(rounds,value){
  const changed=rounds.filter(r=>!!r.starred!==value)
  if(!changed.length)return
  for(const r of changed)r.starred=value
  save(meeting,changed.length===1?changed[0]:true)
  const updates=new Map(changed.map(r=>[r.id,r]))
  for(const row of $('#rounds').querySelectorAll('article')){
    const r=updates.get(row.dataset.round)
    if(!r)continue
    const button=row.querySelector('[data-action=star]'),focused=document.activeElement===button
    if(starsOnly&&!value){
      row.remove()
      if(focused)$('#starFilter').focus({preventScroll:true})
    }else{
      button.outerHTML=starButton(r)
      if(focused)row.querySelector('[data-action=star]').focus({preventScroll:true})
    }
  }
  renderStarFilter()
  history()
}

function roundHTML(r,i){
  const stamp=new Date(r.created).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})
  const split=r.exchange?r.question.indexOf('\n'):-1
  const label=(r.inherited?'来自原会 · ':'')+(r.project||r.creation?'创作 · ':'')+(split>=0?escape(r.question.slice(0,split)):flowName(r.flow)||(r.reviewId?'互相印证':replyModes[r.mode]||modes[r.mode]))
  const extra=r.source?' · Codex 聊天总结':r.omitted&&!ids.some(id=>r.answers[id].sync)?' · 已精简 '+r.omitted+' 轮较早发言':''
  const folded=r.folded&&peekRound!==r.id
  const heading='<article data-round="'+r.id+'"'+(folded?' class="folded"':'')+'><div class="roundHead">'+
    '<div class="eyebrow">第 '+(i+1)+' 轮 <span>·</span> '+label+' <span>·</span> '+stamp+extra+'</div>'+
    '<div class="roundTools"><button data-action="branch" aria-label="从此分支" title="从第 '+(i+1)+' 轮创建分支">'+icon('fork')+'<span>分支</span></button>'+starButton(r)+'<button data-action="fold" aria-expanded="'+!folded+'" title="'+(folded?'展开本轮':'仅折叠显示，保留全部内容')+'">'+
    icon('chevron')+(folded?'展开':'折叠')+'</button><button data-action="removeRound" title="删除第 '+(i+1)+' 轮">'+icon('trash')+'删除</button></div></div>'
  if(folded)return heading+'<button class="roundPreview" data-action="fold" aria-expanded="false" title="展开本轮"><span>'+escape(r.task?.goal||r.question)+'</span></button></article>'
  if(r.task)return heading+taskHTML(r)
  const both=ids.every(id=>published(r,id))
  const hidden=ids.filter(id=>r.answers[id].state==='done'&&!r.answers[id].visible)
  let controls=''
  if(hidden.length===2) controls+=btn('revealBoth','两位一起发言','secondary')
  if(both&&!r.flow&&!busy(meeting)) controls+=btn('review',icon('compare')+'互相印证','secondary')
  controls+=btn('decision',r.decision?'修改定论':'记下定论','link')+btn('brief','本轮资料','link')
  if(r.flow?.kind==='handoff'&&published(r,'codex')){
    controls=(r.handoffPath?btn('copyHandoff',icon('copy')+'复制给客户端','secondary')+btn('openHandoff','打开所在文件夹','link')
      :btn('saveHandoff','保存交接单到工作区','secondary'))+controls
  }
  const participants=r.flow&&r.mode!=='both'?[r.mode]:ids
  const [question,...notes]=r.question.slice(split+1).split(interjectionMark)
  return heading+quoteQuestion(question)+
    notes.map(note=>'<div class="interjection"><b>'+icon('hand')+'小乐 插话</b><span>'+escape(note)+'</span></div>').join('')+
    (r.images?.length?'<div class="pictureStrip" aria-label="本轮附图">'+pictureStrip(r.images)+'</div>':'')+
    (r.documents?.length?'<div class="docStrip" aria-label="本轮文档">'+docStrip(r.documents)+'</div>':'')+
    '<div class="pair'+(participants.length===1?' solo':'')+'">'+participants.map(id=>seatHTML(r,id)).join('')+'</div><div class="roundActions">'+controls+'</div>'+
    (r.decision?'<div class="decision"><b>主持人定论</b>'+escape(r.decision)+'</div>':'')+'</article>'
}
function toggleFold(r,row){
  if(!r.folded&&ids.some(id=>pendingAnswer(r.answers[id])))return toast('本轮正在进行，结束后再折叠。')
  const i=meeting.rounds.indexOf(r),previous=row.previousElementSibling
  const top=row.getBoundingClientRect().top
  if(peekRound===r.id)peekRound=null
  else r.folded=!r.folded
  save(meeting)
  row.outerHTML=roundHTML(r,i)
  drawPictures()
  const updated=previous?previous.nextElementSibling:$('#rounds').firstElementChild
  scroller.scrollTop+=updated.getBoundingClientRect().top-top
  updated.querySelector('[data-action=fold]').focus({preventScroll:true})
}

function batchRounds(selected=new Set(),scroll=0){
  // A filtered selection always refers to visible rows, using their original numbers.
  const m=meeting,numbers=[]
  const rounds=m.rounds.filter((r,i)=>{
    if(starsOnly&&!r.starred)return false
    numbers.push(i+1)
    return true
  })
  if(!rounds.length)return
  if(busy(m)||voice.listening||decoding.has(m))return toast('请先结束发言、录音或图片处理，再批量整理。')
  const total=rounds.length,last=m.rounds.length
  const rows=rounds.map((r,i)=>{
    const text=r.task?.goal||r.question
    const stamp=new Date(r.created).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})
    return '<label><input type="checkbox" '+(selected.has(r.id)?'checked':'')+' aria-label="第 '+numbers[i]+' 轮">'+
      '<span class="batchSummary"><span class="batchMeta"><b>第 '+numbers[i]+' 轮</b>'+(r.starred?'<span class="batchStar" aria-label="已标星">★</span>':'')+stamp+
      (r.folded?'<em>已折叠</em>':'')+'</span><span class="batchQuestion" title="'+escape(text)+'">'+escape(text)+'</span></span></label>'
  }).join('')
  const field=(id,label,hint)=>'<input type="number" min="1" max="'+last+'" inputmode="numeric" id="'+id+'" aria-label="'+label+'" placeholder="'+hint+'">'
  panel(starsOnly?'批量整理 · 仅星标':'批量整理','<div id="roundPicker"><div class="batchSelect"><label><input type="checkbox" id="allRounds">全选</label>'+
    '<span id="batchCount" role="status"></span><div class="batchRange">'+field('rangeStart','起始轮次','起始')+' 至 '+field('rangeEnd','结束轮次','结束')+
    btn('batchRange','选中区间','small')+'</div></div><small id="batchHint">可勾选多轮，按住 Shift 点击另一轮可连续选择。</small>'+
    '<div id="batchList" role="group" aria-label="会议轮次">'+rows+'</div></div>')
  $('#actions').innerHTML=btn('batchDelete',icon('trash')+'删除','secondary')+
    btn('batchStar','标星','secondary')+btn('batchExpand','展开','secondary')+btn('batchFold','折叠','primary')
  const all=$('#allRounds'),list=$('#batchList'),boxes=[...list.querySelectorAll('input')]
  const fold=$('[data-action=batchFold]'),expand=$('[data-action=batchExpand]'),remove=$('[data-action=batchDelete]')
  let anchor=-1
  const chosen=()=>rounds.filter((_,i)=>boxes[i].checked)
  const star=$('[data-action=batchStar]')
  const hint=$('#batchHint'),instructions=starsOnly?'仅整理已标星的轮次。区间按原轮次编号选择。':
    matchMedia('(pointer: coarse)').matches?'点按问题可多选，也可以输入起止轮次。':hint.textContent
  function update(){
    const picked=chosen(),count=picked.length
    all.checked=count===total
    all.indeterminate=count>0&&count<total
    $('#batchCount').textContent='已选 '+count+' / '+total+' 轮'
    fold.disabled=!picked.some(r=>!r.folded)
    expand.disabled=!picked.some(r=>r.folded)
    remove.disabled=!count
    star.disabled=!count
    star.textContent=count&&picked.every(r=>r.starred)?'取消星标':'标星'
    hint.textContent=instructions
    hint.classList.remove('invalid')
  }
  function range(a,b,value){
    for(let i=Math.min(a,b);i<=Math.max(a,b);i++)boxes[i].checked=value
    anchor=b
    update()
  }
  all.onchange=()=>{range(0,total-1,all.checked);anchor=-1}
  list.onclick=e=>{
    const i=boxes.indexOf(e.target)
    if(i<0)return
    range(e.shiftKey&&anchor>=0?anchor:i,i,boxes[i].checked)
  }
  $('[data-action=batchRange]').onclick=()=>{
    const a=$('#rangeStart').valueAsNumber,b=$('#rangeEnd').valueAsNumber
    if(![a,b].every(n=>Number.isInteger(n)&&n>=1&&n<=last)){
      hint.textContent='请输入 1 到 '+last+' 之间的起始和结束轮次。'
      hint.classList.add('invalid')
      return
    }
    const start=numbers.findIndex(n=>n>=Math.min(a,b)),end=numbers.findLastIndex(n=>n<=Math.max(a,b))
    if(start<0||start>end){
      hint.textContent='这个区间没有已标星的轮次。'
      hint.classList.add('invalid')
      return
    }
    range(start,end,true)
    boxes[start].closest('label').scrollIntoView({block:'nearest'})
  }
  function setFolded(value){
    if(meeting!==m||busy(m))return
    const changed=chosen().filter(r=>!!r.folded!==value)
    if(!changed.length)return
    const articles=[...$('#rounds').children],top=scroller.getBoundingClientRect().top
    const i=articles.findIndex(el=>el.getBoundingClientRect().bottom>top)
    const offset=articles[i]?.getBoundingClientRect().top
    for(const r of changed)r.folded=value
    peekRound=null
    save(m)
    dialog.close()
    render()
    if(i>=0)scroller.scrollTop+=$('#rounds').children[i].getBoundingClientRect().top-offset
    toast('已'+(value?'折叠':'展开')+' '+changed.length+' 轮。')
  }
  fold.onclick=()=>setFolded(true)
  expand.onclick=()=>setFolded(false)
  star.onclick=()=>{
    if(meeting!==m)return
    const picked=chosen(),value=picked.some(r=>!r.starred)
    dialog.close()
    setStars(picked,value)
    toast('已'+(value?'标星':'取消星标')+' '+picked.length+' 轮。')
  }
  remove.onclick=()=>{
    const picked=chosen(),position=list.scrollTop
    if(!picked.length||meeting!==m)return
    confirmRemoveRounds(picked,()=>batchRounds(new Set(picked.map(r=>r.id)),position))
  }
  update()
  list.scrollTop=scroll
}

// Other open tabs must discard the old rounds and continuation tickets too.
const roundChanges=typeof BroadcastChannel==='function'?new BroadcastChannel('leyou-meeting.rounds'):null
if(roundChanges)roundChanges.onmessage=({data:id})=>{
  const previous=histories.get(id)
  if(!db||!previous)return
  const read=db.transaction('meetings').objectStore('meetings').get(id)
  read.onsuccess=()=>{
    const next=read.result
    if(!next||histories.get(id)!==previous||next.recordChanged<previous.recordChanged)return
    histories.set(id,next)
    if(meeting!==previous)return history()
    if(dialog.open)dialog.close()
    scrollPositions.set(next,scroller.scrollTop)
    select(next)
    void archiveMeeting(next)
    toast('另一标签页删除了对话，记录已更新。')
  }
}

function confirmRemoveRounds(picked,back){
  const m=meeting,selected=new Set(picked.map(r=>r.id))
  const indices=m.rounds.flatMap((r,i)=>selected.has(r.id)?[i]:[])
  if(!indices.length||indices.length!==selected.size)return
  if(busy(m)||voice.listening||decoding.has(m))return toast('请先结束发言、录音或图片处理，再删除本轮。')
  if(!db||saveError)return panel('尚未删除','<p>本机存储不可用，暂时无法删除。</p>')
  const label=indices.length===1?'第 '+(indices[0]+1)+' 轮':'选中的 '+indices.length+' 轮'
  const preview=indices.map(i=>{
    const r=m.rounds[i],q=r.task?.goal||r.question
    return '<div>'+(indices.length>1?'<b>第 '+(i+1)+' 轮</b>　':'')+escape(q.slice(0,120))+(q.length>120?'…':'')+'</div>'
  }).join('')
  const warning=m.rounds.slice(indices[0]+1).some(row=>!selected.has(row.id)&&row.task?.background)?
    '<p>后续委派任务的讨论背景会按保留内容更新。无法核对的旧背景会清除，任务要求和已完成的步骤保留。</p>':''
  panel('删除'+label+'？','<div class="removePreview">'+preview+'</div>'+
    '<p>所选问题、回答和定论将从浏览器和本机自动存档中删除，无法撤销。'+
    (m.rounds.length===indices.length?'<b>删除后本场将没有可恢复的讨论。</b>':'后续轮次会重新编号。')+'</p>'+
    '<p>下次发言会根据保留的记录重新开始。其他轮次中的引用、附件原件、已导出或手动修改的文件和服务商记录会保留。</p>'+warning+
    '<p>只想方便翻看，可以取消后点「折叠」。</p>','确认删除',()=>{
      if(m!==meeting||indices.some((index,i)=>m.rounds[index]!==picked[i])||busy(m)||call.active)return false
      let next
      try{next=withoutRounds(m,selected)}catch(e){panel('尚未删除','<p>'+escape(e.message)+'</p>');return false}
      const fail=()=>panel('尚未删除','<p>会议可能已在其他标签页更改，或本机存储不可用。请刷新后再试。</p>')
      try{
        const tx=db.transaction('meetings','readwrite'),store=tx.objectStore('meetings')
        const current=store.get(m.id)
        current.onsuccess=()=>{
          if(current.result?.changed!==m.changed||current.result?.rounds.length!==m.rounds.length||
             m.rounds.some((r,i)=>current.result.rounds[i].id!==r.id)||
             current.result?.recordChanged!==m.recordChanged)return tx.abort()
          store.put(next)
        }
        tx.onabort=fail
        tx.oncomplete=()=>{
          if(continuity&&m.links)void api('/forget',{meetingId:m.id,tickets:Object.fromEntries(ids.map(id=>[id,m.links[id]?.ticket]))}).catch(()=>{})
          Object.assign(m,next)
          void archiveMeeting(m)
          roundChanges?.postMessage(m.id)
          if(meeting!==m)return
          dialog.close()
          voice.reset()
          if(picked.some(r=>r.images?.length))releasePictures()
          const top=scroller.scrollTop
          render()
          scroller.scrollTop=top
          toast('已删除'+label+'。')
        }
        $('#actions [data-action=ok]').disabled=true
        popupAction=null
      }catch{fail()}
      return false
    })
  $('#actions [data-action=ok]').classList.add('confirmRemoval')
  if(back){
    const cancel=$('#actions [data-action=close]')
    cancel.textContent='返回选择'
    cancel.onclick=e=>{e.stopPropagation();back()}
    cancel.focus()
  }
}

function panel(title,body,okText='',onOk=null){
  $('#dialog-title').textContent=title
  $('#inside').innerHTML=body
  $('#actions').innerHTML=btn('close',okText?'取消':'知道了','secondary')+(okText?btn('ok',okText,'primary'):'')
  popupAction=onOk
  if(!dialog.open) dialog.showModal()
}
function refreshQueues(){
  for(const id of ids){
    const badge=$('.queueBadge[data-seat='+id+']'),count=queueFor(meeting,id).length
    const active=meeting.rounds.some(r=>ordinary(r)&&r.answers[id].state==='working')
    badge.hidden=!active&&!count
    badge.querySelector('span').textContent=count>99?'99+':String(count)
    badge.title=names[id]+' 任务队列 · '+count+' 项等待'
  }
  const v=queueView
  if(!v||!v.root.isConnected||v.drag)return
  const {m,id,root,edit}=v
  const list=queueFor(m,id)
  const current=m.rounds.find(r=>r.answers[id].state==='working')
  const tag=r=>'第 '+(m.rounds.indexOf(r)+1)+' 轮'+(r.project||r.creation?' · 创作':'')+(r.images?.length?' · 附图 '+r.images.length:'')+(r.documents?.length?' · 附件 '+r.documents.length:'')
  const summary=r=>'<p title="'+escape(taskText(r,id))+'">'+escape(taskText(r,id))+'</p>'
  root.querySelector('.queueCurrent').innerHTML=current?
    '<div><b>执行中</b> · '+tag(current)+summary(current)+'</div><button class="small" data-op="stop" data-ref="'+current.id+'">停止</button>':
    '<div>'+(edit?'正在修改，轮到这项时会等待你保存或放弃修改。':'当前没有执行中的任务。')+'</div>'
  root.querySelector('.queueCount').textContent='排队中 · '+list.length
  const body=root.querySelector('.queueList')
  if(edit){
    if(body.querySelector('textarea'))return
    body.innerHTML='<div class="queueEdit"><label for="queueText">修改'+tag(edit)+' · 仅对 '+names[id]+' 生效</label>'+
      '<textarea id="queueText" rows="6" maxlength="'+maxQuestion+'"></textarea>'+
      '<small role="status">保留原附件和任务类型。保存前不会发送这一项。</small>'+
      '<div><button class="link" data-op="discard">放弃修改</button><button class="primary" data-op="save">保存修改</button></div></div>'
    const field=body.querySelector('textarea')
    field.value=taskText(edit,id);field.focus();field.setSelectionRange(field.value.length,field.value.length)
    return
  }
  body.innerHTML=list.map((r,i)=>{
    const action=(op,name,content,disabled=false)=>'<button data-op="'+op+'" title="'+name+'" aria-label="'+name+'"'+(disabled?' disabled':'')+'>'+content+'</button>'
    return '<li draggable="true" data-ref="'+r.id+'"><span class="queueGrip" title="拖动排序">'+icon('grip')+'</span>'+
      '<div class="queueDetail"><div class="queueMeta"><b>'+(i+1)+'</b>'+tag(r)+'</div>'+summary(r)+
      '<div class="queueOps">'+action('top','置顶',icon('toTop')+'置顶',!i)+action('up','上移',icon('chevron'),!i)+
        action('down','下移',icon('chevron'),i===list.length-1)+action('edit','修改',icon('edit')+'修改')+
        action('cancel','取消排队','取消')+'</div></div></li>'
  }).join('')||'<li class="queueEmpty">没有排队任务</li>'
}
function openQueue(m,id){
  panel(names[id]+' 任务队列','<section id="taskQueue"><div class="queueCurrent" aria-live="polite"></div>'+
    '<div class="queueLabel"><b class="queueCount"></b><small>拖动排序，仅影响 '+names[id]+'</small></div>'+
    '<ol class="queueList"></ol></section>')
  const root=$('#taskQueue')
  $('#dialog-title').insertAdjacentHTML('afterbegin','<span class="face '+id+'">'+(id==='codex'?'01':'02')+'</span>')
  $('#actions button').textContent='完成'
  const v=queueView={m,id,root,edit:null,drag:null}
  function finishEdit(){
    v.edit=null
    $('#actions').hidden=false
    advanceSeat(m,id);refreshQueues()
  }
  dialog.addEventListener('close',()=>{
    if(queueView!==v)return
    queueView=null
    $('#actions').hidden=false
    advanceSeat(m,id)
  },{once:true})
  root.addEventListener('click',async e=>{
    const button=e.target.closest('[data-op]')
    if(!button||button.disabled)return
    e.stopPropagation()
    const op=button.dataset.op
    if(op==='discard')return finishEdit()
    if(op==='save'){
      try{
        const row=v.edit,text=$('#queueText').value
        editQueued(m,row,id,text)
      }
      catch(err){root.querySelector('.queueEdit small').textContent=err.message;return}
      finishEdit();render();return
    }
    const key=button.closest('[data-ref]')?.dataset.ref
    const r=m.rounds.find(row=>row.id===key),a=r?.answers[id]
    if(!a)return
    if(op==='stop'&&a.state==='working')return controllers.get(a)?.abort()
    if(a.state!=='queued')return
    const i=queueFor(m,id).indexOf(r)
    if(op==='cancel')cancelQueued(m,r,id)
    else if(op==='edit'){
      v.edit=r
      $('#actions').hidden=true
      refreshQueues()
    }else if(op==='top'||op==='up'||op==='down')moveQueued(m,id,r,op==='top'?0:i+(op==='up'?-1:1))
  })
  const dragRow=e=>e.target.closest('li[draggable]')
  root.addEventListener('dragstart',e=>{
    const item=dragRow(e)
    if(!item||e.target.closest('button'))return e.preventDefault()
    v.drag=queueFor(m,id).find(r=>r.id===item.dataset.ref)
    if(!v.drag)return e.preventDefault()
    e.dataTransfer.effectAllowed='move'
    e.dataTransfer.setData('application/x-leyou-task',v.drag.id)
    item.classList.add('dragSource')
  })
  root.addEventListener('dragover',e=>{
    const row=dragRow(e)
    if(!v.drag||!row)return
    e.preventDefault();e.dataTransfer.dropEffect='move'
    for(const item of root.querySelectorAll('.dropTarget'))item.classList.remove('dropTarget')
    if(row.dataset.ref!==v.drag.id)row.classList.add('dropTarget')
  })
  function finishDrag(){
    if(!v.drag)return
    v.drag=null
    advanceSeat(m,id);refreshQueues()
  }
  root.addEventListener('drop',e=>{
    if(!v.drag)return
    e.preventDefault()
    const key=dragRow(e)?.dataset.ref
    const index=queueFor(m,id).findIndex(r=>r.id===key)
    if(index>=0)moveQueued(m,id,v.drag,index)
    finishDrag()
  })
  root.addEventListener('dragend',finishDrag)
  refreshQueues()
}
const prefKey=id=>'leyou-meeting.settings.'+id
const preferences={},unsaved=new Set()
const catalogKey='leyou-meeting.agy.catalog'
const initialCatalog={model:'gemini-4-neon',effort:'high',available:Object.fromEntries(Object.entries(agyModels).map(([k,v])=>[k,v.levels]))}
function readCatalog(){
  try{
    const data=JSON.parse(localStorage.getItem(catalogKey))
    if(data&&Object.hasOwn(agyModels,data.model)&&Object.hasOwn(data.available,data.model)&&
      Object.entries(data.available).every(([k,v])=>Object.hasOwn(agyModels,k)&&Array.isArray(v)&&v.every(e=>agyModels[k].levels.includes(e)))&&
      (data.effort===null||data.available[data.model].includes(data.effort)))return data
  }catch{}
  return initialCatalog
}
let catalog=readCatalog()
const balances=setupBalances({$,api,enabled:quotaEnabled,model:()=>preferences.agy?.model||catalog.model})
function modelInfo(key){
  const id=key||catalog.model,entry=agyModels[id]
  const levels=catalog.available[id]
  const base=id===catalog.model?catalog.effort:entry.base
  return {...entry,levels:levels||entry.levels,base,unavailable:!levels}
}
const agyLevel=value=>value==='low'?'低':effortLabels[value]
function modelGlyph(key){
  const kind=key.startsWith('claude')?'claude':key.includes('orchestrator')?'orchestrator':'gemini'
  return '<span class="modelGlyph '+kind+'" aria-hidden="true">'+(kind==='claude'?'✳':kind==='orchestrator'?'◇':'✦')+'</span>'
}
function modelPicker(){
  return '<div class="modelHeader"><b>模型</b><button class="link" data-action="refreshModels" title="从 Antigravity 读取可用模型和当前默认档位">'+icon('refresh')+'刷新列表</button></div>'+
    '<details id="modelPicker"><summary id="modelSummary" aria-label="选择二号员工的模型"></summary><div id="modelList" role="radiogroup" aria-label="模型"></div></details>'+
    '<small id="modelStatus" role="status"></small>'
}
function showModels(settings,entry){
  const key=settings.model||''
  $('#modelSummary').innerHTML=modelGlyph(key||catalog.model)+'<b>'+entry.name+'</b><small>'+(key?'指定模型':'跟随默认')+'</small>'+icon('chevron')
  $('#modelList').innerHTML=['',...Object.keys(agyModels)].map(k=>{
    const row=modelInfo(k)
    if(row.unavailable&&key!==k)return ''
    const note=row.unavailable?'暂不可用':!k?row.name:row.base?'默认 · '+agyLevel(row.base):'自动编排'
    return '<label class="modelRow"><input type="radio" name="model" value="'+k+'"'+(key===k?' checked':'')+'>'+
      (k?modelGlyph(k):icon('auto'))+'<span>'+(k?row.name:'跟随命令行')+'</span><small>'+note+'</small>'+icon('check')+'</label>'
  }).join('')
  const picker=$('#modelPicker')
  const form=$('#seatPrefs')
  form.querySelector('fieldset').hidden=!entry.levels.length
  for(const input of form.querySelectorAll('input[name=effort]')){
    input.parentElement.hidden=input.value!=='default'&&!entry.levels.includes(input.value)
  }
  picker.ontoggle=()=>{if(picker.open)$('#modelList input:checked')?.scrollIntoView({block:'nearest'})}
}
async function refreshModels(button){
  const info=$('#modelStatus')
  button.disabled=true;info.textContent='正在核对命令行的模型和档位…'
  try{
    catalog=await api('/agy-models')
    try{localStorage.setItem(catalogKey,JSON.stringify(catalog))}catch{}
    drawPreference('agy')
    info.textContent='已核对，当前默认是 '+agyModels[catalog.model].name+(catalog.effort?' · '+agyLevel(catalog.effort):'')+'。'
  }catch(e){info.textContent=e.message}
  finally{button.disabled=false}
}
const effortHints={
  default:'跟随当前模型的默认设置。',
  low:'适合简单问答和快速整理要点。',
  medium:'适合日常讨论，兼顾响应速度和分析深度。',
  high:'适合方案评审、技术分析和风险排查。',
  xhigh:'适合复杂推理和交叉核对。',
  ultra:'最高强度，可能自动分派子任务并消耗更多额度。'
}
function readPreference(id){
  try{
    const raw=localStorage.getItem(prefKey(id))
    preferences[id]=(raw&&seatSettings(id,JSON.parse(raw)))||seatSettings(id)
    unsaved.delete(id)
  }catch{
    preferences[id]??=seatSettings(id)
    unsaved.add(id)
  }
  drawPreference(id)
}
function drawPreference(id,saved=false){
  const {effort,fast,model}=preferences[id]
  if(id==='agy')balances.switchModel()
  const entry=id==='agy'?modelInfo(model):null
  const level=effort==='default'?(entry?entry.base:gpt.base):effort
  const mismatch=entry&&(entry.unavailable||(effort!=='default'&&!entry.levels.includes(effort)))
  $('#effort-'+id).innerHTML=entry?entry.short+(mismatch?' · 待调整':level?' · '+agyLevel(level):''):
    '思考 · '+effortLabels[level]+(fast?'<span class="fastMark">'+icon('bolt')+'快速</span>':'')
  const form=$('#seatPrefs')
  if(!form||form.dataset.seat!==id)return
  if(entry)showModels(preferences[id],entry)
  for(const choice of form.querySelectorAll('input[name=effort]'))choice.checked=choice.value===(entry?effort:level)
  if($('#fastMode'))$('#fastMode').checked=fast
  $('#effortHint').textContent=!entry?(effort==='default'?'默认「'+effortLabels[level]+'」。':'')+effortHints[level]:mismatch?'此组合暂不可用，请重新选择模型或强度。':
    !entry.levels.length?'由 Orchestrator 自动编排。命令行不支持单独调节思考强度。':
    effort==='default'?entry.name+' 的默认思考强度为「'+agyLevel(level)+'」。':
    entry.name+' · '+agyLevel(effort)+'。'+effortHints[effort]
  const info=$('#prefNotice')
  const restart=!supportsSettings||!supportsModels
  info.classList.toggle('warning',unsaved.has(id)||restart)
  info.textContent=unsaved.has(id)?'浏览器未能保存，仅当前页面有效。':
    restart?'请重启乐游会议室并刷新页面，设置才会生效。':
    saved?'已自动保存，下次发言生效。':'自动保存到此浏览器，适用于所有会议。'
}
function savePreference(id,selected){
  if(!selected)return
  preferences[id]=selected
  try{
    localStorage.setItem(prefKey(id),JSON.stringify(selected))
    unsaved.delete(id)
  }catch{unsaved.add(id)}
  drawPreference(id,true)
}
function employeeSettings(id){
  const values=id==='codex'?gpt.levels:['default','low','medium','high','xhigh']
  const levels=values.map(value=>{
    const level=defaultGPT.levels.indexOf(value)+1
    const label=id==='agy'?agyLevel(value):effortLabels[value]
    return (
    '<label class="level"><input type="radio" name="effort" value="'+value+'">'+
    (level===0?icon('auto'):'<span class="meter" aria-hidden="true">'+values.filter(v=>v!=='default').map((v,i)=>'<i class="'+(i<level?'on':'')+'"></i>').join('')+'</span>')+
    '<span>'+label+'</span></label>')
  }).join('')
  const speed=id==='codex'?'<label class="speed"><span><b>'+icon('bolt')+'快速模式</b><small>'+(gpt.speed?'模型标称 '+gpt.speed+'× 速度，':'加快生成速度，')+'可能消耗更多额度。</small></span>'+
    '<input id="fastMode" type="checkbox" role="switch" aria-label="快速模式"></label>':''
  panel(names[id]+' 设置','<div id="seatPrefs" data-seat="'+id+'">'+
    (id==='agy'?modelPicker():'<div class="gptModel"><b>'+escape(gpt.name)+'</b><small>'+(gpt.id?'自动选择最新 Astra':'未检测到 Astra，跟随本机配置')+'</small></div>')+
    '<fieldset><legend>思考强度'+(id==='codex'?'<button class="resetLevel link" data-action="resetLevel">恢复默认</button>':'')+'</legend><div class="levels">'+levels+'</div></fieldset>'+
    '<p id="effortHint" aria-live="polite"></p>'+speed+'</div>')
  $('#dialog-title').insertAdjacentHTML('afterbegin','<span class="face '+id+'">'+(id==='codex'?'01':'02')+'</span>')
  $('#actions').innerHTML='<small id="prefNotice" role="status"></small>'+btn('close','完成','primary')
  drawPreference(id)
  $('#seatPrefs').onchange=event=>{
    const changedModel=event.target.name==='model'
    const model=$('#seatPrefs input[name=model]:checked')?.value||undefined
    const effort=changedModel?'default':event.target.name==='effort'?event.target.value:preferences[id].effort
    const selected=seatSettings(id,{model,effort,fast:$('#fastMode')?.checked??false})
    savePreference(id,selected)
    if(changedModel){
      $('#modelPicker').open=false
      $('#modelSummary').focus()
    }
  }
}
for(const id of ids)readPreference(id)
window.addEventListener('storage',e=>{
  if(e.key===null||e.key===shortcutKey)readShortcut()
  if(e.key===null||e.key===catalogKey){catalog=readCatalog();drawPreference('agy')}
  for(const id of ids)if(e.key===null||e.key===prefKey(id))readPreference(id)
})
function connection(){
  panel('接入与使用说明','<div id="connection">'+ids.map(id=>'<p><b>员工'+seats[id]+' · '+names[id]+'</b>　'+(statuses[id]?.message||'正在检测')+'</p>').join('')+
   btn('refresh','重新检测','secondary')+'</div><h3>登录与员工设置</h3><p>沿用本机命令行的登录。若二号未接入，请右键托盘图标，点「指定二号命令行」选择本机 agy.exe，或安装 Antigravity CLI。源码启动可在程序目录运行 npm run login:gpt 或 npm run login:gemini。桌面版若登录过期，右键托盘图标，选择「登录一号 GPT」或「登录二号 Gemini」，完成后重新检测。点击左侧员工可分别设置思考强度，GPT 还可开启快速模式。设置自动保存，从该员工下一次发言开始生效。</p><h3>本场工作区</h3><p>新会议按日期、时间分别建文件夹，旧会议沿用原目录。点击「工作区」可打开本场文件夹，按日期查看记录、资料、两人的成果和定稿。</p><h3>引用发言</h3><p>选中讨论中的文字，点击「添加到对话」。可以添加多段引用，写好问题后再发送。点击已发送引用的来源可回看原文。</p><h3>创作模式</h3><p>普通聊天可保持创作模式关闭。需要做文件时开启，GPT 和 Gemini 可并行制作各自的草稿。作品默认只保存在本场独立工作区。需要参考源码时进入「高级设置」关联项目。本场设置重启后保留，关闭后再次开启默认独立创作。到「工作区」勾选成果，点击「设为定稿」。如要写回原项目，点击「应用到项目」，核对路径并确认。覆盖前会备份原件。点击「关闭」撤销本场授权。普通讨论、通话、自动讨论和独立评审不会自动获得写入权限。GitHub 推送需另行确认。Gemini 的终端命令若受限，会议室会保留可核验的文件。「本机已读回」只确认内容已保存，其他验证是否通过请看回复。</p>'+
   '<h3>怎么让两位直接讨论？</h3><p>在输入框上方设置「专家身份」，再选「自由讨论」或「辩论模式」。每轮两人依次各说一次。可以插话、暂停或提前结束，切换会议后需要手动继续。辩论最后由你记下定论。</p>'+
   '<p>想换个思路时，点某轮右上角的「分支」，把截至该轮的公开记录带到新会议。附件可选复制，两场后续讨论独立保存。</p>'+
   '<h3>怎么查找以前的讨论？</h3><p>点击左侧「全局搜索」或按 Ctrl + K，搜索当前浏览器中各场会议的标题、提问、公开回答、定论和附件名。左侧「星标收藏」汇集各场会议的重点。点标题左侧的列表图标查看本场大纲，点结果可回到原轮次。</p>'+
   '<h3>怎么发文件和图片？</h3><p>点输入框左下角的＋，或直接拖入、粘贴。支持 TXT、MD 和 CSV。DOCX、XLSX、PPTX 和文字版 PDF 需要按 README.md 配置可选 Python 依赖。每轮最多 4 份，每份最大 12 MB，正文合计 4.8 万字。点文档预览提取的文字，扫描件可改发截图。</p>'+
   '<p>每轮最多 6 张 PNG、JPEG 或 WebP，单张最大 8 MB。图片和文档合计最大 16 MB。发送时原件保存到共享目录，受邀者会收到本轮图片和提取的正文。补请另一位会重新附上，后续讨论只同步公开文字。请勿附上敏感内容。</p>'+
   '<h3>怎么使用语音？</h3><p>按住麦克风说话，松开转文字，也可点一下开始、再点一下结束。开头说「GPT」或「Gemini」并稍作停顿，确认点名和文字后再发送。点回答旁的「朗读」可单独听，顶部「语音」可试听、选语速、开启自动播报。录音和播报都在本机处理，不额外调用两位员工。按 Esc 取消听写或停止播报。</p>'+
   '<h3>怎么委派任务？</h3><p>点击顶部「委派任务」，填写目标并分别选择派工、执行、验收的思考强度。默认 Gemini 用中档派工、GPT 用极高档执行、Gemini 用高档全文精审。最多审核两轮，通过即结束。可互换角色或调整轮数。返工沿用执行档位，复审沿用验收档位。达到上限仍未通过时交给 小乐 裁决。</p>'+
   '<h3>怎样交给客户端继续执行？</h3><p>点击「执行交接单」，GPT 会根据会议资料、公开发言和定论整理一次。本机补入定论原文、定稿清单和关联路径，保存到本场工作区。点「复制给客户端」粘贴到客户端即可。再次生成保留旧版，删除会议不会删除已生成的文件。</p><h3>怎么请二号评审？</h3><p>先用「整理纪要」请 GPT 梳理公开讨论，再用「邀请二号评审」把选定的纪要和建议交给 Gemini 独立判断。点「交叉印证」，双方会收到同一份纪要和评审意见，各自回应分歧。每一步单独确认。</p>'+
   '<h3>怎么带入 Codex 客户端的聊天？</h3><p>输入「GPT，帮我总结客户端中，方案讨论的全部内容」，也可以把「方案讨论」换成「工作计划项目」。查找后核对标题和预计用量，确认才发给 GPT。下一轮就能请 Gemini 讨论摘要。</p>'+
   '<h3>同一场会议怎么续聊？</h3><p>GPT 和 Gemini 各自续聊。只问一位时，另一位等受邀时才补看新增的公开内容。未公开的回答不会用于后续讨论或纪要。点「本轮资料」可查看发送范围。</p>'+
   '<p>会话过长、切换工作区或部分设置、替换资料、原会话不可用时，会用公开记录衔接。较早的长记录在本机提取摘要，无需额外调用模型。新会议单独开始。</p>'+
   '<p>续聊时服务商仍可能计入历史上下文。完整会议保存在当前浏览器，公开记录自动存入本机。点顶部保存状态可查看路径。本机服务保存会话关联。命令行与服务商可能保留记录，请勿提供密钥或敏感资料。</p>')
  if(roomMode==='background')$('#actions').insertAdjacentHTML('afterbegin',btn('shutdown','关闭本机服务','link'))
}
function confirmShutdown(){
  panel('关闭乐游会议室服务？','<p>本机所有会议窗口都会断开连接。已保存的会议和员工设置会保留。下次开会请双击桌面上的「乐游会议室」。</p>','关闭服务',()=>{void stopService(false);return false})
}
function exitBlocker(){
  if(call.active||voice.listening)return '请先结束通话或语音输入。'
  if(controllers.size)return '还有发言或任务进行中，请等待完成或先停止。'
  if(uploading.size||decoding.size||pictureWrites.size)return '正在处理附件，请稍后再退出。'
  for(const m of histories.values()){
    if(m.program?.state==='running')return '请先暂停或结束自动讨论。'
    if(records.get(m)?.writing)return '正在保存会议记录，请稍后再退出。'
  }
}
let stopping=false
function confirmExit(){
  const reason=exitBlocker()
  if(reason)return panel('暂时无法退出','<p>'+reason+'</p>')
  panel('确定退出乐游会议室？','<p>退出会关闭当前窗口并停止本机服务，其他会议窗口也会断开。已保存的会议和设置会保留。</p>','确认退出',()=>{
    void stopService(true)
    return false
  })
  $('#actions [data-action=close]').focus()
}
async function stopService(closeWindow,acceptErrors=false){
  if(stopping)return
  const reason=exitBlocker()
  if(reason)return panel('暂时无法退出','<p>'+reason+'</p>')
  stopping=true
  document.body.inert=true
  try{
    // A read on the same store waits for queued draft and meeting writes to commit.
    if(db&&!saveError)await new Promise((resolve,reject)=>{
      const tx=db.transaction('meetings')
      tx.oncomplete=resolve
      tx.onabort=()=>reject(new Error('无法确认本机记录已保存，请稍后重试。'))
      tx.objectStore('meetings').count()
    })
    if(!acceptErrors&&(saveError||[...histories.values()].some(m=>records.get(m)?.errors.size))){
      const warning=saveError?'本机保存失败，部分修改可能丢失。建议先导出纪要。':'有会议未能存入本机。建议先点击「存档失败」重试。'
      return panel('有记录未保存','<p>'+warning+'</p>',closeWindow?'仍然退出':'仍然关闭',()=>{void stopService(closeWindow,true);return false})
    }
    const result=await api('/stop',{})
    if(!result.stopped)throw new Error('未确认本机服务已关闭，请重试。')
    if(closeWindow)window.close()
    // A regular browser tab with navigation history may refuse window.close().
    panel('服务已关闭','<p>可以点击右上角 × 关闭此窗口。下次开会请双击桌面上的「乐游会议室」。</p>')
  }catch(e){
    panel('未能关闭本机服务','<p>'+escape(e.message)+'</p>')
  }finally{
    document.body.inert=false
    stopping=false
  }
}
function showWorkspace(title,source){
  $('#inside').insertAdjacentHTML('afterbegin','<section class="workspace"><b>'+title+'</b><div><span>正在准备目录…</span><button class="link" disabled>'+icon('copy')+'复制路径</button></div></section>')
  const path=$('.workspace span'),button=$('.workspace button')
  source.then(({path:folder})=>{
    path.textContent=folder
    button.disabled=false
    button.onclick=async()=>{
      try{await navigator.clipboard.writeText(folder);button.textContent='已复制'}
      catch{button.textContent='请手动复制'}
    }
  }).catch(e=>{path.textContent=e.message})
}
function context(){
  panel('会议资料','<p>下次提问时一起发送给受邀成员。只添加你愿意分享的文字。</p><textarea id="notes" maxlength="'+maxContext+'" rows="11" placeholder="项目背景、已定事项、约束条件…"></textarea><div class="row"><label class="secondary">追加文本文件<input type="file" hidden accept=".txt,.md" id="import"></label><small id="count"></small></div>','保存资料',()=>{meeting.context=$('#notes').value.trim();save();render();void modeRequest(meeting,'notes',{text:meeting.context}).catch(e=>toast(e.message))})
  const created=Date.now()
  if(!histories.has(meeting.id))rememberView((onHome?'home:':'new:')+meeting.id)
  showWorkspace('本场共享工作区',api('/workspace',{created,space:workspaceRef(meeting,created)}))
  $('.workspace').insertAdjacentHTML('afterend','<small>GPT 和 Gemini 共用本场目录。请只放入可信且愿意共享的文件。</small>')
  const notes=$('#notes')
  notes.value=meeting.context
  const count=()=>$('#count').textContent=notes.value.length+' / '+maxContext
  notes.oninput=count;count()
  $('#import').onchange=async e=>{
    const file=e.target.files[0];e.target.value=''
    if(!file)return
    if(!/\.(md|txt)$/i.test(file.name)||file.size>200000) return toast('请选择 200 KB 以内的 Markdown 或 TXT 文件。')
    try{
      const joined=[notes.value,await file.text()].filter(Boolean).join('\n\n')
      if(joined.length>maxContext) return toast('资料超过 48000 字，请先精简。')
      notes.value=joined;count()
    }catch{toast('读取失败，可以粘贴文字。')}
  }
}
const dropChat=key=>api('/chat-drop',{key}).catch(()=>{})
async function chooseChats(question,mode,repeat){
  const current=meeting
  let key,closed=false,confirmed=false
  panel('查找 Codex 聊天','<p role="status">正在本机查找聊天标题…</p>')
  $('#actions button').textContent='取消'
  dialog.addEventListener('close',()=>{
    closed=true
    if(key&&!confirmed)void dropChat(key)
  },{once:true})
  const stale=()=>closed||!dialog.open||current!==meeting
  const fail=e=>{if(!stale())panel('未发给 GPT','<p>'+escape(e.message)+'</p>')}
  async function prepare(selected){
    panel('读取所选聊天','<p role="status">正在本机统计对话文字，尚未调用 GPT…</p>')
    $('#actions button').textContent='取消'
    const stats=await api('/chat-prepare',{key,ids:selected.map(t=>t.id)})
    if(stale())return void dropChat(key)
    const source={...stats,titles:selected.map(t=>(t.project?t.project+' · ':'')+t.title)}
    panel('请 GPT 总结聊天',chatStats(source)+
      '<p>只发送所选聊天中用户和 Codex 的文字，不含图片、附件正文、工具日志或内部推理。'+(source.steps>1?'长聊天会分段汇总，早期细节可能被精简。':'')+'</p>'+
      '<p>确认后会使用 GPT 额度。会议室只保存提问和公开摘要，Gemini 后续可看到摘要。请确认原文适合发送。</p>',
      '发给 GPT',()=>{
        if(stale()||busy(current)||(!repeat&&draft.value.trim()!==question))return false
        confirmed=true
        if(repeat){
          repeat.source=source
          void ask(current,repeat,'codex',null,key)
        }else discuss(null,{source,key})
      })
  }
  try{
    const match=await api('/chat-list',{question,mode})
    key=match.key
    if(stale())return void dropChat(key)
    const {items,kind,query}=match
    if(!items.length)throw new Error('在当前账号的未归档聊天中没有找到「'+query+'」。请核对聊天标题或项目文件夹名称，再试一次。')
    if(items.length===1&&kind==='chat'&&items[0].title.toLowerCase()===query.toLowerCase())return await prepare(items)
    panel('选择 Codex 聊天','<p>找到 '+items.length+' 条匹配的聊天。只读取勾选的内容。</p><div id="chatList" class="choiceList">'+
      items.map((t,i)=>'<label><input type="checkbox" value="'+i+'"><span><b>'+escape(t.title)+'</b><small>'+escape(t.project)+' · '+new Date(t.updated).toLocaleString('zh-CN',{hour12:false})+'</small></span></label>').join('')+
      '</div><p>下一步在本机统计字数，不消耗模型额度。</p>','查看范围',()=>{
        const selected=[...list.querySelectorAll('input:checked')].map(input=>items[input.value])
        if(selected.length)void prepare(selected).catch(fail)
        return false
      })
    const list=$('#chatList'),ok=$('#actions [data-action=ok]')
    ok.disabled=true
    list.onchange=()=>{ok.disabled=!list.querySelector('input:checked')}
  }catch(e){fail(e)}
}
function chatStats(source){
  return '<div id="chatStats"><b>'+source.titles.map(escape).join('<br>')+'</b><p>'+source.titles.length+' 条聊天 · '+source.count+' 轮文字 · 约 '+source.chars.toLocaleString()+' 字</p>'+
    '<strong>预计调用 GPT '+source.steps+' 次</strong></div>'
}
function taskDialog(){
  if(busy(meeting))return
  const settings={...taskDefaults}
  const requested={...settings.efforts}
  const stages=Object.keys(taskStages)
  const background=taskBackground(meeting)
  const check=(id,name,checked)=>'<label><input id="'+id+'" type="checkbox" '+(checked?'checked':'')+'>'+name+'</label>'
  const form='<div id="taskForm">'+
    '<div class="taskRoles"><div id="taskLead"></div><button id="taskSwap" type="button" aria-label="互换角色" title="互换角色">'+icon('swap')+'</button><div id="taskWorker"></div></div>'+
    '<label>任务目标 <small id="goalLimit" role="status"></small><textarea rows="3" id="taskGoal" maxlength="4000" placeholder="例如，规划两天一夜的短途旅行，列出行程和预算。"></textarea></label>'+
    '<label>验收标准 <small>选填，留空由负责人制定</small><textarea rows="2" id="taskCriteria" maxlength="1400" placeholder="例如，列出游客操作步骤、失败时的处理和验收指标。"></textarea></label>'+
    '<div class="taskEfforts" role="group" aria-label="思考强度"><div><b>思考强度</b><small id="taskEffortNote" role="status"></small></div>'+
    stages.map(stage=>'<label><span>'+taskStages[stage]+' <small></small></span><select data-effort-stage="'+stage+'"></select></label>').join('')+'</div>'+
    '<div class="taskDepth"><b>验收方式</b><div role="group" aria-label="验收方式">'+
    '<button type="button" data-depth="light"><b>轻量验收</b><small>核对结果和关键证据</small></button>'+
    '<button type="button" data-depth="full"><b>全文精审</b><small>逐项检查整份成果</small></button></div><small id="depthNote"></small></div>'+
    '<div class="taskLimit"><b>审核轮数</b><div role="group" aria-label="审核轮数">'+Array.from({length:maxAudits},(_,i)=>'<button type="button" data-audits="'+(i+1)+'" aria-pressed="'+(i+1===settings.max)+'">'+(i+1)+'</button>').join('')+'</div></div>'+
    '<div class="taskOptions">'+check('taskEarly','通过即结束',settings.early)+check('taskAuto','自动执行',settings.auto)+check('taskShow','展示协作过程',settings.show)+'</div>'+
    (background?'<div class="taskOptions">'+check('taskAttach','附本场公开讨论和会议资料（约 '+background.length.toLocaleString()+' 字）',false)+'</div>':'')+
    '<div class="taskCost"><strong id="taskCost" role="status"></strong><small>仅交付文字，不改动文件。通过后沿用执行稿，负责人只写验收意见。</small></div></div>'
  panel('委派任务',form,'开始委派',()=>{
    if(busy(meeting)||!goal.value.trim())return false
    const taskGoal=goal.value.trim()
    const efforts=Object.fromEntries(stages.map(stage=>[stage,levelInput(stage).value]))
    const r=newTask({...settings,efforts,goal:taskGoal,criteria:$('#taskCriteria').value,
      auto:$('#taskAuto').checked,early:$('#taskEarly').checked,show:$('#taskShow').checked,
      background:$('#taskAttach')?.checked?background:''})
    if(!meeting.rounds.length&&meeting.title==='新会议')meeting.title=taskGoal.replace(/\s+/g,' ').slice(0,32)
    if(taskGoal===draft.value.trim())meeting.draft=draft.value=''
    appendRound(r)
  })
  const goal=$('#taskGoal'),ok=$('#actions [data-action=ok]')
  const levelInput=stage=>$('#taskForm [data-effort-stage='+stage+']')
  function drawEfforts(){
    const gemini=modelInfo(preferences.agy.model)
    for(const stage of stages){
      const input=levelInput(stage),id=stageSeat(settings.lead,stage)
      const {levels}=id==='agy'?gemini:gpt
      const label=input.closest('label')
      label.dataset.seat=id
      label.querySelector('small').textContent=names[id]
      input.setAttribute('aria-label',taskStages[stage]+'思考强度 · '+names[id])
      input.replaceChildren(...(levels.length?levels:['default']).map(v=>new Option(stageLevelName(id,v),v)))
      input.value=supportedEffort(requested[stage],levels)
      input.disabled=!levels.length
    }
  }
  goal.value=draft.value.trim()
  function validateGoal(){
    $('#goalLimit').textContent=goal.value.trim().length>4000?'请精简至 4000 字以内，原草稿会保留。':''
    ok.disabled=!goal.value.trim()||goal.value.trim().length>4000||modelInfo(preferences.agy.model).unavailable
  }
  const role=(id,title)=>'<span class="face '+id+'">'+(id==='agy'?'02':'01')+'</span><span><small>'+title+'</small><b>'+names[id]+'</b></span>'
  function update(){
    const {lead,max}=settings,worker=workerFor(lead)
    const note=$('#taskEffortNote'),gemini=modelInfo(preferences.agy.model)
    note.classList.toggle('warning',gemini.unavailable)
    note.textContent=gemini.unavailable?'请先在左侧为 Gemini 选择可用模型':
      !gemini.levels.length?'Gemini 当前模型自动调节强度':
      stages.some(stage=>levelInput(stage).value!==requested[stage])?'已按模型可用档位调整，请核对':
      Object.values(requested).includes('ultra')?'Ultra 可能自动分派子任务，用量较高':'仅本次任务生效，返工沿用执行强度'
    $('#taskLead').innerHTML=role(lead,'负责人 · 派工与验收')
    $('#taskWorker').innerHTML=role(worker,'执行人 · 完成交付')
    for(const b of dialog.querySelectorAll('[data-audits]'))b.setAttribute('aria-pressed',String(+b.dataset.audits===max))
    for(const b of dialog.querySelectorAll('[data-depth]'))b.setAttribute('aria-pressed',String(b.dataset.depth===settings.depth))
    $('#depthNote').textContent=settings.depth==='light'?'短稿直接核对。超过 '+shortText.toLocaleString()+' 字只看要点和首、中、尾节选，可能漏掉细节。':
      '每轮通读完整成果，对照标准和所附资料检查数字、逻辑与遗漏，用量通常更高。'
    const range=$('#taskEarly').checked&&max>1
    $('#taskCost').textContent='预计 '+(range?'3～':'')+(1+max*2)+' 次　'+names[lead]+(range?' 最多 ':' ')+(max+1)+' 次 · '+names[worker]+(range?' 最多 ':' ')+max+' 次'
    ok.textContent=$('#taskAuto').checked?'开始委派':'仅先派工'
    validateGoal()
  }
  $('#taskSwap').onclick=()=>{settings.lead=workerFor(settings.lead);drawEfforts();update()}
  for(const b of dialog.querySelectorAll('[data-audits]'))b.onclick=()=>{settings.max=Number(b.dataset.audits);update()}
  for(const b of dialog.querySelectorAll('[data-depth]'))b.onclick=()=>{settings.depth=b.dataset.depth;update()}
  $('#taskForm').onchange=e=>{
    const stage=e.target.dataset.effortStage
    if(stage)requested[stage]=e.target.value
    update()
  }
  goal.oninput=validateGoal
  drawEfforts()
  update()
  goal.focus()
}

function editTaskNotes(r){
  const t=r?.task
  if(!t||t.outcome||busy(meeting))return
  panel('补充任务要求','<p>从下一个步骤起生效，已完成的步骤不会重跑。原目标和验收标准保留。</p><textarea id="taskNotes" rows="5" maxlength="2000" placeholder="例如，控制首批成本，先做小范围测试。"></textarea>','保存要求',()=>{
    t.notes=$('#taskNotes').value.trim()
    save();render()
  })
  $('#taskNotes').value=t.notes
}

function taskHTML(r){
  const t=r.task,a=r.answers[t.lead],step=nextStep(t),working=a.state==='working',pending=busy(meeting)
  const stepTitle=s=>{
    const level=stageEffort(t,s.stage)
    return names[s.id]+' · '+(s.cycle?'第 '+s.cycle+' 轮':'')+stepLabels[s.stage]+(level?' · '+stageLevelName(s.id,level):'')
  }
  const done=published(r,t.lead),counter=t.steps.filter(s=>s.stage==='audit').length
  const status=done?(t.outcome==='passed'?'已通过':'待 小乐 裁决'):working?'执行中':a.error?'已暂停':'等待确认'
  const steps=t.steps.map(s=>'<details><summary><span class="taskDot '+s.id+'"></span>'+stepTitle(s)+
    (s.stage==='audit'?(s.pass?' · 通过':' · 需修改'):'')+
    (s.inputChars?'<small>发送 '+s.inputChars.toLocaleString()+' 字 · 回复 '+s.outputChars.toLocaleString()+' 字</small>':'')+
    '</summary><div>'+prose(s.text)+(s.evidence?'<br><br><b>验收要点</b><br>'+prose(s.evidence):'')+'</div></details>').join('')
  const trace=steps+(t.unparsed?'<details><summary>未能识别的审核原答</summary><div>'+prose(t.unparsed)+'</div></details>':'')
  const actions=working?btn('stop','暂停','small',t.lead):done?btn('read',icon('volume')+'朗读','link',t.lead)+btn('copy',icon('copy')+'复制成果','link',t.lead):
    pending?'':btn('noteTask','补充要求','small')+btn('continueTask',a.error?'继续任务':'执行下一步','primary')
  return '<div class="question">'+escape(t.goal)+'</div><section class="taskCard"><div class="taskTop">'+icon('delegate')+
    '<b>'+names[t.lead]+' 负责</b><span>→</span><b>'+names[workerFor(t.lead)]+' 执行</b><strong class="'+(t.outcome||a.state)+'">'+status+'</strong></div>'+
    '<div class="taskBody">'+(t.criteria?'<div class="taskText"><b>验收标准</b>　'+escape(t.criteria)+'</div>':'')+
    (t.notes?'<div class="taskText"><b>追加要求</b>　'+escape(t.notes)+'</div>':'')+
    (trace?'<details class="taskLog" '+(t.show&&!done?'open':'')+'><summary>协作过程 · '+t.steps.length+' 步</summary>'+trace+
       '<small>仅统计完成步骤的文字，含任务指令。字数不代表实际额度。</small></details>':'')+
    (done?'<div class="taskResult answer">'+prose(a.text)+'</div>':'')+
    (a.error?'<p role="alert">'+escape(a.error)+'</p>':'')+
    '<div class="taskControls"><div aria-live="polite">'+(step?'<b>'+(working?'正在进行　':'下一步　')+stepTitle(step)+'</b>':'')+
    '<small>'+depthNames[t.depth]+' · 已审核 '+counter+' / '+t.max+' 轮'+(working?' · 暂停后可补充要求':'')+'</small></div>'+actions+'</div></div></section>'+
    '<div class="roundActions">'+btn('brief','任务资料','link')+usageLink(r,null,icon)+(done?btn('decision',r.decision?'修改定论':'记下定论','link'):'')+'</div>'+
    (r.decision?'<div class="decision"><b>主持人定论</b>'+escape(r.decision)+'</div>':'')+'</article>'
}

async function runTask(m,r){
  const t=r.task,a=r.answers[t.lead]
  if(busy(m)||!nextStep(t)||t.outcome)return
  const ctrl=new AbortController()
  controllers.set(a,ctrl)
  const persist=()=>{save(m,(published(r,t.lead)||r.usage?.length)&&r);if(m===meeting)render();else history()}
  if(m===meeting)voice.warm(t.lead)
  a.state='working'
  delete a.error
  persist()
  try{
    while(nextStep(t)){
      const packet=stepPacket(t),settings=taskSeatSettings(t,packet.stage,preferences)
      if(!settings)throw new Error('当前模型不支持此步骤的思考强度，请检查员工设置。')
      if(packet.id==='agy'){
        const entry=modelInfo(settings.model)
        if(entry.unavailable||(settings.effort!=='default'&&!entry.levels.includes(settings.effort)))
          throw new Error('请在左侧为 Gemini 选择支持当前档位的模型，再继续任务。')
      }
      const {answer}=await meteredApi(m,r,'/delegate',{...packet,settings},ctrl.signal)
      if(ctrl.signal.aborted)throw new Error('已暂停。')
      acceptStep(r,answer)
      t.steps.at(-1).inputChars=taskPrompt(packet).length
      t.steps.at(-1).outputChars=answer.length
      if(t.outcome)break
      if(!t.auto){a.state='paused';break}
      persist()
    }
  }catch(e){
    a.state='paused'
    a.error=ctrl.signal.aborted?'已暂停。继续时只重做未完成的步骤，已发出的请求可能消耗额度。':e.message
  }finally{controllers.delete(a);persist();announce(m,r,t.lead)}
}

function renderWorkflow(){
  const bar=$('#workflow'),rounds=meeting.rounds
  bar.hidden=!rounds.length
  if(bar.hidden)return
  const {notes,reviews}=flowChoices(rounds),pending=busy(meeting)
  const ready=rounds.some(r=>r.decision||ids.some(id=>published(r,id)))
  const latest=rounds.at(-1)
  const next=latest.flow?.kind==='compare'&&ids.every(id=>published(latest,id))?'done':
    !notes.length||rounds.slice(notes[0]).some(r=>!r.flow||r.flow.kind==='task')?'organize':
    reviews.length&&rounds[reviews[0]-1].flow.from===notes[0]?'compare':'assess'
  const states={
    handoff:[supportsWork&&rounds.some(r=>r.decision||r.flow?.kind!=='handoff'&&ids.some(id=>published(r,id))),'一键生成《执行交接单》 · 调用 GPT 一次，保存至本场工作区',supportsWork?'请先公开回答或记下定论':'请从托盘大退后重新打开会议室'],
    organize:[ready,'请 GPT 整理本场公开讨论','请先公开回答或记下定论'],
    assess:[notes.length,'挑选一份纪要，请 Gemini 独立评审','请先整理纪要'],
    compare:[reviews.length,'双方分别核对纪要和评审意见','请先邀请二号评审']
  }
  for(const button of bar.querySelectorAll('button')){
    const key=button.dataset.action,[enabled,hint,reason]=states[key]
    button.disabled=pending||!enabled
    button.title=pending?'请等待本轮完成':enabled?hint:reason
    button.classList.toggle('suggested',!button.disabled&&key===next)
  }
  $('#flowHint').textContent=pending?'等待本轮完成':!ready?'请先公开发言':
    next==='done'?(latest.decision?'已记下定论':'已完成交叉印证，可记下定论'):
    next==='organize'?(notes.length?'有新讨论，可更新纪要':'先由 GPT 梳理公开讨论'):
    next==='assess'?'第 '+notes[0]+' 轮纪要已就绪':'第 '+reviews[0]+' 轮评审已就绪'
  $('#flowHint').title=$('#flowHint').textContent
}

function startHandoff(){
  if(!supportsWork)return toast('请从托盘大退后重新打开会议室。')
  if(busy(meeting)||call.active)return toast('请等本轮结束后生成。')
  try{startFlow(handoffRound(meeting))}catch(e){toast(e.message)}
}
function handoffSource(m,r){
  const through=m.rounds.indexOf(r)
  if(through<1)throw Error('缺少可交接的公开记录。')
  const decisions=[],days=new Map()
  for(const [i,row] of m.rounds.slice(0,through).entries()){
    if(row.decision?.trim())decisions.push({n:i+1,text:row.decision})
    if(row.inherited||row.created>r.created)continue
    const day=new Date(row.created).toDateString()
    if(!days.has(day))days.set(day,{created:row.created,space:row.space})
  }
  return {created:r.created,space:r.space,title:m.title,through,decisions,days:[...days.values()]}
}
async function handoffBrief(m,r){
  const {names}=await modeRequest(m,'handoffInfo',handoffSource(m,r))
  // Keep local paths and unmentioned filenames out of the model input.
  const known=names.filter(name=>r.brief.includes(name)).slice(0,40)
  const prefix='【本机核对】本场最终定稿目录内有 '+names.length+' 个文件。'+(known.length?'已定稿且在讨论中提到的文件名为 '+JSON.stringify(known)+'。':'')+'定稿内容未经本次核验，文件清单将另附。\n\n'
  return prefix.length+r.brief.length<=limit?prefix+r.brief:'已核对定稿文件数 '+names.length+'，详见另附清单。\n'+r.brief
}
async function storeHandoff(m,r){
  if(!published(r,'codex'))throw Error('请先完成交接整理。')
  const file=await modeRequest(m,'handoff',{...handoffSource(m,r),
    report:r.answers.codex.text,omitted:!!r.omitted})
  r.handoffPath=file.path
  if(m===meeting)toast('《执行交接单》已保存，可复制给客户端。')
}
function handoffMessage(path){
  return '请先读取这份《执行交接单》并核对定稿，按已确认的范围继续执行。遇到版本不明或需要额外授权的操作，请先向我确认。\n'+path
}
function organizeDialog(){
  if(busy(meeting))return
  let r
  try{r=minutesRound(meeting)}catch(e){toast(e.message);return}
  const visible=r.frame.rows.length
  panel('整理纪要','<p>请 GPT 根据本场 '+visible+' 轮公开讨论、主持人定论和会议资料，整理目标、事实、分歧与待办，单列建议和依据。</p>'+
    (r.omitted?'<p class="notice">会议较长，重新同步时较早 '+r.omitted+' 轮将使用节选。</p>':'')+
    '<p>只调用 GPT 一次。草稿和未公开的发言不参与整理，原记录会保留。</p>',
    '请 GPT 整理',()=>startFlow(r))
}

function reviewDialog(compare){
  if(busy(meeting))return
  const {notes,reviews}=flowChoices(meeting.rounds)
  const choices=compare?reviews:notes
  if(!choices.length)return toast(compare?'请先完成二号评审。':'请先整理纪要。')
  const round=n=>meeting.rounds[n-1]
  const options=choices.map(n=>{
    const when=new Date(round(n).created).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})
    const label=compare?'第 '+round(n).flow.from+' 轮纪要 + 第 '+n+' 轮评审':'第 '+n+' 轮纪要'
    return '<option value="'+n+'">'+label+'　'+when+'</option>'
  }).join('')
  const info=compare?'GPT 和 Gemini 会各自收到完整纪要和评审意见，分别核对分歧、证据和验证办法。':
    'Gemini 将单独开新对话，收到完整纪要和 GPT 建议。不会附上其他轮次、会议资料或工作区文件。'
  panel(compare?'交叉印证':'邀请二号评审','<div id="reviewForm"><p>'+info+'</p>'+
    '<select aria-label="选择评审材料" id="reviewSource">'+options+'</select>'+
    '<small id="reviewAge"></small>'+
    (compare?'':'<p class="assessmentRule">'+escape(assessmentRule)+'</p>')+
    '<label>希望重点讨论什么？<textarea id="focusTopic" maxlength="1200" rows="2" placeholder="可选，例如首期方案最值得验证的假设"></textarea></label>'+
    '<details><summary>'+(compare?'预览双方共用的材料':'预览发给 Gemini 的内容')+' <small id="reviewSize"></small></summary><textarea aria-label="发送内容" id="reviewPreview" rows="8" readonly></textarea></details>'+
    '<small>'+(compare?'双方各调用一次，独立回答后公开。':'只调用 Gemini 一次，评审意见会在本场公开。')+'</small></div>',
    compare?'请双方核对':'请 Gemini 评审',()=>startFlow(build()))
  const select=$('#reviewSource'),focus=$('#focusTopic')
  function build(){
    const from=Number(select.value)
    return compare?comparisonRound(meeting,from,focus.value):assessmentRound(meeting,from,focus.value)
  }
  function preview(){
    const r=build(),n=compare?round(r.flow.from).flow.from:r.flow.from
    $('#reviewAge').textContent=meeting.rounds.slice(n).some(a=>!a.flow||a.flow.kind==='task')?
      '这版纪要之后还有新讨论。如需纳入，请先重新整理。':''
    const text=compare?r.brief:independentPrompt('agy','assess',r.brief)
    $('#reviewPreview').value=text
    $('#reviewSize').textContent='共 '+text.length.toLocaleString()+' 字'
  }
  select.onchange=preview
  focus.oninput=preview
  preview()
}
function startFlow(r){
  if(busy(meeting))return false
  r.created=Date.now()
  appendRound(r)
}

async function ask(m,r,id,workspace,chatKey,textOnly=false,phone=null,restarting=false){
  const a=r.answers[id]
  if(r.project&&(!projectRuns.has(r)||r.mode!=='both'&&id!==r.mode))return
  if(r.flow&&r.mode!=='both'&&id!==r.mode)return
  const queued=a.state==='queued'
  if(!queued&&!['error','away','ready'].includes(a.state))return
  if(!queued&&occupied(m,id))return toast(names[id]+' 正在处理其他任务，请等完成后再补请。')
  // Capture the prefix at dispatch so later submissions cannot invalidate an
  // in-flight seat's cursor. A historical retry still uses an independent turn.
  const concurrent=ordinary(r)&&(queued||r===m.rounds.at(-1))&&!phone
  const prefix=concurrent?m.rounds.slice(0,m.rounds.indexOf(r)):null
  const frame=r.frame
  delete a.queueRank
  if(m===meeting&&a.visible)voice.warm(id)
  const settings=preferences[id]
  const ctrl=new AbortController()
  const cancel=()=>ctrl.abort()
  phone?.signal.addEventListener('abort',cancel,{once:true})
  controllers.set(a,ctrl)
  if(r.project)startedWork.set(a,Date.now())
  a.state='working';delete a.error;delete a.toolBlocked
  save(m);if(m===meeting)render()
  try{
    const folder=await (workspace||api('/workspace',{created:r.created,space:r.space}))
    r.workspace=folder.path
    if(ctrl.signal.aborted)throw new Error('已停止。')
    if(!supportsSettings||!supportsModels)throw new Error('请先重启乐游会议室并刷新页面，再使用员工设置。')
    if(id==='agy'){
      const entry=modelInfo(settings.model)
      if(entry.unavailable||(settings.effort!=='default'&&!entry.levels.includes(settings.effort)))throw new Error('请点击 Gemini 重新选择可用的模型和思考强度。')
    }
    if(statuses[id]?.installed===false||statuses[id]?.signed===false){
      await checkStatus()
      if(ctrl.signal.aborted)throw new Error('已停止。')
      if(!statuses[id].installed||statuses[id].signed===false)throw new Error('请先接入并登录 '+names[id]+'，或使用手动传话。')
    }
    if(r.project){
      const project=projectRuns.get(r)
      if(!project||project!==workInfo(m)?.grant)throw Error('创作授权已变更，请重新发送任务。')
      const brief=queued||r.seatQuestions?makeRound({rounds:queued?m.rounds.slice():m.rounds.slice(0,m.rounds.indexOf(r)),context:frame?.context||''},taskText(r,id),id,null,queued?{n:m.rounds.indexOf(r)+1,id}:null).brief:r.brief
      const result=await meteredApi(m,r,'/speak',{id,project,meetingId:m.id,brief,settings,review:false,created:r.created,space:r.space,
        ...(r.images?.length?{images:r.images,imageMeeting:m.id}:{}),
        ...(r.documents?.length?{documents:r.documents,documentMeeting:m.id}:{})},ctrl.signal)
      if(result.publish)publishPlans.set(a,result.publish)
      if(result.artifacts){
        works.set(a,result.artifacts)
        await renderPngs(m,r,id,result.artifacts)
      }
      recordTurn(m,r,id,{kind:result.partial?'部分完成':'创作模式'},result)
      return
    }
    if(r.source){
      if(!chatKey||id!=='codex')throw new Error('请重新选择要总结的聊天。')
      for(let index=0;index<r.source.steps;index++){
        a.step=index+1
        if(m===meeting)render()
        const result=await meteredApi(m,r,'/chat-step',{id,key:chatKey,index,created:r.created,space:r.space,settings},ctrl.signal)
        if(result.more&&result.meter)save(m,r)
        if(result.answer){
          recordTurn(m,r,id,{kind:'聊天总结'},result)
          return
        }
      }
      throw new Error('总结未完成，请重新选择聊天。')
    }
    if(r.flow&&r.flow.kind!=='minutes'){
      const brief=r.flow.kind==='handoff'?await handoffBrief(m,r):r.brief
      const result=await meteredApi(m,r,'/evaluate',{id,kind:r.flow.kind,brief,settings},ctrl.signal)
      recordTurn(m,r,id,{kind:flowName(r.flow)},result)
      if(r.flow.kind==='handoff'){
        try{await storeHandoff(m,r)}
        catch(e){if(m===meeting)toast('交接正文已保留，文件保存失败。'+e.message)}
      }
      return
    }
    // A waiting seat receives earlier public replies available when it actually
    // starts, never the other seat's response from its own round or future tasks.
    let turn=r,session=m
    if(concurrent){
      const queueHistory=queued?m.rounds.slice():undefined
      const fresh=queued||r.seatQuestions?makeRound({rounds:queueHistory??prefix,context:frame?.context||''},
        taskText(r,id),id,null,queued?{n:prefix.length+1,id}:null):null
      turn={...r,frame:fresh?.frame??frame,brief:fresh?.brief??r.brief,omitted:fresh?.omitted??r.omitted}
      session={id:m.id,rounds:[...prefix,turn],links:m.links??={},queueHistory}
    }else if(r.seatQuestions){
      turn={...r,brief:makeRound({rounds:m.rounds.slice(0,m.rounds.indexOf(r)),context:frame?.context||''},taskText(r,id),id).brief}
    }
    const buildPacket=reset=>speakerPacket(turn,id,continuity?packetFor(session,turn,id,reset):{brief:turn.brief},r.exchange?m.program?.notes:'')
    let packet=buildPacket(false)
    const send=()=>meteredApi(m,r,'/speak',{id,brief:packet.brief,meetingId:packet.meetingId,ticket:packet.ticket,
      ...(r.creation?{creation:true,owner:m.id}:{}),
      ...(phone?{call:true}:{}),
      ...(r.exchange?{exchange:true}:{}),
      ...(id==='agy'?{supplement:r.mode==='codex',textOnly}:{}),
      ...(r.images?.length?{images:r.images,imageMeeting:m.id}:{}),
      ...(r.documents?.length?{documents:r.documents,documentMeeting:m.id}:{}),
      organize:r.flow?.kind==='minutes',review:!!r.reviewId,settings,created:r.created,space:r.space},ctrl.signal)
    let result
    // The browser aborts immediately, but the server may still be closing the
    // old CLI. Retry only a preflight conflict that never reached the provider.
    for(let attempt=0;;attempt++){
      if(ctrl.signal.aborted)throw new Error('已停止。')
      try{result=await send();break}
      catch(e){
        if(!(restarting||queued)||e.status!==409||!e.message.startsWith('该席位正在另一轮发言')||attempt>=20)throw e
        await new Promise(resolve=>setTimeout(resolve,Math.min(500,100*(attempt+1))))
      }
    }
    if(ctrl.signal.aborted)throw new Error('已停止。')
    if(result.reset&&packet.ticket){
      // The local server rejected the ticket without starting a CLI request.
      packet=buildPacket(true)
      result=await send()
    }
    if(ctrl.signal.aborted)throw new Error('已停止。')
    if(result.artifacts){
      works.set(a,result.artifacts)
      await renderPngs(m,r,id,result.artifacts)
      if(ctrl.signal.aborted)throw new Error('已停止。')
    }
    if((queued||r.seatQuestions)&&packet.brief!==r.brief)packet.custom=true
    recordTurn(session,turn,id,packet,result)
    delete a.previous
  }catch(e){
    if(chatKey)void dropChat(chatKey)
    a.state='error';a.error=ctrl.signal.aborted?'已停止。':e.message
    if(!ctrl.signal.aborted&&e.code==='TOOL_BLOCKED')a.toolBlocked=true
  }
  finally{
    phone?.signal.removeEventListener('abort',cancel)
    controllers.delete(a)
    if(r.answers[id]!==a){save(m,r);return}
    if(r!==m.rounds.at(-1)&&!ids.some(key=>r.answers[key].state==='queued'))delete r.frame
    save(m,(published(r,id)||r.usage?.length)&&r)
    advanceSeat(m,id)
    if(m===meeting)render();else history()
    if(phone){
      if(!phone.signal.aborted&&m===meeting)await phone.reply(id,published(r,id)?a.text:null)
    }else announce(m,r,id)
  }
}
// Keep drafts in IndexedDB. Only an explicit send writes the original files to
// the meeting folder. Round history holds keys, never image bytes or paths.
const uploading=new Set(),decoding=new Set()
const composer=$('.composer'),picker=$('#imagePicker')
let previews=new Map()
function releasePictures(){
  for(const promise of previews.values())promise.then(url=>URL.revokeObjectURL(url),()=>{})
  previews=new Map()
}
function pictureUrl(key,r){
  if(!previews.has(key)){
    const cache=previews
    const fetchUrl=async()=>{
      if(!r)return URL.createObjectURL(key)
      const response=await fetch('/picture',{method:'POST',headers:{'x-leyou-meeting':token,'Content-Type':'application/json'},
        body:JSON.stringify({meetingId:meeting.id,space:r.space,created:r.created,key})})
      if(!response.ok)throw new Error('图片无法读取，请检查本机原图。')
      return URL.createObjectURL(await response.blob())
    }
    cache.set(key,fetchUrl().catch(e=>{cache.delete(key);throw e}))
  }
  return previews.get(key)
}
function workRef(m,r,id){return {meetingId:m.id,space:r.space,created:r.created,id}}
async function findWorks(m){
  const days=new Map()
  for(const r of m.rounds){
    if(r.inherited||(!r.creation&&!ids.some(id=>published(r,id))))continue
    const day=new Date(r.created).toDateString()
    if(!days.has(day))days.set(day,new Map())
    days.get(day).set(r.created,r)
  }
  for(const rows of days.values()){
    if(m!==meeting)break
    const first=rows.values().next().value
    try{
      const list=await api('/creation',{...workRef(m,first,'codex'),rounds:[...rows.keys()]})
      for(const item of list){
        const a=rows.get(item.created)?.answers[item.id]
        if(a&&['done','unrecorded','error'].includes(a.state)&&item.files.length)works.set(a,item)
      }
      if(list.length&&meeting===m)render()
    }catch{if(meeting===m&&first.creation)toast('未能读取创作成果，请检查本场目录。')}
  }
}
async function workBlob(m,r,id,name){
  const res=await fetch('/creation',{method:'POST',headers:{'x-leyou-meeting':token,'Content-Type':'application/json'},
    body:JSON.stringify({...workRef(m,r,id),name})})
  if(!res.ok)throw new Error('无法读取作品，请检查本场成果目录。')
  return res.blob()
}
async function renderPngs(m,r,id,result){
  for(const name of result.files.filter(f=>f.endsWith('.svg'))){
    let url
    try{
      const img=new Image()
      url=URL.createObjectURL(await workBlob(m,r,id,name))
      img.src=url;await img.decode()
      const canvas=document.createElement('canvas')
      const scale=Math.min(1,4096/Math.max(img.naturalWidth,img.naturalHeight))
      canvas.width=Math.round(img.naturalWidth*scale);canvas.height=Math.round(img.naturalHeight*scale)
      if(!canvas.width||!canvas.height)throw new Error('图片尺寸无效。')
      canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height)
      const png=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
      if(!png||png.size>8388608)throw new Error('PNG 文件过大。')
      const saved=await api('/creation',{...workRef(m,r,id),name,png:await encodedPicture(png)})
      result.files.push(saved.name)
    }catch{result.warning='部分 PNG 未能生成，已保留 SVG 源文件。'}
    finally{if(url)URL.revokeObjectURL(url)}
  }
}
function workHTML(a,id){
  const out=works.get(a)
  if(!out)return ''
  const files=out.files.filter(f=>!f.endsWith('.png')||!out.files.includes(f.slice(0,-4)+'.svg'))
  return '<div class="works"><div><b>创作成果 · '+files.length+'</b><button class="link" data-action="applyWorks" data-seat="'+id+'">挑选定稿</button><button class="link" data-action="copyWorks" data-seat="'+id+'" title="'+escape(out.dir)+'">'+icon('copy')+'复制目录</button></div>'+
    '<section>'+files.map(f=>'<button data-seat="'+id+'" data-work="'+escape(f)+'" title="'+escape(f)+'">'+
      (/\.(svg|png)$/.test(f)?'<img alt="作品预览">':icon('file'))+'<span>'+escape(f)+'</span></button>').join('')+
    '</section>'+(out.warning?'<small>'+escape(out.warning)+'</small>':'')+'</div>'
}
async function workURL(m,r,id,name){
  const key=[m.id,r.created,id,name].join('/')
  if(!previews.has(key)){
    const cache=previews
    cache.set(key,workBlob(m,r,id,name).then(blob=>URL.createObjectURL(blob)).catch(e=>{cache.delete(key);throw e}))
  }
  return previews.get(key)
}
async function showWork(m,r,id,name){
  const out=works.get(r.answers[id])
  if(!out?.files.includes(name))return
  const image=/\.(png|svg)$/.test(name)
  panel(escape(name),(image?'<div class="pictureView"><img alt="作品预览"></div>':'<pre class="filePreview"></pre>')+'<div class="workDownloads"></div>')
  const links=$('.workDownloads')
  try{
    const url=await workURL(m,r,id,name)
    if(!links.isConnected)return
    if(image)$('#inside img').src=url
    else $('.filePreview').textContent=await (await workBlob(m,r,id,name)).text()
    const formats=[name],png=name.slice(0,-4)+'.png'
    if(name.endsWith('.svg')&&out.files.includes(png))formats.push(png)
    for(const file of formats){
      const link=document.createElement('a')
      link.href=await workURL(m,r,id,file);link.download=file
      link.textContent='下载 '+file.split('.').pop().toUpperCase()
      links.append(link)
    }
  }catch(e){links.textContent=e.message}
}
function pictureStrip(files,draftMode=false){
  return files.map((file,i)=>{
    const name=draftMode?file.name:'图片 '+(i+1)
    return '<div class="thumb"><button type="button" data-view-pic="'+i+'" aria-label="查看图片 '+(i+1)+'" title="'+escape(name)+'">'+
      '<img alt="图片 '+(i+1)+'"></button>'+(draftMode?'<button class="removePic" type="button" data-remove-pic="'+i+'" aria-label="移除图片 '+(i+1)+'">'+icon('x')+'</button>':'')+'</div>'
  }).join('')
}
async function thumbImage(img){
  const button=img.closest('[data-view-pic]'),row=img.closest('article')
  const r=row&&meeting.rounds.find(r=>r.id===row.dataset.round)
  const key=(r?r.images:meeting.draftImages)?.[button.dataset.viewPic]
  if(!key)return
  try{
    const url=await pictureUrl(key,r)
    if(img.isConnected)img.src=url
  }catch{
    img.alt='缺图'
    button.title='图片无法读取，请检查本机原图。'
  }
}
const visiblePictures=new IntersectionObserver(entries=>{
  for(const entry of entries)if(entry.isIntersecting&&entry.target.isConnected){
    visiblePictures.unobserve(entry.target)
    void thumbImage(entry.target)
  }
},{rootMargin:'240px'})
function drawPictures(){
  for(const img of $('#rounds').querySelectorAll('[data-work] img')){
    const {seat,work}=img.closest('button').dataset
    const r=meeting.rounds.find(x=>x.id===img.closest('article').dataset.round)
    void workURL(meeting,r,seat,work).then(url=>{if(img.isConnected)img.src=url},()=>{img.alt='无法读取'})
  }
  const files=meeting.draftImages||[],docs=meeting.draftDocs||[],tray=$('#draftImages')
  tray.hidden=!files.length&&!docs.length
  tray.innerHTML=pictureStrip(files,true)+docStrip(docs,true)
  for(const img of tray.querySelectorAll('img'))void thumbImage(img)
  visiblePictures.disconnect()
  for(const img of $('#rounds').querySelectorAll('.thumb img'))visiblePictures.observe(img)
}
function viewPicture(index,r){
  const files=r?r.images:meeting.draftImages
  if(!files?.[index])return
  panel('查看图片','<div class="pictureView"><img alt="预览原图"></div>')
  const img=$('.pictureView img')
  const show=async i=>{
    index=(i+files.length)%files.length
    $('#dialog-title').textContent='图片 '+(index+1)+' / '+files.length
    img.removeAttribute('src')
    img.alt='正在读取图片…'
    const key=files[index]
    try{
      const src=await pictureUrl(key,r)
      if(key===files[index])img.src=src
    }catch{if(key===files[index])img.alt='图片无法读取，请检查本机原图。'}
  }
  if(files.length>1){
    $('#actions').insertAdjacentHTML('afterbegin','<button class="secondary" id="prevImage">上一张</button><button class="secondary" id="nextImage">下一张</button>')
    $('#prevImage').onclick=()=>show(index-1)
    $('#nextImage').onclick=()=>show(index+1)
  }
  void show(index)
}
function docStrip(docs,draftMode=false){
  return docs.map((doc,i)=>'<div class="docChip"><button data-view-doc="'+i+'" title="'+escape(doc.name)+' · 点击查看提取的文字">'+
    '<span class="docType">'+escape(docExtension(doc.name).toUpperCase())+'</span><span><b>'+escape(doc.name)+'</b><small>'+
    (draftMode?doc.text.length.toLocaleString()+' 字 · 预览正文':'查看正文和原件')+'</small></span></button>'+
    (draftMode?'<button data-remove-doc="'+i+'" aria-label="移除文档 '+(i+1)+'">'+icon('x')+'</button>':'')+'</div>').join('')
}
function documentRequest(m,r,docs){
  return {meetingId:m.id,created:r.created,space:r.space,documents:docs}
}
async function viewDoc(index,r){
  const m=meeting,doc=(r?r.documents:m.draftDocs)?.[index]
  if(!doc)return
  panel(doc.name,'<div id="docPreview"><small role="status">正在本机读取…</small><textarea readonly rows="13" aria-label="提取的正文"></textarea>'+
    '<p>本轮只发送提取的文字。文档内的插图、批注和排版可能未包含。表格使用可见单元格的存储值。</p></div>')
  const area=$('#docPreview textarea'),status=$('#docPreview small')
  if(r){
    const download=document.createElement('button')
    download.className='secondary'
    download.textContent='下载原件'
    $('#actions').prepend(download)
    download.onclick=async()=>{
      download.disabled=true
      try{
        const response=await fetch('/document',{method:'POST',headers:{'x-leyou-meeting':token,'Content-Type':'application/json'},
          body:JSON.stringify({...documentRequest(m,r,[doc]),original:true})})
        if(!response.ok)throw new Error((await response.json()).error)
        const a=document.createElement('a')
        a.href=URL.createObjectURL(await response.blob());a.download=doc.name
        a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)
      }catch(e){status.textContent=e.message}
      finally{download.disabled=false}
    }
  }
  try{
    const result=r?(await api('/document',documentRequest(m,r,[doc]))).documents[0]:doc
    area.value=result.text
    status.textContent=docExtension(doc.name).toUpperCase()+' · '+result.text.length.toLocaleString()+' 字'
  }catch(e){status.textContent=e.message;area.hidden=true}
}
function removeDoc(index){
  if(uploading.has(meeting)||decoding.has(meeting))return
  meeting.draftDocs.splice(index,1)
  save(meeting,false,true);drawPictures();updateComposer();draft.focus()
}
function removePicture(index){
  if(uploading.has(meeting)||decoding.has(meeting))return
  const [file]=meeting.draftImages.splice(index,1)
  previews.get(file)?.then(url=>URL.revokeObjectURL(url))
  previews.delete(file)
  save(meeting,false,true);drawPictures();updateComposer();draft.focus()
}
async function encodeDocs(files){
  return Promise.all(files.map(async file=>({name:file.name,data:await encodedPicture(file)})))
}
async function attachFiles(incoming){
  if(meeting?.program)return toast('请先结束自动讨论，再添加附件。')
  if(call.active)return toast('挂断后可继续添加附件。')
  const m=meeting
  if(!m||!incoming.length||uploading.has(m))return
  if(decoding.has(m))return toast('正在读取附件，请稍后添加。')
  const files=m.draftImages||[],docs=m.draftDocs||[]
  const pictures=incoming.filter(f=>!docExtension(f.name)),documents=incoming.filter(f=>docExtension(f.name))
  if(files.length+pictures.length>maxImages)return toast('每轮最多添加 '+maxImages+' 张图片。')
  if(docs.length+documents.length>maxDocuments)return toast('每轮最多添加 4 份文档。')
  if(pictures.some(f=>!['image/png','image/jpeg','image/webp'].includes(f.type)))return toast('支持 DOCX、PDF、XLSX、PPTX、TXT、MD、CSV 和 PNG、JPEG、WebP 图片。')
  if(pictures.some(f=>!f.size||f.size>maxImageBytes))return toast('请选择非空图片，单张最大 8 MB。')
  if(documents.some(f=>!f.size||f.size>maxDocBytes))return toast('请选择非空文档，单份最大 12 MB。')
  if([...files,...docs.map(d=>d.file),...incoming].reduce((sum,f)=>sum+f.size,0)>maxBatchBytes)return toast('每轮附件总大小不能超过 16 MB。')
  decoding.add(m);updateComposer()
  try{
    const checked=[]
    for(const file of pictures){
      const copy=new File([await file.arrayBuffer()],file.name,{type:file.type})
      const img=new Image()
      img.src=URL.createObjectURL(copy)
      try{
        await img.decode()
        if(!img.naturalWidth||img.naturalWidth*img.naturalHeight>40000000)return toast('图片尺寸过大，请选择 4000 万像素以内的图片。')
      }finally{URL.revokeObjectURL(img.src)}
      checked.push(copy)
    }
    const originals=await Promise.all(documents.map(async f=>new File([await f.arrayBuffer()],f.name,{type:f.type})))
    const added=originals.length?(await api('/documents',{preview:true,meetingId:m.id,files:await encodeDocs(originals)})).documents:[]
    if(m!==meeting)return
    if([...docs,...added].reduce((n,d)=>n+d.text.length,0)>maxDocChars)return toast('文档合计超过 4.8 万字，请分轮发送。')
    m.draftDocs=[...docs,...added.map((d,i)=>({...d,file:originals[i]}))]
    m.draftImages=[...files,...checked]
    save(m,false,true);history();drawPictures();draft.focus()
  }catch(e){toast(e.name==='EncodingError'?'无法解码图片，请更换有效的 PNG、JPEG 或 WebP 文件。':e.message)}
  finally{decoding.delete(m);updateComposer()}
}
function encodedPicture(file){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(reader.result.split(',')[1])
    reader.onerror=()=>reject(new Error('无法读取草稿附件，请重新选择。'))
    reader.readAsDataURL(file)
  })
}
async function sendFiles(m,r){
  uploading.add(m);updateComposer()
  const files=m.draftImages||[],docs=m.draftDocs||[]
  r.space=workspaceRef(m,r.created)
  try{
    const target={created:r.created,space:r.space,meetingId:m.id}
    if(docs.length){
      const {documents}=await api('/documents',{...target,files:await encodeDocs(docs.map(d=>d.file))})
      if(!validDocuments(documents)||documents.length!==docs.length||docs.some((d,i)=>d.key!==documents[i].key))
        throw new Error('文档和预览不一致，请重新选择。')
      r.documents=documents
    }
    if(files.length){
      const response=await api('/pictures',{...target,files:await Promise.all(files.map(encodedPicture))})
      if(!validImages(response.images)||response.images.length!==files.length)throw new Error('图片保存不完整，请重试。')
      r.images=response.images
    }
    if(meeting!==m)return toast('已切换会议，附件保留在原会议草稿，未发送。')
    files.forEach((file,i)=>{
      const url=previews.get(file)
      if(!previews.has(r.images[i])&&url)previews.set(r.images[i],url)
      else url?.then(value=>URL.revokeObjectURL(value))
      previews.delete(file)
    })
    delete m.draftImages
    delete m.draftDocs
    delete m.draftQuotes; m.draft=draft.value=''
    if(!m.rounds.length&&m.title==='新会议')m.title=r.question.replace(/\s+/g,' ').slice(0,32)
    uploading.delete(m)
    appendRound(r)
  }catch(e){toast(e.message)}
  finally{uploading.delete(m);updateComposer()}
}
picker.onchange=()=>{void attachFiles([...picker.files]);picker.value=''}
document.addEventListener('paste',event=>{
  if(dialog.open||!event.clipboardData?.files.length)return
  event.preventDefault()
  void attachFiles([...event.clipboardData.files])
})
function hasFiles(event){return event.dataTransfer?.types.includes('Files')}
document.addEventListener('dragover',event=>{
  if(!hasFiles(event))return
  event.preventDefault()
  if(!dialog.open)composer.classList.add('dragging')
})
document.addEventListener('dragleave',event=>{if(!event.relatedTarget)composer.classList.remove('dragging')})
document.addEventListener('drop',event=>{
  composer.classList.remove('dragging')
  if(!hasFiles(event))return
  event.preventDefault()
  if(!dialog.open)void attachFiles([...event.dataTransfer.files])
})
// A round can run only with the grant captured at dispatch.
const projectRuns=new WeakMap(),publishPlans=new WeakMap()
function reviewPush(m,r,a){
  const plan=publishPlans.get(a)
  panel('确认推送到 GitHub','<div class="studioForm projectForm"><div class="projectTarget">'+escape(plan.remote)+'<br>分支 · '+escape(plan.branch)+'</div>'+
    '<div class="projectTask">'+plan.files.map(f=>escape(f.kind+' · '+f.name)).join('\n')+'</div>'+
    '<small>请先在本地核对文件内容。确认后将创建提交并联网推送到上方分支，公开仓库的内容所有人可见。这不会修改 GitHub 账号头像或创建 Release。</small>'+
    '<label class="studioCheck"><input type="checkbox" id="confirmPush">已检查这些文件，确认可以发布</label></div>','提交并推送',()=>{
      if(!$('#confirmPush').checked||!publishPlans.delete(a))return false
      const box=$('.projectForm')
      box.textContent='正在核对文件、提交并验证远端，请稍候…'
      $('#actions').innerHTML=btn('close','关闭','secondary')
      popupAction=null
      api('/project-push',{token:plan.token,confirm:true}).then(result=>'已验证 GitHub 远端提交 · '+result.url,e=>'推送提示 · '+e.message).then(note=>{
        box.textContent=note
        if(r){a.text+='\n\n'+note;save(m,r)}
        if(m===meeting)render()
      })
      render()
      return false
    })
  const confirm=$('#confirmPush'),ok=$('#actions [data-action=ok]')
  ok.disabled=true
  confirm.onchange=()=>{ok.disabled=!confirm.checked}
}
// Authorization is stored by the local service, not in archived meeting data.
function modeRequest(m,action,params={}){
  const created=Date.now()
  return api('/work-mode',{meetingId:m.id,action,created,space:workspaceRef(m,created),...params})
}
function workInfo(m){return workState.get(m)?.mode}
async function reloadWork(m){
  if(!supportsWork)return
  const entry={loading:true,mode:workInfo(m)}
  workState.set(m,entry)
  try{
    const state=await modeRequest(m,'read')
    if(workState.get(m)===entry)workState.set(m,state)
  }catch(e){
    if(workState.get(m)===entry)workState.set(m,{error:e.message})
  }
  if(m===meeting)updateComposer()
}
// Files stay in the meeting. Only a reviewed, one-use plan can update the linked project.
function studioPanel(m=meeting,r=null,id=null,tab=r?'round':'codex',checked=[]){
  if(m!==meeting)return
  if(!supportsWork)return toast('请从托盘大退并重新打开会议室。')
  const created=r?.created||Date.now(),space=r?r.space:workspaceRef(m,created)
  const round=id&&r?workRef(m,r,id):undefined
  const request=(action,extra={})=>modeRequest(m,action,{created,space,round,...extra})
  const labels={round:'本轮作品',codex:'GPT 成果',agy:'Gemini 成果',final:'最终定稿',inputs:'会议资料',notes:'会议记录',handoff:'交接单'}
  const active=workInfo(m),linked=active&&!active.local
  const days=new Map()
  for(const row of [...m.rounds].reverse())if(!row.inherited&&!days.has(new Date(row.created).toDateString()))days.set(new Date(row.created).toDateString(),row)
  const dates=[null,...Array.from(days.values()).filter(row=>new Date(row.created).toDateString()!==new Date().toDateString())]
  panel('会议工作区','<div class="fileDesk"><div class="deskHead"><select aria-label="工作区日期" id="deskDate">'+dates.map((row,i)=>'<option value="'+i+'" '+(new Date(row?.created||Date.now()).toDateString()===new Date(created).toDateString()?'selected':'')+'>'+(i?new Date(row.created).toLocaleDateString():'今天')+'</option>').join('')+'</select><button class="link" id="deskCopy" disabled>复制目录</button><button class="secondary" id="deskOpen" disabled>打开文件夹</button></div><small id="deskPath">正在读取…</small><div class="deskHead"><span id="deskLink">'+(linked?'参考 · '+escape(active.root):'本场独立工作区')+'</span><button id="deskSettings" class="secondary">高级设置</button></div><div class="deskTabs"></div><div class="deskFiles"></div><small class="deskNote" role="status"></small></div>','关闭',()=>{})
  const box=$('.fileDesk'),actions=$('#actions'),files=box.querySelector('.deskFiles'),tabs=box.querySelector('.deskTabs'),note=box.querySelector('.deskNote')
  const alive=()=>m===meeting&&dialog.open&&box.isConnected
  const close=()=>{actions.innerHTML=btn('close','关闭','secondary')}
  close()
  $('#deskDate').onchange=e=>studioPanel(m,dates[Number(e.target.value)],null,tab==='round'?'codex':tab)
  $('#deskSettings').onclick=()=>creationSettings(()=>studioPanel(m,r,id,tab,checked))
  const fail=e=>{if(alive())note.textContent=e.message;else toast(e.message)}
  request('files').then(data=>{
    if(!alive())return
    $('#deskPath').textContent=data.path
    $('#deskCopy').disabled=false
    $('#deskCopy').onclick=()=>copy(data.path)
    const open=$('#deskOpen')
    open.disabled=false
    open.onclick=async()=>{
      open.disabled=true
      try{await request('open')}catch(e){fail(e)}finally{open.disabled=false}
    }
    const list=data.files
    function show(){
      close()
      const items=list[tab]||[],final=tab==='final',readonly=['inputs','notes','handoff'].includes(tab)
      tabs.innerHTML=Object.keys(labels).filter(k=>list[k]).map(k=>'<button data-tab="'+k+'" aria-pressed="'+(k===tab)+'">'+labels[k]+' '+list[k].length+'</button>').join('')
      note.textContent=readonly?'点击上方「打开文件夹」查看原件。':final?(linked?'选中定稿可调整相对路径。核对后才会写入项目。':'可复制定稿路径给客户端，或生成执行交接单。'):'选中的文件会保留为一个独立版本，原稿不会被覆盖。'
      files.innerHTML=items.length?items.map((item,i)=>'<label class="deskFile">'+(readonly?'':'<input type="checkbox" value="'+i+'" '+(checked.includes(item.name)?'checked':'')+'>')+'<span>'+escape(item.name)+'</span>'+(item.size===undefined?'':'<small>'+Math.max(1,Math.ceil(item.size/1024))+' KB</small>')+'</label>').join(''):'<p>这里还没有文件。</p>'
      if(tab==='handoff'){
        note.textContent='按保存时间倒序。点击文件名复制交接指令和本机路径。'
        if(items.length){
          files.innerHTML=items.map((item,i)=>'<button class="link deskCopyReport" data-report="'+i+'">'+escape(item.name)+'</button>').join('')
          for(const button of files.querySelectorAll('[data-report]'))button.onclick=()=>copy(handoffMessage(data.path+'\\'+items[button.dataset.report].name))
        }
      }
      if(!items.length||readonly)return
      const selected=()=>Array.from(files.querySelectorAll('input:checked'),input=>items[Number(input.value)].name)
      actions.insertAdjacentHTML('beforeend','<button class="primary" id="deskAct">'+(final?linked?'应用到项目':'复制定稿路径':'设为定稿')+'</button>')
      const act=$('#deskAct')
      files.onchange=()=>{checked=selected();act.disabled=!checked.length}
      files.onchange()
      act.onclick=async()=>{
        const chosen=selected()
        if(!chosen.length)return
        if(final){
          if(!linked)return copy(chosen.map(name=>data.path+'\\最终定稿\\'+name.replaceAll('/','\\')).join('\n'))
          return prepare(chosen)
        }
        act.disabled=true
        try{
          const done=await request('finalize',{source:tab,files:chosen})
          if(alive())studioPanel(m,r,id,'final',done.files)
          toast('已保存定稿，原项目未修改。')
        }catch(e){fail(e);act.disabled=false}
      }
    }
    tabs.onclick=e=>{if(e.target.dataset.tab){tab=e.target.dataset.tab;checked=[];show()}}
    function prepare(chosen){
      tabs.innerHTML='<b>核对目标路径</b>'
      files.innerHTML=chosen.map(name=>'<label class="destFile">'+escape(name)+'<input type="text" value="'+escape(name.split('/').slice(1).join('/'))+'" aria-label="目标相对路径"></label>').join('')
      note.textContent='路径相对于上方关联项目。例如 web/mark.svg。'
      actions.innerHTML='<button class="secondary" id="deskBack">返回</button><button class="primary" id="deskPreview">预览变更</button>'
      $('#deskBack').onclick=show
      $('#deskPreview').onclick=async e=>{
        const b=e.currentTarget;b.disabled=true
        const targets=Array.from(files.querySelectorAll('input'),(f,i)=>({name:chosen[i],to:f.value.trim()}))
        try{
          const plan=await request('prepareApply',{grant:active.grant,files:targets})
          if(!alive())return
          panel('确认应用到原项目','<div class="fileDesk"><strong>'+escape(plan.root)+'</strong><div class="deskFiles">'+plan.rows.map(row=>'<div class="destFile"><small>'+escape(row.name)+'</small><b>'+row.kind+' · '+escape(row.to)+'</b><small>'+(row.oldSize===undefined?'':row.oldSize+' → ')+row.size+' 字节</small></div>').join('')+'</div><p>覆盖前会备份原件。不删除文件，不自动推送。</p><label class="rememberRoute"><input type="checkbox" id="confirmFiles">已核对项目和文件，允许写入</label><small class="deskNote"></small></div>','确认应用',()=>{
            if(!$('#confirmFiles').checked)return false
            const confirm=$('#actions [data-action=ok]'),status=$('.deskNote')
            confirm.disabled=true;$('#confirmFiles').disabled=true
            status.textContent='正在核对并写入…'
            request('apply',{grant:active.grant,token:plan.token,confirm:true}).then(result=>{
              if(!status.isConnected||!dialog.open)return toast('已应用 '+result.count+' 个文件。')
              panel('已应用到项目','<p>已写入并校验 '+result.count+' 个文件。</p><p>应用记录及原文件备份</p><div class="projectTarget">'+escape(result.path)+'</div><p>'+escape(result.notice||'未推送到 GitHub。')+'</p>',result.publish?'核对推送清单':'返回工作区',()=>{
                if(result.publish){const a={text:''};publishPlans.set(a,result.publish);reviewPush(m,null,a)}
                else studioPanel(m,r,id,'final')
                return false
              })
            }).catch(err=>{status.textContent=err.message;toast(err.message)})
            return false
          })
          const confirm=$('#actions [data-action=ok]')
          confirm.disabled=true
          $('#confirmFiles').onchange=e=>{confirm.disabled=!e.target.checked}
        }catch(err){fail(err);b.disabled=false}
      }
    }
    show()
  }).catch(fail)
}
function reflectWork(m,loading){
  const {mode,loading:waiting,error}=workState.get(m)||{}
  const toggle=$('[data-action=workMode]'),bar=$('#workBar')
  toggle.setAttribute('aria-pressed',String(!!mode))
  toggle.title=mode?'点击关闭本场创作模式':'在本场独立工作区制作文件'
  toggle.disabled=!!waiting||(!mode&&(busy(m)||loading||voice.listening||call.active))
  bar.hidden=!mode&&!error
  const folder=$('#workFolder')
  folder.textContent=error?'授权读取失败，点击重试':mode?'本场独立工作区':''
  folder.title=error||'查看资料、成果和定稿'
  folder.disabled=!!waiting
  const advanced=$('#advancedCreation'),scope=$('#workScope')
  advanced.disabled=!!waiting||busy(m)||call.active||voice.listening
  scope.textContent=[mode&&!mode.local?'参考 · '+mode.root.split(/[\\/]/).pop():'',mode?.online?'GPT 可联网':''].filter(Boolean).join(' · ')
  scope.title=mode&&!mode.local?mode.root:''
  scope.hidden=!scope.textContent
  $('#endWork').disabled=!!waiting
  $('#endWork').textContent=waiting?'核对中…':'关闭'
  if(waiting||error)$('#send').disabled=true
}
function signalWork(m){
  try{localStorage.setItem('leyou-meeting.work-change',JSON.stringify([m.id,crypto.randomUUID()]))}catch{}
}
window.addEventListener('storage',event=>{
  if(event.key==='leyou-meeting.work-change'&&meeting&&event.newValue?.includes(meeting.id))void reloadWork(meeting)
})
async function disableWork(m){
  const previous=workState.get(m)
  workState.set(m,{...previous,loading:true})
  updateComposer()
  try{
    await modeRequest(m,'disable')
    workState.set(m,{mode:null,library:previous?.library,lastLink:previous?.mode?.local?'':previous?.mode?.root})
    signalWork(m)
    for(const row of m.rounds){
      if(!row.project)continue
      projectRuns.delete(row)
      for(const a of Object.values(row.answers)){
        publishPlans.delete(a)
        if(a.state==='working')controllers.get(a)?.abort()
        if(a.state==='queued'){a.state='error';a.error='创作模式已关闭，任务未执行。';delete a.queueRank}
      }
    }
    save(m)
    if(m===meeting){render();toast('创作模式已关闭，会议成果和定稿已保留。')}
  }catch(e){
    workState.set(m,previous)
    toast('关闭未成功。'+e.message)
    if(m===meeting)updateComposer()
  }
}
async function enableCreation(m,{path='',online=false,github=false}={}){
  const state=workState.get(m)
  if(!supportsWork)throw Error('请从托盘大退后重新打开会议室。')
  if(state?.loading||busy(m)||call.active||voice.listening||decoding.has(m))throw Error('请等本轮结束后再调整创作设置。')
  workState.set(m,{...state,loading:true})
  if(m===meeting)updateComposer()
  let next
  try{
    next=await modeRequest(m,'enable',{path,previous:state?.mode?.grant||null,confirm:true,online,github:!!path&&github,smart:false})
  }catch(e){
    if(/其他窗口/.test(e.message))await reloadWork(m)
    else workState.set(m,state||{})
    if(m===meeting)updateComposer()
    throw e
  }
  workState.set(m,next)
  if(!histories.has(m.id)){
    m.started=Date.now()
    histories.set(m.id,m)
    if(m===meeting){onHome=false;rememberView(m.id)}
  }
  save(m);signalWork(m)
  if(m===meeting)render()
}
async function startCreation(){
  const m=meeting,state=workState.get(m)
  if(state?.error)return reloadWork(m)
  if(state?.mode||state?.loading)return
  try{
    await enableCreation(m)
    if(m===meeting)draft.focus()
  }catch(e){toast(e.message)}
}
function creationSettings(after=null){
  if(!supportsWork)return toast('请从托盘大退后重新打开会议室。')
  const m=meeting,active=workInfo(m),state=workState.get(m),library=state?.library
  if(state?.error)return void reloadWork(m)
  if(state?.loading||busy(m)||call.active||voice.listening||decoding.has(m))return toast('请等本轮结束后再调整创作设置。')
  panel('高级设置',
    '<div class="studioForm projectForm"><div class="projectTarget">作品始终保存在本场工作区。关联项目仅供参考，应用定稿前需要你确认。</div>'+
    '<label for="projectPath">关联项目（可选）</label><div class="projectPath"><input type="text" id="projectPath" autocomplete="off" placeholder="留空即可独立创作"><button type="button" class="secondary" id="pickFolder">选择文件夹</button></div>'+
    (library?'<input type="search" id="filterProjects" placeholder="搜索已授权的项目"><div class="projectOptions linkOptions"></div>':'')+
    '<div class="deskHead"><small id="linkInfo"></small><button id="unlinkProject" class="link">解除关联</button></div>'+
    '<label class="studioCheck"><input type="checkbox" id="projectOnline">允许 GPT 联网查询</label>'+
    '<label class="studioCheck"><input type="checkbox" id="preparePush">应用定稿后准备 GitHub 推送清单</label>'+
    '<small>仅本场生效，重启后保留。推送前仍需单独确认。</small>'+
    '<small class="projectError" role="alert"></small></div>',active?'保存设置':'开启创作模式',()=>{
      if(m!==meeting||busy(m)||ok.disabled||workState.get(m)?.loading)return false
      const path=field.value.trim().replace(/^"(.+)"$/,'$1')
      form.inert=ok.disabled=true
      error.textContent='正在准备工作区…'
      enableCreation(m,{path,online:online.checked,github:github.checked}).then(()=>{
        const current=dialog.open&&form.isConnected
        if(current)dialog.close()
        if(m===meeting){
          if(current&&after)after()
          else draft.focus()
          toast(path?'已关联参考项目，作品仍保存在本场。':'创作设置已保存。')
        }
      }).catch(e=>{
        error.textContent=e.message
        form.inert=ok.disabled=false
        if(m===meeting)updateComposer()
        if(!form.isConnected||!dialog.open)toast(e.message)
      })
      return false
    })
  const form=$('.projectForm'),field=$('#projectPath'),online=$('#projectOnline'),github=$('#preparePush')
  const error=$('.projectError'),ok=$('#actions [data-action=ok]'),pick=$('#pickFolder')
  const info=$('#linkInfo'),unlink=$('#unlinkProject')
  field.value=active&&!active.local?active.root:''
  online.checked=!!active?.online
  github.checked=!!active?.github
  function updatePath(){
    error.textContent=''
    const linked=!!field.value.trim()
    unlink.hidden=!linked
    info.textContent=linked?'本场持续关联，改动只在本场工作区起草。':'无需指定项目，可直接发送创作任务。'
    if(!linked)github.checked=false
  }
  if(library){
    const search=$('#filterProjects'),list=$('.linkOptions')
    modeRequest(m,'browse').then(({menu})=>{
      if(!list.isConnected)return
      function draw(){
        const query=search.value.trim().toLowerCase()
        const options=menu.filter(p=>(p.label+' '+p.rel).toLowerCase().includes(query))
        list.innerHTML=options.map(p=>'<button type="button" title="'+escape(p.rel)+'" data-link-id="'+p.id+'">'+escape(p.label)+'<small>'+escape(p.rel)+'</small></button>').join('')||'<small>未找到，可直接选择文件夹。</small>'
      }
      search.oninput=draw;draw()
      list.onclick=e=>{
        const item=menu.find(p=>p.id===e.target.closest('button')?.dataset.linkId)
        if(item){field.value=library+'\\'+item.rel;updatePath();field.scrollLeft=field.scrollWidth}
      }
    }).catch(e=>{list.textContent=e.message})
  }
  field.oninput=updatePath
  unlink.onclick=()=>{field.value='';updatePath()}
  pick.onclick=async()=>{
    form.inert=ok.disabled=true
    try{
      const chosen=await api('/project-folder',{})
      if(chosen.path)field.value=chosen.path
      updatePath()
    }catch{updatePath();error.textContent='无法打开文件夹选择框，可以直接填写路径。'}
    finally{form.inert=ok.disabled=false}
  }
  github.onchange=()=>{if(github.checked&&!field.value.trim())pick.click();else updatePath()}
  updatePath()
  if(library)$('#filterProjects').focus()
}
function useWorkText(text){
  if(uploading.has(meeting))return
  if(text.length>draft.maxLength)return toast('内容太长，请精简后再试。')
  draft.value=text
  draft.dispatchEvent(new Event('input'))
  if(!workInfo(meeting))void startCreation()
  else draft.focus()
}

function discuss(review=null,approved=null,selection=null){
  if(!supportsWork)return toast('后台仍是旧版本，请从托盘大退后重新打开会议室。')
  if(workState.get(meeting)?.loading||workState.get(meeting)?.error)return toast('请先核对创作模式状态。')
  if(call.active||decoding.has(meeting)||voice.listening)return
  const pending=busy(meeting)
  if(pending&&(review||approved||!canDispatch(meeting)))return
  const mode=pending?dispatchMode(meeting):meeting.mode
  const withFiles=!review&&!approved&&(meeting.draftImages?.length||meeting.draftDocs?.length)
  let question=review?'请互相核对这两份发言，列出共识、关键分歧与待验证的事实。你是否会改变建议？':draft.value.trim()
  if(withFiles&&!addressQuestion(draft.value,mode).body){
    question=(question?question+' ':'')+(meeting.draftDocs?.length?'请概括本轮附件的要点，并指出值得注意的细节。':'请描述所附图片，指出值得注意的细节。')
  }
  if(!question)return
  const creative=!review&&!approved&&!!workInfo(meeting)
  if(!creative&&!withFiles&&!review&&!approved&&!meeting.draftQuotes?.length&&chatRequest(question,mode)){
    if(pending)return toast('导入客户端聊天需要等当前发言完成，草稿已保留。')
    return void chooseChats(question,mode)
  }
  let r
  if(!review&&!approved&&meeting.draftQuotes?.length){
    if(!addressQuestion(question,mode).body)return toast('请在引用下方写下你的问题。')
    question=quotedText(question)
    if(question.length>draft.maxLength)return toast('问题和引用合计最多 '+draft.maxLength+' 字，请精简后发送。')
  }
  try{r=makeRound(meeting,question,review?'both':mode,review)}
  catch(e){if(approved)void dropChat(approved.key);toast(e.message);return false}
  if(creative){
    r.project=true
    projectRuns.set(r,workInfo(meeting).grant)
  }
  if(withFiles)return void sendFiles(meeting,r)
  if(approved)r.source=approved.source
  if(!meeting.rounds.length&&meeting.title==='新会议')meeting.title=question.replace(/\s+/g,' ').slice(0,32)
  if(!review){delete meeting.draftQuotes;meeting.draft=draft.value=''}
  appendRound(r,approved?.key)
}
function appendRound(r,chatKey,phone=null){
  peekRound=null
  starsOnly=false
  const last=meeting.rounds.at(-1)
  if(last&&!ids.some(id=>last.answers[id].state==='queued'))delete last.frame
  if(ordinary(r)&&!phone){
    for(const id of ids)if(r.answers[id].state==='ready'&&occupied(meeting,id))r.answers[id].state='queued'
  }
  if(!Object.hasOwn(r,'space'))r.space=workspaceRef(meeting,r.created)
  if(meeting.experts&&!r.flow&&!r.source)r.experts={...meeting.experts}
  meeting.rounds.push(r)
  save(meeting,r,!!r.images||!!r.documents);render(true)
  if(r.exchange)return
  if(r.task)return void runTask(meeting,r)
  const ready=ids.filter(id=>r.answers[id].state==='ready')
  if(!ready.length)return
  const workspace=api('/workspace',{created:r.created,space:r.space})
  return Promise.all(ready.map(id=>ask(meeting,r,id,workspace,chatKey,false,phone)))
}
function download(){
  if(!meeting.rounds.length)return toast('有讨论后就可以导出纪要。')
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob(['\ufeff',minutes(meeting)],{type:'text/markdown;charset=utf-8'}))
  a.download=meeting.title.replace(/[\\/:*?"<>|]/g,'_')+' · 乐游会议室纪要.md'
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)
}
async function copy(text){try{await navigator.clipboard.writeText(text);toast('已复制')}catch{toast('复制失败，请选中文字后手动复制。')}}
function rename(){
  panel('会议设置','<label>会议名称<input id="name" maxlength="60" type="text"></label>'+(busy(meeting)?'':btn('delete','删除这场会议','danger')),'保存',()=>{
    const title=$('#name').value.trim()||'新会议'
    if(title!==meeting.title)meeting.customTitle=true
    meeting.title=title;save(meeting,true);render()
  })
  $('#name').value=meeting.title
}
function showPackets(r){
  if(r.task){
    const t=r.task
    panel('任务资料','<p>任务目标、验收标准、追加要求和选用的参考材料会随各步骤发送。每一步另外附上本步所需的派工指令、稿件或审核意见。</p><textarea readonly id="reader" rows="10"></textarea>')
    $('#reader').value=[r.question,t.notes&&'追加要求\n'+t.notes,t.background&&'参考材料\n'+t.background].filter(Boolean).join('\n\n')
    return
  }
  if(!r.restored&&r.flow&&r.flow.kind!=='minutes'){
    panel('本轮资料','<p>本轮使用独立对话。下方是实际发送的提示和材料，不含其他会议历史或文件。</p>'+
      '<div class="row">'+(r.mode==='both'?ids:['agy']).map(id=>'<button class="secondary" data-recipient="'+id+'">'+names[id]+'</button>').join('')+
      '</div><textarea readonly id="reader" rows="11"></textarea>')
    const buttons=[...dialog.querySelectorAll('[data-recipient]')]
    for(const b of buttons)b.onclick=()=>{
      for(const el of buttons)el.setAttribute('aria-pressed',String(el===b))
      $('#reader').value=independentPrompt(b.dataset.recipient,r.flow.kind,r.brief)
      $('#reader').scrollTop=0
    }
    buttons[0].onclick()
    return
  }
  if(r.source){
    panel('本轮资料',chatStats(r.source)+'<p>本轮单独请 GPT 总结客户端聊天。原文和中间摘要不写入会议记录。后续发言可参考公开摘要。</p>')
    return
  }
  if(r.restored){
    panel('本轮资料','<p>已从公开记录恢复。'+(r.images?.length||r.documents?.length?'附件可在原问题下方打开。':'')+'会议背景和实际发送的提示未存档。</p><textarea readonly rows="6" id="reader"></textarea>')
    $('#reader').value=r.question
    if(r.workspace)showWorkspace('本轮共享工作区',Promise.resolve({path:r.workspace}))
    return
  }
  if(r.rebuilt){
    panel('本轮资料','<p>此前的讨论有删减，原发送资料已清除。'+(r.questionOnly?'本轮仅保留提问。':'下方为按保留内容重新整理的资料。')+'</p><textarea readonly rows="10" id="reader"></textarea>')
    $('#reader').value=r.brief
    if(r.workspace)showWorkspace('本轮共享工作区',Promise.resolve({path:r.workspace}))
    return
  }
  const packets=ids.filter(id=>r.answers[id].state==='done').map(id=>{
    const a=r.answers[id],text=a.delta||r.brief
    const saved=a.delta?r.brief.length-text.length:0
    const label=(a.manual?'手动传话':r.project?'创作模式':a.sync||'本轮资料')+' · '+text.length.toLocaleString()+' 字'+(r.images?.length&&!a.manual?' · '+r.images.length+' 张图':'')
    return {name:names[id],label:label+(saved>0?' · 少发 '+saved.toLocaleString()+' 字':''),text}
  })
  if(!packets.length)packets.push({name:'本轮',label:'提问时的资料',text:r.brief})
  panel('本轮资料','<p>续聊仅显示这次补发的文字。「少发」与本轮重新开聊所需的正文相比，不含系统指令和模型已有的上下文，不能直接换算成额度。</p>'+
    (r.documents?.length?'<p>另附 '+r.documents.length+' 份文档的正文，下方字数未计入文档。点击原问题下的文档可查看提取内容。</p>':'')+
    '<div class="row">'+packets.map(p=>'<button class="secondary">'+p.name+'</button>').join('')+
    '<small id="packetInfo"></small></div><textarea readonly rows="12" id="reader"></textarea>')
  if(r.workspace)showWorkspace('本轮共享工作区',Promise.resolve({path:r.workspace}))
  const buttons=[...$('#packetInfo').parentElement.querySelectorAll('button')]
  const selectPacket=i=>{
    buttons.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)))
    $('#packetInfo').textContent=packets[i].label
    $('#reader').value=packets[i].text
    $('#reader').scrollTop=0
  }
  buttons.forEach((b,i)=>b.onclick=()=>selectPacket(i))
  selectPacket(0)
}
function manual(r,id){
  panel('手动传话给'+seats[id]+' · '+names[id],'<p>复制下方内容到对方的新对话，然后把原答粘贴回来。'+(r.images?.length?'本轮还有 '+r.images.length+' 张图片，复制文字时不含图片，请单独附图。':'')+'</p><textarea id="packet" readonly rows="4"></textarea>'+btn('packet','复制本轮提问','secondary')+'<textarea id="answer" rows="7" maxlength="30000" placeholder="粘贴对方的答复…"></textarea>','录入答复',()=>{
    const value=$('#answer').value.trim()
    if(!value){toast('请粘贴答复。');return false}
    Object.assign(r.answers[id],{state:'done',manual:true,text:value});save(meeting,published(r,id)&&r);render();announce(meeting,r,id)
  })
  const packet=$('#packet')
  packet.value=r.flow&&r.flow.kind!=='minutes'?independentPrompt(id,r.flow.kind,r.brief):
    promptFor(id,speakerPacket(r,id,{brief:r.brief}).brief,!!r.reviewId,r.workspace,false,r.flow?.kind==='minutes')
  if(r.documents?.length){
    const copyButton=$('[data-action=packet]')
    copyButton.disabled=true
    api('/document',documentRequest(meeting,r,r.documents)).then(({documents})=>{
      packet.value=withDocuments(packet.value,documents)
      copyButton.disabled=false
    }).catch(e=>{packet.value=e.message})
  }
}
function browseLibrary(mode){
  if(!meeting||dialog.open||call.active)return
  openLibrary({mode,meeting,sorted,icon,escape,panel,dialog,jump:(id,roundId,field,term)=>{
    const m=histories.get(id),r=m?.rounds.find(item=>item.id===roundId)
    if(!m||roundId&&!r)return toast('记录已变更，请重新搜索。')
    rememberView(id)
    select(m)
    if(!r)return
    if(r.folded){peekRound=r.id;render()}
    const article=$('#rounds').children[m.rounds.indexOf(r)]
    const target=article.querySelector(field==='decision'?'.decision':field==='question'?'.question':
      ids.includes(field)?'.seat.'+field+' .answer, .taskResult':'.roundHead')||article
    let point=article
    if(term&&field!=='title'){
      const walker=document.createTreeWalker(target,NodeFilter.SHOW_TEXT)
      for(let node;node=walker.nextNode();){
        const start=node.data.toLowerCase().indexOf(term)
        if(start<0)continue
        const range=new Range()
        range.setStart(node,start)
        range.setEnd(node,Math.min(node.length,start+term.length))
        point=document.createElement('mark')
        range.surroundContents(point)
        break
      }
    }
    article.tabIndex=-1
    article.focus({preventScroll:true})
    point.scrollIntoView({block:point===article?'start':'center'})
    article.classList.add('located')
    setTimeout(()=>article.classList.remove('located'),2200)
  }})
}
document.addEventListener('keydown',event=>{
  if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'&&!dialog.open&&!call.active){
    event.preventDefault();browseLibrary('search')
  }
})
document.addEventListener('click',event=>{
  const b=event.target.closest('button')
  if(!b||!meeting)return
  const d=b.dataset,id=d.seat,r=meeting.rounds.find(item=>item.id===b.closest('article')?.dataset.round),a=r?.answers[id]
  if(call.active&&!b.closest('#callBar')&&!d.open&&!['menu','new','home','copy'].includes(d.action))return toast('通话中，挂断后可继续操作。')
  if(d.jumpQuote)return jumpQuote(b)
  if(d.clearQuote!==undefined||d.peekQuote!==undefined){
    const index=Number(d.clearQuote??d.peekQuote),q=meeting.draftQuotes?.[index]
    if(!q||uploading.has(meeting))return
    if(d.peekQuote!==undefined)return panel(q.by+' · 第 '+q.n+' 轮','<div class="quoteFull">'+escape(q.text)+'</div>')
    meeting.draftQuotes.splice(index,1)
    save();updateComposer();draft.focus();return
  }
  if(d.action==='reviewPush'&&a&&publishPlans.has(a))return reviewPush(meeting,r,a)
  if(d.action==='studioSpace')return workState.get(meeting)?.error?void reloadWork(meeting):studioPanel()
  if(d.action==='workMode')return workInfo(meeting)?void disableWork(meeting):void startCreation()
  if(d.action==='endWork')return void disableWork(meeting)
  if(d.action==='workSettings')return creationSettings()
  if(d.action==='useProject')return void startCreation()
  if(d.action==='projectRetry'&&r?.project)return useWorkText(draft.value.trim()||r.question)
  if(d.work&&a)return void showWork(meeting,r,id,d.work)
  if(d.action==='applyWorks'&&works.has(a))return studioPanel(meeting,r,id)
  if(d.action==='copyWorks'&&a)return void navigator.clipboard.writeText(works.get(a).dir).then(()=>toast('已复制成果目录。'),()=>toast('复制失败，请在本轮资料中查看目录。'))
  if(d.library)return browseLibrary(d.library)
  if(d.viewDoc!==undefined)return void viewDoc(Number(d.viewDoc),r)
  if(d.removeDoc!==undefined)return removeDoc(Number(d.removeDoc))
  if(d.viewPic!==undefined)return viewPicture(Number(d.viewPic),r)
  if(d.removePic!==undefined)return removePicture(Number(d.removePic))
  if(d.mode&&Object.hasOwn(replyModes,d.mode)){
    const target=addressQuestion(draft.value,meeting.mode)
    if(target.named){
      if(d.mode!==target.mode)toast('已点名 '+names[target.mode]+'，删掉开头的点名即可切换发言方式。')
    }else{
      if(canDispatch(meeting))pendingMode.set(meeting,d.mode)
      meeting.mode=d.mode;save();updateComposer()
    }
    draft.focus();return
  }
  if(d.open){rememberView(d.open);select(histories.get(d.open));return}
  if(d.example){draft.value=examples[d.example];draft.dispatchEvent(new Event('input'));draft.focus();return}
  switch(d.action){
    case 'free':case 'debate':studio.startDialog(d.action);break
    case 'experts':studio.experts();break
    case 'branch':if(r)studio.branch(r);break
    case 'pauseProgram':studio.pause();break
    case 'endProgram':studio.end();break
    case 'interject':studio.interject();break
    case 'home':rememberView('home');select(fresh(),true);break
    case 'restore':void restoreDialog();break
    case 'new':select(fresh());rememberView('new:'+meeting.id);prepareDraft(meeting,true);draft.focus();break
    case 'menu':document.body.classList.toggle(narrowRail.matches?'show-rail':'collapsed');syncRail();$('#sidebarSwitch').focus({preventScroll:true});balances.refresh();break
    case 'refreshQuota':balances.refresh(true);break
    case 'connect':connection();break
    case 'exit':confirmExit();break
    case 'shutdown':confirmShutdown();break
    case 'settings':employeeSettings(id);break
    case 'resetLevel':savePreference('codex',{...preferences.codex,effort:'default'});break
    case 'refreshModels':void refreshModels(b);break
    case 'refresh':b.textContent='检测中…';b.disabled=true;refresh(true);break
    case 'close':dialog.close();break
    case 'ok':if(popupAction?.()!==false)dialog.close();break
    case 'rename':rename();break
    case 'star':if(r)setStars([r],!r.starred);break
    case 'filterStars':toggleStarFilter();break
    case 'fold':if(r)toggleFold(r,b.closest('article'));break
    case 'removeRound':if(r)confirmRemoveRounds([r]);break
    case 'batchRounds':batchRounds();break
    case 'archive':showRecord();break
    case 'usage':showMeter(meeting,r,panel,$);break
    case 'delete':panel('删除这场会议？','<p>本浏览器中保存的问题、资料、发言和定论将一并删除。此操作无法撤销。本机中的会议记录文件将保留。命令行和服务商保留的记录需单独管理。</p>','确认删除',()=>{
      if(continuity&&meeting.links)api('/forget',{meetingId:meeting.id,tickets:Object.fromEntries(ids.map(id=>[id,meeting.links[id]?.ticket]))}).catch(()=>toast('未能清理本机会话关联。'))
      histories.delete(meeting.id);db?.transaction('meetings','readwrite').objectStore('meetings').delete(meeting.id)
      rememberView('');select(sorted()[0]||fresh(),!histories.size)
    });break
    case 'context':context();break
    case 'export':download();break
    case 'addPicture':picker.click();break
    case 'send':discuss();break
    case 'delegate':taskDialog();break
    case 'continueTask':if(r?.task&&!busy(meeting))void runTask(meeting,r);break
    case 'noteTask':editTaskNotes(r);break
    case 'handoff':startHandoff();break
    case 'copyHandoff':void copy(handoffMessage(r.handoffPath));break
    case 'openHandoff':void modeRequest(meeting,'open',{created:r.created,space:r.space}).catch(e=>toast(e.message));break
    case 'saveHandoff':{
      const m=meeting
      b.disabled=true
      storeHandoff(m,r).then(()=>{save(m);if(meeting===m)render()}).catch(e=>{toast(e.message);b.disabled=false})
      break
    }
    case 'organize':organizeDialog();break
    case 'assess':reviewDialog(false);break
    case 'compare':reviewDialog(true);break
    case 'ask':if(!meeting.program)void ask(meeting,r,id);break
    case 'askText':if(!meeting.program&&id==='agy'&&!r.flow&&!r.images?.length)void ask(meeting,r,id,undefined,undefined,true);break
    case 'repeatSummary':if(!busy(meeting))void chooseChats(r.question,'codex',r);break
    case 'stop':controllers.get(a)?.abort();break
    case 'queue':openQueue(meeting,id);break
    case 'cancelQueued':cancelQueued(meeting,r,id);break
    case 'rewrite':{
      const job=interruption(meeting)
      if(job&&job.mode===addressQuestion(draft.value,dispatchMode(meeting)).mode)interject(meeting,job)
      break
    }
    case 'reveal':a.visible=true;save(meeting,r);render();announce(meeting,r,id);break
    case 'revealBoth':for(const key of ids){r.answers[key].visible=true;announce(meeting,r,key)}save(meeting,r);render();break
    case 'read':if(published(r,id))voice.read(id,a.text);break
    case 'review':panel('请两位互相印证？','<p>让两位对照这轮原问题和双方的公开回答，各自再答一次。会使用双方的额度。</p>','开始核对',()=>discuss(r));break
    case 'manual':manual(r,id);break
    case 'packet':copy($('#packet').value);break
    case 'copy':copy(a.text);break
    case 'brief':showPackets(r);break
    case 'decision':panel('记下定论','<p>你的决定会加入纪要，供后续讨论参考。</p><textarea id="decision" maxlength="2000" rows="6"></textarea>','保存定论',()=>{
      r.decision=$('#decision').value.trim();save(meeting,r);render()
    });$('#decision').value=r.decision;break
  }
})
draft.oninput=()=>{if(meeting){meeting.draft=draft.value;save();updateComposer();history()}}
const shortcutKey='leyou-meeting.settings.sendShortcut'
const shortcutOptions=$('#shortcutOptions'),shortcutButton=$('#sendShortcut')
let enterSends=false
function setShortcut(value){
  enterSends=value==='enter'
  $('#sendShortcut span').textContent=enterSends?'Enter 发送':'Ctrl + Enter 发送'
  $('#send').setAttribute('aria-keyshortcuts',enterSends?'Enter':'Control+Enter Meta+Enter')
  for(const option of shortcutOptions.querySelectorAll('[data-shortcut]')){
    option.setAttribute('aria-pressed',String(option.dataset.shortcut===(enterSends?'enter':'ctrl')))
  }
}
function readShortcut(){
  let value
  try{value=localStorage.getItem(shortcutKey)}catch{}
  setShortcut(value)
}
readShortcut()
function positionShortcuts(){
  const box=shortcutButton.getBoundingClientRect()
  shortcutOptions.style.right=Math.max(6,innerWidth-box.right)+'px'
  shortcutOptions.style.bottom=Math.max(6,innerHeight-box.top+7)+'px'
}
shortcutOptions.addEventListener('beforetoggle',e=>{
  shortcutButton.setAttribute('aria-expanded',String(e.newState==='open'))
  if(e.newState==='open')positionShortcuts()
})
window.addEventListener('resize',()=>{if(shortcutOptions.matches(':popover-open'))positionShortcuts()})
shortcutOptions.addEventListener('click',e=>{
  const option=e.target.closest('[data-shortcut]')
  if(!option)return
  setShortcut(option.dataset.shortcut)
  try{localStorage.setItem(shortcutKey,option.dataset.shortcut)}
  catch{toast('发送快捷键仅在当前窗口生效，未能保存。')}
  shortcutOptions.hidePopover()
  draft.focus({preventScroll:true})
})
draft.onkeydown=e=>{
  if(e.key!=='Enter'||e.isComposing||e.keyCode===229||e.shiftKey||e.altKey)return
  const modified=e.ctrlKey||e.metaKey
  if(enterSends?modified:!modified)return
  e.preventDefault()
  if(!e.repeat&&!$('#send').disabled)discuss()
}
window.onbeforeunload=e=>{if(exitBlocker()){e.preventDefault();e.returnValue=true}}
const voice=setupVoice({api,panel,icon,toast,changed:updateComposer,insert:text=>{
  const prefix=draft.value&&!/\s$/.test(draft.value)?' ':''
  if(draft.value.length+prefix.length+text.length>draft.maxLength){
    panel('输入框已满','<p>原草稿已保留，请复制本次听写后分段发送。</p><textarea readonly rows="6" id="voiceText"></textarea>')
    $('#voiceText').value=text
    return
  }
  draft.value+=prefix+text
  draft.dispatchEvent(new Event('input'))
  draft.focus()
  draft.setSelectionRange(draft.value.length,draft.value.length)
}})
function announce(m,r,id){
  if(m===meeting&&published(r,id))voice.read(id,r.answers[id].text,true)
}
const call=setupCall({api,voice,panel,icon,toast,changed:updateComposer,
  mode:()=>meeting?.mode,
  send:(question,mode,phone)=>{
    if(!meeting||busy(meeting)||decoding.has(meeting))throw new Error('上一轮还没结束，请稍后重说。')
    const r=makeRound(meeting,question,mode)
    if(!meeting.rounds.length&&meeting.title==='新会议')meeting.title=question.slice(0,32)
    return appendRound(r,undefined,phone)
  }
})
const studio=setupStudio({$,current:()=>meeting,api,dialog,panel,escape,icon,toast,save,select,rememberView,render,
  controllers,appendRound,ask,busy,voice,call,draft,db:()=>db,token,encode:encodedPicture,histories})
startup()
