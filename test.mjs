import {test} from 'node:test'
import {newTask,nextStep,stepPacket,taskPrompt,acceptStep,auditMaterial,taskBackground,supportedEffort,taskSeatSettings} from './web/tasks.mjs'
import assert from 'node:assert/strict'
import {makeRound,minutes,ids,promptFor,effortLabels,addressQuestion,recordTurn,packetFor,archivePackets,withoutRound,withoutRounds} from './web/meeting.mjs'
import {archiveWriter,validArchive} from './archive.mjs'
import {scanRecords,restoreRecord} from './recovery.mjs'
import {chatRequest,minutesRound,assessmentRound,comparisonRound,flowChoices,independentPrompt,assessmentRule} from './web/meeting.mjs'
import {chatJobs,segments,listChats,readChats} from './codex-chats.mjs'
import {agentEnv,parseReply,parseTurn,requestSpec,latestAstra,gptProfile,parseAgyCatalog} from './engines.mjs'
import {createRoom} from './server.mjs'
import {mkdtemp,writeFile,readFile,readdir,rename} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {dayName,prepareWorkspace,workspaceResolver} from './workspace.mjs'
import {speechChunks,voices,demo} from './web/voice.mjs'
import {callIntent,detector} from './web/call.mjs'

test('通话只在开头点名，静音、结束、取消留在本机',()=>{
  assert.deepEqual(callIntent('G P T。请帮我看看。','agy'),{question:'GPT，请帮我看看。',mode:'codex'})
  assert.equal(callIntent('Gemini，你觉得呢？','codex').mode,'agy')
  assert.equal(callIntent('二号你怎么看？','codex').mode,'agy')
  assert.equal(callIntent('你同意 GPT 的意见吗？','agy').mode,'agy')
  assert.equal(callIntent('两位，明天做什么？','agy').mode,'both')
  assert.equal(callIntent('挂断。','both').command,'end')
  assert.equal(callIntent('我该怎么挂断电话？','both').mode,'both')
  assert.equal(callIntent('静音！','codex').command,'mute')
  assert.equal(callIntent('取消发送。','agy').command,'skip')
  assert.equal(callIntent('GPT，','agy').command,'skip')
  assert.equal(callIntent('GPT，请总结客户端中旅行计划的全部聊天。','both').command,'picker')
  for(const id of ids){
    const call=promptFor(id,'请说话',false,'会议目录',true,false,[],{call:true})
    assert.match(call,/语音通话/)
    assert.match(call,/不调用工具/)
    assert.doesNotMatch(call,/会议目录/)
    assert.doesNotMatch(promptFor(id,'再谈谈',false,'会议目录',true),/语音通话/)
  }
})

test('收音保留开头，滤掉短促噪音，容许换气和略长的耳机插话',()=>{
  const d=detector(),silence=new Int16Array(320),speech=silence.map(()=>2500)
  const feed=(frame,n,barge=false)=>Array.from({length:n},()=>d.push(frame,barge))
  feed(silence,55)
  assert.ok(!feed(speech,3).some(e=>e.start))
  feed(silence,55)
  assert.ok(!feed(speech,10,true).some(e=>e.start))
  assert.equal(feed(speech,2,true).at(-1).start,true)
  assert.ok(!feed(silence,35).some(e=>e.complete))
  feed(speech,20)
  const result=feed(silence,55).at(-1)
  assert.equal(result.complete,true)
  assert.ok(result.data.includes(silence))
  assert.equal(result.data.filter(f=>f===speech).length,32)
  assert.ok(!feed(silence,110).some(e=>e.complete))
  let limited=false
  for(let i=0;i<4250&&!limited;i++)limited=!!d.push(speech).limit
  assert.ok(limited)
  assert.ok(!d.take())
})

test('自然声保留问句、引号和中英文词组，长句按语义分段',()=>{
  const phrases=s=>speechChunks(s,true)
  for(const id of ['codex','agy']){
    assert.equal(phrases(demo[id]).length,2)
    assert.equal(phrases(demo[id]).join(''),demo[id])
    assert.ok(voices[id].some(v=>v.speaker===(id==='codex'?69:5)))
  }
  assert.deepEqual(phrases('我说：“先做五张看看。”你觉得有必要先把这件事做完再下单吗？'),
    ['我说：“先做五张看看。”','你觉得有必要先把这件事做完再下单吗？'])
  assert.deepEqual(phrases('别忘了问大家，哪个步骤最容易卡住。'),['别忘了问大家，哪个步骤最容易卡住。'])
  assert.deepEqual(phrases('先请大家体验第一版，记录他们遇到的困难，再回到会议室讨论下一步。'),
    ['先请大家体验第一版，记录他们遇到的困难，','再回到会议室讨论下一步。'])
  const text='明天下午 14:30 先让 GPT 和 Gemini 一起看看 3D 小样，完成 87.5% 后再复核。'
  const parts=phrases(text)
  assert.equal(parts.join(''),text)
  for(const word of ['GPT','Gemini','14:30','87.5%'])assert.ok(parts.some(part=>part.includes(word)))
  const long='带上样卡和会议资料去现场看看'.repeat(20)+'。'
  assert.equal(phrases(long).join(''),long)
  assert.ok(phrases(long).every(s=>s.length<=40))
})

const example='GPT，你总结下客户端中，旅行计划聊天的全部内容？'
test('委派由本机控制轮数与角色，支持互换、提前验收和指定轮数复核',()=>{
  for(const lead of ids)for(const early of [true,false])for(const max of [1,2,5]){
    const worker=lead==='agy'?'codex':'agy'
    const r=newTask({goal:'制作方案',max,lead,early})
    const stages=[]
    while(nextStep(r.task)){
      const p=stepPacket(r.task)
      assert.match(taskPrompt(p),/制作方案/)
      stages.push(p.id)
      assert.equal(p.id,['plan','audit'].includes(p.stage)?lead:worker)
      assert.throws(()=>taskPrompt({...p,id:'other'}))
      acceptStep(r,p.stage==='audit'?'【通过】\n验收意见已核对':p.stage==='plan'?'派工':'完整交付 '+p.cycle)
      assert.ok(stages.length<=11)
    }
    const n=early?1:max
    assert.equal(stages.length,2*n+1)
    assert.equal(r.task.outcome,'passed')
    assert.match(r.answers[lead].text,new RegExp('完整交付 '+n+'$'))
    assert.throws(()=>stepPacket(r.task))
  }
  for(const bad of [{max:6},{max:0},{max:1.5},{lead:'user'},{depth:'custom'}])assert.throws(()=>newTask({goal:'方案',...bad}))
})

test('委派阶段的默认档位、返工与复审参数不影响普通会议，旧任务维持原有设置',()=>{
  const prefs={agy:{model:'gemini-4-neon',effort:'low',fast:false},codex:{effort:'medium',fast:true}}
  const {task}=newTask({goal:'默认验收'})
  assert.deepEqual([task.lead,task.depth,task.max,task.early],['agy','full',2,true])
  for(const [stage,id,level] of [['plan','agy','medium'],['work','codex','xhigh'],['audit','agy','high'],['revise','codex','xhigh']]){
    const settings=taskSeatSettings(task,stage,prefs)
    assert.deepEqual(settings,{...prefs[id],effort:level})
    const {args}=requestSpec(id,'任务',settings,'C:\\test',undefined,true)
    assert.equal(args[args.indexOf('--effort')+1],level)
    if(id==='codex')assert.equal(args[args.indexOf('--service-tier')+1],'fast')
    else assert.equal(args[args.indexOf('--model')+1],'gemini-4-neon')
  }
  assert.equal(prefs.agy.effort,'low')
  assert.equal(prefs.codex.effort,'medium')
  delete task.efforts
  assert.deepEqual(taskSeatSettings(task,'audit',prefs),prefs.agy)
  assert.deepEqual(taskSeatSettings(task,'revise',prefs),prefs.codex)
})

test('委派支持模型档位限制、自动编排和自定义三个阶段，拒绝非法档位',()=>{
  assert.equal(supportedEffort('xhigh',['low','medium','high']),'high')
  assert.equal(supportedEffort('high',[]),'default')
  const efforts={plan:'default',work:'high',audit:'default'}
  const {task}=newTask({goal:'自动编排',efforts})
  const agy={model:'gemini-pro-orchestrator',effort:'default',fast:false}
  assert.deepEqual(taskSeatSettings(task,'plan',{agy}),agy)
  assert.deepEqual(taskSeatSettings(task,'audit',{agy}),agy)
  efforts.work='low'
  assert.equal(task.efforts.work,'high')
  assert.throws(()=>newTask({goal:'无效',efforts:{...efforts,audit:'ultra'}}))
  assert.throws(()=>newTask({goal:'无效',efforts:{...efforts,work:'bad'}}))
})

