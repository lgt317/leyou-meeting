import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,rename,readdir,writeFile,symlink,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {randomUUID} from 'node:crypto'
import {projectService} from './project.mjs'
import {authorizeLibrary} from './smart-projects.mjs'

test('project recognition scopes, real folder identity, choices and revocation',async t=>{
 const tmp=await mkdtemp(join(tmpdir(),'leyou-match-'))
 t.after(()=>rm(tmp,{recursive:true,force:true}))
 const parent=join(tmp,'library'),state=join(tmp,'private'),workspace=join(tmp,'meeting')
 const a=join(parent,'开发一组','开源项目'),b=join(parent,'开发二组','开源项目'),c=join(parent,'目录','唯一项目')
 for(const path of [a,b,c,workspace]){
   await mkdir(path,{recursive:true})
   await writeFile(join(path,'package.json'),'{}')
 }
 await symlink(workspace,join(parent,'目录','外部项目'),'junction')
 await authorizeLibrary(state,parent,{[join('开发二组','开源项目')]:['二组产品','产品A','sample-kit'],[join('目录','唯一项目')]:['二组产品本机版']})
 const s=projectService(state),meetingId=randomUUID()
 const settings={meetingId,previous:null,action:'enable',smart:true,path:'',confirm:true,online:false,github:false}
 const {mode}=await s.mode(settings,async()=>workspace)
 assert.equal(mode.smart,true)
 const grant=mode.grant
 const lookup=(text,args={})=>s.mode({meetingId,action:'match',grant,text,...args})
 const run=(target,extra={})=>s.runWork({meetingId,id:'codex',project:grant,target,created:Date.now(),...extra},'任务',[],workspace,new AbortController(),async(p,folder)=>{assert.equal(folder,join(workspace,'GPT 工作成果'));return {result:{answer:folder+' '+p}}})
 assert.equal((await lookup('外部项目')).target,null)
 assert.equal((await lookup('普通任务\n\n【引用 · 第 1 轮 · GPT】\n> 唯一项目')).target,null)
 assert.equal((await lookup('二组产品')).target.root,b)
 assert.equal((await lookup('普通任务')).target,null)
 assert.equal((await lookup('二组产品本机版')).target.root,c)
 assert.equal((await lookup('二组产品与二组产品本机版')).choices.length,2)
 assert.equal((await lookup('Please update sample-kit logo.')).target.root,b)
 assert.equal((await lookup('new-sample-kitA')).target,null)
 assert.ok((await run(undefined)).answer.includes(mode.root))
 const single=(await lookup('修改唯一项目')).target
 const input='看看可以执行修改logo的命令了吗'
 assert.ok((await lookup(input)).menu.length)
 assert.equal((await lookup(input,{prior:single.hint})).target.root,c)
 assert.equal((await lookup(input,{prior:single.hint,pick:'local'})).target,null)
 assert.equal((await lookup('修改二组产品',{prior:single.hint})).target.root,b)
 assert.equal((await lookup('画一张图',{prior:single.hint})).target,null)
 assert.ok((await lookup('换个项目，修改logo',{prior:single.hint})).menu.length)
 assert.ok((await lookup(input,{prior:{...single.hint,seal:'wrong'}})).menu.length)
 await assert.rejects(lookup(input,{pick:'../fake'}))
 assert.equal(single.root,c)
 assert.ok((await run(single.ref)).answer.includes(c))
 const hit=await lookup('修改开源项目')
 assert.equal(hit.choices.length,2)
 await assert.rejects(lookup('开源项目',{choice:'../outside'}))
 const picked=await lookup('开源项目',{choice:hit.choices.find(p=>p.rel.startsWith('开发二组')).id,remember:true})
 assert.equal(picked.target.root,b)
 assert.equal((await lookup('开源项目')).target.root,b)
 assert.equal((await lookup('唯一项目和开源项目')).choices.length,3)
 await assert.rejects(run('../forged'))
 const secondId=randomUUID()
 const {mode:second}=await s.mode({...settings,meetingId:secondId},async()=>workspace)
 await assert.rejects(run(single.ref,{meetingId:secondId,project:second.grant}))
 await rename(c,c+'旧');await mkdir(c)
 await assert.rejects(run(single.ref),/变化/)
 await s.mode({meetingId,action:'disable'})
 await assert.rejects(run(picked.target.ref),/关闭/)
 assert.deepEqual((await readdir(parent)).sort(),['开发一组','开发二组','目录'].sort())
})
