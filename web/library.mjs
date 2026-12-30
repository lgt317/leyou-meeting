import {ids,published,names,flowName} from './meeting.mjs'

const tabs={search:'全局搜索',outline:'会议大纲',stars:'星标收藏夹'}
const fieldNames={title:'会议名称',question:'提问',decision:'定论',file:'附件',...names}
const clip=(s,at,n)=>((at>0?'…':'')+s.slice(at,at+n)+(s.length>at+n?'…':'')).replace(/\s+/g,' ')
const time=t=>new Date(t).toLocaleString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})

// Keep drafts, sealed answers, task traces, and raw file contents out of the index.
export function findRounds(meetings,scope,query){
  const term=query.trim().toLowerCase(),hits=[]
  for(const m of meetings){
    if(scope==='search'&&term&&m.title.toLowerCase().includes(term))
      hits.push({m,field:'title',excerpt:m.title})
    m.rounds.forEach((r,i)=>{
      if(scope==='stars'&&!r.starred)return
      const fields=[['question',r.question],['decision',r.decision]]
      if(term){
        for(const id of ids)if(published(r,id))fields.push([id,r.answers[id].text])
        for(const doc of r.documents||[])fields.push(['file',doc.name])
      }
      for(const [field,text] of fields){
        if(!text)continue
        const at=term?text.toLowerCase().indexOf(term):0
        if(at<0)continue
        hits.push({m,r,n:i+1,field,excerpt:clip(text,Math.max(0,at-30),Math.max(110,term.length+45))})
        break
      }
    })
  }
  return hits
}

export function openLibrary({mode,meeting,sorted,icon,escape,panel,dialog,jump}){
  panel(tabs[mode],'<div id="library">'+
    '<div class="shelfTabs">'+Object.entries(tabs).map(([id,name])=>'<button data-scope="'+id+'"'+
      (id==='outline'&&!meeting.rounds.length?' disabled':'')+'>'+name+'</button>').join('')+'</div>'+
    '<label class="libraryInput">'+icon('lens')+'<input type="search" maxlength="150" autocomplete="off" aria-label="搜索会议记录"></label>'+
    '<small id="resultCount" role="status"></small><div id="libraryResults"></div></div>')
  const $=s=>dialog.querySelector(s),input=$('.libraryInput input'),results=$('#libraryResults')
  $('#actions').innerHTML=''
  let hits=[],term='',shown=0
  function highlight(s){
    const at=term?s.toLowerCase().indexOf(term):-1
    if(at<0)return escape(s)
    return escape(s.slice(0,at))+'<mark>'+escape(s.slice(at,at+term.length))+'</mark>'+escape(s.slice(at+term.length))
  }
  function more(){
    const end=Math.min(hits.length,shown+60)
    let html=''
    for(;shown<end;shown++){
      const {m,r,n,excerpt,field}=hits[shown]
      const topic=r?.task?.goal||r?.question||m.title
      const title=field==='question'&&term?excerpt:clip(topic,0,96)
      const answers=mode==='stars'&&!term?ids.filter(id=>published(r,id)).map(id=>
        '<span class="libraryExcerpt">'+names[id]+' · '+escape(clip(r.answers[id].text,0,88))+'</span>').join(''):''
      html+='<button class="libraryItem" data-hit="'+shown+'"><span class="libraryMeta">'+
        (r?.starred?'<b aria-label="已标星">★</b>':'')+(r?'<strong>第 '+n+' 轮</strong>':'')+
        (mode!=='outline'&&r?'<span>'+highlight(m.title)+'</span>':'')+
        (r?.flow?'<span>'+flowName(r.flow)+'</span>':'')+(r?.folded?'<span>已折叠</span>':'')+
        '<time>'+time(r?.created??m.changed)+'</time></span><span class="libraryTitle">'+highlight(title)+'</span>'+
        (field!=='title'&&field!=='question'?'<span class="libraryExcerpt">'+fieldNames[field]+' · '+highlight(excerpt)+'</span>':
          !term&&r?.decision?'<span class="libraryExcerpt">定论 · '+escape(clip(r.decision,0,88))+'</span>':'')+
        answers+icon('chevron')+'</button>'
    }
    if(shown<hits.length)html+='<button class="link" data-more>显示更多</button>'
    results.insertAdjacentHTML('beforeend',html)
  }
  function refresh(){
    for(const tab of dialog.querySelectorAll('[data-scope]'))tab.setAttribute('aria-pressed',String(tab.dataset.scope===mode))
    $('#dialog-title').textContent=tabs[mode]
    input.placeholder=mode==='search'?'搜索会议名、问题、回答、定论或附件名':mode==='stars'?'搜索收藏的讨论':'搜索本场讨论'
    const list=mode==='outline'?[meeting]:sorted()
    term=input.value.trim().toLowerCase()
    hits=findRounds(list,mode,term)
    shown=0
    results.innerHTML=''
    results.scrollTop=0
    $('#resultCount').textContent=(mode==='outline'?meeting.title:mode==='stars'?'跨会议收藏':'当前浏览器 · '+list.length+' 场会议')+'　·　'+hits.length+(term?' 条结果':' 轮')
    if(hits.length)more()
    else results.innerHTML='<p>'+(term?'没有匹配的记录，试试更短的关键词。':mode==='stars'?'还没有收藏。点亮任意一轮右上角的星星，就能在这里找到它。':'还没有讨论记录。')+'</p>'
  }
  for(const tab of dialog.querySelectorAll('[data-scope]'))tab.onclick=()=>{mode=tab.dataset.scope;refresh();input.focus()}
  input.oninput=refresh
  input.onkeydown=e=>{
    if(e.isComposing)return
    if(e.key==='Enter'||e.key==='ArrowDown'){
      e.preventDefault()
      const first=results.querySelector('button')
      if(e.key==='Enter')first?.click()
      else first?.focus()
    }
  }
  results.onclick=e=>{
    const button=e.target.closest('button')
    if(!button)return
    if(button.hasAttribute('data-more')){button.remove();more();return}
    const {m,r,field}=hits[Number(button.dataset.hit)]
    dialog.close()
    jump(m.id,r?.id,field,term)
  }
  refresh()
  if(mode==='search')input.focus()
}