test('长稿抽查与全文精审发送范围不同，完整成果保留，背景不泄露',()=>{
  const original='开篇'+'一'.repeat(555)+'核对标记甲'+'二'.repeat(700)+'中段'+'三'.repeat(760)+'核对标记乙'+'四'.repeat(600)+'结尾'
  const m={context:'选中的附件',rounds:[]}
  const hidden=openRound(m,'私下问题','sealed')
  respond(m,hidden,'codex','未公开原话')
  for(const depth of ['light','full']){
    const r=newTask({goal:'检查细节',depth,background:taskBackground(m)})
    acceptStep(r,'派工细节\n【验收清单】\n测量准确')
    assert.match(stepPacket(r.task).brief,/选中的附件/)
    assert.doesNotMatch(stepPacket(r.task).brief,/未公开原话/)
    acceptStep(r,original+(depth==='light'?'\n【验收要点】\n证据A':''))
    const p=stepPacket(r.task)
    assert.ok(p.brief.includes('测量准确'))
    assert.match(p.brief,/开篇[\s\S]*中段[\s\S]*结尾/)
    if(depth==='full'){
      assert.ok(p.brief.includes(original))
      assert.match(p.brief,/选中的附件[\s\S]*派工细节/)
    }else{
      assert.doesNotMatch(p.brief,/核对标记|选中的附件|派工细节/)
      assert.match(p.brief,/证据A/)
      assert.ok(p.brief.length<1800)
    }
    acceptStep(r,'【通过】\n已核对')
    assert.ok(r.answers.agy.text.endsWith(original))
  }
  assert.match(auditMaterial({text:'旧'.repeat(3000)},'light'),/未单列证据/)
  assert.ok(auditMaterial({text:'旧'.repeat(1800)},'light').includes('旧'.repeat(1800)))
})

test('不把未知验收回复当成通过，达到上限后保留末稿交给 小乐 裁决并可恢复',async()=>{
  const r=newTask({goal:'节约成本',criteria:'可验证',max:1,lead:'codex',depth:'full'})
  acceptStep(r,'派工过程')
  acceptStep(r,'最后成果')
  for(const input of ['还未通过','【通过】','稿件中写着【通过】\n未核实']){
    assert.throws(()=>acceptStep(r,input))
    assert.equal(nextStep(r.task).stage,'audit')
  }
  acceptStep(r,'【需修改】\n证据缺失')
  assert.equal(nextStep(r.task),null)
  assert.equal(r.task.outcome,'pending')
  assert.match(r.answers.codex.text,/待 小乐 裁决[\s\S]*证据缺失[\s\S]*最后成果/)
  const tmp=await mkdtemp(join(tmpdir(),'leyou-task-test-')),root=join(tmp,'room')
  const workspace=workspaceResolver(root,join(tmp,'index'))
  const [body]=archivePackets({title:'委派测试',id:crypto.randomUUID(),changed:Date.now(),rounds:[r]})
  assert.ok(validArchive(body))
  assert.doesNotMatch(JSON.stringify(body),/派工过程|unparsed/)
  const file=await archiveWriter(workspace)(body)
  for(const mdOnly of [false,true]){
    if(mdOnly)await writeFile(file.replace(/\.md$/,'.json'),'无效记录')
    const {meetings}=await scanRecords(root)
    const restored=await restoreRecord(meetings[0],workspace,tmp)
    assert.equal(restored.rounds[0].answers.codex.text,r.answers.codex.text)
    assert.equal(restored.rounds[0].flow.kind,'task')
  }
})
test('点名 GPT 总结指定聊天或项目，普通提问不触发读取',()=>{
  for(const s of [example,'GPT，整理 Codex 客户端里的「旅行计划」对话','一号，梳理客户端中旅行计划的聊天']){
    assert.deepEqual(chatRequest(s,'both'),{query:'旅行计划',kind:'chat'})
  }
  assert.deepEqual(chatRequest('请总结客户端中的 demo.example 项目下所有聊天','codex'),{query:'demo.example',kind:'project'})
  for(const s of ['总结客户端里的旅行计划聊天','Gemini，帮我总结客户端中的旅行计划对话','GPT，旅行计划聊天是什么','GPT，总结本场发言'])assert.equal(chatRequest(s,'both'),undefined)
  const {args}=requestSpec('codex','test',{},'C:\\会议',undefined,true)
  assert.ok(args.includes('--ephemeral')&&args.includes('--no-read-memories')&&!args.includes('resume'))
})

test('只读当前账户指定聊天，跨页保留用户与助手发言，排除工具、图片和内部推理',async()=>{
  const chat={id:crypto.randomUUID(),name:'旅行计划',cwd:join(tmpdir(),'demo.example'),updatedAt:99}
  const rpc=async(method,p)=>{
    if(method==='thread/list'){
      assert.equal(p.currentAccountOnly,true)
      assert.equal(p.archived,false)
      return p.cursor?{data:[chat]}:{data:[{...chat,id:'other',name:'不相关',cwd:tmpdir()}],nextCursor:'page2'}
    }
    assert.equal(method,'thread/turns/list')
    assert.equal(p.threadId,chat.id)
    assert.equal(p.sortDirection,'asc')
    if(p.cursor)return {data:[{items:[{type:'agentMessage',text:'末轮答复'}]}]}
    return {data:[{items:[
      {type:'userMessage',content:[{type:'image',url:'排除'},{type:'text',text:'# Files mentioned by the user:\n排除\n## My request:\n第一轮提问'}]},
      {type:'reasoning',text:'排除'},{type:'commandExecution',text:'排除'},{type:'agentMessage',text:'答复'}
    ]}],nextCursor:'next'}
  }
  const rows=await listChats(rpc,chatRequest(example))
  assert.equal(rows.length,1)
  assert.deepEqual(rows,await listChats(rpc,{kind:'project',query:'demo.example'}))
  const {text,count}=await readChats(rpc,rows)
  assert.equal(count,2)
  assert.match(text,/第一轮提问[\s\S]*答复[\s\S]*末轮答复/)
  assert.doesNotMatch(text,/排除/)
  const long='甲'.repeat(55999)+'🪴\n'+'乙'.repeat(60000)
  const parts=segments(long)
  assert.equal(parts.join(''),long)
  assert.ok(parts.every(s=>s.isWellFormed()))
})

test('聊天总结一次性授权，不能换来源、跳段或重放',async()=>{
  const jobs=chatJobs({list:async()=>[{id:'A'}],read:async()=>({text:'甲'.repeat(56000)+'乙',count:3})})
  const {key}=await jobs.search(example,'both')
  await assert.rejects(jobs.prepare(key,['B']))
  assert.equal((await jobs.prepare(key,['A'])).steps,2)
  await assert.rejects(jobs.step(key,1,assert.fail))
  assert.deepEqual(await jobs.step(key,0,async()=>({answer:'中间结果'})),{more:true})
  await assert.rejects(jobs.step(key,0,assert.fail))
  assert.deepEqual(await jobs.step(key,1,async p=>{
    assert.match(p,/中间结果[\s\S]*乙/)
    assert.doesNotMatch(p,/甲/)
    return '终稿'
  }),{answer:'终稿'})
  await assert.rejects(jobs.step(key,1,assert.fail))
})

function openRound(m,text,mode='both',review){
  const r=makeRound(m,text,mode,review)
  m.rounds.push(r)
  return r
}
function respond(m,r,id,answer){
  const packet=packetFor(m,r,id)
  recordTurn(m,r,id,packet,{answer,ticket:crypto.randomUUID()})
  return packet
}

