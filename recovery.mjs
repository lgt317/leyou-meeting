import {lstat,readdir,realpath} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {randomUUID} from 'node:crypto'
import {inspect,readBackup,validArchive} from './archive.mjs'
import {dayName,slotName} from './workspace.mjs'
import {ids,minutes,modes,validImages,validDocuments,publicSettings} from './web/meeting.mjs'
import {conversation} from './sessions.mjs'

// Only accept the application's intact Markdown exports. In particular, a file
// with a matching name alone is not a meeting. Check the round trip as well.
async function readMarkdown(path,day){
  const file=await inspect(path)
  if(!file)return
  const parts=file.content.slice(0,-1).split('\n\n## 第 ')
  const header=parts.shift()
  const title=header.match(/^\ufeff# (.+)\n/)?.[1]
  const settings=/\n<!-- leyou-discussion (\S+) -->$/.exec(header)
  const rounds=[]
  for(const part of parts){
    const head=/^(\d+) 轮 · (.+?) · (\d\d:\d\d:\d\d)( ★)?\n\n\*\*主持人 · 小乐\*\*\n\n/.exec(part)
    if(!head)return
    const review=head[2]==='互相印证'
    const kind=({'执行交接单':'handoff','会议纪要':'minutes','二号评审':'assess','交叉印证':'compare','委派任务':'task'})[head[2]]
    const exchange=head[2]==='自由讨论'||head[2]==='辩论模式'
    const mode=kind?({handoff:'codex',minutes:'codex',assess:'agy',compare:'both',task:part.slice(head[0].length).startsWith('GPT 负责')?'codex':'agy'})[kind]:review||exchange?'both':Object.keys(modes).find(key=>modes[key]===head[2])
    const r={number:Number(head[1]),created:new Date(day+'T'+head[3]).getTime(),mode,review,decision:'',answers:{}}
    if(head[4])r.starred=true
    const fields=part.slice(head[0].length).split(/\n\n(### (?:员工一号 · GPT|员工二号 · Gemini)(?:（手动录入）)?|### 主持人定论)\n\n/)
    r.question=fields.shift()
    const files=r.question.lastIndexOf('\n\n[附件 1 · ')
    if(files>=0){
      const docs=r.question.slice(files+2).split('\n').map((line,i)=>{
        const link=/^\[附件 (\d+) · (.+)\]\(files\/([a-f0-9-]+)\/([a-f0-9]{64}\.\w+)\)$/i.exec(line)
        if(link&&Number(link[1])===i+1&&link[3]===file.id)return {name:link[2].replace(/\\([\[\]])/g,'$1'),key:link[4]}
      })
      if(validDocuments(docs)){r.documents=docs;r.question=r.question.slice(0,files)}
    }
    const tail=r.question.lastIndexOf('\n\n![图片 1](images/')
    if(tail>=0){
      const links=r.question.slice(tail+2).split('\n')
      const keys=links.map((line,i)=>{
        const start='![图片 '+(i+1)+'](images/'+file.id+'/'
        return line.startsWith(start)&&line.endsWith(')')?line.slice(start.length,-1):null
      })
      if(validImages(keys)){
        r.images=keys
        r.question=r.question.slice(0,tail)
      }
    }
    if(kind){
      r.flow={kind}
      if(kind==='assess')r.flow.from=Number(/^请 Gemini 独立评审第 (\d+) 轮纪要/.exec(r.question)?.[1])
      if(kind==='compare')r.flow.from=Number(/^请双方交叉印证第 \d+ 轮纪要和第 (\d+) 轮评审/.exec(r.question)?.[1])
    }
    for(let i=0;i<fields.length;i+=2){
      const label=fields[i],text=fields[i+1]
      if(label==='### 主持人定论')r.decision=text
      else r.answers[label.includes('GPT')?'codex':'agy']={state:'done',visible:true,text,manual:label.includes('手动录入')}
    }
    rounds.push(r)
  }
  const record={meetingId:file.id,title,created:rounds[0]?.created,updated:file.updated,rounds}
  if(settings){
    const meta=JSON.parse(decodeURIComponent(settings[1]))
    if(!meta.settings||!Array.isArray(meta.rows)||meta.rows.length!==rounds.length)return
    Object.assign(record,publicSettings(meta.settings))
    rounds.forEach((r,i)=>Object.assign(r,publicSettings(meta.rows[i],true)))
  }
  if(!rounds.length){
    record.cleared=true
    record.created=new Date(day+'T00:00:00').getTime()
  }
  if(validArchive(record)&&'\ufeff'+minutes(record,day)+'\n'===file.content)return record
}

async function directory(path){
  const stat=await lstat(path)
  if(!stat.isDirectory()||stat.isSymbolicLink()||(await realpath(path)).toLowerCase()!==resolve(path).toLowerCase())
    throw new Error('工作区目录无效。')
  return readdir(path,{withFileTypes:true})
}

// Scan only the configured root's date and time folders. Never accept a path
// from a restored document or from an HTTP request.
export async function scanRecords(root){
  const groups=new Map()
  let skipped=0,days
  try{days=await directory(root)}catch(e){
    if(e.code==='ENOENT')return {meetings:[],skipped}
    throw new Error('无法读取本机会议目录。')
  }
  async function readFolder(dir,day,slot=''){
    const files=await directory(dir)
    for(const file of files){
      const path=join(dir,file.name)
      if(!slot&&file.isDirectory()&&slotName.test(file.name)){
        try{await readFolder(path,day,file.name)}catch{skipped++}
      }
      if(!file.isFile()||!/^会议记录(?:-\d+)?\.(json|md)$/i.test(file.name))continue
      try{
        const json=/\.json$/i.test(file.name)
        const record=json?(await readBackup(path))?.record:await readMarkdown(path,day)
        if(!record||dayName(record.created)!==day){skipped++;continue}
        if(!groups.has(record.meetingId))groups.set(record.meetingId,new Map())
        const byDay=groups.get(record.meetingId),old=byDay.get(day)
        if(!old||old.record.updated<record.updated||(old.record.updated===record.updated&&json&&!old.json))
          byDay.set(day,{day,slot,dir,record,json})
      }catch{skipped++}
    }
  }
  for(const f of days)if(f.isDirectory()&&/^\d{4}-\d\d-\d\d$/.test(f.name)){
    try{await readFolder(join(root,f.name),f.name)}catch{skipped++}
  }
  const meetings=[]
  for(const [id,byDay] of groups){
    // Resolve the latest revision first, including days emptied by a round deletion.
    const parts=[...byDay.values()].filter(p=>!p.record.cleared).sort((a,b)=>a.record.created-b.record.created)
    if(!parts.length)continue
    const recent=parts.reduce((a,b)=>a.record.updated>b.record.updated?a:b)
    const numbers=parts.flatMap(p=>p.record.rounds.map(r=>r.number)).sort((a,b)=>a-b)
    if(numbers.some((n,i)=>n!==i+1)){skipped++;continue}
    meetings.push({id,title:recent.record.title,updated:recent.record.updated,count:numbers.length,
      start:parts[0].day,end:parts.at(-1).day,parts})
  }
  return {meetings:meetings.sort((a,b)=>b.updated-a.updated),skipped}
}

export async function restoreRecord(item,workspace,sessionDir){
  const {id,title,updated,parts}=item
  const rounds=[]
  for(const {slot,record,dir} of parts){
    const space=slot?{id,later:true}:undefined
    const path=await workspace(record.created,space,false,slot||undefined)
    if(path!==dir)throw new Error('文件位置已改变，请重新扫描。')
    for(const row of record.rounds){
      const answers={}
      for(const key of ids)answers[key]=row.answers[key]||{state:'unrecorded',visible:false}
      rounds.push({...row,id:randomUUID(),space,workspace:path,answers,restored:true,
        reviewId:row.review?'restored-review':undefined,brief:'【主持人本轮提问】\n'+row.question})
    }
  }
  rounds.sort((a,b)=>a.number-b.number)
  const links={}
  for(const key of ids){
    const link=await conversation(sessionDir,id,key).recover(rounds)
    if(link)links[key]=link
  }
  const latest=parts.reduce((a,b)=>a.record.updated>b.record.updated?a:b).record
  return {id,title,changed:updated,recordChanged:updated,started:rounds[0].created,...publicSettings(latest),
    mode:rounds.findLast(r=>!r.flow)?.mode||'both',draft:'',context:'',rounds,links}
}
