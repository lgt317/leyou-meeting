import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdtemp, mkdir, rm, readdir, readFile, writeFile, symlink, link} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {layout, saveNotes, saveAttachment, saveTranscript, finalize, inspectApply, inventory} from './studio-space.mjs'
import {projectService} from './project.mjs'
import {workspaceResolver} from './workspace.mjs'

async function fixture(t){
 const temp=await mkdtemp(join(tmpdir(),'studio-check-'))
 t.after(()=>rm(temp,{recursive:true,force:true}))
 const resolver=workspaceResolver(join(temp,'rooms'),join(temp,'index'))
 const meetingId=randomUUID(), created=Date.now()
 const resolve=day=>day?resolver(day.created,day.space):resolver(created,{id:meetingId,later:true})
 const space=await layout(await resolve()), project=join(temp,'project')
 await mkdir(project)
 const service=projectService(join(temp,'private'))
 const op=(action,args={})=>service.mode({meetingId,created,action,...args},resolve)
 return {space,project,op,resolver,created,meetingId}
}
test('same time, independent meetings and material copies',async t=>{
 const {space:s,resolver,created}=await fixture(t)
 const second=await resolver(created,{id:randomUUID(),later:true})
 assert.notEqual(s.root,second)
 assert.match(s.root,/\d\d-\d\d-\d\d$/)
 assert.equal((await readdir(s.root)).length,6)
 await saveNotes(s.root,'本次会议')
 await saveAttachment(s.root,'文档.txt',Buffer.from('只读'))
 await saveAttachment(s.root,'文档.txt',Buffer.from('只读'))
 const path=join(s.root,'会议记录.md')
 await writeFile(path,'[资料](files/a.txt)')
 await saveTranscript(s.root,path)
 const {files}=await inventory(s)
 assert.equal(files.inputs.length,2)
 assert.equal(files.notes.length,1)
 assert.equal(await readFile(join(s.notes,'会议记录.md'),'utf8'),'[资料](../files/a.txt)')
 assert.equal(await readFile(path,'utf8'),'[资料](files/a.txt)')
})
test('final versions reject links, special files, paths outside target, duplicate paths',async t=>{
 const {space:s,project}=await fixture(t)
 await writeFile(join(s.agy,'test.txt'),'new')
 const {files:[name]}=await finalize(s,'agy',['test.txt'])
 await symlink(s.agy,join(project,'alias'),'junction')
 await link(join(s.agy,'test.txt'),join(project,'linked.txt'))
 for(const to of ['alias/test.txt','linked.txt','../test.txt','.git/test.txt','secret.txt','bad.ps1','/root.txt','CON.txt']){
   await assert.rejects(inspectApply(s,project,[{name,to}]))
 }
 await assert.rejects(inspectApply(s,project,[{name,to:'a.txt'},{name,to:'A.txt'}]))
 await assert.rejects(finalize(s,'agy',['test.txt']))
})
test('confirmation is single-use and bound to grant, source and destination',async t=>{
 const {space:s,project,op}=await fixture(t)
 const auth={confirm:true,path:project,previous:null,online:false,github:false}
 const {mode:{grant}}=await op('enable',auth)
 await writeFile(join(s.codex,'draft.md'),'first')
 const {files:[name]}=await op('finalize',{source:'codex',files:['draft.md']})
 const to='docs/new.md'
 const preview=()=>op('prepareApply',{grant,files:[{name,to}]})
 const apply=(token,confirm=true)=>op('apply',{grant,token,confirm})
 const plan=await preview()
 await assert.rejects(apply(plan.token,false),/确认/)
 await writeFile(join(s.final,name),'second')
 await assert.rejects(apply(plan.token),/变化/)
 await assert.rejects(apply(plan.token),/失效/)
 const again=await preview()
 await mkdir(join(project,'docs'))
 await writeFile(join(project,to),'mine')
 await assert.rejects(apply(again.token),/变化/)
 assert.equal(await readFile(join(project,to),'utf8'),'mine')
 const done=await apply((await preview()).token)
 assert.equal(await readFile(join(project,to),'utf8'),'second')
 assert.equal(await readFile(join(done.path,'原文件',to),'utf8'),'mine')
 await writeFile(join(s.final,name),'third')
 const stale=await preview()
 await op('enable',{...auth,previous:grant,path:''})
 await assert.rejects(apply(stale.token),/授权/)
 assert.equal(await readFile(join(project,to),'utf8'),'second')
})

test('handoff uses public statements, ignores previous handoffs and keeps private material out',async()=>{
 const {handoffRound,independentPrompt}=await import('./web/meeting.mjs')
 const visible=text=>({state:'done',visible:true,text})
 const m={rounds:[{question:'用蓝色吗',decision:'蓝色',answers:{codex:visible('选择蓝色'),agy:{...visible('不得包含'),visible:false}}},
  {question:'交接',flow:{kind:'handoff'},answers:{codex:visible('旧版猜测')}}],context:'背景',draft:'草稿'}
 const r=handoffRound(m)
 assert.ok(r.brief.includes('蓝色')&&r.brief.includes('背景'))
 assert.doesNotMatch(r.brief,/旧版猜测|不得包含|草稿/)
 assert.throws(()=>independentPrompt('agy','handoff',r.brief))
 assert.throws(()=>handoffRound({rounds:[]}))
 assert.equal(r.mode,'codex')
 assert.equal(r.answers.agy.state,'away')
})
test('handoff includes previous day finals, rejects another meeting, never replaces a prior snapshot',async t=>{
 const {op,created,space,resolver,meetingId}=await fixture(t)
 const previous={created:created-86400000,space:{id:meetingId,later:true}}
 const old=await layout(await resolver(previous.created,previous.space))
 await writeFile(join(old.final,'第一版.txt'),'已审')
 const payload={title:'跨日交接',through:2,report:'尚未决定的事项',decisions:[],days:[previous]}
 const {names}=await op('handoffInfo',payload)
 assert.deepEqual(names,['第一版.txt'])
 const one=await op('handoff',payload)
 assert.ok(one.path.startsWith(space.root))
 const text=await readFile(one.path,'utf8')
 assert.ok(text.includes('第一版.txt')&&text.includes(old.root)&&text.includes('未单独记录定论')&&text.includes('本场未启用关联项目'))
 const two=await op('handoff',payload)
 assert.notEqual(one.path,two.path)
 assert.equal((await op('files')).files.handoff.length,2)
 await assert.rejects(op('handoff',{...payload,days:[{...previous,space:{id:randomUUID(),later:true}}]}),/不匹配/)
})
