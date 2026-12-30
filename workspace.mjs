import {homedir} from 'node:os'
import {lstat,mkdir,realpath,readFile,writeFile,rename} from 'node:fs/promises'
import {join,normalize,resolve} from 'node:path'

export const roomRoot=join(homedir(),'Leyou Meetings')
export const slotName=/^(?:[01]\d|2[0-3])-[0-5]\d-[0-5]\d(?:-\d+)?$/

// Use the host calendar, never UTC or a directory supplied by a browser.
export function dayName(timestamp){
  const date=new Date(timestamp)
  if(!Number.isSafeInteger(timestamp)||timestamp<0||!Number.isFinite(date.getTime())||date.getFullYear()>9999)
    throw new Error('会议日期无效。')
  const pad=n=>String(n).padStart(2,'0')
  return [date.getFullYear(),pad(date.getMonth()+1),pad(date.getDate())].join('-')
}

export async function ensureDirectory(path,create=true){
  // Another seat, tab or meeting can be creating this exact folder at the same time.
  if(create)try{await mkdir(path)}catch(e){if(e.code!=='EEXIST')throw e}
  const stat=await lstat(path)
  const canonical=p=>process.platform==='win32'?normalize(p).toLowerCase():normalize(p)
  if(!stat.isDirectory()||stat.isSymbolicLink()||canonical(await realpath(path))!==canonical(path))
    throw new Error('工作区必须是普通目录，不能是文件、链接或目录联接。')
}

export async function prepareWorkspace(timestamp=Date.now(),root=roomRoot){
  const day=dayName(timestamp)
  const parent=resolve(root)
  const cwd=join(parent,day)
  try{
    await ensureDirectory(parent)
    await ensureDirectory(cwd)
    return cwd
  }catch(e){
    if(!e.code)throw e
    throw new Error('无法打开乐游会议室的日期目录，请检查目录权限及同名文件。')
  }
}

function timeName(timestamp){
  const date=new Date(timestamp)
  return [date.getHours(),date.getMinutes(),date.getSeconds()].map(n=>String(n).padStart(2,'0')).join('-')
}

// All browser tabs and both CLI seats go through the same allocator. Keep its
// index outside the shared folders, even when a meeting is deleted in the UI.
export function workspaceResolver(root,indexDir){
  let queue=Promise.resolve()
  async function resolveMeeting(timestamp,space,onlyIfLater,restoredSlot){
    const base=await prepareWorkspace(timestamp,root)
    if(!space)return base  // A pre-upgrade round keeps its original daily folder.
    const file=join(indexDir,dayName(timestamp)+'.json')
    let entries={}
    try{entries=JSON.parse(await readFile(file,'utf8'))}
    catch(e){if(e.code!=='ENOENT')throw new Error('无法读取会议目录记录，请检查本机存储。')}
    if(!entries||typeof entries!=='object'||Array.isArray(entries))throw new Error('会议目录记录格式有误。')
    if(Object.hasOwn(entries,space.id)){
      const slot=entries[space.id]
      if(restoredSlot!==undefined&&slot!==restoredSlot)throw new Error('工作区与原记录不一致，已保留现有目录。')
      if(slot==='')return base
      if(typeof slot!=='string'||!slotName.test(slot))
        throw new Error('本场会议的目录记录格式有误。')
      const folder=join(base,slot)
      await ensureDirectory(folder)
      return folder
    }
    let slot=''
    const reserved=new Set(Object.values(entries))
    // An empty first draft can be abandoned before the first meeting takes place.
    if(onlyIfLater&&!space.later&&!reserved.size)return base
    if(restoredSlot!==undefined){
      if(!slotName.test(restoredSlot)||reserved.has(restoredSlot))throw new Error('恢复目录无效或已属于另一场会议。')
      slot=restoredSlot
      await ensureDirectory(join(base,slot))
    }else if(space.later||reserved.size){
      const clock=timeName(timestamp)
      // Never take over an existing file or directory, even at the same second.
      for(let i=1;;i++){
        slot=i===1?clock:clock+'-'+i
        if(reserved.has(slot))continue
        const folder=join(base,slot)
        try{await mkdir(folder)}catch(e){if(e.code==='EEXIST')continue;throw e}
        await ensureDirectory(folder)
        break
      }
    }
    entries[space.id]=slot
    await mkdir(indexDir,{recursive:true,mode:0o700})
    await writeFile(file+'.tmp',JSON.stringify(entries),{mode:0o600})
    await rename(file+'.tmp',file)
    return join(base,slot)
  }
  // restoredSlot only comes from the local scanner, never from browser input.
  return (timestamp,space,onlyIfLater=false,restoredSlot)=>{
    const result=queue.then(()=>resolveMeeting(timestamp,space,onlyIfLater,restoredSlot))
    queue=result.catch(()=>{})
    return result.catch(e=>{
      if(!e.code)throw e
      throw new Error('无法准备本场会议的工作区，请检查目录和本机存储权限。')
    })
  }
}
