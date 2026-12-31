import {createHash,randomUUID} from 'node:crypto'
import {lstat,readFile,readdir,rename,unlink,writeFile} from 'node:fs/promises'
import {basename,join} from 'node:path'
import {dayName} from './workspace.mjs'
import {ids,minutes,modes,published,publicFlow,validImages,validDocuments,publicDocs,publicSettings} from './web/meeting.mjs'
import {validId} from './engines.mjs'
import {saveTranscript} from './studio-space.mjs'
import {publicUsage} from './web/usage.mjs'

const digest=text=>createHash('sha256').update(text,'utf8').digest('hex')
const isText=(v,max)=>typeof v==='string'&&v.length<=max
const validRoles=roles=>roles===undefined||!!roles&&ids.every(id=>isText(roles[id],64)&&!/[\r\n]/.test(roles[id]))

export function validArchive(body){
  if(!validRoles(body.experts))return false
  const b=body.branch
  if(b!==undefined&&(!b||!validId(b.id)||b.id===body.meetingId||!isText(b.title,200)||!Number.isSafeInteger(b.n)||b.n<1||
    !Number.isSafeInteger(b.stamp)||b.stamp<0))return false
  if(!isText(body.title,200)||!Number.isSafeInteger(body.updated)||body.updated<0||
     body.updated>Date.now()+60000||!Array.isArray(body.rounds))return false
  if(!body.rounds.length)return body.cleared===true&&Number.isSafeInteger(body.created)&&
    body.created>=0&&body.created<=Date.now()+60000
  if(body.cleared!==undefined||body.created!==body.rounds[0]?.created)return false
  let last=0
  return body.rounds.every(r=>{
    if(!r||!Number.isSafeInteger(r.number)||r.number<=last||!Number.isSafeInteger(r.created)||
       r.created<0||r.created>Date.now()+60000||dayName(r.created)!==dayName(body.created)||
       typeof r.mode!=='string'||!Object.hasOwn(modes,r.mode)||typeof r.review!=='boolean'||
       !isText(r.question,6000)||!isText(r.decision,2000)||!r.answers||typeof r.answers!=='object')return false
    if(r.starred!==undefined&&typeof r.starred!=='boolean')return false
    if(!validRoles(r.experts)||r.inherited!==undefined&&r.inherited!==true)return false
    if(r.usage!==undefined&&(r.inherited||!publicUsage(r.usage)))return false
    const x=r.exchange
    if(x!==undefined&&(!x||r.flow||r.review||r.mode!=='both'||!ids.includes(x.first)||!['free','debate'].includes(x.kind)||
      !Number.isInteger(x.count)||x.count>5||!Number.isInteger(x.step)||x.step<1||x.step>x.count||
      x.kind==='debate'&&(x.count<2||!isText(x.pro,120)||!isText(x.con,120))))return false
    if(r.images!==undefined&&(!validImages(r.images)||r.flow||r.review))return false
    if(r.documents!==undefined&&(!validDocuments(r.documents)||r.flow||r.review))return false
    if(r.flow!==undefined){
      const flow=publicFlow(r.flow)
      if(!flow||r.review)return false
      if(flow.kind==='task'){
        if(!ids.includes(r.mode))return false
      }else if(r.mode!==({minutes:'codex',handoff:'codex',assess:'agy',compare:'both'})[flow.kind])return false
      if(['assess','compare'].includes(flow.kind)&&(!Number.isSafeInteger(flow.from)||flow.from<1||flow.from>=r.number))return false
      if(r.mode!=='both'&&Object.keys(r.answers).some(id=>id!==r.mode))return false
    }
    last=r.number
    return Object.keys(r.answers).every(id=>ids.includes(id)&&published(r,id)===true&&
      isText(r.answers[id].text,30000)&&typeof r.answers[id].manual==='boolean')
  })
}

// An edited copy or a pre-existing user file never becomes an overwrite target.
// Keep the ownership / revision marker in a Markdown comment at the end.
export async function inspect(path,id){
  const stat=await lstat(path)
  if(!stat.isFile()||stat.isSymbolicLink()||stat.size>32*1024*1024)return
  const text=await readFile(path,'utf8')
  const tag=/\n<!-- leyou-record ([a-f0-9-]{36}) (\d+) ([a-f0-9]{64}) -->\n$/i.exec(text)
  if(tag&&(!id||tag[1]===id)&&validId(tag[1])&&digest(text.slice(0,tag.index))===tag[3])
    return {id:tag[1],updated:Number(tag[2]),hash:tag[3],content:text.slice(0,tag.index)}
}