test('同场按席位补齐新增内容，补请冻结资料，定论可更正或撤回',()=>{
  const m={id:crypto.randomUUID(),context:'初始资料',rounds:[]}
  const first=openRound(m,'最初的问题')
  respond(m,first,'codex','一号开场')
  respond(m,first,'agy','二号开场')
  first.decision='试行'
  m.context+='\n新增资料'
  const second=openRound(m,'GPT，另一个问题')
  const g=respond(m,second,'codex','一号后续')
  assert.ok(g.ticket)
  assert.match(g.brief,/新增资料[\s\S]*二号开场[\s\S]*试行[\s\S]*另一个问题/)
  assert.doesNotMatch(g.brief,/初始资料|一号开场|最初的问题/)
  first.decision='确定上线'
  const third=openRound(m,'GPT，再具体点')
  const next=respond(m,third,'codex','一号细节')
  assert.match(next.brief,/确定上线/)
  assert.doesNotMatch(next.brief,/资料|试行|另一个问题|一号后续/)
  const before=m.links.agy.ticket
  const late=respond(m,second,'agy','二号迟到')
  assert.equal(late.meetingId,undefined)
  assert.equal(before,m.links.agy.ticket)
  assert.match(late.brief,/试行/)
  assert.doesNotMatch(late.brief,/一号后续|确定上线|再具体点/)
  first.decision=''
  const fourth=openRound(m,'共同讨论')
  const a=respond(m,fourth,'agy','二号总结')
  assert.equal(a.ticket,before)
  assert.match(a.brief,/新增资料[\s\S]*一号开场[\s\S]*另一个问题[\s\S]*一号后续[\s\S]*二号迟到[\s\S]*再具体点[\s\S]*一号细节/)
  assert.doesNotMatch(a.brief,/二号开场|确定上线|试行|初始资料/)
  const b=respond(m,fourth,'codex','一号总结')
  assert.match(b.brief,/撤回[\s\S]*二号迟到/)
  assert.doesNotMatch(b.brief,/一号细节|二号总结|一号后续/)
  m.context='完全替换'
  const reset=packetFor(m,openRound(m,'继续'),'agy')
  assert.equal(reset.ticket,undefined)
  assert.match(reset.brief,/完全替换/)
  assert.doesNotMatch(reset.brief,/新增资料|初始资料/)
})

test('保密发言不能在原生线程被带入，延后公开只同步一次',()=>{
  const m={id:crypto.randomUUID(),context:'',rounds:[]}
  const r=openRound(m,'未公布的问题','sealed')
  respond(m,r,'codex','保密一')
  respond(m,r,'agy','保密二')
  r.answers.codex.visible=true
  const second=openRound(m,'继续问')
  r.answers.agy.visible=true // revealed after the snapshot, including for a late invite
  const g=respond(m,second,'codex','公开一')
  const a=respond(m,second,'agy','公开二')
  assert.ok(g.ticket)
  assert.equal(a.ticket,undefined)
  assert.match(a.brief,/保密一/)
  assert.doesNotMatch(g.brief+a.brief,/保密二|公开一/)
  const third=openRound(m,'下个问题')
  for(const id of ids){
    const sent=respond(m,third,id,'新回复')
    assert.ok(sent.ticket)
    assert.equal(sent.brief.split('保密二').length,2)
  }
  const fourth=openRound(m,'再问')
  for(const id of ids)assert.doesNotMatch(packetFor(m,fourth,id).brief,/保密二/)
})

test('长会本地提取定论和节选，公开纪要保留原文，核对旧轮使用两份原答',()=>{
  const m={id:crypto.randomUUID(),context:'背景',rounds:[]}
  for(let i=0;i<28;i++){
    const r=openRound(m,'测试问题'+i)
    respond(m,r,'codex','开头'+i+'长'.repeat(2000)+'正文结束')
    Object.assign(r.answers.agy,{state:'done',visible:i===0,text:i===0?'二号原文':'不准出现'})
  }
  m.rounds[0].decision='关键结论'
  assert.ok(m.rounds.some(r=>r.answers.codex.sync==='摘要衔接'))
  const last=openRound(m,'切换参会者')
  const p=respond(m,last,'agy','了解')
  assert.ok(p.brief.length<16500)
  assert.match(p.brief,/本地摘要[\s\S]*关键结论[\s\S]*测试问题27/)
  assert.doesNotMatch(p.brief,/不准出现/)
  assert.match(minutes(m),/开头0长{2000}正文结束/)
  const review=packetFor(m,openRound(m,'核对原文','both',m.rounds[0]),'agy')
  assert.equal(review.ticket,undefined)
  assert.match(review.brief,/开头0长{2000}正文结束[\s\S]*二号原文/)
})

test('原生命令只按明确编号续聊，拒绝任意参数，解析两种事件',()=>{
  const threadId=crypto.randomUUID()
  for(const id of ids){
    const spec=requestSpec(id,'增量',{},'C:\\会议',threadId)
    assert.ok(spec.args.includes(threadId))
    assert.ok(spec.args.includes('--sandbox'))
    assert.ok(!spec.args.some(a=>['--continue','--last','--ephemeral'].includes(a)))
    assert.throws(()=>requestSpec(id,'增量',{},undefined,'--last'))
    if(id==='codex'){
      assert.deepEqual(spec.args.slice(-3),['resume',threadId,'-'])
      assert.ok(!spec.args.includes('--service-tier'))
    }else assert.equal(spec.args[spec.args.indexOf('--conversation')+1],threadId)
  }
  const lines=(...events)=>events.map(e=>JSON.stringify(e)).join('\n')
  const result={event:'result',result:{status:'SUCCESS',response:'收到'}}
  assert.equal(parseTurn('agy',lines({event:'init',conversation_id:threadId},result)).threadId,threadId)
  assert.equal(parseTurn('agy',lines({...result,result:{...result.result,conversation_id:threadId}})).threadId,threadId)
  assert.deepEqual(parseTurn('codex',lines({type:'thread.started',thread_id:threadId},
    {type:'item.completed',item:{type:'agent_message',text:'收到'}},{type:'turn.completed'})),{answer:'收到',threadId})
})

test('句首点名只覆盖本轮，保留原话，普通提及不切换接收人',()=>{
  const m={title:'点名',context:'请 GPT 和 Gemini 作答',rounds:[],mode:'sealed'}
  for(const [id,list] of [['codex',['GPT，','gPt, ',' GPT ：','一号：','员工一号,','@GPT ','1号，','1号 ','１号:','@1号 ']],['agy',['Gemini，','GEMINI:','二号，','员工二号：','＠Gemini ','2号,','2号\n','２号：','员工2号 ']]]){
    for(const prefix of list){
      const text=prefix+'有什么风险？'
      const r=makeRound(m,text,m.mode)
      assert.equal(r.mode,id)
      assert.equal(r.answers[id].state,'ready')
      assert.equal(r.answers[id].visible,true)
      assert.equal(r.answers[ids.find(x=>x!==id)].state,'away')
      assert.equal(r.question,text)
      assert.ok(r.brief.endsWith('【主持人本轮提问】\n有什么风险？'))
    }
  }
  for(const [text,mode,body] of [['一号请回答','codex','请回答'],['1号你怎么看？','codex','你怎么看？'],['二号帮我看看','agy','帮我看看'],['2号说说理由','agy','说说理由']]){
    assert.deepEqual(addressQuestion(text,'both'),{mode,body,named:true})
  }
  for(const text of ['我想问 GPT，怎么样？','GPT 和 Gemini 有何差异？','GPT-6.3 如何？','Gemini Neon 怎么选？','一号方案有哪些不足？','1号方案怎么样？','2号线怎么走？','听听2号的意见','1号和2号各说一句']){
    assert.deepEqual(addressQuestion(text,'sealed'),{named:false,body:text,mode:'sealed'})
  }
  assert.throws(()=>makeRound(m,'GPT，','both'),/问题/)
  assert.throws(()=>makeRound(m,'2号','both'),/问题/)
  assert.equal(m.mode,'sealed')
  assert.equal(makeRound(m,'下一轮呢？',m.mode).mode,'sealed')
})

