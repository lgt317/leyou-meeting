import {ids,names,modeTitle,flowName} from './meeting.mjs'
import {totals} from './usage.mjs'

const stages={summary:'聊天总结',plan:'派工',work:'执行',revise:'修改',audit:'验收',minutes:'纪要',handoff:'执行交接单',assess:'评审',compare:'交叉印证',call:'通话'}
const num=n=>Number.isFinite(n)?n.toLocaleString('en-US'):'—'
const pct=r=>r===null?'—':(r*100).toFixed(2)+'%'
const period=m=>m===10080?'周额度':m===300?'5 小时额度':m===1440?'日额度':m+' 分钟额度'
const key='leyou-meeting.quota-samples'
export function quotaEnabled(){
  try{return localStorage.getItem(key)!=='off'}catch{return true}
}
function points(n){
  if(n===0)return '未见变化'
  return (n<0.0001?'不足 0.0001':'约 '+Number(n.toFixed(4)))+' 个百分点'
}
function quotaLine(entries,summary=false){
  const t=totals(entries)
  const updating=entries.some(e=>e.ref)
  if(!t.windows.length)return updating?'正在更新额度…':entries.length?(entries.every(e=>e.disabled)?'未开启额度查询':'暂无额度读数'):'暂无记录'
  const groups=new Set(entries.map(e=>e.group))
  return t.windows.map(q=>{
    const label=(groups.size>1?(q.group==='claude'?'Claude ':'Gemini '):'')+period(q.minutes)
    const count=entries.filter(e=>e.group===q.group).length
    const note=summary&&q.samples!==count&&q.samples?'（'+q.samples+'/'+count+' 次有效）':''
    const value=q.samples?points(q.delta)+note:q.reset?'窗口已重置':'余额回升，无法计算'
    return '<span>'+label+' · '+value+'</span>'
  }).join('')+(updating?'<span>正在更新额度…</span>':'')
}
export function usageLink(r,id,icon){
  const entries=r.usage?.filter(e=>!id||e.id===id)
  if(r.inherited||!entries?.length)return ''
  const t=totals(entries)
  const label=t.known?num(t.total)+' tokens'+(t.rate===null?'':' · 缓存 '+pct(t.rate)):'用量明细'
  return '<button class="usageLink" data-action="usage" title="查看本轮额度和用量明细" aria-haspopup="dialog">'+
    icon('meter')+label+icon('chevron')+'</button>'
}
function card(id,entries){
  const t=totals(entries),has=t.known>0
  return '<section class="meterCard '+id+'"><div><b class="face '+id+'">'+(id==='codex'?'01':'02')+'</b><b>'+names[id]+
    '</b><small>'+entries.length+' 次记录</small></div>'+
    '<strong>'+(has?num(t.total):'—')+'</strong> <small>tokens</small>'+
    '<div class="meterPair"><span>输入 '+num(has?t.input:null)+'</span><span>输出 '+num(has?t.output:null)+'</span></div>'+
    '<progress class="meterTrack" aria-label="'+names[id]+' 缓存命中率" max="1" value="'+(t.rate??0)+'"></progress>'+
    '<div class="meterPair"><span>缓存读取 '+num(t.cacheKnown?t.cached:null)+'</span><b>'+pct(t.rate)+'</b></div>'+
    '<div class="meterQuota">'+quotaLine(entries,true)+'</div></section>'
}
function row(item,focus){
  const {r,n,e}=item
  const label=stages[e.stage]||(r.exchange?modeTitle(r.exchange.kind):flowName(r.flow)||'发言')
  const t=totals([e])
  return '<li class="meterRow'+(n===focus?' focused':'')+'" data-n="'+n+'"><div class="meterWho"><b>'+names[e.id]+
    '</b><small>第 '+n+' 轮 · '+label+(e.interrupted?' · 中断':'')+'</small></div>'+
    '<div><b>'+num(e.input)+' / '+num(e.output)+'</b><small>'+(e.thinking!=null?'含思考 '+num(e.thinking):'输入 / 输出')+'</small></div>'+
    '<div><b>'+pct(t.rate)+'</b><small>命中 '+num(e.cached)+'</small></div>'+
    '<div class="meterQuota">'+quotaLine([e])+'</div></li>'
}
export function showMeter(m,target,panel,$){
  const n=m.rounds.indexOf(target)+1
  panel('用量统计','<div id="usagePanel">'+
    '<div id="meterTotal"></div><div class="meterCards"></div>'+
    '<div class="meterHead"><b>逐次明细</b><small id="meterCount"></small><div id="meterTabs" role="group" aria-label="筛选明细">'+
    (n?'<button data-meter="round">第 '+n+' 轮</button>':'')+
    '<button data-meter="all">全部</button><button data-meter="codex">GPT</button><button data-meter="agy">Gemini</button></div></div>'+
    '<div class="meterColumns"><span>发言人</span><span>输入 / 输出</span><span>缓存命中率</span><span>账号额度变化</span></div>'+
    '<ol id="meterList"></ol><small id="meterCoverage"></small>'+
    '<div class="meterHelp"><label><input type="checkbox" id="quotaEnabled">发言前后查询账号额度</label>'+
    '<small>查询可能增加等待时间。关闭后仍统计 token 和缓存，侧栏剩余额度改为手动刷新。此设置适用于本浏览器。</small>'+
    '<small>额度按各窗口观测到的下降量分别累计，不能相加。同期其他会话、更新延迟和取整会影响结果。未见变化不等于免费。</small>'+
    '<small>缓存命中率按缓存读取量除以可统计的总输入计算。输出含思考。未邀请、手动录入、分支引用和已删除的轮次不计入。</small></div></div>')
  const toggle=$('#quotaEnabled')
  toggle.checked=quotaEnabled()
  toggle.onchange=()=>{
    try{localStorage.setItem(key,toggle.checked?'on':'off')}
    catch{toggle.checked=quotaEnabled();toggle.disabled=true}
  }
  let filter=n?'round':'all'
  const root=$('#usagePanel')
  root.refresh=()=>{
    const items=[],included=m.rounds.filter(r=>!r.inherited)
    let missing=0
    m.rounds.forEach((r,i)=>{
      if(r.inherited)return
      if(!r.usage?.length&&ids.some(k=>r.answers[k]?.state==='done'&&!r.answers[k].manual))missing++
      for(const e of r.usage||[])items.push({r,n:i+1,e})
    })
    const entries=items.map(v=>v.e),t=totals(entries)
    $('#meterTotal').innerHTML='<b>本场累计</b><strong>'+num(t.known?t.total:null)+'</strong> tokens · '+included.length+' 轮'+
      '<span>输入缓存命中率 <b>'+pct(t.rate)+'</b></span>'
    $('.meterCards').innerHTML=ids.map(id=>card(id,entries.filter(e=>e.id===id))).join('')
    const subset=items.filter(v=>filter==='all'||(filter==='round'?v.n===n:v.e.id===filter)).reverse()
    $('#meterCount').textContent='共 '+subset.length+' 条'
    $('#meterList').innerHTML=subset.map(item=>row(item,n)).join('')||'<li class="meterBlank">暂无可统计的发言</li>'
    $('#meterCoverage').textContent=(missing?'有 '+missing+' 轮没有历史读数。':'')+
      (t.known<entries.length?'缺少 '+(entries.length-t.known)+' 次 token 读数。':'')+
      (t.cacheKnown<t.known?'部分发言缺少缓存读数。':'')+'仅累计已记录的用量，中断和失败的请求也可能消耗额度。'
    for(const b of root.querySelectorAll('[data-meter]'))b.setAttribute('aria-pressed',String(b.dataset.meter===filter))
  }
  for(const b of root.querySelectorAll('[data-meter]'))b.onclick=()=>{filter=b.dataset.meter;root.refresh();$('#meterList').scrollTop=0}
  root.refresh()
}
