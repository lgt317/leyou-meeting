import {existsSync} from 'node:fs'
import {isAbsolute} from 'node:path'
import {fileURLToPath} from 'node:url'

export function pythonPath(){
  const custom=process.env.LEYOU_PYTHON
  if(custom && isAbsolute(custom))return custom
  const win=process.platform==='win32'
  const venv=fileURLToPath(new URL(win?'./.venv/Scripts/python.exe':'./.venv/bin/python',import.meta.url))
  return existsSync(venv)?venv:(win?'python.exe':'python3')
}