test('发言隔离、主持决定与导出',()=>{
  const m={context:'资料一',title:'会议',rounds:[]}
  const r=makeRound(m,'问一','sealed')
  m.rounds.push(r)
  for(const id of ids)Object.assign(r.answers[id],{state:'done',text:'答复'+id})
  assert.doesNotMatch(minutes(m),/答复/)
  assert.match(minutes(m),/乐游会议室/)
  r.answers.codex.visible=true
  r.decision='决定一'
  m.context='资料二'
  const next=makeRound(m,'问二','both')
  for(const s of [minutes(m),next.brief]){
    assert.match(s,/答复codex/);assert.match(s,/决定一/);assert.doesNotMatch(s,/答复agy/)
  }
  assert.match(r.brief,/资料一/)
  assert.doesNotMatch(r.brief,/资料二|答复/)
  r.answers.agy.visible=true
  assert.match(minutes(m),/主持人 · 小乐[\s\S]*员工一号 · GPT[\s\S]*员工二号 · Gemini/)
  const verify=makeRound(m,'核对','both',r)
  assert.match(verify.brief,/答复agy/)
  assert.equal(verify.brief.split('答复codex').length,2)
  assert.equal(makeRound(m,'单独','agy').answers.codex.state,'away')
})
test('会议室进程单独关闭二号的自动更新',()=>{
  const before=process.env.AGY_CLI_DISABLE_AUTO_UPDATE
  assert.equal(agentEnv('agy').AGY_CLI_DISABLE_AUTO_UPDATE,'true')
  assert.equal(agentEnv('codex').AGY_CLI_DISABLE_AUTO_UPDATE,before)
  assert.equal(process.env.AGY_CLI_DISABLE_AUTO_UPDATE,before)
})
test('Gemini 后台拒绝命令单独提示，不误报登录、不回显命令和路径',()=>{
  const reason='permission check failed for command "Get-ChildItem privateDir": user denied permission to run command'
  const block=JSON.stringify({event:'result',result:{status:'ERROR',error:reason}})
  for(const event of [block,JSON.stringify({event:'tool_call',tool_call:{name:'run_command'}})+'\n'+JSON.stringify({event:'result',result:{status:'CANCELLED'}})]){
    assert.throws(()=>parseTurn('agy',event,'',1),e=>e.code==='TOOL_BLOCKED'&&!/登录|Get-ChildItem|privateDir/.test(e.message))
  }
  assert.throws(()=>parseTurn('agy','','unauthenticated',1),/登录/)
  assert.throws(()=>parseTurn('agy','','resource_exhausted',1),/额度/)
  assert.throws(()=>parseTurn('agy','','timeout waiting for response',1),/连接/)
})
test('二号补请、续聊和仅按讨论重试不引导枚举目录，明确查资料和附图仍可只读',()=>{
  const question='之前打算坐火车，还没比较过自驾。',cwd='C:\\测试文件夹'
  for(const resume of [true,false]){
    const invite=promptFor('agy',question,false,cwd,resume,false,[],{supplement:true})
    assert.ok(invite.includes('补请')&&invite.includes('不要调用工具')&&invite.endsWith(question))
    assert.ok(!invite.includes(cwd))
    const retry=promptFor('agy',question,false,cwd,resume,false,[],{textOnly:true})
    assert.match(retry,/不要调用任何工具/)
    assert.ok(!retry.includes(cwd)&&!retry.includes('只读工具'))
    assert.match(promptFor('agy','查看本地文件',false,cwd,resume),/只读工具/)
    assert.match(promptFor('agy','读图',false,cwd,resume,false,['test.png'],{supplement:true}),/read_file[\s\S]*test\.png/)
  }
})
test('两个命令行均使用标准输入，异常不产生虚构发言',()=>{
  for(const id of ids){
    const prompt=promptFor(id,'含换行\n测试特殊字符"$&',false)
    assert.ok(prompt.includes(id==='agy'?'员工二号，会议昵称为 Gemini':'员工一号，会议昵称为 GPT'))
    assert.ok(prompt.includes('主持人 小乐'))
    const {input,args}=requestSpec(id,prompt)
    assert.equal(args.includes(prompt),false)
    assert.equal(id==='agy'?JSON.parse(input).message.content:input.trim(),prompt)
    assert.throws(()=>parseReply(id,'','',0))
    assert.throws(()=>parseReply(id,'','unauthenticated',1),/登录/)
  }
  const c='{"type":"item.completed","item":{"type":"agent_message","text":"好"}}\n'
  assert.throws(()=>parseReply('codex',c))
  assert.equal(parseReply('codex',c+'{"type":"turn.completed"}'),'好')
  assert.equal(parseReply('agy','{"event":"result","result":{"status":"SUCCESS","response":"收到"}}'),'收到')
  assert.throws(()=>parseReply('agy','{"event":"result","result":{"status":"ERROR","response":"假回复"}}'))
})
test('员工强度独立，GPT 默认采用模型建议强度并显式关闭快速模式',()=>{
  for(const id of ids) {
    const original=requestSpec(id,'原始问题')
    assert.equal(original.args.includes('--effort'),id==='codex')
    assert.equal(original.args.includes('--service-tier'),id==='codex')
    for(const effort of Object.keys(effortLabels)){
      if(id==='agy'&&effort==='ultra')continue
      if(id==='codex'&&effort!=='default'&&!gptProfile.levels.includes(effort)){
        assert.throws(()=>requestSpec(id,'原始问题',{effort}),/不支持/)
        continue
      }
      for(const fast of id==='codex'?[true,false]:[false]){
        const {args,input}=requestSpec(id,'原始问题',{effort,fast})
        assert.equal(input,original.input)
        if(id==='codex'){
          assert.equal(args.includes('--model'),!!gptProfile.id)
          if(gptProfile.id)assert.equal(args[args.indexOf('--model')+1],gptProfile.id)
          assert.equal(args.includes('--no-subagents'),effort!=='ultra')
        }
        assert.equal(args.includes('--effort'),id==='codex'||effort!=='default')
        if(args.includes('--effort'))assert.equal(args[args.indexOf('--effort')+1],effort==='default'?gptProfile.base:effort)
        assert.equal(args.includes('--service-tier'),id==='codex')
        if(id==='codex')assert.equal(args[args.indexOf('--service-tier')+1],fast?'fast':'default')
      }
    }
  }
  for(const invalid of [null,[],{effort:'toString'},{effort:'--help'},{fast:1},{effort:['high']}]){
    assert.throws(()=>requestSpec('codex','问',invalid),/思考设置/)
  }
  assert.throws(()=>requestSpec('agy','问',{fast:true}),/思考设置/)
  assert.throws(()=>parseReply('agy','','Invalid effort level',1),/思考强度/)
  assert.throws(()=>parseReply('codex','','Unsupported service_tier',1),/快速模式/)
})
test('自动识别本机最新的正式 Astra，五档强度按原值传递',()=>{
  const entry=slug=>({slug,visibility:'list',supported_reasoning_levels:[{effort:'medium'}],default_reasoning_level:'medium'})
  assert.equal(latestAstra([entry('gpt-6.9-astra'),entry('gpt-6.10-astra'),{...entry('gpt-8-astra'),visibility:'hide'}]).id,'gpt-6.10-astra')
  assert.equal(latestAstra([]).id,'')
  assert.throws(()=>requestSpec('agy','问',{effort:'ultra'}))
  assert.throws(()=>requestSpec('codex','问',{model:'gemini-4-neon'}))
})
test('按二号的真实模型名称组合参数，拒绝不支持的档位和任意命令行参数',()=>{
  const list='gemini-4-neon-high\tGemini Neon (High)\ngemini-4-carbon-medium\tGemini Carbon (Medium)\ngemini-pro-orchestrator-neon\tOrchestrator (Neon)'
  const current=JSON.stringify({command:{name:'model',data:{id:'gemini-4-neon-high',effort:'high'}},num_turns:0})
  assert.deepEqual(parseAgyCatalog(list,current),{model:'gemini-4-neon',effort:'high',available:{'gemini-4-neon':['high'],'gemini-4-carbon':['medium'],'gemini-pro-orchestrator-neon':[]}})
  assert.throws(()=>parseAgyCatalog('',current))
  for(const model of ['gemini-4-carbon','claude-opus-5-5','gemini-pro-orchestrator','--help','constructor'])assert.throws(()=>requestSpec('agy','问',{model,effort:'xhigh'}))
  assert.deepEqual(requestSpec('agy','问',{model:'gemini-4-neon',effort:'xhigh'}).args.slice(0,4),['--model','gemini-4-neon','--effort','xhigh'])
  assert.deepEqual(requestSpec('agy','问',{model:'gemini-pro-orchestrator-neon'}).args.slice(0,3),['--model','gemini-pro-orchestrator-neon','--input-format'])
})
test('删除中间轮次后重排评审、纪要和交叉印证，旧材料不进入补请或续聊',()=>{
  const m={id:crypto.randomUUID(),changed:Date.now()-1000,title:'保留标题',rounds:[],context:'会议资料'}
  const first=openRound(m,'保留问题')
  respond(m,first,'codex','保留答案')
  const drop=openRound(m,'丢弃问题')
  respond(m,drop,'agy','丢弃回答')
  respond(m,drop,'codex','丢弃回答二')
  drop.decision='丢弃决定'
  const reply=openRound(m,'待核对',undefined,drop)
  respond(m,reply,'codex','保留核对结果')
  const notes=minutesRound(m)
  m.rounds.push(notes)
  respond(m,notes,'codex','未涉及被删话题的纪要')
  const assess=assessmentRound(m,4,'额外要求')
  m.rounds.push(assess)
  respond(m,assess,'agy','评审结论')
  const compare=comparisonRound(m,5)
  m.rounds.push(compare)
  const task=newTask({goal:'任务',background:taskBackground(m)})
  m.rounds.push(task)
  const next=withoutRound(m,drop.id)
  assert.ok(JSON.stringify(m).includes('丢弃回答'))
  assert.doesNotMatch(JSON.stringify(next),/丢弃|ticket/)
  assert.equal(next.rounds[1].reviewId,undefined)
  assert.deepEqual(flowChoices(next.rounds),{notes:[3],reviews:[4]})
  assert.match(next.rounds.at(-1).task.background,/保留答案/)
  assert.match(next.rounds[4].brief,/额外要求[\s\S]*第 3 轮纪要和第 4 轮评审/)
  assert.ok(archivePackets(next).every(validArchive))
  const detached=withoutRound(next,notes.id)
  assert.deepEqual(flowChoices(detached.rounds),{notes:[],reviews:[]})
  assert.doesNotMatch(JSON.stringify(detached),/未涉及被删话题的纪要/)
  assert.match(minutes(detached),/评审结论/)
  assert.ok(archivePackets(detached).every(validArchive))
  const turn=openRound(detached,'继续')
  const packet=packetFor(detached,turn,'agy')
  assert.equal(packet.ticket,undefined)
  assert.match(packet.brief,/保留答案/)
  assert.doesNotMatch(packet.brief,/丢弃/)
})