// Only these fields belong in the shared directory. Never serialize the
// incoming request, which may also carry a private resume checkpoint.
export function publicRecord(body){
  const {meetingId,title,created,updated,rounds}=body
  if(!rounds.length)return {meetingId,title,created,updated,rounds:[],cleared:true,...publicSettings(body)}
  return {meetingId,title,created,updated,rounds:rounds.map(r=>{
    const {number,created,mode,review,question,decision}=r
    const answers={}
    for(const id of ids)if(published(r,id)){
      const a=r.answers[id]
      answers[id]={state:'done',visible:true,text:a.text,manual:!!a.manual}
    }
    return {number,created,mode,review,question,decision,answers,...(r.images?{images:r.images}:{}),...(r.flow?{flow:publicFlow(r.flow)}:{}),
      ...(r.starred?{starred:true}:{}),...(r.documents?{documents:publicDocs(r.documents)}:{}),...publicSettings(r,true)}
  }),...publicSettings(body)}
}

export async function readBackup(path){
  const stat=await lstat(path)
  if(!stat.isFile()||stat.isSymbolicLink()||stat.size>32*1024*1024)return
  const {format,record,checksum}=JSON.parse(await readFile(path,'utf8'))
  if(format!=='leyou-public-v1'||!validId(record?.meetingId)||!validArchive(record))return
  const safe=publicRecord(record)
  if(digest(JSON.stringify(safe))===checksum)return {record:safe,checksum}
}

async function replaceOwned(dir,path,text,verify){
  const tmp=join(dir,'.leyou-'+randomUUID()+'.tmp')
  try{
    await writeFile(tmp,text,{flag:'wx'})
    if(!await verify())throw new Error('文件正在被修改，请稍后重试。')
    await rename(tmp,path)
  }finally{await unlink(tmp).catch(()=>{})}
}

async function writeBackup(dir,record,preferred){
  const checksum=digest(JSON.stringify(record))
  const text=JSON.stringify({format:'leyou-public-v1',record,checksum},null,2)+'\n'
  const files=(await readdir(dir)).filter(name=>/^会议记录(?:-\d+)?\.json$/i.test(name))
  for(const name of files){
    const path=join(dir,name)
    const old=await readBackup(path).catch(()=>null)
    if(!old||old.record.meetingId!==record.meetingId)continue
    if(old.checksum===checksum)return path
    if(old.record.updated>=record.updated)throw new Error('恢复文件中已有较新的记录，请核对存档。')
    await replaceOwned(dir,path,text,async()=>(await readBackup(path))?.checksum===old.checksum)
    return path
  }
  for(let n=0;;n++){
    const path=join(dir,n===0?preferred:n===1?'会议记录.json':'会议记录-'+n+'.json')
    try{await writeFile(path,text,{flag:'wx'});return path}
    catch(e){if(e.code!=='EEXIST')throw e}
  }
}

async function writeRecord(dir,body){
  const content='\ufeff'+minutes(body,dayName(body.created))+'\n'
  const hash=digest(content)
  const text=content+'\n<!-- leyou-record '+body.meetingId+' '+body.updated+' '+hash+' -->\n'
  const files=(await readdir(dir)).filter(name=>/^会议记录(?:-\d+)?\.md$/i.test(name))
  for(const name of files){
    const path=join(dir,name)
    const old=await inspect(path,body.meetingId)
    if(!old)continue
    if(old.hash===hash)return path
    if(body.updated<=old.updated)throw new Error('磁盘上已有较新的会议记录，请刷新页面后核对。')
    await replaceOwned(dir,path,text,async()=>(await inspect(path,body.meetingId))?.hash===old.hash)
    return path
  }
  for(let n=1;;n++){
    const path=join(dir,n===1?'会议记录.md':'会议记录-'+n+'.md')
    try{await writeFile(path,text,{flag:'wx'});return path}
    catch(e){if(e.code!=='EEXIST')throw e}
  }
}

// Serialize writes across tabs, including simultaneous replies from both seats.
export function archiveWriter(workspace){
  let tail=Promise.resolve()
  return body=>{
    const pending=tail.then(async()=>{
      const dir=await workspace(body.created,body.space)
      const record=publicRecord(body)
      const path=await writeRecord(dir,record)
      await writeBackup(dir,record,basename(path).replace(/\.md$/i,'.json'))
      await saveTranscript(dir,path)
      return path
    })
    tail=pending.catch(()=>{})
    return pending
  }
}
