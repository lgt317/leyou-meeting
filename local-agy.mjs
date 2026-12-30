import { readFile, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, basename } from 'node:path'

// Never substitute the desktop GUI or a language server for the agy CLI.
// Re-read the selection on every request so login and chat resolve the same app.
export async function findLocalAgy(env=process.env, home=homedir()){
  const local=env.LOCALAPPDATA || join(home,'AppData','Local')
  const paths=[]
  try {
    const saved=await readFile(join(local,'LeyouMeetingPublic','agy-path.txt'),'utf8')
    paths.push(saved.trim())
  }catch{}
  paths.push(join(local,'agy','bin','agy.exe'), join(home,'.local','bin','agy.exe'),
    join(home,'.agy','bin','agy.exe'), join(home,'.gemini','bin','agy.exe'))
  for(const root of [join(local,'Programs'),env.ProgramFiles,env['ProgramFiles(x86)']].filter(Boolean)){
    paths.push(join(root,'Antigravity','resources','bin','agy.exe'),join(root,'Antigravity','bin','agy.exe'),
      join(root,'agy','bin','agy.exe'))
  }
  for(const entry of (env.PATH||env.Path||'').split(';')){
    const dir=entry.trim().replace(/^"(.*)"$/,'$1')
    if(/^[a-z]:[\\/]/i.test(dir))paths.push(join(dir,'agy.exe'))
  }
  for(const file of new Set(paths)){
    if(!/^[a-z]:[\\/]/i.test(file)||basename(file).toLowerCase()!=='agy.exe') continue
    try {if((await stat(file)).isFile())return file}catch{}
  }
  return null
}
