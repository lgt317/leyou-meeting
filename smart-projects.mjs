// The trusted parent is provisioned locally. No HTTP endpoint can broaden it.
import {realpath,lstat,readdir,readFile,writeFile,mkdir,rename,unlink} from 'node:fs/promises'
import {join,resolve,parse,relative,isAbsolute,basename} from 'node:path'
import {randomUUID,createHash} from 'node:crypto'
import {homedir} from 'node:os'

const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/g,'')
const same=(a,b)=>relative(a,b)===''
const hash=s=>createHash('sha256').update(s).digest('hex')
const configFile=dir=>join(dir,'project-library.json')
const ignore=/^(?:[._]|node_modules$|__pycache__$|dist$|bin$|build$|public$|src$|web$|docs$|desktop$|assets$|vendor$|target$|temp$|output$|cache$|发布|备份|实测|测试$|清理$|新建文件夹|.*(?:backup|备份|[._-]release)$)/i
const marker=/^(?:\.git|package\.json|pyproject\.toml|Cargo\.toml|go\.mod|index\.html?|server\.mjs|.*\.(?:sln|csproj|xcodeproj|uproject)|project\.config\.json)$/i
async function identity(path){
  const st=await lstat(path,{bigint:true})
  if(!st.isDirectory()||st.isSymbolicLink()||!same(await realpath(path),resolve(path)))throw Error('项目目录包含链接或已移动。')
  return [st.dev,st.ino,st.birthtimeNs].join(':')
}
export async function authorizeLibrary(dir,root,aliases={}){
  if(!isAbsolute(root)||same(root,parse(root).root)||same(root,homedir()))throw Error('请选择具体的开发目录。')
  await mkdir(dir,{recursive:true})
  const entry={root,identity:await identity(root),aliases}
  await writeFile(configFile(dir),JSON.stringify(entry),{flag:'wx',mode:0o600})
}
async function scan(config){
  const list=[]
  let budget=900
  async function entries(parent){
    if(--budget<0)return []
    return readdir(parent,{withFileTypes:true}).catch(()=>[])
  }
  async function walk(parent,depth,children){
    for(const d of children){
      if(!d.isDirectory()||d.isSymbolicLink()||ignore.test(d.name))continue
      const root=join(parent,d.name)
      const rel=relative(config.root,root)
      const aliases=Object.hasOwn(config.aliases||{},rel)?config.aliases[rel]:[]
      const sub=await entries(root)
      const project=aliases.length||sub.some(child=>marker.test(child.name))||depth===1&&basename(parent)==='软件开发'
      if(project){
        const names=new Set([d.name,...aliases])
        const base=d.name.replace(/[-_ ]?v\d+(?:\.\d+)*$/i,'')
        if(base!==d.name)names.add(base)
        list.push({rel,root,names:[...names].map(normalize).filter(n=>n.length>=2),id:hash(rel)})
      }else if(depth<2 && sub.length)await walk(root,depth+1,sub)
    }
  }
  await walk(config.root,0,await entries(config.root))
  return list
}
function matches(list,raw){
  const source=raw.split(/\n\n【引用 · 第 |(?:^|\n)参考素材目录：/)[0].replace(/^\s*>.*$/gm,'').replace(/```[\s\S]*?```/g,'').normalize('NFKC').toLowerCase()
  const offsets=[]
  for(let i=0;i<source.length;i++)if(!/\s/.test(source[i]))offsets.push(i)
  const s=normalize(source)
  const hits=[]
  for(const item of list)for(const name of item.names){
    for(let pos=s.indexOf(name);pos>=0;pos=s.indexOf(name,pos+name.length)){
      const end=pos+name.length
      if(/^[a-z0-9]/.test(name)&&/[a-z0-9]/.test(source[offsets[pos]-1]||''))continue
      if(/[a-z0-9]$/.test(name)&&/^(?:[a-z0-9]|\.\d)/.test(source.slice(offsets[end-1]+1,offsets[end-1]+3)))continue
      hits.push({name,item,pos,end})
      if(hits.length>512)throw Error('提到的项目过多，请简化本轮任务。')
    }
  }
  // A qualified mention wins only over shorter names at the same location.
  const best=hits.filter(a=>!hits.some(b=>a.name!==b.name&&a.pos>=b.pos&&a.end<=b.end))
  const items=[...new Set(best.map(b=>b.item))]
  const keys=[...new Set(best.map(b=>b.name))]
  return {items,key:keys.length===1?keys[0]:null}
}