test('星标可从 JSON 和 Markdown 恢复，不改变模型收到的讨论和手动导出的纪要',async()=>{
  const tmp=await mkdtemp(join(tmpdir(),'leyou-stars-'))
  const root=join(tmp,'room'),workspace=workspaceResolver(root,join(tmp,'index')),archive=archiveWriter(workspace)
  const m={id:crypto.randomUUID(),title:'查看重点',rounds:[],changed:Date.now()-8000}
  const first=openRound(m,'普通话题')
  respond(m,first,'codex','第一份答复')
  const second=openRound(m,'关键话题','sealed')
  respond(m,second,'agy','不公开的意见')
  second.decision='保留这轮'
  const brief=makeRound(m,'下一步','both').brief
  const [old]=archivePackets(m),file=await archive(old)
  assert.ok(!Object.hasOwn(old.rounds[1],'starred'))
  second.starred=true
  m.changed++
  const [packet]=archivePackets(m)
  assert.ok(packet.rounds[1].starred)
  assert.ok(validArchive(packet))
  const bad=structuredClone(packet)
  bad.rounds[0].starred='yes'
  assert.equal(validArchive(bad),false)
  assert.equal(makeRound(m,'下一步','both').brief,brief)
  assert.doesNotMatch(minutes(m),/★|不公开的意见/)
  assert.equal(await archive(packet),file)
  const json=file.replace(/\.md$/,'.json')
  assert.match(await readFile(file,'utf8'),/第 2 轮 · 等我点名 · \d\d:\d\d:\d\d ★/)
  assert.doesNotMatch(await readFile(json,'utf8'),/不公开的意见/)
  for(const useJson of [true,false]){
    if(!useJson)await rename(json,json+'.saved')
    const {meetings,skipped}=await scanRecords(root)
    assert.equal(skipped,0)
    assert.equal(meetings[0].parts[0].json,useJson)
    const m2=await restoreRecord(meetings[0],workspace,join(tmp,'sessions'))
    assert.deepEqual(m2.rounds.map(r=>!!r.starred),[false,true])
    assert.ok(withoutRound(m2,m2.rounds[0].id).rounds[0].starred)
  }
  await rename(json+'.saved',json)
  second.starred=false
  m.changed++
  await archive(archivePackets(m)[0])
  assert.doesNotMatch(await readFile(file,'utf8'),/★/)
  assert.doesNotMatch(await readFile(json,'utf8'),/starred/)
})

test('批量删选按原编号一次重排，保留纪要、评审、交叉印证的来源及任务背景',()=>{
  const m={id:crypto.randomUUID(),changed:Date.now()-1000,title:'移除甲',rounds:[],context:'保留资料',draft:'保留草稿'}
  const a=openRound(m,'移除甲')
  respond(m,a,'codex','移除回答')
  const b=openRound(m,'保留乙')
  b.folded=true
  respond(m,b,'codex','乙的意见')
  const note=minutesRound(m)
  m.rounds.push(note)
  respond(m,note,'codex','公开纪要')
  const c=openRound(m,'移除丙')
  respond(m,c,'agy','移除建议')
  const review=assessmentRound(m,3,'重点要求')
  m.rounds.push(review)
  respond(m,review,'agy','核对意见')
  const d=openRound(m,'移除丁')
  const compare=comparisonRound(m,5)
  m.rounds.push(compare)
  const task=newTask({goal:'保留任务',background:taskBackground(m)})
  m.rounds.push(task)
  const next=withoutRounds(m,[d.id,a.id,c.id])
  assert.deepEqual(next.rounds.map(r=>r.id),[b.id,note.id,review.id,compare.id,task.id])
  assert.equal(next.title,'保留乙')
  assert.equal(next.draft,m.draft)
  assert.ok(next.rounds[0].folded)
  assert.deepEqual(flowChoices(next.rounds),{notes:[2],reviews:[3]})
  assert.match(next.rounds[3].brief,/重点要求[\s\S]*第 2 轮纪要和第 3 轮评审/)
  assert.match(next.rounds[4].task.background,/保留资料[\s\S]*乙的意见/)
  assert.doesNotMatch(JSON.stringify(next),/移除|ticket/)
  assert.ok(archivePackets(next).every(validArchive))
  assert.throws(()=>withoutRounds(m,[]))
  assert.throws(()=>withoutRounds(m,[a.id,'unknown']))
  assert.equal(m.rounds.length,8)
  const partial=withoutRounds(m,[a.id,note.id,d.id])
  assert.deepEqual(flowChoices(partial.rounds),{notes:[],reviews:[]})
  assert.doesNotMatch(JSON.stringify(partial),/公开纪要/)
  assert.ok(archivePackets(partial).every(validArchive))
})

test('批量删除多天的讨论后只恢复未选中的轮次，全部删除后存档为空',async()=>{
  const tmp=await mkdtemp(join(tmpdir(),'leyou-batch-'))
  const root=join(tmp,'dir'),workspace=workspaceResolver(root,join(tmp,'idx')),archive=archiveWriter(workspace)
  const m={id:crypto.randomUUID(),title:'跨日试验',rounds:[],changed:Date.now()-3000}
  for(let i=0;i<6;i++){
    const r=openRound(m,'议题'+i)
    r.created=new Date(2025,6,1+Math.floor(i/2),10,i).getTime()
    r.space={id:m.id,later:true}
    respond(m,r,'agy','回答'+i)
  }
  const paths=await Promise.all(archivePackets(m).map(archive))
  const next=withoutRounds(m,[5,0,1,3,4].map(i=>m.rounds[i].id))
  const packets=archivePackets(next)
  assert.equal(packets.filter(p=>p.cleared).length,2)
  assert.ok(packets.every(validArchive))
  await Promise.all(packets.map(archive))
  const scan=await scanRecords(root)
  assert.equal(scan.skipped,0)
  const recovered=await restoreRecord(scan.meetings[0],workspace,join(tmp,'sessions'))
  assert.deepEqual(recovered.rounds.map(r=>r.question),['议题2'])
  assert.equal(recovered.rounds[0].number,1)
  const empty=withoutRounds(next,[next.rounds[0].id])
  await Promise.all(archivePackets(empty).map(archive))
  assert.deepEqual(await scanRecords(root),{meetings:[],skipped:0})
  for(const file of paths)assert.doesNotMatch(await readFile(file,'utf8'),/议题|回答/)
})

