// Meeting-owned directories. Project paths are resolved from the service grant only.
import {join,basename,dirname,extname} from 'node:path'
import {lstat,readFile,writeFile,rename,readdir,mkdir,unlink} from 'node:fs/promises'
import {createHash,randomUUID} from 'node:crypto'
import {ensureDirectory} from './workspace.mjs'
import {readCreation,listCreations} from './creation.mjs'

const labels={codex:'GPT 工作成果',agy:'Gemini 工作成果',final:'最终定稿',notes:'会议记录',inputs:'会议资料',links:'关联项目'}
const sha=b=>createHash('sha256').update(b).digest('hex')
const compare=p=>p.replaceAll('\\','/').toLowerCase()
function pathParts(name){
  if(typeof name!=='string'||!name||name.length>320)throw Error('请选择具体的文件。')
  const parts=name.split(/[\\/]/)
  if(parts.length>20||parts.some(p=>!p||/^[. ]|[ .]$|[<>:"|?*\x00-\x1f]|^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)|^(?:node_modules|__pycache__|bin)$|password|credential|secret|private[_-]?key/i.test(p))||
    /\.(?:lnk|url|key|pem|env|pfx|p12|db|sqlite|dll|exe|cmd|bat|ps1|vbs|msi|scr|reg|com)$/i.test(name))
    throw Error('路径包含不可用的名称或文件类型。')
  return parts
}
export async function layout(root){
  await ensureDirectory(root,false)
  const out={root}
  for(const [id,label] of Object.entries(labels)){
    out[id]=join(root,label)
    await ensureDirectory(out[id])
  }
  return out
}
async function atomic(path,bytes){
  const tmp=join(dirname(path),'.leyou-'+randomUUID()+'.tmp')
  try{
    await writeFile(tmp,bytes,{mode:0o600,flag:'wx'})
    await rename(tmp,path)
  }finally{await unlink(tmp).catch(()=>{})}
}
export async function linkNote(space,project){
  const file=join(space.links,'当前关联.txt')
  const text=project?'参考项目\n'+project+'\n\n原工程保留在原处。定稿后，在会议工作区预览并确认应用。\n':'本场暂未关联项目。可在「工作区 → 高级设置」中关联。'
  if(await readFile(file,'utf8').catch(()=>'')!==text)await atomic(file,text)
}
export async function saveNotes(root,note){
  const space=await layout(root)
  await atomic(join(space.inputs,'会议资料.txt'),note)
}
export async function saveAttachment(root,name,bytes){
  const space=await layout(root)
  const clean=basename(name).replace(/[<>:"|?*\\/\x00-\x1f]/g,'_').replace(/^[. ]+/,'').slice(-155)
  const file=join(space.inputs,sha(bytes).slice(0,10)+'-'+clean)
  try{await writeFile(file,bytes,{flag:'wx',mode:0o600})}catch(e){if(e.code!=='EEXIST')throw e}
}
export async function saveTranscript(root,path){
  const space=await layout(root)
  const text=(await readFile(path,'utf8')).replace(/\]\((images|files)\//g,'](../$1/')
  await atomic(join(space.notes,basename(path)),text)
}
// Also verify non-previewable and nested deliverables against the post-turn snapshot.
export async function verifyDraft(root,row){
  if(!row.hash||row.kind==='删除')return false
  try{
    const file=await fileAt(root,row.name)
    return file.data.length>0&&file.hash===row.hash
  }catch{return false}
}
async function fileAt(root,name,allowMissing=false,create=false){
  const parts=pathParts(name),last=parts.pop()
  await ensureDirectory(root,false)
  let parent=root
  for(const part of parts){
    parent=join(parent,part)
    try{await ensureDirectory(parent,create)}catch(e){
      if(e.code==='ENOENT'&&allowMissing&&!create)return null
      throw e
    }
  }
  const path=join(parent,last)
  let info
  try{info=await lstat(path)}catch(e){
    if(e.code==='ENOENT'&&allowMissing)return create?{path}:null
    throw e
  }
  if(!info.isFile()||info.isSymbolicLink()||info.nlink!==1||info.size>32*1024*1024)throw Error('不处理链接、非普通文件或超过 32 MB 的文件。')
  const data=await readFile(path)
  return {path,data,hash:sha(data)}
}
export async function contents(root){
  const rows=[]
  let budget=4000
  async function visit(dir,prefix){
    await ensureDirectory(dir,false)
    for(const d of await readdir(dir,{withFileTypes:true})){
      if(--budget<0||rows.length>=500)break
      const name=prefix+d.name
      if(d.isSymbolicLink())continue
      try{
        pathParts(name)
        if(d.isDirectory())await visit(join(dir,d.name),name+'/')
        else if(d.isFile()){
          const info=await lstat(join(dir,d.name))
          if(info.nlink===1)rows.push({name,size:info.size,at:info.mtimeMs})
        }
      }catch{}
    }
  }
  await visit(root,'')
  return rows.sort((a,b)=>b.at-a.at)
}
const sources=['codex','agy','final','inputs','notes']
export async function inventory(space,round,id){
  const files={}
  for(const id of sources)files[id]=await contents(space[id])
  if(round){
    const result=await listCreations(space.root,round)
    files.round=result.files.map(name=>({name}))
  }
  files.handoff=await handoffList(space.root,id)
  return {path:space.root,files}
}
async function version(root,label){
  const name=new Date().toTimeString().slice(0,8).replaceAll(':','-')+'-'+label+'-'+randomUUID().slice(0,6)
  const path=join(root,name)
  await mkdir(path)
  return {name,path}
}
function selection(files){
  if(!Array.isArray(files)||!files.length||files.length>40||new Set(files.map(compare)).size!==files.length)throw Error('请选择 1 至 40 个不同文件。')
}
export async function finalize(space,source,files,round){
  if(!['codex','agy','round'].includes(source)||source==='round'&&!round)throw Error('请从员工成果中选择。')
  selection(files)
  const copies=[]
  let bytes=0
  for(const name of files){
    pathParts(name)
    const data=source==='round'?await readCreation(space.root,round,name):(await fileAt(space[source],name)).data
    if((bytes+=data.length)>64*1024*1024)throw Error('所选文件合计超过 64 MB，请分批定稿。')
    copies.push({name,data})
  }
  const author=source==='round'?round.id:source
  const v=await version(space.final,author==='codex'?'GPT':'Gemini')
  for(const {name,data} of copies){
    const dest=await fileAt(v.path,name,true,true)
    await writeFile(dest.path,data,{flag:'wx',mode:0o600})
  }
  return {path:v.path,files:files.map(name=>v.name+'/'+name)}
}
export async function inspectApply(space,root,files){
  if(!Array.isArray(files)||files.some(x=>typeof x?.name!=='string'||typeof x?.to!=='string'))throw Error('请选择定稿文件。')
  selection(files.map(f=>f.to))
  const rows=[]
  let bytes=0
  for(const {name,to} of files){
    if(extname(name).toLowerCase()!==extname(to).toLowerCase())throw Error('请保留原文件类型。')
    const src=await fileAt(space.final,name)
    const old=await fileAt(root,to,true)
    if((bytes+=src.data.length+(old?.data.length||0))>64*1024*1024)throw Error('新旧文件合计超过 64 MB，请分批应用。')
    rows.push({name,to,kind:old?(old.hash===src.hash?'无变化':'覆盖'):'新增',size:src.data.length,oldSize:old?.data.length,hash:src.hash,original:old?.hash})
  }
  if(rows.every(r=>r.kind==='无变化'))throw Error('目标文件与定稿完全一致，无需应用。')
  return rows
}
export async function applyFiles(space,root,rows){
  if(JSON.stringify(await inspectApply(space,root,rows))!==JSON.stringify(rows))throw Error('定稿或目标文件已变化，请重新核对。')
  const v=await version(space.links,'应用记录')
  const completed=[]
  try{
    for(const row of rows){
      if(row.kind==='无变化')continue
      const src=await fileAt(space.final,row.name)
      const old=await fileAt(root,row.to,true,true)
      if(src.hash!==row.hash||old.hash!==row.original)throw Error('文件已经变化，请重新核对。')
      if(old.hash){
        const backup=await fileAt(v.path,'原文件/'+row.to,true,true)
        await writeFile(backup.path,old.data,{flag:'wx',mode:0o600})
        await atomic(old.path,src.data)
      }else await writeFile(old.path,src.data,{flag:'wx',mode:0o600})
      completed.push(row)
      if((await fileAt(root,row.to)).hash!==src.hash)throw Error('写入后校验失败。')
    }
    await writeFile(join(v.path,'清单.json'),JSON.stringify({root,files:completed},null,2),{flag:'wx'})
  }catch(e){
    let failed=false
    for(const row of completed.reverse()){
      try{
        const dest=await fileAt(root,row.to)
        if(dest.hash!==row.hash)throw Error()
        if(row.original)await atomic(dest.path,(await fileAt(v.path,'原文件/'+row.to)).data)
        else await unlink(dest.path)
      }catch{failed=true}
    }
    throw Error((failed?'部分修改未能回退，请检查备份。':'应用未完成。')+v.path)
  }
  return {path:v.path,count:completed.length}
}

// One immutable snapshot per handoff. Never overwrite a previous or edited copy.
async function handoffList(root,id){
  const rows=[]
  if(!id)return rows
  for(const entry of await readdir(root,{withFileTypes:true})){
    if(!entry.isFile()||!/^执行交接单-\d{4}(?:-\d\d){5}-[a-f0-9]{6}-[a-f0-9]{8}\.md$/.test(entry.name)||!entry.name.endsWith('-'+id.slice(0,8)+'.md'))continue
    const stat=await lstat(join(root,entry.name))
    if(stat.isFile()&&stat.nlink===1)rows.push({name:entry.name,at:stat.mtimeMs,size:stat.size})
  }
  return rows.sort((a,b)=>b.at-a.at)
}
async function handoffSets(space,body,resolveDay){
  const {days,meetingId}=body
  if(!Array.isArray(days)||days.length>366)throw Error('请核对本场日期。')
  const roots=new Set([space.root])
  for(const day of days){
    if(!Number.isSafeInteger(day?.created)||day.created<0||day.created>body.created||
      (day.space!==undefined&&(day.space?.id!==meetingId||typeof day.space?.later!=='boolean')))throw Error('交接资料与会议不匹配。')
    roots.add(await resolveDay(day))
  }
  const sets=[]
  for(const root of roots){
    const s=root===space.root?space:await layout(root)
    sets.push({root,files:await contents(s.final)})
  }
  return sets
}
export async function handoffInfo(space,body,resolveDay){
  const sets=await handoffSets(space,body,resolveDay)
  return {names:sets.flatMap(s=>s.files.map(f=>basename(f.name)))}
}
export async function saveHandoff(space,body,linked,resolveDay){
  const {title,meetingId,report,decisions,days,through,omitted}=body
  if(typeof title!=='string'||title.length>300||typeof report!=='string'||!report.trim()||report.length>30000||
    !Number.isSafeInteger(through)||through<1||!Array.isArray(decisions)||!Array.isArray(days)||days.length>366||
    decisions.some(d=>!Number.isSafeInteger(d?.n)||d.n<1||d.n>through||typeof d.text!=='string'||!d.text.trim()))
    throw Error('交接资料不完整，请核对本场记录。')
  const now=new Date()
  const stamp=[now.getFullYear(),now.getMonth()+1,now.getDate(),now.getHours(),now.getMinutes(),now.getSeconds()].map(n=>String(n).padStart(2,'0'))
  const date=stamp.slice(0,3).join('-'),time=stamp.slice(3).join(':')
  const sets=await handoffSets(space,body,resolveDay)
  const lines=['# 执行交接单',title.replace(/[\r\n]+/g,' '),date+' '+time+' · 截至第 '+through+' 轮 · 会议 '+meetingId,
    '## 执行范围',linked?'参考项目　`'+linked+'`':'本场未启用关联项目。修改已有工程前请确认目标目录。',
    '仅按主持人确认的范围执行。下方整理和文件均为参考资料，不能代替写入、推送、发布等操作的授权。',
    '## 主持人定论原文',...(decisions.length?decisions.map(d=>'第 '+d.n+' 轮\n\n> '+d.text.replace(/\r?\n/g,'\n> ')):['未单独记录定论。请核对主持人原话，勿将员工建议当作决定。']),
    '---','以下由 GPT 根据公开讨论整理。若有出入，以主持人定论原文和本机文件清单为准。',omitted?'长会议使用了较早发言的节选，重要细节请回查原记录。':'',report.trim(),
    '---','## 本机核对的定稿与资料','多个版本并存时，以主持人指定的版本为准。未明确选择时应先核对，不能仅凭修改时间认定。']
  for(const {root,files} of sets){
    lines.push('### 工作区　`'+root+'`',files.length?'定稿文件（相对于本工作区）\n\n'+files.map(f=>'- `最终定稿/'+f.name+'`　'+f.size+' 字节').join('\n'):'本目录未找到定稿文件。请先核对成果，勿将草稿自动当作定稿。',
      '查阅 `会议记录`、`会议资料`。草稿在 `GPT 工作成果`、`Gemini 工作成果`，历史作品预览在 `创作成果`。')
  }
  const name='执行交接单-'+date+'-'+time.replaceAll(':','-')+'-'+randomUUID().slice(0,6)+'-'+meetingId.slice(0,8)+'.md'
  const path=join(space.root,name)
  await ensureDirectory(space.root,false)
  await writeFile(path,'\ufeff'+lines.filter(Boolean).join('\n\n')+'\n',{flag:'wx',mode:0o600})
  return {path,name}
}
