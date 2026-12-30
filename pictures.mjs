import {createHash} from 'node:crypto'
import {lstat,readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {ensureDirectory} from './workspace.mjs'
import {validImages,maxImages,maxImageBytes,maxBatchBytes} from './web/meeting.mjs'

export const mime={png:'image/png',jpg:'image/jpeg',webp:'image/webp'}
function pictureKey(bytes){
  if(!bytes.length||bytes.length>maxImageBytes)throw new Error('单张图片大小须在 8 MB 以内。')
  const hex=(offset,n)=>bytes.subarray(offset,offset+n).toString('hex')
  const kind=bytes.length>=45&&hex(0,8)==='89504e470d0a1a0a'&&hex(12,4)==='49484452'&&
    hex(bytes.length-8,8)==='49454e44ae426082'?'png':
    bytes.length>16&&hex(0,3)==='ffd8ff'&&bytes.readUInt16BE(bytes.length-2)===0xffd9?'jpg':
    bytes.length>=30&&hex(0,4)==='52494646'&&bytes.readUInt32LE(4)+8===bytes.length&&
    hex(8,7)==='57454250565038'?'webp':null
  if(!kind)throw new Error('图片损坏或格式不支持。请使用 PNG、JPEG 或 WebP。')
  return createHash('sha256').update(bytes).digest('hex')+'.'+kind
}

// Only the server chooses the path. The opaque key also detects replacement
// between the upload and a later preview, retry or explicit invitation.
async function imageDirectory(cwd,owner,create){
  if(typeof owner!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(owner))
    throw new Error('图片所属的会议编号无效。')
  const root=join(cwd,'images'),dir=join(root,owner)
  await ensureDirectory(root,create)
  await ensureDirectory(dir,create)
  return dir
}

async function checkedFile(dir,key){
  const path=join(dir,key)
  const stat=await lstat(path)
  if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1||stat.size>maxImageBytes)throw new Error('图片文件类型或大小不符合要求。')
  const bytes=await readFile(path)
  if(pictureKey(bytes)!==key)throw new Error('图片文件已更改，请重新选择。')
  return {path,bytes,type:mime[key.split('.')[1]]}
}

export async function savePictures(cwd,owner,files){
  if(!Array.isArray(files)||!files.length||files.length>maxImages)throw new Error('每轮可发送 1 至 6 张图片。')
  let size=0
  const items=files.map(raw=>{
    if(typeof raw!=='string'||raw.length>Math.ceil(maxImageBytes/3)*4)throw new Error('单张图片最大 8 MB。')
    const bytes=Buffer.from(raw,'base64')
    if(bytes.toString('base64')!==raw)throw new Error('图片数据不完整。')
    if((size+=bytes.length)>maxBatchBytes)throw new Error('每轮图片总大小不能超过 16 MB。')
    return {bytes,key:pictureKey(bytes)}
  })
  const dir=await imageDirectory(cwd,owner,true)
  for(const {bytes,key} of items){
    try{await writeFile(join(dir,key),bytes,{flag:'wx',mode:0o600})}
    catch(e){
      if(e.code!=='EEXIST')throw e
      await checkedFile(dir,key)
    }
  }
  return items.map(i=>i.key)
}

export async function readPictures(cwd,owner,keys){
  if(!validImages(keys))throw new Error('无效的图片引用。')
  try{
    const dir=await imageDirectory(cwd,owner,false),result=[]
    let size=0
    for(const key of keys){
      const item=await checkedFile(dir,key)
      if((size+=item.bytes.length)>maxBatchBytes)throw new Error('每轮图片总大小不能超过 16 MB。')
      result.push(item)
    }
    return result
  }catch(e){
    if(e.code)throw new Error('找不到原图或无法读取，请检查本场会议的 images 目录。')
    throw e
  }
}
