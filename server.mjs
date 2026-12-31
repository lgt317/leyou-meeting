import {existsSync} from 'node:fs'
const speechReady=()=>['voice-neural.py','voice-in.py','voice-words.txt','voice-out.ps1',
  ...['model.bin','config.json','tokenizer.json'].map(name=>'bin/whisper-small/'+name),
  ...['model.int8.onnx','voices.bin','tokens.txt','espeak-ng-data','lexicon-us-en.txt','lexicon-zh.txt',
    'phone-zh.fst','date-zh.fst','number-zh.fst'].map(name=>'bin/kokoro-int8-multi-lang-v1_1/'+name)]
  .every(f=>existsSync(new URL('./voice-v1/'+f,import.meta.url)))
import http from 'node:http'
import {layout,saveAttachment} from './studio-space.mjs'
import {projectService,pickDirectory} from './project.mjs'
import {readFile,mkdtemp,rmdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {randomUUID} from 'node:crypto'
import {spawn} from 'node:child_process'
import {pathToFileURL} from 'node:url'
import {join} from 'node:path'
import {runAgent,status,agyCatalog,gptProfile,validId} from './engines.mjs'
import {conversation,sessionRoot,sessionProfile} from './sessions.mjs'
import {ids,limit,promptFor,seatSettings,independentPrompt,withDocuments,publicDocs} from './web/meeting.mjs'
import {prepareDocuments,readDocuments} from './documents.mjs'
import {workspaceResolver,roomRoot} from './workspace.mjs'
import {archiveWriter,validArchive} from './archive.mjs'
import {scanRecords,restoreRecord} from './recovery.mjs'
import {localChats,chatJobs} from './codex-chats.mjs'
import {taskPrompt} from './web/tasks.mjs'
import {savePictures,readPictures} from './pictures.mjs'
import {creationGuide,deliver,creationIndex,readCreation,savePng} from './creation.mjs'
import {createVoiceService} from './voice.mjs'
import {createMeter,readQuota} from './meter.mjs'

const port=17846
const host='127.0.0.1'
const appId='leyou-meeting-v120'
const types={'/':'text/html','/app.mjs':'text/javascript','/meeting.mjs':'text/javascript','/tasks.mjs':'text/javascript','/style.css':'text/css','/table.svg':'image/svg+xml','/mark.svg':'image/svg+xml','/favicon.svg':'image/svg+xml'}
types['/voice.mjs']='text/javascript'
types['/call.mjs']='text/javascript'
types['/call-mic.js']='text/javascript'
types['/library.mjs']='text/javascript'
types['/discussion.mjs']='text/javascript'
types['/studio.mjs']='text/javascript'
types['/usage.mjs']='text/javascript'
types['/meter-view.mjs']='text/javascript'
types['/balances.mjs']='text/javascript'
export function createRoom({runner=runAgent,quota=runner===runAgent?readQuota:null,check=status,catalog=agyCatalog,chats=localChats,background=false,workspaceRoot=roomRoot,sessionDir=sessionRoot}={}) {
  const measure=createMeter(quota)
  const voice=createVoiceService()
  const token=randomUUID()
  const projects=projectService(sessionDir)
  const active=new Map()
  const jobs=chatJobs(chats)
  const workspace=workspaceResolver(workspaceRoot,join(sessionDir,'workspaces'))
  const archive=archiveWriter(workspace)
  let writing=0
  const server=http.createServer(async(req,res)=>{
    const origin='http://'+host+':'+server.address().port
    function send(code,data,mime='application/json') {
      if(res.destroyed||res.writableEnded) return
      res.writeHead(code,{'Content-Type':mime+(Buffer.isBuffer(data)?'':'; charset=utf-8'),'Cache-Control':'no-store',
        'Content-Security-Policy':"default-src 'self'; connect-src 'self'; img-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'none'",
        'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin'})
      res.end(mime==='application/json'?JSON.stringify(data):data)
    }
    try {
      const landing=req.method==='GET' && req.url==='/' && req.headers['sec-fetch-mode']==='navigate'
      if('http://'+req.headers.host!==origin || (!landing && ((req.headers.origin&&req.headers.origin!==origin) ||
        (req.headers['sec-fetch-site']&& !['same-origin','none'].includes(req.headers['sec-fetch-site']))))) return send(403,{error:'仅允许本机会议页面访问。'})
      if(req.method==='GET' && Object.hasOwn(types,req.url)){
        const file=new URL('./web/'+(req.url==='/'?'index.html':req.url.slice(1)),import.meta.url)
        const raw=await readFile(file,'utf8')
        const page=req.url==='/'?raw.replace('__TOKEN__',token).replace('__SPEECH__',speechReady()?'1':'0').replace('__ROOM_MODE__',background?'background':'window')
          .replace('__CREATION__','1').replace('__MODEL_PICKER__','1').replace('__PROJECT__','5').replace('__CONTINUITY__','1').replace('__GPT_PROFILE__',encodeURIComponent(JSON.stringify(gptProfile))):raw
        return send(200,page,types[req.url])
      }
      if(req.method==='GET' && req.url==='/ping') return send(200,{app:appId})
      if(req.headers['x-leyou-meeting']!==token) return send(403,{error:'会议服务已重启，请刷新本页。'})
      if(req.method==='GET'&&req.url==='/agy-models'){
        try{return send(200,await catalog())}
        catch{return send(503,{error:'未能读取模型，已保留上次的列表。请检查二号的登录和网络。'})}
      }
      if(req.method==='GET' && req.url==='/status'){
        return send(200,Object.fromEntries(await Promise.all(ids.map(async id=>[id,await check(id)]))))
      }
      if(req.method==='GET'&&req.url==='/archives'){
        const {meetings,skipped}=await scanRecords(workspaceRoot)
        return send(200,{meetings:meetings.map(({parts,...summary})=>summary),skipped})
      }
      if(req.method!=='POST'||!['/project-push','/project-folder','/work-mode','/speak','/creation','/evaluate','/delegate','/workspace','/stop','/forget','/archive','/restore','/chat-list','/chat-prepare','/chat-step','/chat-drop','/pictures','/picture','/documents','/document','/voice-read','/voice-input','/voice-warm','/call-warm','/quota-result','/quota-current'].includes(req.url)) return send(404,{error:'页面不存在。'})
      if(req.headers.origin!==origin||req.headers['content-type']!=='application/json') return send(403,{error:'不支持的请求。'})
      if((req.url.startsWith('/voice-')||req.url==='/call-warm')&&!speechReady())
        return send(409,{error:'请按 docs/VOICE.md 配置本地语音。'})
      if(req.url==='/voice-warm'){voice.warm();return send(200,{ok:true})}
      if(req.url==='/call-warm'){
        try{await voice.warmMic();return send(200,{ok:true})}
        catch(e){return send(503,{error:e.message})}
      }
      if(req.url==='/stop'){
        if(active.size) return send(409,{error:'还有发言进行中，请等待或先停止发言。'})
        if(writing)return send(409,{error:'会议记录正在保存，请稍后再关闭。'})
        res.on('finish',()=>server.close())
        return send(200,{stopped:true})
      }
      let buf=[],length=0
      for await (const chunk of req) {
        length+=chunk.length
        if(req.url==='/voice-input'){
          if(length>3840100)return send(413,{error:'录音最长 90 秒。'})
        }else if(req.url==='/pictures'||req.url==='/documents'||req.url==='/creation'){
          if(length>23*1024*1024)return send(413,{error:'附件总大小不能超过 16 MB。'})
        }else if(length>(req.url==='/archive'?16*1024*1024:500000)) return send(413,{error:req.url==='/archive'?'当天记录过长，请手动导出纪要。':'请精简会议资料。'})
        buf.push(chunk)
      }
      let body
      try {body=JSON.parse(Buffer.concat(buf).toString())} catch {}
      if(req.url==='/project-push'){
        if(!validId(body?.token)||body.confirm!==true)return send(400,{error:'请核对推送清单并确认。'})
        writing++
        try{return send(200,await projects.push(body.token))}
        catch(e){return send(409,{error:e.message})}
        finally{writing--}
      }
      if(req.url==='/project-folder'){
        try{return send(200,await pickDirectory())}catch{return send(400,{error:'无法打开文件夹选择器，请直接粘贴路径。'})}
      }
      if(body?.project!==undefined&&(req.url!=='/speak'||!validId(body.project)||!validId(body.meetingId)||body.ticket!==undefined||
         body.review!==false||body.call||body.exchange||body.organize||body.creation||!body.created))return send(400,{error:'创作模式只支持本场直接发出的任务。'})
      if(req.url==='/quota-current'){
        if(!['codex','gemini','claude'].includes(body?.group))return send(400,{error:'额度分组无效。'})
        return send(200,{balance:await measure.balance(body.group,body.force===true)})
      }
      if(req.url==='/quota-result'){
        if(!validId(body?.ref))return send(400,{error:'额度记录编号无效。'})
        return send(200,await measure.receipt(body.ref)||{windows:[]})
      }
      if(req.url==='/voice-read'||req.url==='/voice-input'){
        if(!body||typeof body!=='object')return send(400,{error:'语音请求无效。'})
        const ctrl=new AbortController()
        res.once('close',()=>{if(!res.writableEnded)ctrl.abort()})
        writing++
        try{
          const result=await (req.url==='/voice-read'?voice.read(body,ctrl.signal):voice.input(body,ctrl.signal))
          return send(200,result)
        }catch(e){return send(e instanceof TypeError?400:503,{error:e.message})}
        finally{writing--}
      }
      const created=body?.created===undefined?Date.now():body.created
      if(!Number.isSafeInteger(created)||created<0||created>Date.now()+60000)
        return send(400,{error:'会议日期无效，请检查本机时间。'})
      const space=body?.space
      if(space!==undefined&&(!validId(space?.id)||typeof space.later!=='boolean'||
          (body.meetingId!==undefined&&body.meetingId!==space.id)))
        return send(400,{error:'会议工作区编号无效。'})
      if(req.url==='/work-mode'){
        writing++
        try{
          return send(200,await projects.mode(body||{},day=>day?workspace(day.created,day.space):workspace(created,space)))
        }catch(e){return send(400,{error:e.code?'无法保存或读取工作目录，请检查路径和本机权限。':e.message})}
        finally{writing--}
      }
      if(req.url==='/creation'){
        if(!validId(body?.meetingId)||!ids.includes(body.id)||!body.created)return send(400,{error:'成果所属的会议无效。'})
        writing++
        try{
          const dir=await workspace(created,space)
          if(body.png!==undefined)return send(200,{name:await savePng(dir,body,body.name,body.png)})
          if(Array.isArray(body.rounds)&&body.rounds.length<=1000)return send(200,await creationIndex(dir,body))
          const bytes=await readCreation(dir,body,body.name)
          return send(200,bytes,body.name.endsWith('.png')?'image/png':body.name.endsWith('.svg')?'image/svg+xml':'application/octet-stream')
        }catch(e){return send(400,{error:e.code?'无法读取或保存作品，请检查会议目录。':e.message})}
        finally{writing--}
      }
      if(req.url==='/documents'||req.url==='/document'){
        if(!validId(body?.meetingId))return send(400,{error:'文档所属的会议无效。'})
        writing++
        try{
          if(req.url==='/documents'&&body.preview===true)return send(200,{documents:await prepareDocuments(body.files)})
          const dir=await workspace(created,space)
          if(req.url==='/documents'){
            const documents=publicDocs(await prepareDocuments(body.files,dir,body.meetingId))
            for(const file of body.files)await saveAttachment(dir,file.name,Buffer.from(file.data,'base64'))
            return send(200,{documents})
          }
          const data=await readDocuments(dir,body.meetingId,body.documents,body.original===true)
          return body.original===true?send(200,data,'application/octet-stream'):send(200,{documents:data})
        }catch(e){return send(400,{error:e.code?'文件存取失败，请检查会议目录。':e.message})}
        finally{writing--}
      }
      if(req.url==='/pictures'||req.url==='/picture'){
        if(!validId(body?.meetingId))return send(400,{error:'图片所属的会议无效。'})
        writing++
        try{
          const dir=await workspace(created,space)
          if(req.url==='/pictures'){
            const images=await savePictures(dir,body.meetingId,body.files)
            for(const [i,key] of images.entries())await saveAttachment(dir,'图片.'+key.split('.').pop(),Buffer.from(body.files[i],'base64'))
            return send(200,{images})
          }
          const [item]=await readPictures(dir,body.meetingId,[body.key])
          return send(200,item.bytes,item.type)
        }catch(e){return send(400,{error:e.code?'图片存取失败，请检查会议目录。':e.message})}
        finally{writing--}
      }
      if(req.url==='/chat-list'||req.url==='/chat-prepare'||req.url==='/chat-drop'){
        try{
          if(req.url==='/chat-list')return send(200,await jobs.search(body?.question,body?.mode))
          if(req.url==='/chat-prepare')return send(200,await jobs.prepare(body?.key,body?.ids))
          jobs.drop(body?.key)
          return send(200,{ok:true})
        }catch(e){return send(409,{error:e.code?'无法读取本机 Codex，请检查客户端登录。':e.message})}
      }
      if(req.url==='/restore'){
        if(!Array.isArray(body?.ids)||!body.ids.length||!body.ids.every(validId))
          return send(400,{error:'请选择要恢复的会议。'})
        const {meetings}=await scanRecords(workspaceRoot)
        const selected=meetings.filter(m=>body.ids.includes(m.id))
        if(selected.length!==new Set(body.ids).size)return send(409,{error:'存档已变化，请重新扫描。'})
        const restored=[]
        try{
          for(const item of selected)restored.push(await restoreRecord(item,workspace,sessionDir))
        }catch(e){return send(409,{error:e.code?'无法关联原工作区。':e.message})}
        return send(200,{meetings:restored})
      }
      if(req.url==='/workspace'){
        try{
          const path=await workspace(created,space,body?.onlyIfLater===true)
          if(space&&(!body.onlyIfLater||space.later))await layout(path)
          return send(200,{path})
        }
        catch(e){return send(409,{error:e.message})}
      }
      if(req.url==='/archive'){
        if(!validId(body?.meetingId)||!validArchive(body))return send(400,{error:'会议记录格式有误，请检查会议内容。'})
        writing++
        try{
          const path=await archive(body)
          for(const id of ids)if(body.cursors?.[id]){
            await conversation(sessionDir,body.meetingId,id).remember(body.cursors[id],body.rounds).catch(()=>{})
          }
          return send(200,{path})
        }
        catch(e){return send(409,{error:e.code?'无法写入会议记录，请检查文件占用、磁盘空间和权限。':e.message})}
        finally{writing--}
      }
      if(req.url==='/forget'){
        if(!validId(body?.meetingId))return send(400,{error:'会议编号无效。'})
        for(const id of ids)if(!active.has(id))await conversation(sessionDir,body.meetingId,id).take(body.tickets?.[id])
        return send(200,{ok:true})
      }
      const summary=req.url==='/chat-step',delegated=req.url==='/delegate',independent=req.url==='/evaluate'||delegated
      if(summary?body?.id!=='codex'||!validId(body.key)||!Number.isSafeInteger(body.index):
          !body||!ids.includes(body.id)||typeof body.brief!=='string'||!body.brief.trim()||body.brief.length>limit||
          (!independent&&typeof body.review!=='boolean')) return send(400,{error:'请检查议题或资料长度。'})
      const {id,brief,review,meetingId,ticket}=body
      if(body.creation!==undefined&&(body.creation!==true||req.url!=='/speak'||review||body.organize||body.call||body.exchange||
        !validId(body.owner)||!body.created||(meetingId&&meetingId!==body.owner)||(space&&space.id!==body.owner)))
        return send(400,{error:'创作仅适用于本场普通提问。'})
      if(body.documents!==undefined&&(req.url!=='/speak'||review||body.organize||body.call||!validId(body.documentMeeting)||
        (meetingId&&meetingId!==body.documentMeeting)||(space&&space.id!==body.documentMeeting)||
        (body.images&&body.imageMeeting!==body.documentMeeting)))return send(400,{error:'文档只能随所属会议的提问发送。'})
      if(body.images!==undefined&&(req.url!=='/speak'||review||body.organize||!validId(body.imageMeeting)||
        (meetingId&&meetingId!==body.imageMeeting)||(space&&space.id!==body.imageMeeting)))
        return send(400,{error:'图片只能随所属会议的提问发送。'})
      if(independent&&((!delegated&&(!['assess','compare','handoff'].includes(body.kind)||(body.kind==='handoff'&&id!=='codex')||(body.kind==='assess'&&id!=='agy')))||
          meetingId!==undefined||ticket!==undefined||space!==undefined))
        return send(400,{error:'独立评审不接收其他会话。'})
      let delegatedPrompt
      if(delegated){
        try{delegatedPrompt=taskPrompt(body)}
        catch(e){return send(400,{error:e.message})}
      }
      if(body.organize&&(id!=='codex'||review||independent||summary))
        return send(400,{error:'请由 GPT 整理纪要。'})
      if((meetingId!==undefined&&!validId(meetingId))||
        (ticket!==undefined&&(!meetingId||!validId(ticket))))return send(400,{error:'会话编号无效。'})
      const settings=seatSettings(id,body.settings)
      if(!settings) return send(400,{error:'请检查员工的思考强度和快速模式设置。'})
      if(active.has(id)) return send(409,{error:'该席位正在另一轮发言，请稍后再试。'})
      const control=new AbortController()
      active.set(id,control)
      res.once('close',()=>{if(!res.writableEnded) control.abort()})
      const quotaSettings=id==='agy'&&!settings.model?seatSettings(id,{model:body.quotaModel})||settings:settings
      const metered=(stage,run,prior)=>measure({id,stage,settings:quotaSettings,signal:control.signal,enabled:body.quota!==false,prior},run)
      try {
        if(independent){
          // No resume ticket or meeting files for an independent assessment.
          const dir=await mkdtemp(join(tmpdir(),'leyou-review-'))
          try{
            if(control.signal.aborted)return
            const prompt=delegatedPrompt??independentPrompt(id,body.kind,brief)
            const {result,meter}=await metered(delegated?body.stage:body.kind,()=>runner(id,prompt,control.signal,settings,dir,undefined,true))
            return send(200,{answer:typeof result==='string'?result:result.answer,meter})
          }finally{await rmdir(dir).catch(()=>{})}
        }
        const cwd=await workspace(created,space)
        if(summary){
          let meter
          const result=await jobs.step(body.key,body.index,async prompt=>{
            const item=await metered('summary',()=>runner('codex',prompt,control.signal,settings,cwd,undefined,true))
            meter=item.meter
            return item.result
          })
          if(control.signal.aborted)jobs.drop(body.key)
          else send(200,{...result,meter})
          return
        }
        let pictures=[]
        if(body.images!==undefined){
          try{pictures=(await readPictures(cwd,body.imageMeeting,body.images)).map(item=>item.path)}
          catch(e){return send(400,{error:e.message})}
        }
        let material=brief
        if(body.documents!==undefined){
          try{material=withDocuments(brief,await readDocuments(cwd,body.documentMeeting,body.documents))}
          catch(e){return send(400,{error:e.message})}
          if(control.signal.aborted)return
        }
        if(body.project){
          const reply=await projects.runWork(body,material,pictures,cwd,control,(prompt,root,access)=>
            metered('speak',()=>runner(id,prompt,control.signal,settings,root,undefined,false,pictures,access)))
          return send(200,reply)
        }
        const session=meetingId&&conversation(sessionDir,meetingId,id)
        const profile=sessionProfile(id,settings,cwd)
        const prior=ticket?await session.take(ticket,profile,true):undefined
        const threadId=prior?.threadId
        // Only this preflight path can request a different packet automatically.
        if(ticket&&!threadId)return send(200,{reset:true})
        if(control.signal.aborted)return
        const options={supplement:body.supplement===true,textOnly:body.textOnly===true&&!pictures.length,
          exchange:body.exchange===true&&!pictures.length&&!body.documents&&!body.organize&&!review&&!body.call,
          call:body.call===true&&!pictures.length&&!body.organize&&!review}
        const stage=options.call?'call':body.organize?'minutes':'speak'
        const prompt=promptFor(id,material,review,cwd,!!threadId,body.organize===true,pictures,options)
        const {result,meter}=await metered(stage,()=>runner(id,body.creation?prompt+'\n\n'+creationGuide:prompt,control.signal,settings,cwd,threadId,false,pictures),prior)
        if(control.signal.aborted)return
        const {answer,threadId:next}=typeof result==='string'?{answer:result}:result
        if(threadId&&threadId!==next)throw new Error('无法确认原会话，请点「重试」从公开记录衔接。')
        let reply={answer}
        if(body.creation){
          try{reply=await deliver(cwd,{id,created,meetingId:body.owner},answer)}
          catch(e){return send(422,{error:e.code?'作品未能写入，请检查本场目录。':e.message,meter})}
        }
        const nextTicket=session&&await session.save(next,profile,result?.counters)
        send(200,{...reply,ticket:nextTicket,meter,...(body.documents?{documentChars:material.length-brief.length}:{})})
      } catch(e) {
        if(id==='agy'&&e.code==='TOOL_BLOCKED')return send(502,{error:e.message,code:e.code,meter:e.meter})
        send(502,{error:e.message?.match(/[\u4e00-\u9fff]/)&&!e.message.includes('\\')?e.message:'未能启动对话，请检查接入状态。',meter:e.meter})
      } finally {active.delete(id)}
    } catch { send(500,{error:'本机会议服务遇到错误。'}) }
  })
  server.on('close',()=>voice.dispose())
  server.stopRoom=()=>{for(const c of active.values()) c.abort(); server.close(); server.closeAllConnections()}
  return server
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  const room=createRoom({background:process.argv.includes('--background')})
  const url='http://'+host+':'+port+'/'
  function open(){
    console.log('乐游会议室  '+url)
    if(process.argv.includes('--open')&&process.platform==='win32') {
      const browser=spawn(join(process.env.SystemRoot,'System32','rundll32.exe'),['url.dll,FileProtocolHandler',url],
        {windowsHide:true,stdio:'ignore',detached:true})
      browser.on('error',()=>console.log('请在浏览器中打开上方地址。'))
      browser.unref()
    }
  }
  room.on('error',async e=>{
    if(e.code==='EADDRINUSE') {
      try {
        const response=await fetch(url+'ping',{signal:AbortSignal.timeout(1500),redirect:'error'})
        const {app}=await response.json()
        if (app===appId) return open()
        if (app==='tongxi-v1'||/^leyou-meeting-v(?:[1-9]|1[0-9]|2[01])$/.test(app)) {
          console.error('旧版会议室正在运行。请先在旧版启动窗口按 Ctrl+C，再启动乐游会议室。')
          process.exitCode=1
          return
        }
      } catch {}
    }
    console.error('本机会议服务未启动，请检查端口 '+port+' 是否占用。')
    process.exitCode=1
  })
  room.listen(port,host,()=>{open();console.log('会议期间请保留本窗口，按 Ctrl+C 可停止。')})
  process.on('SIGINT',()=>room.stopRoom())
  process.on('SIGTERM',()=>room.stopRoom())
}
