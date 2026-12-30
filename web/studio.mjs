import {ids,names,published,modeTitle} from './meeting.mjs'
import {expertPresets,opposite,newProgram,discussionRound,nextSpeaker,addInterjection,branchSnapshot} from './discussion.mjs'

const presetKey='leyou-meeting.expert-presets'
const lockName=id=>'leyou-meeting.discussion.'+id

export function setupStudio({$,current,api,dialog,panel,escape,icon,toast,save,select,rememberView,render,
  controllers,appendRound,ask,busy,voice,call,draft,db,token,encode,histories}){
  const driving=new WeakSet()
  const intro=$('#interjection')
  const disabled=m=>busy(m)||voice.listening||call.active
  const roles=m=>ids.map(id=>names[id]+' · '+(m.experts?.[id]||'默认')).join('　')
  function paint(m,pending){
    const p=m.program
    document.body.classList.toggle('programActive',!!p)
    for(const b of document.querySelectorAll('#sessionTools button'))b.disabled=pending
    const role=$('[data-action=experts]')
    role.classList.toggle('assigned',!!m.experts)
    role.title=roles(m)
    for(const id of ids){
      const b=$('.employee[data-seat='+id+'] b')
      b.textContent=names[id]
      const expertise=m.experts?.[id]
      if(expertise){
        const tag=document.createElement('small')
        tag.textContent=expertise
        tag.title=expertise
        b.append(tag)
      }
    }
    $('#programBar').hidden=!p
    if(!p)return
    const paused=p.state==='paused',active=driving.has(m)
    const row=m.rounds.at(-1)
    const working=ids.find(id=>row?.answers[id].state==='working')
    $('#programName').textContent=modeTitle(p.kind)+' · '+p.step+'/'+p.count+' 轮'
    $('#programProgress').textContent=(paused?(working?'本次答完暂停':'已暂停'):working?names[working]+' 发言中':'准备中')+
      '　已发言 '+p.finished+'/'+p.count*2+' 次'
    const toggle=$('[data-action=pauseProgram]')
    toggle.textContent=paused?'继续':'暂停'
    toggle.disabled=paused&&active
    const final=p.finished===p.count*2-1&&!!working
    intro.disabled=final
    if(intro.value!==(p.input||''))intro.value=p.input||''
    $('[data-action=interject]').disabled=final||!intro.value.trim()
    $('#programHint').textContent=p.notice||(p.queued?'已收到插话，下一位会看到。':
      final?'最后一次发言正在进行，可以结束后继续提问。':'已发起 '+p.attempts+' 次请求 · 插话会发给之后的发言人，重试可能额外消耗额度。')
  }
  function startDialog(kind){
    const m=current()
    if(disabled(m))return
    const debate=kind==='debate'
    const choices=debate?[2,3,4,5]:[1,2,3,4,5]
    let count=debate?3:2,first='codex'
    const hasFiles=m.draftImages?.length||m.draftDocs?.length
    panel(modeTitle(kind),'<div class="studioForm" id="sessionForm">'+
      '<label>'+(debate?'辩题':'讨论议题')+'<textarea id="topic" maxlength="1200" rows="3" placeholder="'+
      (debate?'例如，周末出行应该自驾吗？':'例如，如何安排一场周末旅行？')+'"></textarea></label>'+
      '<div class="studioRow"><b>'+(debate?'双方立场':'发言顺序')+'</b><button id="swapOrder" class="link">'+icon('swap')+'交换顺序</button></div>'+
      (debate?'<div class="stances">'+['正方','反方'].map((label,i)=>'<label><span class="party">'+label+' · <b></b></span>'+
      '<input type="text" id="'+(i?'con':'pro')+'" maxlength="120" value="'+(i?'反对该主张，提出替代方案':'支持该主张，论证可行性')+'"></label>').join('')+'</div>':
      '<div id="turnOrder"></div>')+
      '<small id="sessionRoles">'+escape(roles(m))+'</small>'+
      '<div class="studioRow"><b>讨论轮数</b><div id="cycles">'+choices.map(n=>'<button data-cycle="'+n+'">'+n+'</button>').join('')+'</div></div>'+
      '<label class="studioCheck"><input type="checkbox" id="checkRound">每轮结束后暂停，等我确认再继续</label>'+
      '<div class="usageNotice"><b id="costPlan"></b><small id="sequence"></small>'+
      '<small>会使用两位的额度。每次发言可参考前面已公开的内容和当前会议资料。'+
      (hasFiles?'待发附件会留在草稿中，本次不附带。':'')+'</small></div></div>',
      debate?'开始辩论':'开始讨论',()=>{
        if(current()!==m||disabled(m))return false
        const topic=$('#topic').value.trim()
        try{m.program=newProgram({kind,topic,first,count,check:$('#checkRound').checked,pro:$('#pro')?.value,con:$('#con')?.value})}
        catch(e){$('#costPlan').textContent=e.message;return false}
        if(!m.rounds.length&&m.title==='新会议')m.title=topic.replace(/\s+/g,' ').slice(0,32)
        if(!hasFiles&&topic===draft.value.trim())m.draft=draft.value=''
        run(m)
      })
    const subject=$('#topic')
    subject.value=draft.value.length<=1200?draft.value:''
    function update(){
      for(const b of dialog.querySelectorAll('[data-cycle]'))b.setAttribute('aria-pressed',String(+b.dataset.cycle===count))
      const order=[names[first],names[opposite(first)]]
      if(debate)dialog.querySelectorAll('.party b').forEach((el,i)=>el.textContent=order[i])
      else $('#turnOrder').textContent=order[0]+' 先发言  →  '+order[1]+' 回应'
      $('#costPlan').textContent='预计共 '+(count*2)+' 次发言，GPT 和 Gemini 各 '+count+' 次'
      $('#sequence').textContent=debate?(count===2?'立论 → 反驳并总结陈词':'立论 → '+(count-2)+' 轮交锋 → 总结陈词')+'，各自说明是否被说服，由 小乐 裁决。':'每轮两位依次发言，最后一轮归纳共识、分歧和行动建议。'
      $('#actions [data-action=ok]').disabled=!subject.value.trim()||!!(debate&&(!$('#pro').value.trim()||!$('#con').value.trim()))
    }
    $('#sessionForm').oninput=update
    $('#swapOrder').onclick=()=>{first=opposite(first);update()}
    for(const b of dialog.querySelectorAll('[data-cycle]'))b.onclick=()=>{count=+b.dataset.cycle;update()}
    update();subject.focus()
  }

  function experts(){
    const m=current()
    if(disabled(m))return
    let saved=[]
    try{
      const items=JSON.parse(localStorage.getItem(presetKey)||'[]')
      if(Array.isArray(items))saved=items.filter(a=>Array.isArray(a)&&a.length===3&&a.every(s=>typeof s==='string'&&s.length<=64))
    }catch{}
    panel('专家身份','<div id="expertForm" class="studioForm">'+
      '<small>本场生效。两位按设定的视角参与普通讨论、自由讨论和辩论。纪要、评审与委派任务保留各自分工。</small>'+
      '<div id="presets"></div><div class="expertInputs">'+ids.map((id,i)=>'<label><b class="face '+id+'">0'+(i+1)+'</b>'+names[id]+
        '<input type="text" maxlength="64" id="role-'+id+'" placeholder="默认身份"></label>').join('')+'</div>'+
      '<div class="studioRow"><button class="link" id="switchRoles">'+icon('swap')+'互换身份</button><button class="link" id="clearRoles">恢复默认</button></div>'+
      '<div class="presetSave"><input id="presetName" type="text" maxlength="24" aria-label="组合名称" placeholder="为常用组合取个名字">'+
      '<button id="storePreset" class="secondary">保存组合</button></div><small id="presetStatus" role="status">自定义组合保存在当前浏览器，可跨会议使用。</small></div>',
      '应用到本场',()=>{
        if(current()!==m||disabled(m))return false
        const [codex,agy]=values()
        if(codex||agy)m.experts={codex,agy}
        else delete m.experts
        save(m,!!m.rounds.length)
        render()
      })
    const values=()=>ids.map(id=>$('#role-'+id).value.trim())
    const assign=pair=>{ids.forEach((id,i)=>$('#role-'+id).value=pair[i]||'');draw()}
    function persist(items){
      try{localStorage.setItem(presetKey,JSON.stringify(items));saved=items;draw();return true}
      catch{$('#presetStatus').textContent='本浏览器无法保存组合。';return false}
    }
    function draw(){
      const all=[...expertPresets,...saved],pair=values()
      $('#presets').innerHTML=all.map(([name,left,right],i)=>'<span><button data-preset="'+i+'" aria-pressed="'+
        (pair[0]===left&&pair[1]===right)+'" title="'+escape(left+' / '+right)+'">'+escape(name)+'</button>'+
        (i>=expertPresets.length?'<button data-remove-preset="'+(i-expertPresets.length)+'" aria-label="移除组合 '+escape(name)+'">'+icon('x')+'</button>':'')+'</span>').join('')
      for(const b of dialog.querySelectorAll('[data-preset]'))b.onclick=()=>assign(all[+b.dataset.preset].slice(1))
      for(const b of dialog.querySelectorAll('[data-remove-preset]'))b.onclick=()=>persist(saved.filter((_,i)=>i!==+b.dataset.removePreset))
    }
    assign(ids.map(id=>m.experts?.[id]))
    for(const id of ids)$('#role-'+id).oninput=draw
    $('#switchRoles').onclick=()=>assign(values().reverse())
    $('#clearRoles').onclick=()=>assign([])
    $('#storePreset').onclick=()=>{
      const name=$('#presetName').value.trim(),pair=values()
      if(!name||!pair.some(Boolean))return $('#presetStatus').textContent='请填写组合名称和至少一个身份。'
      if([...expertPresets,...saved].some(a=>a[0]===name))return $('#presetStatus').textContent='已有同名组合，请换一个名称。'
      if(persist([...saved,[name,...pair]])){$('#presetName').value='';$('#presetStatus').textContent='已保存。点击「应用到本场」启用当前身份。'}
    }
  }
  function persist(m){
    save(m)
    if(current()===m)render()
  }
  function leave(m){
    if(m.program)m.program.typing=false
    if(m.program?.state==='running'){
      m.program.state='paused'
      m.program.notice='切换会议后已暂停，请确认后继续。'
      save(m)
    }
  }
  function pause(){
    const m=current(),p=m.program
    if(!p)return
    if(p.state==='running'){
      p.state='paused'
      p.notice='已暂停后续发言。当前请求完成后可以继续。'
      persist(m)
    }else if(!driving.has(m)){
      if(p.input?.trim())return toast('请先发送插话或清空输入。')
      p.state='running';p.typing=false;p.notice=''
      run(m)
    }
  }
  function end(){
    const m=current(),p=m.program
    if(!p)return
    p.state='ended'
    const r=m.rounds.at(-1)
    if(r?.id===p.current)for(const a of Object.values(r.answers))controllers.get(a)?.abort()
    delete m.program
    persist(m)
    toast('已结束，保留已完成的发言。')
  }
  intro.oninput=()=>{
    const m=current(),p=m.program
    if(!p)return
    p.input=intro.value
    if(p.input&&p.state==='running'){
      p.state='paused';p.typing=true;p.notice='输入时已暂停后续发言，发送插话后自动继续。'
    }else if(!p.input&&p.typing){
      p.typing=false;p.notice='已暂停。点「继续」恢复讨论。'
    }
    paint(m,true)
  }
  intro.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();interject()}}
  function interject(){
    const m=current(),p=m.program,value=intro.value.trim()
    if(!p||!value||intro.disabled)return
    if([p.notes,p.queued,value].filter(Boolean).join('\n').length>2000)return toast('本次讨论插话累计最多 2000 字。')
    p.queued+=(p.queued?'\n':'')+value
    p.input=intro.value=''
    if(p.typing){p.typing=false;p.state='running'}
    p.notice=''
    persist(m)
    if(p.state==='running'&&!driving.has(m))run(m)
  }

  // Only the foreground meeting advances. Each request settles before the next
  // starts, so pausing, error recovery and page reloads cannot multiply turns.
  async function run(m){
    if(driving.has(m))return
    const p=m.program
    if(!p)return
    let lockedElsewhere=false
    driving.add(m)
    async function drive(){
      while(current()===m&&m.program===p&&p.state==='running'){
        let row=m.rounds.at(-1)
        if(!p.current){
          row=discussionRound(m,p)
          p.current=row.id
          appendRound(row)
        }
        if(row?.id!==p.current||!row.exchange)throw new Error('讨论记录已改变，请结束后重新发起。')
        const id=nextSpeaker(row)
        if(id){
          addInterjection(row,p)
          p.attempts++
          save(m,row)
          await ask(m,row,id)
          if(m.program!==p)return
          if(!published(row,id)){
            p.typing=false
            p.state='paused'
            p.notice=names[id]+' 未完成发言。继续时只重试这一位。'
            break
          }
          p.finished=(p.step-1)*2+ids.filter(key=>published(row,key)).length
          if(nextSpeaker(row))continue
        }
        if(p.step>=p.count){
          delete m.program
          if(current()===m)toast(modeTitle(p.kind)+'已完成，共 '+p.count*2+' 次发言。可记下定论或继续提问。')
          break
        }
        p.current=null
        p.step++
        if(p.check||p.state==='paused'){
          p.state='paused'
          if(!p.typing)p.notice='上一轮已完成，点「继续」进入第 '+p.step+' 轮。'
        }
      }
    }
    try{
      if(navigator.locks){
        await navigator.locks.request(lockName(m.id),{ifAvailable:true},async lock=>{
          if(!lock){lockedElsewhere=true;return}
          await drive()
        })
      }else await drive()
    }catch(e){
      if(m.program===p){p.state='paused';p.notice=e.message}
    }finally{
      driving.delete(m)
      if(current()!==m&&m.program===p)p.state='paused'
      if(lockedElsewhere){
        // Never save a stale tab over the active tab's progress.
        if(m.program===p)delete m.program
        if(current()===m){render();toast('另一标签页正在讨论，请回到该页面。')}
      }else persist(m)
    }
  }

  async function copyAttachments(source,m){
    for(const [i,row] of m.rounds.entries()){
      const r=source.rounds[i],target={meetingId:m.id,created:row.created,space:row.space}
      async function read(file,image){
        const body={meetingId:source.id,created:r.created,space:r.space,...(image?{key:file}:{documents:[file],original:true})}
        const response=await fetch(image?'/picture':'/document',{method:'POST',headers:{'x-leyou-meeting':token,'Content-Type':'application/json'},body:JSON.stringify(body)})
        if(!response.ok)throw new Error('第 '+(i+1)+' 轮的原件无法读取，可取消勾选附件后重试。')
        return encode(await response.blob())
      }
      if(row.images){
        const files=await Promise.all(row.images.map(key=>read(key,true)))
        const {images}=await api('/pictures',{...target,files})
        if(images.join()!==row.images.join())throw new Error('图片副本与原件不符。')
      }
      if(row.documents){
        const files=await Promise.all(row.documents.map(async doc=>({name:doc.name,data:await read(doc,false)})))
        const {documents}=await api('/documents',{...target,files})
        if(documents.length!==files.length||documents.some((d,i)=>d.key!==row.documents[i].key))throw new Error('文档副本与原件不符。')
      }
    }
  }
  function branch(r){
    const source=current(),n=source.rounds.indexOf(r)+1
    if(disabled(source)||!n)return toast('请等本次发言或讨论结束后再创建分支。')
    const files=source.rounds.slice(0,n).reduce((sum,row)=>sum+(row.images?.length||0)+(row.documents?.length||0),0)
    let pending=false
    panel('从第 '+n+' 轮创建分支','<div class="studioForm">'+
      '<label>分支名称<input id="branchName" type="text" maxlength="60"></label>'+
      '<label>想探索的新方向（选填）<textarea id="branchDraft" rows="3" maxlength="'+draft.maxLength+'" placeholder="留在新会议的输入框里，等你发送。"></textarea></label>'+
      (files?'<label class="studioCheck"><input id="branchFiles" type="checkbox">复制这 '+files+' 份附件到分支工作区</label>':'')+
      '<div class="usageNotice">保留第 1 至 '+n+' 轮的提问、公开发言和定论，沿用第 '+n+' 轮的专家身份。'+
      '<small>不带入原会议资料、未公开回答和后续轮次。分支有独立的对话和存档，创建时不使用模型额度。</small></div>'+
      '<small id="branchError" role="status"></small></div>','创建分支',()=>{if(!pending)void create();return false})
    const name=$('#branchName')
    name.value=('分支 · '+source.title).slice(0,60)
    name.select()
    async function create(){
      if(current()!==source||source.rounds[n-1]!==r||disabled(source))return
      const status=$('#branchError'),attachments=$('#branchFiles')?.checked
      if(!name.value.trim()){status.textContent='请填写分支名称。';return}
      if(!db()){status.textContent='当前浏览器无法保存会议，暂时不能创建分支。';return}
      const prevent=e=>e.preventDefault()
      const controls=dialog.querySelectorAll('button,input,textarea')
      pending=true
      dialog.addEventListener('cancel',prevent)
      controls.forEach(b=>b.disabled=true)
      status.textContent=attachments?'正在复制附件…':'正在保存分支…'
      try{
        const m=branchSnapshot(source,n,name.value,$('#branchDraft').value,attachments)
        if(attachments)await copyAttachments(source,m)
        await new Promise((resolve,reject)=>{
          const tx=db().transaction('meetings','readwrite')
          tx.oncomplete=resolve
          tx.onabort=()=>reject(new Error('本机保存失败，请检查浏览器存储空间。'))
          tx.objectStore('meetings').add(m)
        })
        histories.set(m.id,m)
        rememberView(m.id)
        dialog.close()
        select(m)
        save(m,true)
        draft.focus()
        toast('分支已创建，原会议保留。')
      }catch(e){status.textContent=e.message}
      finally{
        pending=false
        dialog.removeEventListener('cancel',prevent)
        controls.forEach(b=>b.disabled=false)
      }
    }
  }
  return {paint,startDialog,experts,leave,pause,end,interject,branch}
}
