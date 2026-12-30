import {spawnSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {agentEnv,findAgent,status} from './engines.mjs'
import {names,ids} from './web/meeting.mjs'
const id=process.argv[2]
if(!ids.includes(id)) throw new Error('请选择一号或二号')
const exe=await findAgent(id)
if(!exe&&id==='agy')console.error('未检测到 agy.exe。请在托盘菜单选择「指定二号命令行」，选取已安装或已解压的 agy.exe，再重新登录。')
else if(!exe) console.error('没有找到 '+names[id]+' 使用的命令行。请查看使用说明。')
else if((await status(id)).signed) console.log(names[id]+' 已登录，可以返回会议室。')
else {
  const p=spawnSync(exe,['login'],{cwd:tmpdir(),env:agentEnv(id),shell:false,stdio:'inherit'})
  console.log(p.status===0?'登录完成，请回到会议室重新检测。':'登录没有完成。请核对账号和网络后重试。')
}

if(process.stdin.isTTY){console.log('按回车键关闭。');process.stdin.resume();process.stdin.once('data',()=>process.exit(0))}
