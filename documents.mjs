import {pythonPath} from './python-path.mjs'
import {createHash} from 'node:crypto'
import {spawn} from 'node:child_process'
import {lstat,readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {ensureDirectory} from './workspace.mjs'
import {validId} from './engines.mjs'
import {docExtension,validDocuments,maxDocuments,maxDocBytes,maxBatchBytes,maxDocChars} from './web/meeting.mjs'

const python=pythonPath()
const script=fileURLToPath(new URL('./extract-document.py',import.meta.url))
const keyOf=(bytes,name)=>createHash('sha256').update(bytes).digest('hex')+'.'+docExtension(name)
const pending=new Map()
export function decodeText(bytes){
  const encodings=bytes[0]===255&&bytes[1]===254?['utf-16le']:
    bytes[0]===254&&bytes[1]===255?['utf-16be']:['utf-8','gb18030']
  let text
  for(const enc of encodings){
    try{text=new TextDecoder(enc,{fatal:true}).decode(bytes);break}catch{}
  }
  if(text===undefined)throw new Error('文字编码无法识别，请另存为 UTF-8。')
  if(/[\x00-\x08\x0e-\x1f]/.test(text))throw new Error('请选择有效的文本文件。')
  text=text.replace(/\r\n?/g,'\n').trim()
  if(!text)throw new Error('没有可提取的正文，请检查文档。')
  if(text.length>maxDocChars)throw new Error('文档超过 4.8 万字，请拆分后再添加。')
  return text
}

function extract(bytes,key){
  if(/\.(txt|md|csv)$/.test(key))return decodeText(bytes)
  // Both seats often ask for the same text at once. Share only in-flight work.
  if(pending.has(key))return pending.get(key)
  const job=new Promise((resolve,reject)=>{
    const child=spawn(python,['-I','-B','-X','utf8',script,key.slice(65)],{windowsHide:true,stdio:['pipe','pipe','ignore']})
    let output=''
    const timer=setTimeout(()=>child.kill(),25000)
    child.on('error',()=>reject(new Error('请按 README.md 配置 Python 文档依赖，或另存为文本。')))
    child.stdout.setEncoding('utf8').on('data',chunk=>{
      output+=chunk
      if(output.length>500000)child.kill()
    })
    child.once('close',()=>{
      clearTimeout(timer)
      let result
      try{result=JSON.parse(output)}catch{}
      if(result?.text)resolve(result.text)
      else reject(new Error(result?.error||'文档解析失败或超时，请尝试拆分或另存。'))
    })
    child.stdin.on('error',()=>{})
    child.stdin.end(bytes)
  }).finally(()=>pending.delete(key))
  pending.set(key,job)
  return job
}

async function folder(cwd,owner,create){
  if(!validId(owner))throw new Error('文档所属的会议编号无效。')
  const root=join(cwd,'files'),dir=join(root,owner)
  await ensureDirectory(root,create)
  await ensureDirectory(dir,create)
  return dir
}
async function checkedBytes(dir,{name,key}){
  const file=join(dir,key)
  const stat=await lstat(file)
  if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1||stat.size>maxDocBytes)
    throw new Error('原文件类型或大小已改变。')
  const bytes=await readFile(file)
  if(keyOf(bytes,name)!==key)throw new Error('原文件已被修改，请重新添加。')
  return bytes
}
async function parse(items){
  const docs=[]
  let size=0
  for(const {name,key,bytes} of items){
    let text
    try{text=await extract(bytes,key)}catch(e){throw new Error(name+' · '+e.message)}
    if((size+=text.length)>maxDocChars)throw new Error('本轮文档合计超过 4.8 万字，请分轮发送。')
    docs.push({name,key,text})
  }
  return docs
}
export async function prepareDocuments(files,cwd,owner){
  if(!Array.isArray(files)||!files.length||files.length>maxDocuments)throw new Error('每轮最多 4 份文档。')
  let total=0
  const items=files.map(raw=>{
    const {name,data}=raw||{}
    if(!docExtension(name)||typeof data!=='string'||!data.length||data.length>Math.ceil(maxDocBytes/3)*4)
      throw new Error('文档格式不支持或超过 12 MB。')
    const bytes=Buffer.from(data,'base64')
    if(bytes.toString('base64')!==data||(total+=bytes.length)>maxBatchBytes)throw new Error('文档数据不完整或总大小超过 16 MB。')
    return {name,key:keyOf(bytes,name),bytes}
  })
  if(!validDocuments(items))throw new Error('请检查文档文件名，文件名最长 180 个字符。')
  const docs=await parse(items)
  if(cwd){
    const dir=await folder(cwd,owner,true)
    for(const item of items){
      try{await writeFile(join(dir,item.key),item.bytes,{flag:'wx',mode:0o600})}
      catch(e){
        if(e.code!=='EEXIST')throw e
        await checkedBytes(dir,item)
      }
    }
  }
  return docs
}

export async function readDocuments(cwd,owner,docs,original=false){
  if(!validDocuments(docs)||original&&docs.length!==1)throw new Error('文档引用无效。')
  try{
    const dir=await folder(cwd,owner,false),items=[]
    let total=0
    for(const {name,key} of docs){
      const bytes=await checkedBytes(dir,{name,key})
      if((total+=bytes.length)>maxBatchBytes)throw new Error('文档总大小超过 16 MB。')
      items.push({name,key,bytes})
    }
    return original?items[0].bytes:await parse(items)
  }catch(e){
    if(e.code)throw new Error('未找到原文件，请检查本场会议的 files 目录。')
    throw e
  }
}