function projectIntent(raw){
  const text=normalize(raw.split(/\n\n【引用 · 第 |(?:^|\n)参考素材目录：/)[0].replace(/^\s*>.*$/gm,'')).replace(/^@?(?:gpt|gemini|[一二12]号)[,，:：]?/,'')
  if(/本场(?:创作)?(?:目录|成果)|不改项目|只做效果图|另外做|新建项目|另起|换个话题/.test(text))return 'local'
  const edit=/修改|更换|换掉|替换|更改|更新|改成|改为|改下|改一下|改一改|调整|改好|优化|修复|修好|改过|改动|应用到|部署|推送|提交|打包|重新编译|重构|改.{0,6}(?:图标|logo|代码|文件)|代码|源码|工作目录|项目目录|[写读]入权限|运行测试|跑测试|撤销|回滚|改版|fix|update|replace/.test(text)
  if(edit&&/(?:另一个|其他项目|别的项目|换个项目|另外一个)|(?:修改|替换|更新|优化|修复|更换|改一下)(?!这个|那个|之前|上次|刚才|原来|当前|一下|好|它的|他的|她的|项目的|页面的|应用的)[\p{L}\d_-]{2,}(?:项目|网站|系统|平台|商城|小程序|客户端|的(?:logo|图标|代码))/u.test(text))return 'ask'
  if(/(?:设计|制作|生成|画|做|创建|写)(?:一|几|个|张|份|新的|[0-9])/.test(text)&&!edit)return 'local'
  if(edit)return 'edit'
  if(/^(?:好[的啊]?|可以|行|就这样|对|确认|开始|试试|来吧)[。!！吗？?]*$|接着|继续|再(?:改|试|来|调|做|检查|看看|测|跑)|刚才|上次|这版|原来的|还有问题|还没好|之前的|这一版|还是不|按你说的|能执行|现在.{0,10}(?:好了吗|行了吗|可以了|能用)|换成|改回|大一点|小一点|放大|缩小|换个颜色|检查一下|测试一下|这次|^(?:那就|把它|就用|改|换|重试|执行|这样|试一下|颜色|字体|尺寸)/.test(text))return 'follow'
  return 'local'
}
function projectList(list,recent,prior){
  const priority=new Map()
  if(prior?.id)priority.set(prior.id,100)
  if(Array.isArray(recent))for(const [i,line] of recent.slice(0,8).entries()){
    if(typeof line!=='string')continue
    for(const entry of matches(list,line.slice(0,300)).items)if(!priority.has(entry.id))priority.set(entry.id,90-i)
  }
  return list.map(({id,rel})=>({id,rel,label:basename(rel),rank:priority.get(id)??0})).sort((a,b)=>b.rank-a.rank||a.rel.localeCompare(b.rel,'zh-CN'))
}

export function smartProjects(dir){
  const targets=new Map()
  let cache,until=0
  async function library(){
    if(!dir)return null
    try{return JSON.parse(await readFile(configFile(dir),'utf8'))}
    catch(e){if(e.code==='ENOENT')return null;throw Error('无法读取智能项目识别设置。')}
  }
  const enabled=(mode,c)=>!!(mode.local&&mode.smart!==false&&c)
  async function verify(c){
    if(!c||await identity(c.root)!==c.identity)throw Error('授权开发目录已经改变，请重新核对。')
  }
  async function match(mode,{text,choice,remember,refresh,prior,pick,browse,recent}){
    const c=await library()
    if(!enabled(mode,c))throw Error('当前会议未开启智能项目识别。')
    if(typeof text!=='string'||text.length>32000)throw Error('请缩短任务描述。')
    await verify(c)
    if(refresh||!cache||until<Date.now()){
      cache=scan(c)
      until=Date.now()+30000
    }
    const list=await cache
    const menu=()=>({menu:projectList(list,recent,prior)})
    if(browse)return menu()
    if(pick==='local')return {target:null,manual:true}
    let {items,key}=matches(list,text)
    let continued=false
    if(pick){
      items=list.filter(item=>item.id===pick)
      if(items.length!==1)throw Error('选中的项目已更改，请重新选择。')
      key=null
    }else if(!items.length){
      if(choice)throw Error('项目已变化，请重新发送。')
      const intent=projectIntent(text)
      if(intent==='local')return {target:null}
      if(intent==='ask')return menu()
      const previous=prior&&list.find(item=>item.id===prior.id)
      if(!previous)return intent==='edit'||prior?menu():{target:null}
      items=[previous]
      continued=true
    }
    const pref=key&&join(dir,'project-choices',hash(c.identity+key)+'.json')
    const saved=pref&&!refresh&&!choice?await readFile(pref,'utf8').then(JSON.parse).catch(()=>null):null
    let item=choice?items.find(p=>p.id===choice):items.length===1?items[0]:items.find(p=>p.id===saved?.id)
    if(choice&&!item)throw Error('所选项目不在本轮候选中。')
    if(item&&saved&&saved.identity!==await identity(item.root))item=null
    if(!item)return {choices:items.map(({id,rel})=>({id,rel})),key}
    const stamp=await identity(item.root)
    const seal=hash([mode.grant,c.identity,item.id,stamp].join(':'))
    if(continued&&prior.seal!==seal)return menu()
    if(choice&&pref){
      await mkdir(join(dir,'project-choices'),{recursive:true,mode:0o700})
      if(remember===true){
        const tmp=pref+'.'+randomUUID()
        await writeFile(tmp,JSON.stringify({id:item.id,identity:stamp}),{flag:'wx',mode:0o600})
        await rename(tmp,pref)
      }else await unlink(pref).catch(e=>{if(e.code!=='ENOENT')throw e})
    }
    const ref=hash([mode.grant,item.rel,stamp,c.identity].join('\0'))
    targets.set(ref,{grant:mode.grant,root:item.root,rel:item.rel,identity:stamp,base:c.identity})
    if(targets.size>1024)targets.delete(targets.keys().next().value)
    return {target:{ref,rel:item.rel,root:item.root,name:basename(item.root),hint:{id:item.id,seal}},continued,manual:!!pick,remembered:!!(saved&&items.length>1)}
  }
  async function resolveTarget(mode,ref){
    if(ref===undefined)return mode
    const dest=targets.get(ref),c=await library()
    if(!enabled(mode,c)||!dest||dest.grant!==mode.grant||c.identity!==dest.base)throw Error('项目选择已失效，请重新发送。')
    await verify(c)
    if(!same(join(c.root,dest.rel),dest.root)||await identity(dest.root)!==dest.identity)throw Error('项目目录已变化，请重新选择。')
    return {...mode,root:dest.root,identity:dest.identity,local:false,matched:true,github:false}
  }
  return {library,enabled,match,resolveTarget}
}