test('删除跨日唯一一轮和最后一轮后，两种自动存档均不恢复旧内容',async()=>{
  const tmp=await mkdtemp(join(tmpdir(),'leyou-deleted-'))
  const root=join(tmp,'room'),workspace=workspaceResolver(root,join(tmp,'index')),archive=archiveWriter(workspace)
  const m={id:crypto.randomUUID(),title:'待删首问',rounds:[],changed:Date.now()-5000}
  const first=openRound(m,m.title)
  first.created=new Date(2025,5,5,12).getTime()
  first.space={id:m.id,later:true}
  respond(m,first,'codex','待删首答')
  const second=openRound(m,'保留次日')
  second.created=new Date(2025,5,6,12).getTime()
  respond(m,second,'agy','保留次答')
  const files=await Promise.all(archivePackets(m).map(archive))
  const next=withoutRound(m,first.id)
  assert.equal(next.title,'保留次日')
  const packets=archivePackets(next)
  assert.ok(packets.every(validArchive))
  assert.ok(!validArchive({...packets[1],cleared:undefined}))
  assert.ok(!validArchive({...packets[1],created:-1}))
  await Promise.all(packets.map(archive))
  for(const file of files)for(const path of [file,file.replace(/\.md$/,'.json')]){
    assert.doesNotMatch(await readFile(path,'utf8'),/待删/)
  }
  const {meetings,skipped}=await scanRecords(root)
  assert.equal(skipped,0)
  assert.equal(meetings.length,1)
  assert.equal(meetings[0].count,1)
  const restored=await restoreRecord(meetings[0],workspace,join(tmp,'sessions'))
  assert.equal(restored.rounds[0].number,1)
  assert.match(minutes(restored),/保留次答/)
  await Promise.all(archivePackets(withoutRound(next,second.id)).map(archive))
  assert.deepEqual(await scanRecords(root),{meetings:[],skipped:0})
  for(const file of files)await rename(file.replace(/\.md$/,'.json'),file+'.saved')
  assert.deepEqual(await scanRecords(root),{meetings:[],skipped:0})
})

