import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdir,writeFile,mkdtemp,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {projectService} from './project.mjs'
import {verifyDraft} from './studio-space.mjs'
import {parseTurn} from './engines.mjs'

const denied=JSON.stringify({event:'step_update',step_update:{tool_name:'run_command',tool_info:{error:{message:'permission check failed for command privateDir'}}}})
const ok=JSON.stringify({event:'result',result:{status:'SUCCESS',response:'已保存'}})
const fail=JSON.stringify({event:'result',result:{status:'ERROR',usage:{input_tokens:5,output_tokens:2,cache_read_tokens:8}}})
function stop(){return parseTurn('agy',denied+'\n'+fail,'',1)}
test('识别工具错误、保留计数，不从普通文件内容推断拒绝授权',()=>{
  assert.throws(stop,e=>e.code==='TOOL_BLOCKED'&&e.counters.input===13&&!e.message.includes('privateDir'))
  assert.equal(parseTurn('agy',denied+'\n'+ok).commandBlocked,true)
  const file=JSON.stringify({event:'step_update',step_update:{tool_name:'read_file',tool_info:{output:denied}}})
  assert.equal(parseTurn('agy',file+'\n'+ok).commandBlocked,undefined)
  assert.throws(()=>parseTurn('agy',file+'\n'+fail,'',1),e=>e.code!=='TOOL_BLOCKED')
})
async function setup(){
  const temp=await mkdtemp(join(tmpdir(),'leyou-verify-')),workspace=join(temp,'测试会议')
  await mkdir(workspace)
  const s=projectService(join(temp,'state')),meetingId=randomUUID()
  const {mode}=await s.mode({meetingId,action:'enable',previous:null,path:'',online:false,github:false,confirm:true,smart:false},async()=>workspace)
  return (execute,ctrl=new AbortController(),id='agy')=>s.runWork({id,meetingId,created:Date.now(),project:mode.grant},'测试',[],workspace,ctrl,execute)
}
test('拒绝后仅确认本轮已读回成果，保留预览与计量，区分子目录、空文件和旧文件',async()=>{
  const run=await setup()
  await run(async(_,dir)=>{await writeFile(join(dir,'旧.txt'),'旧');return {result:'已有'}})
  const r=await run(async(prompt,dir)=>{
    assert.match(prompt,/read_file/)
    await mkdir(join(dir,'方案'))
    await writeFile(join(dir,'方案','计划.json'),'{}')
    await writeFile(join(dir,'空.txt'),'')
    await writeFile(join(dir,'结果.txt'),'完成')
    assert.equal(await verifyDraft(dir,{name:'结果.txt',hash:'wrong'}),false)
    try{stop()}catch(e){e.meter={interrupted:true};throw e}
  })
  assert.ok(r.partial&&r.meter.interrupted)
  assert.match(r.answer,/终端命令需要额外授权/)
  assert.match(r.answer,/计划.json · 本机已读回/)
  assert.match(r.answer,/空.txt · 未核验/)
  assert.match(r.answer,/独立读回 2 个/)
  assert.doesNotMatch(r.answer,/旧.txt|privateDir/)
  assert.deepEqual(r.artifacts.files,['结果.txt'])
  assert.equal(await readFile(join(r.artifacts.dir,'结果.txt'),'utf8'),'完成')
  await assert.rejects(run(stop),e=>e.code==='TOOL_BLOCKED'&&/没有核验到/.test(e.message))
  const next=await run(async(_,dir)=>{
    await writeFile(join(dir,'结果.txt'),'新版')
    return {result:parseTurn('agy',denied+'\n'+ok)}
  })
  assert.ok(next.partial)
  assert.match(next.answer,/修改 · 结果.txt · 本机已读回/)
})
test('取消、连接失败和 GPT 失败均不被误判成 Gemini 部分完成',async()=>{
  const run=await setup(),ctrl=new AbortController()
  await assert.rejects(run(async(_,dir)=>{
    await writeFile(join(dir,'取消.txt'),'取消')
    ctrl.abort()
    stop()
  },ctrl),{name:'AbortError'})
  await assert.rejects(run(async(_,dir)=>{
    await writeFile(join(dir,'失败.txt'),'失败')
    throw Error('连接失败')
  }),/连接失败/)
  await assert.rejects(run(async(prompt,dir)=>{
    assert.doesNotMatch(prompt,/read_file/)
    await writeFile(join(dir,'测试.txt'),'测试')
    stop()
  },undefined,'codex'),{code:'TOOL_BLOCKED'})
})
