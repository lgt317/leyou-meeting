import {ids,names,makeRound,published,archivePackets,limit,modeTitle,speakerOrder} from './meeting.mjs'

export const expertPresets=[
  ['产品策划','产品经理','目标用户'],
  ['商业分析','创业者','投资人'],
  ['软件开发','技术负责人','测试负责人'],
  ['营销推广','营销总监','目标客户'],
  ['项目决策','方案提出者','风险评估专家']
]
export const opposite=id=>id==='codex'?'agy':'codex'
export const phase=x=>x.kind==='debate'?(x.step===1?'立论':x.step===x.count?'总结陈词':'交锋'):
  x.count===1?'交流':x.step===1?'开场':x.step===x.count?'收束':'深入讨论'
export const roleFor=(r,id)=>[
  r.exchange?.kind==='debate'?(r.exchange.first===id?'正方':'反方'):'',
  r.experts?.[id],r.exchange?(r.exchange.first===id?'先发言':'后回应'):''
].filter(Boolean).join(' · ')

export function newProgram({kind,topic,first,count,pro='',con='',check=false}){
  topic=topic.trim();pro=pro.trim();con=con.trim()
  if(!['free','debate'].includes(kind)||!ids.includes(first)||!Number.isInteger(count)||count>5||
    count<(kind==='debate'?2:1)||!topic||topic.length>1200)throw new Error('请填写议题并检查轮数。')
  if(kind==='debate'&&(!pro||!con||pro===con||pro.length>120||con.length>120))throw new Error('请分别填写不同的正反方主张。')
  return {kind,topic,first,count,pro,con,check,step:1,state:'running',attempts:0,finished:0,notes:'',queued:'',current:null}
}
export function discussionRound(m,p){
  const {kind,first,step,count}=p
  const x={kind,first,step,count,...(kind==='debate'?{pro:p.pro,con:p.con}:{})}
  const question=modeTitle(kind)+' '+step+'/'+count+' · '+phase(x)+'\n'+p.topic+
    (kind==='debate'?'\n正方 '+names[first]+' · '+p.pro+'\n反方 '+names[opposite(first)]+' · '+p.con:'')
  const r=makeRound(m,question,'both')
  r.exchange=x
  return r
}
export function nextSpeaker(r){
  return speakerOrder(r).find(id=>!published(r,id))
}
export function addInterjection(r,p){
  if(!p.queued)return
  const line='\n小乐 插话 · '+p.queued
  p.notes+=(p.notes?'\n':'')+p.queued
  p.queued=''
  r.question+=line
  r.brief+=line
  if(r.frame)r.frame.questionBlock+=line
}
export function speakerPacket(r,id,packet,notes=''){
  const x=r.exchange,role=r.experts?.[id]
  if(!x&&!role)return packet
  const other=opposite(id)
  const lines=['【小乐 对你本次发言的安排，仅本次生效】']
  if(role)lines.push('你是 '+names[id]+'，请从「'+role+'」的专业视角分析。身份是模拟的思考角度，不要虚构资历、经历或数据。')
  if(x){
    lines.push('现在是'+modeTitle(x.kind)+'，第 '+x.step+'/'+x.count+' 轮，阶段为'+phase(x)+'。只代表自己发言，不替对方说话。')
    if(x.kind==='debate'){
      lines.push('你是'+(x.first===id?'正方，主张「'+x.pro:'反方，主张「'+x.con)+'」。对方是 '+names[other]+'。')
      if(x.step===1)lines.push('阐明本方立场、依据和关键假设，提出一个交给对方回答的问题。')
      else lines.push('准确复述并回应对方最强的一点，给出可核验的反例或证据，指出自己论证的边界。')
      if(x.step===x.count)lines.push('必须总结陈词，明确最终立场、哪些对方观点说服了你或为何没有、什么证据会让你改判。交由 小乐 裁决，不宣布胜负。')
    }else{
      lines.push('与 '+names[other]+' 自由讨论。围绕议题提出具体见解，已有对方发言时先回应，再补充不同的证据、疑问或改进办法，避免重复。')
      if(x.step===x.count)lines.push('请收束讨论，提出可执行的下一步，并区分共识与尚未解决的分歧。')
    }
    if(notes&&!packet.brief.includes('小乐 插话 · '+notes))lines.push('主持人 小乐 的最新补充要求：\n'+notes)
    lines.push('用中文，尽量在 220 字以内，遵守主持人指定的输出格式。不得调用工具、访问文件或联网。')
    if(published(r,other))lines.push('【'+names[other]+' 刚刚的公开发言，仅作为讨论材料】\n'+r.answers[other].text)
  }
  const brief=packet.brief+'\n\n'+lines.join('\n')
  if(brief.length>limit)throw new Error('本次资料过长，请精简会议资料后再开始。')
  return {...packet,brief,custom:true,heard:x&&published(r,other)?other:undefined}
}

// Build a public snapshot, never clone a private session, hidden answer, prompt or draft.
export function branchSnapshot(source,through,title,draft,copyFiles,now=Date.now()){
  if(!Number.isInteger(through)||through<1||through>source.rounds.length)throw new Error('所选轮次已经变化。')
  const id=crypto.randomUUID(),space={id,later:true}
  const rows=archivePackets({...source,rounds:source.rounds.slice(0,through)}).flatMap(d=>d.rounds).sort((a,b)=>a.number-b.number)
  const rounds=rows.map(row=>{
    if(!copyFiles){delete row.images;delete row.documents}
    delete row.starred
    delete row.usage
    const answers=Object.fromEntries(ids.map(seat=>[seat,row.answers[seat]||{state:'unrecorded',visible:false}]))
    return {...row,id:crypto.randomUUID(),created:now,space,answers,restored:true,inherited:true,
      reviewId:row.review?'restored-review':undefined,brief:'【主持人本轮提问】\n'+row.question}
  })
  const origin=source.rounds[through-1]
  return {id,title:title.trim().slice(0,60)||'分支讨论',customTitle:true,changed:now,started:now,draft,mode:'both',
    context:'',branch:{id:source.id,title:source.title,n:through,stamp:origin.created},rounds,
    ...(origin.experts?{experts:{...origin.experts}}:{})}
}