test('按轮次日期归档，只传公开字段，核对跨日补请、同名文件与手动修改保护',async()=>{
  const tmp=await mkdtemp(join(tmpdir(),'leyou-records-'))
  const root=join(tmp,'workspace'),resolve=workspaceResolver(root,join(tmp,'index'))
  const archive=archiveWriter(resolve)
  const m={id:crypto.randomUUID(),title:'标题/不可当路径',rounds:[],context:'原始资料',draft:'备用草稿',changed:Date.now()-10000}
  const first=openRound(m,'首日问题','sealed')
  first.created=new Date(2025,5,5,23,59,56).getTime()
  Object.assign(first.answers.codex,{state:'done',text:'未点名回答'})
  const later=openRound(m,'次日问题','both')
  later.created=new Date(2025,5,6,0,0,2).getTime()
  later.space={id:m.id,later:true}
  respond(m,later,'agy','已公开判断')
  const packets=archivePackets(m)
  assert.equal(packets.length,2)
  assert.doesNotMatch(JSON.stringify(packets),/未点名回答|原始资料|备用草稿|ticket|brief/)
  assert.ok(packets.every(validArchive))
  assert.equal(validArchive({...packets[0],rounds:m.rounds}),false)
  const bad=structuredClone(packets[0])
  bad.rounds[0].answers.codex=first.answers.codex
  assert.equal(validArchive(bad),false)
  const dir=await resolve(first.created)
  await writeFile(join(dir,'会议记录.md'),'用户自己的文件')
  const file=await archive(packets[0]),next=await archive(packets[1])
  assert.equal(file,join(dir,'会议记录-2.md'))
  assert.equal(next,join(root,'2025-06-06','00-00-02','会议记录.md'))
  assert.match(await readFile(next,'utf8'),/第 2 轮[\s\S]*次日问题[\s\S]*已公开判断/)
  assert.doesNotMatch(await readFile(next,'utf8'),/首日问题/)
  first.answers.codex.visible=true
  m.changed++
  const updated=archivePackets(m)[0]
  assert.equal(await archive(updated),file)
  assert.match(await readFile(file,'utf8'),/未点名回答/)
  await assert.rejects(archive(packets[0]),/较新/)
  assert.equal(await archive(updated),file)
  const edited=(await readFile(file,'utf8')).replace('首日问题','我的笔记')
  await writeFile(file,edited)
  m.changed++;m.title='修改后的会议名称'
  const fresh=await archive(archivePackets(m)[0])
  assert.notEqual(fresh,file)
  assert.match(await readFile(fresh,'utf8'),/修改后的会议名称/)
  assert.equal(await readFile(file,'utf8'),edited)
  assert.equal(await readFile(join(dir,'会议记录.md'),'utf8'),'用户自己的文件')
})
test('清空浏览器后扫描跨日存档，恢复原目录、手动回答、定论，缺少会话时从公开记录衔接',async()=>{
  const tmp=await mkdtemp(join(tmpdir(),'leyou-restore-'))
  const root=join(tmp,'room'),sessionDir=join(tmp,'empty-sessions')
  const archive=archiveWriter(workspaceResolver(root,join(tmp,'initial-index')))
  const m={id:crypto.randomUUID(),title:'跨日讨论',rounds:[],changed:Date.now()-10000,draft:'未发草稿',context:'内部资料'}
  const a=openRound(m,'活动名称','sealed')
  a.created=new Date(2025,4,5,20,1).getTime()
  a.decision='名称定为星舟'
  Object.assign(a.answers.codex,{state:'done',visible:true,text:'星舟',manual:true})
  Object.assign(a.answers.agy,{state:'done',visible:false,text:'不可带出'})
  const b=openRound(m,'确定批数','codex')
  b.created=new Date(2025,4,6,9,32,40).getTime()
  b.space={id:m.id,later:true}
  respond(m,b,'codex','五批')
  const packets=archivePackets(m)
  const file=await archive({...packets[0],cursors:{codex:{ticket:'会话凭证'}}})
  const next=await archive(packets[1])
  const data=await readFile(file.replace(/\.md$/,'.json'),'utf8')
  assert.doesNotMatch(data,/未发草稿|内部资料|不可带出|会话凭证|cursors/)
  const result=await scanRecords(root)
  assert.equal(result.skipped,0)
  assert.equal(result.meetings.length,1)
  assert.equal(result.meetings[0].count,2)
  assert.ok(result.meetings[0].parts.every(part=>part.json))
  const workspace=workspaceResolver(root,join(tmp,'empty-index'))
  const restored=await restoreRecord(result.meetings[0],workspace,sessionDir)
  assert.equal(restored.id,m.id)
  assert.equal(restored.title,m.title)
  assert.equal(restored.rounds[0].answers.agy.state,'unrecorded')
  assert.equal(restored.rounds[0].answers.codex.manual,true)
  assert.equal(restored.rounds[0].decision,a.decision)
  assert.equal(join(await workspace(b.created,b.space),'会议记录.md'),next)
  assert.deepEqual(restored.links,{})
  const follow=packetFor(restored,openRound(restored,'接下来呢'),'agy')
  assert.equal(follow.ticket,undefined)
  assert.match(follow.brief,/星舟[\s\S]*名称定为星舟[\s\S]*五批/)
  assert.doesNotMatch(follow.brief,/内部资料|未发草稿|不可带出/)
  // Simulate a lost JSON file without changing the matching original Markdown.
  await writeFile(file.replace(/\.md$/,'.json'),'{}')
  const fallback=await scanRecords(root)
  assert.equal(fallback.skipped,1)
  assert.equal(fallback.meetings[0].parts[0].json,false)
  assert.equal(fallback.meetings[0].count,2)
  await writeFile(file,'# 用户笔记')
  const incomplete=await scanRecords(root)
  assert.equal(incomplete.meetings.length,0)
  assert.ok(incomplete.skipped>0)
})
test('工作区按本机日期建立，同日复用，零点换目录，保留资料并拒绝同名文件',async()=>{
  const root=join(await mkdtemp(join(tmpdir(),'room-tests-')),'乐游会议室')
  const morning=new Date(2026,11,29,0,1).getTime()
  const night=new Date(2026,11,29,23,59).getTime()
  const next=new Date(2026,11,30,0,0).getTime()
  assert.equal(dayName(morning),'2026-12-29')
  assert.equal(dayName(night),'2026-12-29')
  const [a,b]=await Promise.all([prepareWorkspace(morning,root),prepareWorkspace(night,root)])
  assert.equal(a,b)
  await writeFile(join(a,'会议资料.txt'),'保留原文')
  const again=await prepareWorkspace(night,root)
  assert.equal(await readFile(join(again,'会议资料.txt'),'utf8'),'保留原文')
  const c=await prepareWorkspace(next,root)
  assert.equal(c,join(root,'2026-12-30'))
  assert.deepEqual(await readdir(c),[])
  await writeFile(join(root,'2026-12-31'),'同名文件')
  await assert.rejects(prepareWorkspace(new Date(2026,11,31).getTime(),root),/普通目录/)
  assert.throws(()=>dayName('../outside'),/日期/)
  const first=requestSpec('codex','问',{},a).args
  assert.ok(first.includes('--trust'))
  assert.equal(first.includes('--ignore-user-config'),false)
  assert.equal(first[first.indexOf('--cd')+1],a)
  assert.equal(first[first.indexOf('--sandbox')+1],'read-only')
  const second=requestSpec('agy','问',{},b).args
  assert.deepEqual(JSON.parse(second[second.indexOf('--settings')+1]),{trustedWorkspaces:[root,a]})
  assert.ok(second.includes('--sandbox'))
})
test('同日第一场用日期目录，后续按时分秒区分，重名、并发、跨日和重启保持正确',async()=>{
  const tmp=await mkdtemp(join(tmpdir(),'leyou-time-'))
  const root=join(tmp,'工作区'),index=join(tmp,'索引')
  const t=new Date(2026,11,29,9,8,7).getTime(),day=join(root,'2026-12-29')
  const ref=()=>({id:crypto.randomUUID(),later:false})
  const first=ref(),second=ref(),third=ref(),resolve=workspaceResolver(root,index)
  assert.equal(await resolve(t,ref(),true),day)
  assert.equal(await resolve(t,first),day)
  const [a,b,c]=await Promise.all([resolve(t,second),resolve(t,second),resolve(t,third)])
  assert.equal(a,join(day,'09-08-07'))
  assert.equal(b,a)
  assert.equal(c,join(day,'09-08-07-2'))
  await writeFile(join(a,'笔记.txt'),'原文')
  const restart=workspaceResolver(root,index)
  assert.equal(await restart(t+7200000,second),a)
  assert.equal(await restart(t+7200000,first),day)
  assert.equal(await readFile(join(a,'笔记.txt'),'utf8'),'原文')
  assert.equal(await restart(t+86400000,second),join(root,'2026-12-30'))
  assert.equal(await restart(t,second),a)
  assert.equal(await restart(t),day)
  assert.deepEqual((await readdir(day)).sort(),['09-08-07','09-08-07-2'])
  const spec=requestSpec('agy','问',{},a)
  assert.deepEqual(JSON.parse(spec.args[spec.args.indexOf('--settings')+1]).trustedWorkspaces,[root,day,a])
  assert.ok(requestSpec('codex','问',{},a).args.includes(a))
})
test('已有旧版会议时首个新会直接建子目录，跳过同名文件，拒绝目录记录越界',async()=>{
  const tmp=await mkdtemp(join(tmpdir(),'leyou-legacy-'))
  const root=join(tmp,'工作区'),index=join(tmp,'索引'),t=new Date(2026,11,30,17,6,5).getTime()
  const resolve=workspaceResolver(root,index),day=await resolve(t)
  const key={id:crypto.randomUUID(),later:true}
  await writeFile(join(day,'17-06-05'),'不可覆盖')
  assert.equal(await resolve(t,key,true),join(day,'17-06-05-2'))
  assert.equal(await readFile(join(day,'17-06-05'),'utf8'),'不可覆盖')
  await writeFile(join(index,'2026-12-30.json'),JSON.stringify({[key.id]:'../outside'}))
  await assert.rejects(resolve(t,key),/格式有误/)
})
test('纪要保护待公开发言，独立评审收到完整建议，交叉印证按原纪要配对',async()=>{
  const m={id:crypto.randomUUID(),title:'练习',rounds:[],context:'原始会议附件',draft:'未发草稿',changed:Date.now()}
  assert.throws(()=>minutesRound(m),/公开/)
  const sealed=openRound(m,'不可见问题','sealed')
  respond(m,sealed,'agy','不可见内容')
  const open=openRound(m,'旧轮背景','codex')
  respond(m,open,'codex','很长'.repeat(8500)+'末尾要点')
  open.decision='确认测试'
  const first=minutesRound(m)
  assert.match(first.brief,/旧轮背景[\s\S]*末尾要点[\s\S]*确认测试/)
  assert.doesNotMatch(first.brief,/不可见|未发草稿/)
  assert.equal(first.answers.agy.state,'away')
  m.rounds.push(first)
  respond(m,first,'codex','## 会议纪要\n事实甲\n## GPT 建议\n先做方案甲')
  assert.throws(()=>assessmentRound(m,2))
  const second=minutesRound(m)
  m.rounds.push(second)
  respond(m,second,'codex','新版方案乙')
  const references=JSON.stringify(m.links)
  const review=assessmentRound(m,3,'评估成本')
  m.rounds.push(review)
  const prompt=independentPrompt('agy','assess',review.brief)
  assert.ok(prompt.includes(assessmentRule))
  assert.match(prompt,/事实甲[\s\S]*先做方案甲[\s\S]*评估成本/)
  assert.doesNotMatch(prompt,/旧轮背景|原始会议附件|不可见|未发草稿|方案乙/)
  assert.throws(()=>independentPrompt('codex','assess','材料'))
  assert.throws(()=>comparisonRound(m,5))
  const packet=respond(m,review,'agy','不赞同，建议先试用')
  assert.equal(packet.ticket,undefined)
  assert.equal(packet.meetingId,undefined)
  const cross=comparisonRound(m,5,'说明争议')
  assert.match(cross.brief,/方案甲[\s\S]*评估成本[\s\S]*建议先试用[\s\S]*说明争议/)
  assert.doesNotMatch(cross.brief,/方案乙|未发草稿|原始会议附件/)
  m.rounds.push(cross)
  for(const id of ids)respond(m,cross,id,'复核完成')
  assert.equal(JSON.stringify(m.links),references)
  const tmp=await mkdtemp(join(tmpdir(),'leyou-review-test-')),root=join(tmp,'room')
  const workspace=workspaceResolver(root,join(tmp,'index'))
  const body=archivePackets(m)[0]
  assert.ok(validArchive(body))
  assert.doesNotMatch(JSON.stringify(body),/不可见内容|原始会议附件|未发草稿|ticket/)
  const file=await archiveWriter(workspace)(body)
  const restore=async()=>{
    const {meetings}=await scanRecords(root)
    const loaded=await restoreRecord(meetings[0],workspace,tmp)
    assert.deepEqual(flowChoices(loaded.rounds),{notes:[4,3],reviews:[5]})
    assert.equal(comparisonRound(loaded,5,'说明争议').brief,cross.brief)
  }
  await restore()
  await writeFile(file.replace(/\.md$/,'.json'),'无效记录')
  await restore()
  const agy=requestSpec('agy','评审',{},tmp,undefined,true)
  assert.deepEqual(JSON.parse(agy.args[agy.args.indexOf('--settings')+1]).trustedWorkspaces,[tmp])
  assert.ok(!agy.args.includes('--conversation'))
})
test('本轮图片在首次提问和续聊都按顺序附上，普通追问不重复发送',()=>{
  const pics=['C:\\会议\\图1.png','C:\\会议\\图2.jpg'],thread=crypto.randomUUID()
  for(const session of [undefined,thread]){
    const {args}=requestSpec('codex','读图',{},'C:\\会议',session,false,pics)
    assert.deepEqual(args.flatMap((v,i)=>v==='--image'?[args[i+1]]:[]),pics)
    if(session)assert.ok(args.indexOf('resume')<args.indexOf('--image'))
    const prompt=promptFor('agy','读图',false,'C:\\会议',!!session,false,pics)
    assert.ok(prompt.includes('read_file')&&prompt.includes(pics[0])&&prompt.includes(pics[1]))
    assert.ok(!promptFor('agy','下一问',false,'C:\\会议',!!session).includes(pics[0]))
    assert.ok(!requestSpec('codex','下一问',{},'C:\\会议',session).args.includes('--image'))
  }
})

