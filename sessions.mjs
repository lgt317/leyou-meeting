import {createHash,randomUUID} from 'node:crypto'
import {mkdir,readFile,unlink,writeFile} from 'node:fs/promises'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {gptProfile,validId} from './engines.mjs'
import {ids} from './web/meeting.mjs'

// Keep native conversation IDs out of both the browser and the shared workspaces.
const local=process.env.LOCALAPPDATA||join(homedir(),'.local','share')
export const sessionRoot=join(local,'LeyouMeetingPublic','sessions')
function anchor(r,id){
  return createHash('sha256').update(JSON.stringify([r.number,r.created,r.question,r.answers[id].text])).digest('hex')
}

export function conversation(dir,meetingId,id){
  if(!validId(meetingId)||!ids.includes(id))throw new Error('会议或成员编号无效。')
  const file=join(dir,meetingId+'-'+id+'.json')
  const cursor=file+'.resume'
  return {
    // This private checkpoint is useful only alongside a matching, still live
    // CLI ticket and the corresponding published reply. No text is copied here.
    async remember(hint,rounds){
      if(!validId(hint?.ticket)||!Number.isSafeInteger(hint.n)||!Array.isArray(hint.rows)||
         !Number.isSafeInteger(hint.volume)||!Number.isSafeInteger(hint.through))return
      const r=rounds.find(row=>row.number===hint.n)
      if(!r?.answers[id]||r.answers[id].manual)return
      const record=JSON.parse(await readFile(file,'utf8'))
      if(record.ticket!==hint.ticket)return
      const rows=hint.rows.map(row=>{
        if(!Number.isInteger(row.n)||row.n<=0||row.n>=hint.n)throw new Error('恢复位置无效。')
        return {n:row.n,visible:ids.filter(key=>row.visible.includes(key)),decided:!!row.decided}
      })
      await writeFile(cursor,JSON.stringify({ticket:record.ticket,n:r.number,rows,through:hint.through,
        volume:hint.volume,anchor:anchor(r,id)}),{mode:0o600})
    },
    async recover(rounds){
      try{
        const record=JSON.parse(await readFile(file,'utf8'))
        const point=JSON.parse(await readFile(cursor,'utf8'))
        const r=rounds[point.n-1]
        if(!validId(record.threadId)||!validId(record.ticket)||record.ticket!==point.ticket||
          !r?.answers[id]||r.answers[id].manual||anchor(r,id)!==point.anchor||
          JSON.parse(record.profile)[0]!==r.workspace)return
        // Reconfirm decisions once, since they may have changed offline.
        const rows=point.rows.map(({n,visible,decided})=>({n,visible,decision:decided?'（恢复前的定论）':''}))
        const first=r.exchange?.first
        const heard=first&&first!==id&&r.answers[first]?.visible?first:undefined
        return {ticket:record.ticket,through:point.through,volume:point.volume,frame:{n:point.n,context:'',rows,...(heard?{heard}:{})}}
      }catch{return undefined}
    },
    async take(ticket,profile,withCounters=false){
      if(!validId(ticket))return
      let record
      try{record=JSON.parse(await readFile(file,'utf8'))}catch{return}
      if(record?.ticket!==ticket||!validId(record.threadId))return
      if(profile!==undefined&&record.profile!==profile)return
      // A cancelled/failed CLI turn may already have changed the native thread.
      // Consume before launching it. Only a completed reply gets a new ticket.
      try{await unlink(file)}catch{return}
      await unlink(cursor).catch(()=>{})
      return withCounters?{threadId:record.threadId,counters:record.counters}:record.threadId
    },
    async save(threadId,profile,counters){
      if(!validId(threadId))return
      const ticket=randomUUID()
      try{
        await mkdir(dir,{recursive:true,mode:0o700})
        await writeFile(file,JSON.stringify({ticket,threadId,profile,counters}),{mode:0o600})
        return ticket
      }catch{
        // The reply is still usable. A future request must include its context.
        return undefined
      }
    }
  }
}

export function sessionProfile(id,settings,cwd){
  // "resume" inherits speed and subagent policy from the original Codex thread.
  return JSON.stringify(id==='codex'?
    [cwd,gptProfile.id,settings.fast,settings.effort==='ultra']:
    [cwd,settings.model,settings.effort])
}
