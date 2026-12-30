import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,parse} from 'node:path'
import {randomUUID} from 'node:crypto'
import childProcess,{execFileSync} from 'node:child_process'
import {promisify} from 'node:util'
import {syncBuiltinESMExports} from 'node:module'
import {requestSpec} from './engines.mjs'
import {projectService} from './project.mjs'

test('meeting work mode survives restart, revokes and isolates grants',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'project-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const state=join(dir,'private')
  const service=projectService(state)
  const b={action:'enable',confirm:true,github:false,previous:null,created:Date.now(),id:'codex',meetingId:randomUUID(),brief:'test',path:dir,online:false}
  const spec=(id,mode)=>requestSpec(id,'abc',{effort:'low'},dir,undefined,false,[],mode).args
  const opt=(a,k)=>a[a.indexOf(k)+1]
  assert.equal(opt(spec('codex'),'--sandbox'),'read-only')
  assert.equal(opt(spec('agy'),'--mode'),'plan')
  const args=spec('codex',{online:true})
  assert.equal(opt(args,'--sandbox'),'workspace-write')
  assert.equal(opt(args,'--web-search'),'live')
  assert.equal(args.includes('--trust'),false)
  assert.ok(spec('codex',{online:false}).includes('sandbox_workspace_write.network_access=false'))
  const agy=spec('agy',{online:false})
  assert.equal(opt(agy,'--mode'),'accept-edits')
  assert.deepEqual(JSON.parse(opt(agy,'--settings')).trustedWorkspaces,[dir])
  assert.throws(()=>spec('agy',{online:true}))
  assert.throws(()=>requestSpec('codex','x',{},dir,randomUUID(),false,[],{online:true}))
  await assert.rejects(service.mode({...b,path:parse(dir).root}))
  await assert.rejects(service.mode({...b,path:'relative'}))
  await assert.rejects(service.mode({...b,confirm:false}))
  const workspace=join(dir,'meeting')
  await mkdir(workspace)
  const dispatch=(body,runner)=>service.runWork(body,'abc',[],workspace,new AbortController(),runner)
  b.project=(await service.mode(b)).mode.grant
  assert.equal((await projectService(state).mode({...b,action:'read'})).mode.grant,b.project)
  await assert.rejects(dispatch({...b,meetingId:randomUUID()}),/已关闭/)
  await assert.rejects(service.mode(b),/其他窗口/)
  const out=await dispatch({...b,brief:'new'},async()=>({result:{answer:'changed!'}}))
  assert.match(out.answer,/未检测到文件变化/)
  const file=join(dir,'demo.txt')
  await writeFile(file,'old')
  const ok=await dispatch(b,async(prompt,cwd,access)=>{
    assert.equal(access.online,false)
    assert.equal(cwd,dir)
    await writeFile(file,'new')
    await writeFile(join(dir,'logo.svg'),'<svg/>')
    return {result:'ok'}
  })
  assert.match(ok.answer,/修改 · demo.txt/)
  assert.match(ok.answer,/新增 · logo.svg/)
  assert.equal(ok.publish,undefined)
  const previous=b.project
  b.project=(await service.mode({...b,previous,online:true})).mode.grant
  await assert.rejects(dispatch({...b,project:previous}),/已关闭/)
  await dispatch({...b,id:'agy'},async(prompt,root,access)=>{
    assert.equal(access.online,false)
    return {result:'ok'}
  })
  const started=Promise.withResolvers()
  const stopped=dispatch(b,async()=>{
    started.resolve()
    await new Promise(r=>setTimeout(r,60))
    return {result:'ended'}
  })
  await started.promise
  const waiting=dispatch(b,()=>assert.fail('queued after disable'))
  const checked=Promise.all([assert.rejects(stopped),assert.rejects(waiting)])
  await service.mode({...b,action:'disable'})
  await checked
  const restarted=projectService(state)
  assert.equal((await restarted.mode({...b,action:'read'})).mode,null)
  await assert.rejects(dispatch(b),/已关闭/)
})
test('offline git review, content recheck and confirmed push',{skip:!process.env.LEYOU_TEST_GIT},async t=>{
  const dir=await mkdtemp(join(tmpdir(),'git-review-'))
  const root=join(dir,'project'),bare=join(dir,'remote.git')
  const old={...process.env}
  Object.assign(process.env,{GIT_CONFIG_GLOBAL:join(dir,'empty.cfg'),GIT_CONFIG_NOSYSTEM:'1',GIT_ALLOW_PROTOCOL:'file'})
  const original=childProcess.execFile
  t.after(async()=>{
    childProcess.execFile=original
    syncBuiltinESMExports()
    for(const name of ['GIT_CONFIG_GLOBAL','GIT_CONFIG_NOSYSTEM','GIT_ALLOW_PROTOCOL'])if(old[name]===undefined)delete process.env[name];else process.env[name]=old[name]
    await rm(dir,{recursive:true,force:true})
  })
  await mkdir(root)
  const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe']}).trim()
  git('init','-b','main')
  git('config','user.name','Test')
  git('config','user.email','test@example.invalid')
  git('init','--bare',bare)
  const file=join(root,'logo.svg')
  await writeFile(file,'test\n')
  git('add','logo.svg')
  git('commit','-m','initial')
  git('push',bare,'main')
  const url='https://github.com/example/fixture.git'
  git('remote','add','origin',url)
  // Local-only transport; even an unmocked Git process cannot use HTTPS.
  childProcess.execFile=(exe,args,...rest)=>original(exe,args.map(a=>a===url?bare:a),...rest)
  childProcess.execFile[promisify.custom]=(exe,args,...rest)=>promisify(original)(exe,args.map(a=>a===url?bare:a),...rest)
  syncBuiltinESMExports()
  const {projectService:isolated}=await import('./project.mjs?local-test')
  const s=isolated(join(dir,'private'))
  const b={path:root,id:'codex',online:false,github:true,meetingId:randomUUID(),brief:'change'}
  const job=(await s.mode({...b,action:'enable',confirm:true,previous:null})).mode
  const change=async(value)=>{
    return s.runWork({...b,project:job.grant,created:Date.now()},'test',[],dir,new AbortController(),async()=>{
      await writeFile(file,value)
      return {result:'ok'}
    })
  }
  const first=await change('new\n')
  assert.ok(first.publish,first.answer)
  await writeFile(file,'different\n')
  await assert.rejects(s.push(first.publish.token),/内容已变化/)
  await assert.rejects(s.push(first.publish.token),/已失效/)
  assert.equal((await change('edited\n')).publish,undefined)
  await writeFile(file,'test\n')
  const second=await change('ready\n')
  const result=await s.push(second.publish.token)
  assert.equal(git('--git-dir',bare,'rev-parse','main'),result.commit)
  assert.equal(git('--git-dir',bare,'show','main:logo.svg'),'ready')
  assert.equal(git('status','--porcelain'),'')
  await assert.rejects(s.push(second.publish.token),/失效/)
})