test('图片接口保护原图、拒绝无效附件和跨会议路径，损坏时不扣用模型调用',async t=>{
  const workspaceRoot=await mkdtemp(join(tmpdir(),'leyou-pictures-'))
  let calls=0
  const room=createRoom({workspaceRoot,sessionDir:join(workspaceRoot,'index'),runner:async()=>{calls++;return '完成'}})
  await new Promise(ok=>room.listen(0,'127.0.0.1',ok))
  t.after(()=>room.stopRoom())
  const url='http://127.0.0.1:'+room.address().port
  const token=(await (await fetch(url)).text()).match(/name="leyou-meeting" content="(.*?)"/)[1]
  const meetingId=crypto.randomUUID(),created=Date.now()
  const payload={meetingId,created,space:{id:meetingId,later:false}}
  const post=(path,extra,auth=token)=>fetch(url+path,{method:'POST',
    headers:{origin:url,'x-leyou-meeting':auth,'Content-Type':'application/json'},body:JSON.stringify({...payload,...extra})})
  const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFAAH/VscvDQAAAABJRU5ErkJggg=='
  for(const files of [[],Array(7).fill(png),['bWlzYw=='],[null],['../../x.png'],[png,42]]){
    assert.equal((await post('/pictures',{files})).status,400)
  }
  const {images}=await (await post('/pictures',{files:[png]})).json()
  const key=images[0],dir=join(workspaceRoot,dayName(created),'images',meetingId)
  const bytes=Buffer.from(png,'base64')
  assert.deepEqual(await readFile(join(dir,key)),bytes)
  assert.deepEqual((await (await post('/pictures',{files:[png]})).json()).images,images)
  assert.deepEqual(await readdir(dir),[key])
  assert.equal((await post('/picture',{key},'bad')).status,403)
  const preview=await post('/picture',{key})
  assert.equal(preview.headers.get('content-type'),'image/png')
  assert.deepEqual(Buffer.from(await preview.arrayBuffer()),bytes)
  assert.equal((await post('/picture',{key:'../../'+key})).status,400)
  assert.equal((await post('/picture',{key,meetingId:crypto.randomUUID()})).status,400)
  const send={images,id:'agy',brief:'看图',review:false,imageMeeting:meetingId}
  assert.equal((await post('/speak',{...send,imageMeeting:crypto.randomUUID()})).status,400)
  assert.equal((await post('/speak',{...send,images:['C:\\test.png']})).status,400)
  const file=join(dir,key)
  await rename(file,file+'.bak')
  assert.equal((await post('/speak',send)).status,400)
  await writeFile(file,'changed')
  assert.equal((await post('/speak',send)).status,400)
  assert.equal((await post('/pictures',{files:[png]})).status,400)
  assert.equal(await readFile(file,'utf8'),'changed')
  assert.equal(calls,0)
})

test('服务身份、来源校验、并行发言与重复请求拦截',async t=>{
  const calls=[]
  const workspaceRoot=await mkdtemp(join(tmpdir(),'leyou-service-test-'))
  const server=createRoom({workspaceRoot,sessionDir:join(workspaceRoot,"sessions"),runner:(id,prompt,signal,settings,cwd)=>new Promise(resolve=>{calls.push({id,prompt,settings,cwd,resolve});signal.onabort=()=>resolve('取消')})})
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
  t.after(()=>server.stopRoom())
  const url='http://127.0.0.1:'+server.address().port
  assert.deepEqual(await (await fetch(url+'/ping')).json(),{app:'leyou-meeting-v120'})
  assert.equal((await fetch(url+'/agy-models')).status,403)
  const html=await (await fetch(url)).text()
  assert.ok(html.includes('<title>乐游会议室 · Leyou Meeting</title>'))
  const token=html.match(/name="leyou-meeting" content="(.*?)"/)[1]
  const created=Date.now()-86400000
  const evaluate=body=>fetch(url+'/evaluate',{method:'POST',headers:{origin:url,'x-leyou-meeting':token,'Content-Type':'application/json'},body:JSON.stringify({id:'agy',brief:'纪要',kind:'assess',...body})})
  for(const invalid of [{id:'codex'},{ticket:crypto.randomUUID()},{meetingId:crypto.randomUUID()},{kind:'other'},{brief:''}]){
    assert.equal((await evaluate(invalid)).status,400)
  }
  const ask=(id,origin=url,key=token,settings)=>fetch(url+'/speak',{method:'POST',headers:{origin,'x-leyou-meeting':key,'Content-Type':'application/json'},body:JSON.stringify({id,brief:'问',review:false,settings,created})})
  const prepare=stamp=>fetch(url+'/workspace',{method:'POST',headers:{origin:url,'x-leyou-meeting':token,'Content-Type':'application/json'},body:JSON.stringify({created:stamp,path:'../bad'})})
  assert.equal((await prepare('../bad')).status,400)
  for(const space of [{id:'../../bad',later:true},{id:crypto.randomUUID(),later:'bad'},null]){
    const response=await fetch(url+'/workspace',{method:'POST',headers:{origin:url,'x-leyou-meeting':token,'Content-Type':'application/json'},body:JSON.stringify({created,space})})
    assert.equal(response.status,400)
  }
  const directory=join(workspaceRoot,dayName(created))
  assert.equal((await (await prepare(created)).json()).path,directory)
  assert.equal((await ask('agy','https://example.org')).status,403)
  assert.equal((await ask('agy',url,'x')).status,403)
  assert.equal((await ask('untrusted')).status,400)
  assert.equal((await ask('codex',url,token,{effort:'--help'})).status,400)
  assert.equal((await ask('agy',url,token,{fast:true})).status,400)
  assert.equal((await fetch(url+'/engines.mjs',{headers:{'x-leyou-meeting':token}})).status,404)
  const all=Promise.all([ask('codex',url,token,{effort:'high',fast:true}),ask('agy')])
  for(let i=0;i<40&&calls.length<2;i++)await new Promise(ok=>setTimeout(ok,15))
  assert.equal(calls.length,2)
  assert.ok(calls.every(c=>c.cwd===directory&&c.prompt.includes(directory)))
  assert.deepEqual(calls.find(c=>c.id==='codex').settings,{effort:'high',fast:true})
  assert.deepEqual(calls.find(c=>c.id==='agy').settings,{effort:'default',fast:false})
  assert.equal((await ask('codex')).status,409)
  assert.equal((await fetch(url+'/stop',{method:'POST',headers:{origin:url,'x-leyou-meeting':token,'Content-Type':'application/json'},body:'{}'})).status,409)
  for(const c of calls)c.resolve('答')
  for(const res of await all)assert.equal((await res.json()).answer,'答')
})

test('重启后续聊，按人、会议、日期及模型隔离。过期或失败不自动请求模型',async t=>{
  const root=await mkdtemp(join(tmpdir(),'leyou-resume-test-'))
  const sessionDir=join(root,'sessions'),workspaceRoot=join(root,'workspace')
  const calls=[],meetingId=crypto.randomUUID(),created=Date.now()-86400000
  let server,post,fail=false
  const start=async()=>{
    server=createRoom({sessionDir,workspaceRoot,runner:async(id,prompt,signal,settings,cwd,threadId)=>{
      const next=threadId||crypto.randomUUID()
      calls.push({threadId,next,prompt})
      if(fail)throw new Error('模拟失败')
      return {threadId:next,answer:'完成'}
    }})
    await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
    const origin='http://127.0.0.1:'+server.address().port
    const html=await (await fetch(origin)).text()
    const token=html.match(/name="leyou-meeting" content="(.*?)"/)[1]
    post=async(body,path='/speak')=>{
      const response=await fetch(origin+path,{method:'POST',headers:{origin,'x-leyou-meeting':token,'Content-Type':'application/json'},
        body:JSON.stringify({id:'codex',brief:'接着说',review:false,meetingId,created,...body})})
      return {code:response.status,...await response.json()}
    }
  }
  await start()
  t.after(()=>server.stopRoom())
  const first=await post({})
  assert.ok(first.ticket&&first.ticket!==calls[0].next)
  assert.equal(first.threadId,undefined)
  server.stopRoom()
  await start()
  for(const changes of [{id:'agy'},{meetingId:crypto.randomUUID()},{created:Date.now()},{settings:{fast:true}},{settings:{effort:'ultra'}},{ticket:calls[0].next}]){
    assert.equal((await post({ticket:first.ticket,...changes})).reset,true)
  }
  assert.equal((await post({meetingId:'../wrong'})).code,400)
  assert.equal(calls.length,1)
  const second=await post({ticket:first.ticket,settings:{effort:'high'}})
  assert.equal(calls[1].threadId,calls[0].next)
  assert.ok(second.ticket&&second.ticket!==first.ticket)
  assert.equal((await post({ticket:first.ticket})).reset,true)
  fail=true
  assert.equal((await post({ticket:second.ticket})).code,502)
  assert.equal((await post({ticket:second.ticket})).reset,true)
  assert.equal(calls.length,3)
  fail=false
  const replacement=await post({})
  assert.equal(calls[3].threadId,undefined)
  assert.notEqual(calls[3].next,calls[0].next)
  assert.equal((await post({tickets:{codex:replacement.ticket}},'/forget')).ok,true)
  assert.deepEqual(await readdir(sessionDir),[])
  assert.deepEqual(await readdir(join(workspaceRoot,dayName(created))),[])
})
