import test from 'node:test'
import assert from 'node:assert/strict'
import {homedir,tmpdir} from 'node:os'
import {join} from 'node:path'
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises'
import {decodeText} from '../documents.mjs'
import {roomRoot} from '../workspace.mjs'
import {sessionRoot} from '../sessions.mjs'
import {findLocalAgy} from '../local-agy.mjs'
import {pythonPath} from '../python-path.mjs'

test('Publish MIT code terms and separate brand notices',async()=>{
  const read=file=>readFile(new URL('../'+file,import.meta.url),'utf8')
  assert.equal(JSON.parse(await read('package.json')).license,'MIT')
  const license=await read('LICENSE')
  assert.match(license,/^MIT License\s+Copyright \(c\) \d{4} Leyou Meeting contributors/)
  assert.match(license,/IN THE SOFTWARE\.\s*$/)
  const notice=await read('NOTICE.md')
  for(const file of ['web/mark.svg','desktop/leyou.ico'])assert.ok(notice.includes(file))
  for(const file of ['README.md','README.en.md']){
    const text=await read(file)
    assert.ok(text.includes('](LICENSE)')&&text.includes('](NOTICE.md)'))
  }
})

test('Use separate public edition directories',()=>{
  assert.equal(roomRoot,join(homedir(),'Leyou Meetings'))
  assert.ok(sessionRoot.endsWith(join('LeyouMeetingPublic','sessions')))
})

test('Text attachments work without a Python interpreter',()=>{
  assert.equal(decodeText(Buffer.from('\uFEFF项目\r\n纪要')),'项目\n纪要')
  assert.equal(decodeText(Buffer.from('\uFEFF会议','utf16le')),'会议')
  assert.equal(decodeText(Buffer.from('feff4f60','hex')),'你')
  assert.equal(decodeText(Buffer.from('d6d0cec4','hex')),'中文')
  for(const s of [' ','abc\0abc','x'.repeat(48001)])assert.throws(()=>decodeText(Buffer.from(s)))
})

test('Only use absolute interpreter overrides',t=>{
  const old=process.env.LEYOU_PYTHON
  t.after(()=>{if(old===undefined)delete process.env.LEYOU_PYTHON;else process.env.LEYOU_PYTHON=old})
  process.env.LEYOU_PYTHON='../relative'
  assert.notEqual(pythonPath(),'../relative')
  process.env.LEYOU_PYTHON=join(tmpdir(),'example','python.exe')
  assert.equal(pythonPath(),process.env.LEYOU_PYTHON)
})

test('Accept a selected CLI and reject the GUI binary',{skip:process.platform!=='win32'},async t=>{
  const dir=await mkdtemp(join(tmpdir(),'leyou-path-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const env={LOCALAPPDATA:dir,PATH:'',ProgramFiles:dir,'ProgramFiles(x86)':dir}
  const settings=join(dir,'LeyouMeetingPublic')
  await mkdir(settings)
  for(const file of ['Antigravity.exe','agy.exe']){
    const path=join(dir,file)
    await writeFile(path,'test fixture')
    await writeFile(join(settings,'agy-path.txt'),path)
    const result=await findLocalAgy(env,dir)
    if(file==='agy.exe')assert.equal(result,path)
    else assert.ok(!result)
  }
})
