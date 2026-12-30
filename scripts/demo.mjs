// Optional development tool. Only synthetic replies and a disposable browser profile are used.
import {createRequire} from 'node:module'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {mkdtemp,rm,mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'
const {chromium}=createRequire(import.meta.url)('playwright')
const dir=await mkdtemp(join(tmpdir(),'leyou-demo-'))
process.env.CODEX_HOME=join(dir,'empty')
const {createRoom}=await import(process.env.LEYOU_TEST_ROOM || '../server.mjs')
const calls=[]
const replies={
  codex:'**先优化新手引导。** 一周内只改首次使用的前三步，观察有多少人真正完成第一份作品。\n\n**周一到周二**，找 5 位新用户，记录他们停在哪一步。\n\n**周三到周五**，删掉一个非必要步骤，给空白页加一份可编辑的示例。周末对比首次完成率。',
  agy:'**我会先验证另一种可能。** 用户也许已经学会操作，只是缺少能让他们回来继续用的功能。\n\n把新用户分成两组，分别看首次完成率和一周内再次使用的比例。\n\n**决策规则**　如果多数人卡在第一步，优先改引导。如果顺利完成后很少回来，先做一个高级功能的原型。'
}
const room=createRoom({workspaceRoot:join(dir,'data'),sessionDir:join(dir,'sessions'),
  runner:async id=>{calls.push(id);return {answer:replies[id],threadId:randomUUID()}},
  check:async()=>({installed:true,signed:true,message:'已登录'}),quota:null,chats:{},
  catalog:async()=>({model:'gemini-4-neon',effort:'high',available:{'gemini-4-neon':['low','medium','high']}})})
let browser
try{
  await new Promise(resolve=>room.listen(0,'127.0.0.1',resolve))
  const origin='http://127.0.0.1:'+room.address().port
  browser=await chromium.launch({channel:'chrome',headless:true})
  const page=await browser.newPage({viewport:{width:1440,height:940},locale:'zh-CN',reducedMotion:'reduce'})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(7000)
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort())
  await page.goto(origin)
  await page.locator('#draft').waitFor()
  if(!process.env.LEYOU_TEST_ROOM)await mkdir('docs/images',{recursive:true})
  const capture=async name=>{
    await page.waitForTimeout(450)
    if(!process.env.LEYOU_TEST_ROOM)await page.screenshot({path:'docs/images/'+name+'.png',animations:'disabled'})
  }
  await capture('home')
  const topic='团队只有一周时间，该优化新手引导，还是增加一个高级功能？'
  await page.fill('#draft',topic)
  if(!process.env.LEYOU_TEST_ROOM && process.env.LEYOU_FRAME)await page.screenshot({path:process.env.LEYOU_FRAME})
  await page.press('#draft','Control+Enter')
  await page.getByText('先优化新手引导。',{exact:false}).first().waitFor()
  await page.getByText('我会先验证另一种可能。',{exact:false}).first().waitFor()
  assert.deepEqual(calls.sort(),['agy','codex'])
  await page.getByText('已存至本机',{exact:true}).first().waitFor()
  await capture('discussion')
  await page.reload()
  await page.getByText('我会先验证另一种可能。',{exact:false}).first().waitFor()
  assert.deepEqual(errors,[])
  assert.equal(calls.length,2)
  console.log('Passed: home, two independent responses, local save and reload')
}finally{
  await browser?.close()
  room.close()
  await rm(dir,{force:true,recursive:true})
}
