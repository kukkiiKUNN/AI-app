// ===== Mac と Windows のちがいをまとめたところ =====
const { spawn } = require('child_process')
const fs = require('fs')
const path = require('path')

const IS_WIN = process.platform === 'win32'
const IS_MAC = process.platform === 'darwin'

// コマンドの場所を探す（Windows は claude.cmd や codex.exe のように後ろに何かつく）
const ENDS = IS_WIN ? ['.exe', '.cmd', '.bat', ''] : ['']
function findIn(name) {
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    if (!dir) continue
    for (const end of ENDS) {
      const file = path.join(dir, name + end)
      try { if (fs.statSync(file).isFile()) return file } catch {}
    }
  }
  return null
}

// Windows で npm が作る「claude.cmd」などは、そのままだと動かしにくい
// 中に書いてある「node で動かす .js」を見つけて、node で直接動かす（文字のエスケープの問題をさける）
function fixSpawn(cmd, args) {
  if (!IS_WIN || !/\.(cmd|bat)$/i.test(cmd)) return [cmd, args, {}]
  try {
    const text = fs.readFileSync(cmd, 'utf8')
    const m = text.match(/"%(?:~)?dp0%?\\([^"]+?\.(?:js|cjs|mjs))"/i)
    if (m) {
      const js = path.join(path.dirname(cmd), m[1])
      const local = path.join(path.dirname(cmd), 'node.exe')
      const node = fs.existsSync(local) ? local : findIn('node') || 'node'
      if (fs.existsSync(js)) return [node, [js, ...args], {}]
    }
  } catch {}
  // 見つからなければ cmd.exe 経由（最後の手段）
  return [cmd, args, { shell: true }]
}

// AI と、AI が動かしたコマンドをまとめて止める
function killTree(p, force = false) {
  if (!p || !p.pid) return
  try {
    if (IS_WIN) spawn('taskkill', ['/pid', String(p.pid), '/T', ...(force ? ['/F'] : [])], { stdio: 'ignore' })
    else process.kill(-p.pid, force ? 'SIGKILL' : 'SIGTERM')
  } catch {
    try { p.kill(force ? 'SIGKILL' : 'SIGTERM') } catch {}
  }
}

// ターミナルを開いてコマンドを打つ
function openTerminal(command) {
  if (IS_WIN) {
    spawn('cmd.exe', ['/c', 'start', '""', 'powershell', '-NoExit', '-Command', command], { detached: true, stdio: 'ignore' }).unref()
    return
  }
  const text = command.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
  spawn('osascript', [
    '-e', 'tell application "Terminal" to activate',
    '-e', `tell application "Terminal" to do script "${text}"`,
  ])
}

module.exports = { IS_WIN, IS_MAC, findIn, fixSpawn, killTree, openTerminal }
