const { app, BrowserWindow, ipcMain, dialog, shell, powerSaveBlocker, safeStorage } = require('electron')
const { spawn, execSync, execFile } = require('child_process')
const crypto = require('crypto')
const { randomUUID } = crypto
const path = require('path')
const fs = require('fs')
const os = require('os')
const { pathToFileURL, fileURLToPath } = require('url')
const settings = require('./settings')
const { IS_WIN, IS_MAC, findIn, fixSpawn, killTree, openTerminal } = require('./platform')   // Mac と Windows のちがい
const license = require('./license')   // 製品コード
const documents = require('./document')   // 文章のプレビューと書き出し
const updater = require('./updater')     // アップデート（GitHub の Release から）
// ふつうのAIチャット（読みこめなくても、アプリ全体は止めない。アップデートで直せるように）
let setupTalk = () => {}
try { ({ setupTalk } = require('./talk')) } catch (e) { console.error('talk.js を読みこめなかったよ', e) }
const myVersion = require('./package.json').version

// ===== データの保存場所 =====
// npm start でも AI Team.app でも、同じ場所に保存する（アップデートしても消えない場所）
const dataDir = path.join(app.getPath('appData'), 'ai-team')
const oldDataDir = path.join(app.getPath('appData'), 'ai-team-launcher')   // AI Team.app で開いたときの昔の場所
app.setPath('userData', dataDir)
try {
  fs.mkdirSync(dataDir, { recursive: true })
  // 昔の場所にしかないファイルは引っ越す
  for (const name of ['settings.json', 'projects.json', 'usage.json', 'project-settings.json']) {
    const from = path.join(oldDataDir, name)
    const to = path.join(dataDir, name)
    if (fs.existsSync(from) && !fs.existsSync(to)) fs.copyFileSync(from, to)
  }
} catch {}

// 「新しく作る」プロジェクトを置く、アプリ専用のフォルダ
const projectsHome = path.join(os.homedir(), 'AI Team Projects')   // アプリ名は AI Crew になったけど、今あるプロジェクトのためにフォルダ名はそのまま

// 使えるAI（ここに足せば増やせる）
const agentNames = {
  claude: 'Claude', codex: 'Codex', gemini: 'Gemini',
  copilot: 'Copilot', cursor: 'Cursor', qwen: 'Qwen', kimi: 'Kimi',
}
const agents = Object.keys(agentNames)

function teamRoles({ buildAgent, reviewAgent, visualAgent }) {
  return { buildAgent, reviewAgent, visualAgent }
}

function validRoles(roles) {
  const assigned = Object.values(roles)
  return new Set(assigned).size === assigned.length && assigned.every((agent) => agents.includes(agent))
}

const defaultRoles = teamRoles(settings)
const styles = ['mini', 'retro', 'plush', 'block', 'astro', 'slime', 'animal', 'paper']   // app/characters.js の STYLES と同じ

// ===== 設定の読み込み =====
// settings.js（初期値）→ my-settings.js → 設定画面で保存したもの、の順に上書き
try { Object.assign(settings, require('./my-settings')) } catch {}
const saveFile = path.join(app.getPath('userData'), 'settings.json')
const projectsFile = path.join(app.getPath('userData'), 'projects.json')
let savedSettings = {}
try {
  const saved = JSON.parse(fs.readFileSync(saveFile, 'utf8'))
  if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
    savedSettings = saved
    Object.assign(settings, saved)
  }
} catch {}
if (!validRoles(teamRoles(settings))) Object.assign(settings, defaultRoles)
if (!styles.includes(settings.characterStyle)) settings.characterStyle = 'mini'

// 設定画面で変えられるもの
const EDIT_KEYS = ['claudeMode', 'claudeModel', 'claudeEffort', 'codexSandbox', 'codexModel', 'codexEffort',
  'geminiMode', 'geminiModel', 'timeLimit', 'maxFix', 'github', 'fixMode', 'fixMailFrom', 'fixMailTo',
  'claudePath', 'codexPath', 'agyPath', 'claudeLevel', 'codexLevel', 'geminiLevel', ...Object.keys(defaultRoles), 'characterStyle',
  'copilotModel', 'cursorModel', 'qwenModel', 'kimiModel', 'copilotPath', 'cursorPath', 'qwenPath', 'kimiPath',
  'copilotLevel', 'cursorLevel', 'qwenLevel', 'kimiLevel', 'docsUrl', 'docsKey', 'viewMode']

// ===== PATH =====
// アイコンから起動すると PATH が少ないので、CLIや node がありそうな場所を足す
// （Codex は中身が Node.js なので、node が見つからないと動かない）
const home = os.homedir()
const places = [
  path.join(home, '.local/bin'),
  path.join(home, '.claude/local'),
  path.join(home, '.npm-global/bin'),
  path.join(home, '.openclaw/tools/node/bin'),   // OpenClaw が入れた node
  path.join(home, '.kimi-code/bin'),             // Kimi Code のインストール先
  path.join(home, '.volta/bin'),
  path.join(home, '.fnm/aliases/default/bin'),
  path.join(home, '.local/share/fnm/aliases/default/bin'),
  path.join(home, '.asdf/shims'),
  path.join(home, '.local/share/mise/shims'),
  path.join(home, 'Library/pnpm'),
  path.join(home, '.bun/bin'),
  '/opt/homebrew/bin',
  '/usr/local/bin',
]
// nvm で入れた node（新しい順）
try {
  const nvm = path.join(home, '.nvm/versions/node')
  const versions = fs.readdirSync(nvm).sort((a, b) => (isNewer(a, b) ? -1 : 1))
  for (const v of versions) places.unshift(path.join(nvm, v, 'bin'))
} catch {}
// Windows：npm で入れたもの（%APPDATA%\npm）など
if (IS_WIN) {
  places.length = 0
  places.push(path.join(process.env.APPDATA || path.join(home, 'AppData', 'Roaming'), 'npm'),
    path.join(home, '.local', 'bin'), path.join(home, '.bun', 'bin'),
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'nodejs'), 'C:\\Program Files\\nodejs')
}
process.env.PATH = [...places, process.env.PATH].join(path.delimiter)

// ターミナルと同じ PATH と設定（環境変数）ももらう（.zshrc の設定もふくめて）
// Finder から開いたアプリは LANG などが足りず、AI によっては何も言わずに終わってしまうため
for (const shellCmd of IS_WIN ? [] : ['/bin/zsh -ilc "echo __ENV__; env"', '/bin/bash -lc "echo __ENV__; env"']) {
  try {
    const lines = execSync(shellCmd, { timeout: 15000, stdio: ['ignore', 'pipe', 'ignore'] })
      .toString().split('__ENV__').pop().split('\n')
    let shellPath = ''
    for (const line of lines) {
      const at = line.indexOf('=')
      if (at < 1) continue
      const key = line.slice(0, at)
      const value = line.slice(at + 1)
      if (key === 'PATH') shellPath = value
      else if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key) || ['_', 'SHLVL', 'PWD', 'OLDPWD'].includes(key)) continue
      else if (process.env[key] === undefined) process.env[key] = value   // アプリにないものだけ足す
    }
    if (shellPath) {
      process.env.PATH = shellPath + path.delimiter + process.env.PATH
      break
    }
  } catch {}
}

// コマンドの場所を探す（見つからなければ null）
function findCmd(name) {
  return findIn(name)
}

// 設定で場所が指定されていればそれを使う。その場所のフォルダも PATH に足す（node が同じ所にあることが多い）
const PATH_KEYS = { 'cursor-agent': 'cursorPath' }
function cmdFor(name) {
  const custom = (settings[PATH_KEYS[name] || name + 'Path'] || '').trim()
  if (custom) {
    const dir = path.dirname(custom)
    if (!process.env.PATH.split(path.delimiter).includes(dir)) process.env.PATH = dir + path.delimiter + process.env.PATH
    return custom
  }
  // Cursor は新しい版だと「agent」という名前のこともある
  if (name === 'cursor-agent') return findCmd('cursor-agent') || findCmd('agent') || name
  return findCmd(name) || name
}

// ===== 窓 =====
let win
let running = []    // 今動いているAI
let stopped = false
let active = false
let activeFolder = ''
let captureWindow

app.whenReady().then(() => {
  if (app.dock) app.dock.setIcon(path.join(__dirname, 'icon.png'))
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#0b0d12',
    ...(IS_MAC ? { titleBarStyle: 'hiddenInset' } : { autoHideMenuBar: true, icon: path.join(__dirname, 'icon.png') }),
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  })
  win.loadFile(path.join(__dirname, 'app', 'index.html'))
  watchRenderer()
  // ×で閉じても、アプリは裏で動き続ける（Dockのアイコンでまた開ける）
  win.on('close', (e) => {
    if (quitting) return
    // Windows には Dock がないので、×で閉じたら終了する（作業中なら聞く）
    if (!IS_MAC) { e.preventDefault(); app.quit(); return }
    e.preventDefault()
    win.hide()
  })
})

// ===== バックグラウンド =====
let quitting = false   // 本当に終了するときだけ true
let awake = null       // 作業中にMacがアプリを眠らせないようにする番号

function showWindow() {
  if (!win || win.isDestroyed()) return
  win.show()
  win.focus()
}
app.on('activate', showWindow)   // Dockのアイコンを押したとき
ipcMain.handle('show-window', showWindow)

app.on('window-all-closed', () => {})   // 窓がなくても終了しない
app.on('before-quit', (e) => {
  if (!quitting && active) {
    // 作業中に終了しようとしたら聞く
    const pick = dialog.showMessageBoxSync({
      type: 'question',
      message: 'まだAIが作業中だよ',
      detail: IS_MAC ? '終了すると作業が止まるよ。裏で続けることもできるよ（Dockのアイコンでいつでも戻れる）' : '終了すると作業が止まるよ',
      buttons: IS_MAC ? ['裏で続ける', '止めて終了'] : ['やめる（続ける）', '止めて終了'],
      defaultId: 0,
      cancelId: 0,
    })
    if (pick === 0) {
      e.preventDefault()
      if (IS_MAC && win && !win.isDestroyed()) win.hide()
      return
    }
  }
  quitting = true
  running.forEach((run) => run.stop('SIGKILL'))
})

function keepAwake(on) {
  if (on && awake === null) awake = powerSaveBlocker.start('prevent-app-suspension')
  if (!on && awake !== null) {
    powerSaveBlocker.stop(awake)
    awake = null
  }
}

// 画面にメッセージを送る
function say(who, type, data) {
  if (win && !win.isDestroyed()) win.webContents.send('ai', { who, type, data })
}

// ===== 残り使用量 =====
// 覚えておくファイル（アプリを閉じても消えない）
const usageFile = path.join(app.getPath('userData'), 'usage.json')
let usage = { claude: {}, gemini: {} }
try { usage = { ...usage, ...JSON.parse(fs.readFileSync(usageFile, 'utf8')) } } catch {}

function saveUsage() {
  try {
    fs.mkdirSync(path.dirname(usageFile), { recursive: true })
    fs.writeFileSync(usageFile, JSON.stringify(usage, null, 2))
  } catch {}
  say('boss', 'usage', getUsage())
}

// 秒でもミリ秒でも、ミリ秒にそろえる
function toMs(t) {
  if (!t) return null
  if (typeof t === 'string') return Date.parse(t) || null
  return t < 1e12 ? t * 1000 : t
}

// Claude: 作業中に出てくる rate_limit_event を覚える
function saveClaudeLimit(info) {
  if (!info) return
  const name = info.rateLimitType || 'five_hour'
  const used = info.utilization ?? info.used_percentage ?? null
  const before = usage.claude[name]
  usage.claude[name] = {
    status: info.status,
    resetAt: toMs(info.resetsAt) || before?.resetAt || null,
    // 割合が来ないときは、前に取った割合を残す
    used: used === null ? (before?.used ?? null) : (used <= 1 ? used * 100 : used),
    time: Date.now(),
  }
  saveUsage()
}

// Gemini: エラー文の「reset after 144h24m50s」からリセット時刻を読む
function saveGeminiLimit(text) {
  const m = /reset after\s*(?:(\d+)h)?\s*(?:(\d+)m)?\s*(?:(\d+)s)?/i.exec(text || '')
  if (m) {
    const ms = ((+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0)) * 1000
    usage.gemini.quota = { status: 'rejected', resetAt: Date.now() + ms, used: 100, time: Date.now() }
    saveUsage()
  } else if (/RESOURCE_EXHAUSTED|quota (reached|exceeded)/i.test(text || '')) {
    usage.gemini.quota = { status: 'rejected', resetAt: null, used: 100, time: Date.now() }
    saveUsage()
  }
}

// Codex: ~/.codex/sessions の一番新しい記録から rate_limits を読む
function newestFile(dir, depth = 0) {
  let best = null
  let items = []
  try { items = fs.readdirSync(dir, { withFileTypes: true }) } catch { return null }
  for (const item of items) {
    const full = path.join(dir, item.name)
    let found = null
    if (item.isDirectory() && depth < 4) found = newestFile(full, depth + 1)
    else if (item.name.endsWith('.jsonl')) found = { file: full, time: fs.statSync(full).mtimeMs }
    if (found && (!best || found.time > best.time)) best = found
  }
  return best
}

function findKey(obj, key) {
  if (!obj || typeof obj !== 'object') return null
  if (obj[key]) return obj[key]
  for (const v of Object.values(obj)) {
    const r = findKey(v, key)
    if (r) return r
  }
  return null
}

function readCodexUsage() {
  const home2 = process.env.CODEX_HOME || path.join(home, '.codex')
  const newest = newestFile(path.join(home2, 'sessions'))
  if (!newest) return {}
  let text = ''
  try {
    const all = fs.readFileSync(newest.file, 'utf8')
    text = all.slice(-300000)
  } catch { return {} }
  const lines = text.split('\n').filter((l) => l.includes('rate_limits')).reverse()
  for (const line of lines) {
    try {
      const j = JSON.parse(line)
      const limits = findKey(j, 'rate_limits')
      if (!limits) continue
      const lineTime = Date.parse(j.timestamp) || newest.time
      const out = {}
      for (const name of ['primary', 'secondary']) {
        const w = limits[name]
        if (!w) continue
        const resetAt = toMs(w.resets_at) ||
          (w.resets_in_seconds != null ? lineTime + w.resets_in_seconds * 1000 : null)
        const minutes = w.window_minutes || (w.limit_window_seconds ? w.limit_window_seconds / 60 : null)
        out[minutes && minutes > 1440 ? 'seven_day' : 'five_hour'] = {
          used: w.used_percent, resetAt, time: lineTime,
        }
      }
      return out
    } catch {}
  }
  return {}
}

// Claude: Claude Code の /usage と同じ情報を、ログイン中のカギで取ってくる
// カギ（トークン）は Mac のキーチェーンか ~/.claude/.credentials.json にある。読むだけで、どこにも保存しない
function claudeToken() {
  return new Promise((done) => {
    if (process.env.CLAUDE_CODE_OAUTH_TOKEN) return done(process.env.CLAUDE_CODE_OAUTH_TOKEN)
    const fromJson = (text) => {
      try { return JSON.parse(text).claudeAiOauth?.accessToken || null } catch { return null }
    }
    const fromFile = () => {
      try { return fromJson(fs.readFileSync(path.join(os.homedir(), '.claude', '.credentials.json'), 'utf8')) } catch { return null }
    }
    if (process.platform !== 'darwin') return done(fromFile())
    execFile('security', ['find-generic-password', '-s', 'Claude Code-credentials', '-w'], { timeout: 15000 },
      (err, out) => done((!err && fromJson(out)) || fromFile()))
  })
}

let claudeAsked = 0        // 最後に聞きに行った時間（聞きすぎないように）
let claudeUsageError = ''  // 取れなかった理由（画面に出す）

async function fetchClaudeUsage(force = false) {
  if (!force && Date.now() - claudeAsked < 55 * 1000) return
  claudeAsked = Date.now()
  const token = await claudeToken()
  if (!token) {
    claudeUsageError = 'Claude Code にログインしていないみたい'
    return
  }
  try {
    const res = await fetch('https://api.anthropic.com/api/oauth/usage', {
      headers: { Authorization: 'Bearer ' + token, 'anthropic-beta': 'oauth-2025-04-20', 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(15000),
    })
    if (res.status === 401) {
      claudeUsageError = 'ログインの期限が切れたみたい。Claude を1回動かすと直るよ'
      return
    }
    if (!res.ok) {
      claudeUsageError = `取れなかったよ（${res.status}）`
      return
    }
    const data = await res.json()
    const next = {}
    for (const name of ['five_hour', 'seven_day', 'seven_day_opus', 'seven_day_sonnet']) {
      const w = data[name]
      if (!w || w.utilization == null) continue
      next[name] = {
        status: w.utilization >= 100 ? 'rejected' : w.utilization >= 80 ? 'allowed_warning' : 'allowed',
        resetAt: toMs(w.resets_at),
        used: w.utilization,
        time: Date.now(),
        live: true,
      }
    }
    if (Object.keys(next).length) {
      usage.claude = next
      claudeUsageError = ''
      saveUsage()
    } else {
      claudeUsageError = 'このプランでは使用量が出ないみたい'
    }
  } catch {
    claudeUsageError = 'ネットにつながらないみたい'
  }
}

function getUsage() {
  return { claude: usage.claude, codex: readCodexUsage(), gemini: usage.gemini, claudeError: claudeUsageError }
}

ipcMain.handle('get-usage', async (e, force) => {
  await fetchClaudeUsage(force === true)
  return getUsage()
})

// ===== AIを動かす =====
// 結果は { ok, text, error }
// Cursor・Copilot は、Finder から開いたアプリだと何も出さずに終わることがある
// （ターミナルから npm start で開くと動く）→ ターミナルと同じ zsh を通して動かす
const NEED_SHELL = ['cursor', 'copilot']
function throughShell(who, cmd, args) {
  if (!NEED_SHELL.includes(who) || process.platform !== 'darwin' || !fs.existsSync('/bin/zsh')) return [cmd, args]
  return ['/bin/zsh', ['-ilc', 'exec "$0" "$@"', cmd, ...args]]   // exec なので止めるボタンもそのまま効く
}

function run(who, cmd, args, folder, onLine, extraEnv = {}) {
  return new Promise((done) => {
    if (stopped) return done({ ok: false, text: '', error: '停止しました' })
    const realCmd = cmd
    ;[cmd, args] = throughShell(who, cmd, args)
    let more
    ;[cmd, args, more] = fixSpawn(cmd, args)

    const p = spawn(cmd, args, { cwd: folder, env: { ...process.env, ...extraEnv }, detached: !IS_WIN, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], ...more })
    let forceTimer
    // AIが起動したコマンドもまとめて止める
    const kill = (signal) => killTree(p, signal === 'SIGKILL')
    const child = {
      stop(signal = 'SIGTERM') {
        kill(signal)
        if (signal === 'SIGTERM' && !forceTimer) forceTimer = setTimeout(() => kill('SIGKILL'), 3000)
      },
    }
    running.push(child)
    let all = ''
    let rest = ''
    let errText = ''
    let timedOut = false

    // 制限時間をこえたら止める
    const timer = setTimeout(() => {
      timedOut = true
      errText += `\n${settings.timeLimit}分たっても終わらなかったので止めたよ`
      child.stop()
    }, settings.timeLimit * 60 * 1000)

    p.stdout.setEncoding('utf8')
    p.stderr.setEncoding('utf8')
    p.stdout.on('data', (d) => {
      rest += d
      const lines = rest.split('\n')
      rest = lines.pop()
      for (const line of lines) {
        all += line + '\n'
        onLine(line)
      }
    })
    p.stderr.on('data', (d) => {
      errText += d.toString()
      say(who, 'log', d)
    })
    p.on('error', (e) => {
      let msg = e.message
      if (e.code === 'ENOENT') {
        msg = path.isAbsolute(cmd) && fs.existsSync(cmd)
          ? `「${cmd}」はあるけど起動できなかったよ。node が見つからないのかも。⚙️ 設定 → アカウント を見てね`
          : `「${path.basename(cmd)}」が見つからないよ。⚙️ 設定 → アカウント でインストールしてね`
      }
      errText += '\n' + msg
    })
    p.on('close', (code) => {
      clearTimeout(timer)
      if (forceTimer) kill('SIGKILL')
      clearTimeout(forceTimer)
      running = running.filter((run) => run !== child)
      if (rest) { all += rest; onLine(rest) }
      if (code === 0 && !timedOut) return done({ ok: true, text: all, errText, cmd: realCmd, code })
      // エラーの最後のほうだけ見せる
      const tail = (errText.trim() || all.trim()).split('\n').slice(-12).join('\n')
      done({ ok: false, text: all, error: tail || `終了コード ${code} で止まったよ` })
    })
  })
}

// 返事が空っぽのとき、原因さがし用に「何を動かして、何が出たか」を見せる
function emptyFail(who, r) {
  const seen = [r.text, r.errText].filter(Boolean).join('\n').trim().split('\n').slice(-8).join('\n')
  showFail(who, `返事が空っぽだったよ（何もできずに終わったみたい）\n動かしたもの: ${r.cmd || '?'}\n終わったときの番号: ${r.code ?? '?'}\n出てきた文: ${seen || '（なにもなし）'}`)
}

// 失敗したときに画面に出す
function showFail(who, error) {
  say(who, 'fail', error)
  say(who, 'state', 'error')
}

// ツール名を日本語にする（3Dの吹き出し用）
function toolText(tool) {
  const file = tool.input && (tool.input.file_path || tool.input.path || tool.input.pattern || '')
  const name = file ? path.basename(String(file)) : ''
  if (tool.name === 'Read') return `読んでる… ${name}`
  if (tool.name === 'Edit' || tool.name === 'MultiEdit') return `書き直してる… ${name}`
  if (tool.name === 'Write') return `新しく作ってる… ${name}`
  if (tool.name === 'Glob' || tool.name === 'Grep') return `探してる… ${name}`
  if (tool.name === 'Bash') return 'コマンド実行中…'
  if (tool.name === 'TodoWrite') return '計画を立ててる…'
  if (tool.name === 'Task' || tool.name === 'Agent') return '助っ人を呼んでる…'
  return `${tool.name} を使ってる…`
}

// ===== モデルと使用量 =====
// プロジェクトごとの設定（モデル・使用量・社員の人数）
const MODEL_KEYS = ['claudeModel', 'claudeEffort', 'codexModel', 'codexEffort', 'geminiModel',
  'copilotModel', 'cursorModel', 'qwenModel', 'kimiModel']
const projectSetFile = path.join(app.getPath('userData'), 'project-settings.json')
let projectSets = {}
try { projectSets = JSON.parse(fs.readFileSync(projectSetFile, 'utf8')) || {} } catch {}

let override = {}   // 実行中のプロジェクトの設定（なければ標準）
function opt(key) {
  return override[key] !== undefined ? override[key] : settings[key]
}

function cleanTeam(team) {
  const out = {}
  for (const who of agents) {
    const n = Number(team?.[who])
    out[who] = Number.isInteger(n) && n >= 0 && n <= 3 ? n : 1
  }
  // 全員0人はダメ。そのときは全員1人にもどす
  if (agents.every((who) => out[who] === 0)) for (const who of agents) out[who] = 1
  return out
}

// 0人のAIをのぞいて、担当を決めなおす
// 返すもの: roles（3つの席。使わないAIも見た目用に空いた席に入る）、skip（使わない担当）
function teamPlan(roles, team) {
  const order = ['buildAgent', 'reviewAgent', 'visualAgent']
  const here = agents.filter((who) => team[who] > 0)
  const plan = {}
  const used = new Set()
  // 1人だけなら、そのAIが実装もレビューも画面チェックも全部やる（solo）
  if (here.length === 1) {
    const solo = here[0]
    const rest = agents.filter((who) => who !== solo)
    return { roles: { buildAgent: solo, reviewAgent: rest[0], visualAgent: rest[1] }, skip: [], solo }
  }
  for (const role of order) {
    const free = here.filter((who) => !used.has(who))
    if (!free.length) break
    // 決めてある担当 → 後の担当が使わないAI → 残りのAI の順で選ぶ
    const later = order.slice(order.indexOf(role) + 1).map((r) => roles[r])
    const pick = free.includes(roles[role]) ? roles[role] : free.find((who) => !later.includes(who)) || free[0]
    plan[role] = pick
    used.add(pick)
  }
  const skip = order.filter((role) => !plan[role])
  for (const role of skip) {
    const rest = agents.find((who) => !used.has(who))
    plan[role] = rest
    used.add(rest)
  }
  return { roles: plan, skip }
}

// ===== プロジェクトの役割 =====
// build = 作る（1人だけ）/ review = 1つ目の確認（何人でも）/ visual = 2つ目の確認（何人でも）
function cleanRoles(roles) {
  if (!roles || typeof roles !== 'object' || !agents.includes(roles.build)) return null
  const list = (v) => [...new Set(Array.isArray(v) ? v.filter((who) => agents.includes(who)) : [])]
  return { build: roles.build, review: list(roles.review), visual: list(roles.visual) }
}

// 役割がまだない前のプロジェクトは、前の「人数」と「チームの担当」から作る
function rolesOf(folder) {
  const s = projectSets[folder] || {}
  const saved = cleanRoles(s.roles)
  if (saved) return saved
  const old = {}
  for (const who of agents) {
    const n = Number(s.team?.[who])
    old[who] = ['claude', 'codex', 'gemini'].includes(who) ? (Number.isInteger(n) ? n : 1) : 0
  }
  if (agents.every((who) => old[who] === 0)) old.claude = old.codex = old.gemini = 1
  const plan = teamPlan(teamRoles(settings), old)
  if (plan.solo) return { build: plan.solo, review: [plan.solo], visual: [plan.solo] }
  return {
    build: plan.roles.buildAgent,
    review: plan.skip.includes('reviewAgent') ? [] : [plan.roles.reviewAgent],
    visual: plan.skip.includes('visualAgent') ? [] : [plan.roles.visualAgent],
  }
}

// 役割に入っているAI（＝このプロジェクトで使うAI）
const usedOf = (roles) => [...new Set([roles.build, ...roles.review, ...roles.visual])]

// 人数（3Dオフィスの見た目だけ）。使わないAIは 0
function teamOf(folder) {
  const used = usedOf(rolesOf(folder))
  const team = cleanTeam(projectSets[folder]?.team)
  for (const who of agents) team[who] = used.includes(who) ? Math.max(1, team[who]) : 0
  return team
}

// プロジェクトの種類（作るときに決める）
const KINDS = ['dev', 'security', 'research', 'writing', 'data']
const kindOf = (folder) => (KINDS.includes(projectSets[folder]?.kind) ? projectSets[folder].kind : 'dev')

ipcMain.handle('get-project-settings', (e, folder) => {
  const s = projectSets[folder] || {}
  return { ...s, team: teamOf(folder), roles: rolesOf(folder), kind: kindOf(folder) }
})

// 種類だけ変える（上のバーのボタンから）
ipcMain.handle('set-project-kind', (e, folder, kind) => {
  if (!validFolder(folder) || !KINDS.includes(kind)) return { ok: false, error: '種類を選び直してね' }
  if (active && activeFolder === folder) return { ok: false, error: '作業中は種類を変えられないよ。終わってからにしてね' }
  projectSets[folder] = { ...(projectSets[folder] || {}), kind }
  writeJson(projectSetFile, projectSets)
  return { ok: true }
})

ipcMain.handle('save-project-settings', (e, folder, values) => {
  if (!validFolder(folder) || !values || typeof values !== 'object') return false
  const save = { team: cleanTeam(values.team) }
  // 種類と役割は、そのプロジェクトが作業中のときは変えない
  const oldKind = KINDS.includes(projectSets[folder]?.kind) ? projectSets[folder].kind : 'dev'
  const busy = active && activeFolder === folder
  save.kind = !busy && KINDS.includes(values.kind) ? values.kind : oldKind
  const roles = !busy && cleanRoles(values.roles)
  save.roles = roles || (projectSets[folder] ? rolesOf(folder) : null)
  if (!save.roles) return false
  for (const key of MODEL_KEYS) {
    // 空でない文字なら「このプロジェクトだけの設定」として覚える
    if (typeof values[key] === 'string' && values[key] !== '__default') save[key] = values[key].slice(0, 100)
  }
  projectSets[folder] = save
  writeJson(projectSetFile, projectSets)
  return true
})

// ----- 選べるモデルの一覧 -----
const CLAUDE_MODELS = [
  { id: 'best', name: 'best（使える中で一番かしこい）' },
  { id: 'fable', name: 'Fable（一番大きい作業向け）' },
  { id: 'opus', name: 'Opus（むずかしい作業）' },
  { id: 'sonnet', name: 'Sonnet（ふだんの作業）' },
  { id: 'haiku', name: 'Haiku（速い・軽い）' },
  { id: 'opusplan', name: 'opusplan（計画はOpus、作業はSonnet）' },
  { id: 'opus[1m]', name: 'Opus（長い文章OK・100万トークン）' },
  { id: 'sonnet[1m]', name: 'Sonnet（長い文章OK・100万トークン）' },
]
const CLAUDE_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max']
const CODEX_EFFORTS = ['low', 'medium', 'high', 'xhigh']

// JSONの中から「モデルっぽいもの」のリストを探す
function findModelList(obj) {
  if (Array.isArray(obj) && obj.some((x) => x && typeof x === 'object' && (x.slug || x.model || x.id))) return obj
  if (obj && typeof obj === 'object') {
    for (const v of Object.values(obj)) {
      const found = findModelList(v)
      if (found) return found
    }
  }
  return null
}

function effortList(item) {
  const list = item.supported_reasoning_levels || item.supportedReasoningEfforts || item.reasoning_levels || []
  return list.map((x) => (typeof x === 'string' ? x : x.effort || x.reasoningEffort)).filter(Boolean)
}

async function codexModels() {
  const r = await quick(cmdFor('codex'), ['debug', 'models'], 25)
  try {
    const start = r.out.search(/[[{]/)
    const list = findModelList(JSON.parse(r.out.slice(start))) || []
    return list
      .filter((x) => x.visibility !== 'hide' && x.hidden !== true)
      .map((x) => ({
        id: x.slug || x.model || x.id,
        name: x.display_name || x.displayName || x.slug || x.model || x.id,
        efforts: effortList(x),
        effort: x.default_reasoning_level || x.defaultReasoningEffort || '',
      }))
  } catch {
    return []
  }
}

async function geminiModels() {
  const r = await quick(cmdFor('agy'), ['models'], 25)
  if (!r.ok) return []
  const out = []
  for (const line of r.out.split('\n')) {
    // 行の中の「gemini-3.5-flash」みたいな名前を拾う
    const m = /([a-z][a-z0-9]*(?:[-.][a-z0-9]+)+)/i.exec(line)
    if (m && !/^(https?|model|name|id)$/i.test(m[1]) && !out.some((x) => x.id === m[1])) {
      out.push({ id: m[1], name: line.trim().replace(/\s+/g, ' ').slice(0, 80) })
    }
  }
  return out
}

let modelOptions = null
ipcMain.handle('get-model-options', async (e, again) => {
  if (!modelOptions || again) {
    const [codex, gemini] = await Promise.all([codexModels(), geminiModels()])
    modelOptions = {
      claude: { models: CLAUDE_MODELS, efforts: CLAUDE_EFFORTS },
      codex: { models: codex, efforts: CODEX_EFFORTS },
      gemini: { models: gemini, efforts: [] },
      // 新しく足したAIは、モデル名を自分で入れる（空ならいつもの）
      copilot: { models: [], efforts: [] },
      cursor: { models: [], efforts: [] },
      qwen: { models: [], efforts: [] },
      kimi: { models: [], efforts: [] },
    }
  }
  return modelOptions
})

// ===== 権限 =====
// edit = true  → 実装・修正担当（書き込みOK）
// edit = false → レビュー担当（読むだけ）
// edit = null  → 個別指示（設定画面の「ファイル操作」のまま）
// ----- 完了予定 -----
// 「完了予定: 約12分」を見つけたら、時刻にして画面に送る（1回の作業で1回だけ）
const etaSent = new Set()
function findEta(who, text) {
  if (etaSent.has(who) || !text) return
  const m = /完了予定\s*[:：]\s*(?:約|およそ|だいたい)?\s*(\d+(?:\.\d+)?)\s*(分|時間)/.exec(text)
  if (!m) return
  const minutes = Number(m[1]) * (m[2] === '時間' ? 60 : 1)
  if (!(minutes > 0 && minutes < 24 * 60)) return
  etaSent.add(who)
  say(who, 'eta', { minutes, at: Date.now() + minutes * 60 * 1000 })
}

// ----- 許可の範囲（⚙️ 設定でAIごとに選ぶ） -----
// ask = すべて許可が必要 / important = 重要なものだけ / full = フルアクセス
function levelOf(agent) {
  const level = settings[agent + 'Level']
  return ['ask', 'important', 'full'].includes(level) ? level : 'important'
}

// Claude が「やっていい？」とアプリに聞くための設定（approve-mcp.js を使う）
function claudeAskArgs() {
  const server = {
    type: 'stdio',
    command: process.execPath,      // Electron を node として使う（node がなくても動く）
    args: [path.join(__dirname, 'approve-mcp.js').replace('app.asar', 'app.asar.unpacked')],   // アプリ版では asar の外に出してある
    env: { ELECTRON_RUN_AS_NODE: '1', AI_TEAM_PORT: String(approvePort), AI_TEAM_TOKEN: approveToken },
  }
  return ['--mcp-config', JSON.stringify({ mcpServers: { aiteam: server } }),
    '--permission-prompt-tool', 'mcp__aiteam__approve']
}

function claudeArgs(edit, level = levelOf('claude')) {
  // レビュー中は、ファイルを書くツールを使えないようにする
  const noEdit = edit === false ? ['--disallowedTools', 'Edit,MultiEdit,Write,NotebookEdit'] : []
  if (level === 'full') return ['--permission-mode', 'bypassPermissions', ...noEdit]
  // すべて許可が必要：書き換えもコマンドも聞く / 重要なものだけ：書き換えはOK、コマンドやネットは聞く
  const mode = level === 'ask' || edit === false ? 'default' : 'acceptEdits'
  return ['--permission-mode', mode, ...noEdit, ...claudeAskArgs()]
}

function codexSandbox(edit, level = levelOf('codex')) {
  if (edit === false) return 'read-only'               // レビュー中は読むだけ
  if (level === 'full') return 'danger-full-access'
  if (level === 'ask') return 'read-only'             // 書く必要が出たら止まって通知
  return 'workspace-write'                            // フォルダの中だけ書いてOK
}

function geminiArgs(edit, level = levelOf('gemini')) {
  const skip = level === 'full' ? ['--dangerously-skip-permissions'] : []
  if (edit === false || level === 'ask') return ['--mode', 'plan', ...skip]
  return ['--mode', 'accept-edits', ...skip]
}

// ----- Claude の「やっていい？」を受け付ける窓口 -----
const approveToken = randomUUID()
let approvePort = 0
const waiting = new Map()   // id → { info, answer }

// 何をしようとしているかを、日本語の1行にする
function describeTool(tool, input = {}) {
  const file = input.file_path || input.path || input.notebook_path
  if (tool === 'Bash') return 'コマンドを実行: ' + String(input.command || '').slice(0, 300)
  if (['Edit', 'MultiEdit', 'Write', 'NotebookEdit'].includes(tool)) return 'ファイルを書き換え: ' + (file || '')
  if (tool === 'WebFetch') return 'ネットを見る: ' + (input.url || '')
  if (tool === 'WebSearch') return 'ネットで検索: ' + (input.query || '')
  return tool + (file ? ': ' + file : '')
}

function reply(res, answer) {
  res.writeHead(200, { 'content-type': 'application/json' })
  res.end(JSON.stringify(answer))
}

const approveServer = require('http').createServer((req, res) => {
  if (req.method !== 'POST' || req.url !== '/approve' || req.headers['x-token'] !== approveToken) {
    res.writeHead(403)
    return res.end()
  }
  let body = ''
  req.on('data', (d) => {
    body += d
    if (body.length > 1e6) req.destroy()
  })
  req.on('end', () => {
    let q = {}
    try { q = JSON.parse(body) } catch {}
    if (!active || stopped) return reply(res, { allow: false, message: '作業は止まってるよ' })
    const info = {
      id: randomUUID(), agent: 'claude', folder: activeFolder,
      tool: String(q.tool || ''), detail: describeTool(String(q.tool || ''), q.input), time: Date.now(),
    }
    waiting.set(info.id, { info, answer: (a) => reply(res, a) })
    say('boss', 'approval', info)
    say('claude', 'doing', '許可を待ってる… ' + info.detail.slice(0, 80))
  })
})
approveServer.listen(0, '127.0.0.1', () => { approvePort = approveServer.address().port })

ipcMain.handle('answer-approval', (e, id, allow) => {
  const w = waiting.get(id)
  if (!w) return false
  waiting.delete(id)
  w.answer({ allow: Boolean(allow), message: allow ? '' : 'アプリで「拒否」されたよ' })
  say('boss', 'approval-done', { id, allow: Boolean(allow) })
  if (allow && !w.info.reviewFix) say('claude', 'doing', '許可されたので続けてる…')
  return true
})

// 作業が終わったり止まったりしたら、待っている確認は全部「拒否」にする
function denyAllWaiting(message = '作業が止まったよ') {
  for (const [id, w] of waiting) {
    w.answer({ allow: false, message })
    say('boss', 'approval-done', { id, allow: false })
  }
  waiting.clear()
}

async function sendFixMail(info) {
  const { fixMailFrom: from, fixMailTo: to } = settings
  if (!from || !to || !settings.fixMailSecret) return
  try {
    const key = safeStorage.decryptString(Buffer.from(settings.fixMailSecret, 'base64'))
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', 'Idempotency-Key': info.id },
      body: JSON.stringify({
        from, to: [to], subject: 'AI Crew — 修正するか確認してください',
        text: 'レビューで修正が必要と判断されました。AI Crewのお知らせを開いて「修正する」か「修正しない」を選んでください。',
      }),
    })
    if (!response.ok) throw new Error()
  } catch {
    say('boss', 'notify', { id: randomUUID(), kind: 'mail-error', folder: info.folder,
      detail: 'メール設定を確認してね。修正するかどうかはアプリから回答できるよ。' })
  }
}

function confirmFix(folder, agent, detail) {
  return new Promise((resolve) => {
    const info = { id: randomUUID(), agent, folder, detail, reviewFix: true }
    waiting.set(info.id, { info, answer: ({ allow }) => resolve(allow) })
    say('boss', 'step', 'fix-approval')
    say('boss', 'approval', info)
    void sendFixMail(info)
  })
}

// ----- 止められたとき（Codex / Gemini は途中で聞けないので、通知だけ出す） -----
function notifyBlocked(agent, folder, detail, action = '') {
  say('boss', 'notify', { id: randomUUID(), kind: 'blocked', agent, folder, detail, action, time: Date.now() })
}

// Gemini（agy）に、読むだけの安全なコマンドを許可する（ボタンを押したときだけ）
const SAFE_GEMINI = [
  'command(git (status|diff|log|show))', 'command(ls)', 'command(cat)', 'command(head)', 'command(tail)',
  'command(grep)', 'command(find)', 'command(pwd)', 'command(wc)', 'command(npm (test|run (test|lint|build)))',
]
ipcMain.handle('allow-safe-gemini', () => {
  const file = path.join(os.homedir(), '.gemini', 'antigravity-cli', 'settings.json')
  try {
    let data = {}
    if (fs.existsSync(file)) {
      data = JSON.parse(fs.readFileSync(file, 'utf8'))
      fs.copyFileSync(file, file + '.before-ai-team')   // 念のため元のファイルを残す
    }
    data.permissions ||= {}
    data.permissions.allow ||= []
    const added = SAFE_GEMINI.filter((rule) => !data.permissions.allow.includes(rule))
    data.permissions.allow.push(...added)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, JSON.stringify(data, null, 2))
    return { ok: true, added, file }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

// Mac に入っている各アプリのアイコンを借りる（なければ null）
const APP_PLACES = {
  claude: ['Claude.app'],
  codex: ['Codex.app', 'ChatGPT.app'],
  gemini: ['Antigravity.app', 'Google Antigravity.app', 'Gemini.app'],
  copilot: ['GitHub Copilot.app'],
  cursor: ['Cursor.app'],
  qwen: ['Qwen.app'],
  kimi: ['Kimi.app'],
}
// アプリの中のアイコンファイル（.icns）を、Mac の sips で PNG にして読む
// ※ app.getFileIcon は起動直後にアプリが落ちることがあったので使わない
async function iconOf(who, appFile) {
  const plist = path.join(appFile, 'Contents', 'Info.plist')
  const r = await quick('plutil', ['-extract', 'CFBundleIconFile', 'raw', '-o', '-', plist], 10)
  let name = r.ok ? r.out.trim() : ''
  if (!name) return null
  if (!name.endsWith('.icns')) name += '.icns'
  const icns = path.join(appFile, 'Contents', 'Resources', name)
  if (!fs.existsSync(icns)) return null
  const dir = path.join(app.getPath('userData'), 'icons')
  fs.mkdirSync(dir, { recursive: true })
  const png = path.join(dir, who + '.png')
  try {
    await command('sips', ['-s', 'format', 'png', '-Z', '64', icns, '--out', png], dir)
    return 'data:image/png;base64,' + fs.readFileSync(png).toString('base64')
  } catch {
    return null
  }
}

ipcMain.handle('agent-icons', async () => {
  const out = {}
  for (const [who, names] of Object.entries(APP_PLACES)) {
    out[who] = null
    for (const name of names) {
      const file = [path.join('/Applications', name), path.join(os.homedir(), 'Applications', name)].find((f) => fs.existsSync(f))
      if (!file) continue
      try { out[who] = await iconOf(who, file) } catch {}
      if (out[who]) break
    }
  }
  return out
})

ipcMain.handle('set-badge', (e, n) => {
  if (app.dock) app.dock.setBadge(n > 0 ? String(n) : '')
})

// ===== Claude =====
async function askClaude(folder, prompt, again, edit = null, resume = '', web = false) {
  const args = ['-p', prompt, '--output-format', 'stream-json', '--verbose', ...claudeArgs(edit)]
  if (web) args.push('--allowedTools', 'WebSearch,WebFetch')   // 調べもの：ネット検索は聞かずにOK
  if (opt('claudeModel')) args.push('--model', opt('claudeModel'))
  if (opt('claudeEffort')) args.push('--effort', opt('claudeEffort'))
  // 修正のときは、実装したときの会話の続きにする（会話IDがなければフォルダの最新の会話）
  if (resume) args.push('--resume', resume)
  else if (again) args.push('--continue')

  let answer = ''
  let claudeError = ''
  let session = ''
  const r = await run('claude', cmdFor('claude'), args, folder, (line) => {
    let ev
    try { ev = JSON.parse(line) } catch { return say('claude', 'log', line) }

    if (ev.type === 'assistant' && ev.message) {
      for (const part of ev.message.content || []) {
        if (part.type === 'text') { say('claude', 'text', part.text); findEta('claude', part.text) }
        // 助っ人（サブエージェント）の作業には印をつける（3Dで別の社員を動かす）
        if (part.type === 'tool_use') say('claude', 'doing', (ev.parent_tool_use_id ? '助っ人: ' : '') + toolText(part))
      }
    }
    if (ev.session_id) session = ev.session_id   // この会話のID（修正のときに使う）
    if (ev.type === 'rate_limit_event') saveClaudeLimit(ev.rate_limit_info)
    if (ev.type === 'result') {
      answer = ev.result || ''
      if (ev.is_error) claudeError = answer || 'Claudeがエラーを返したよ'
    }
  }, { MCP_TOOL_TIMEOUT: String(settings.timeLimit * 60 * 1000) })   // 許可の返事を長めに待つ

  if (stopped) { say('claude', 'state', 'idle'); return { ok: false } }
  if (!r.ok || claudeError) {
    showFail('claude', claudeError || r.error)
    return { ok: false }
  }
  if (!answer.trim()) { showFail('claude', '返事が空っぽだったよ（何もできずに終わったみたい）'); return { ok: false } }
  say('claude', 'answer', answer)
  say('claude', 'state', 'done')
  return { ok: true, text: answer, session }
}

// ===== Codex =====
async function askCodex(folder, prompt, shot, edit = null, web = false) {
  const outFile = path.join(os.tmpdir(), `ai-team-codex-${randomUUID()}.txt`)
  const args = ['exec', '--json', '--sandbox', codexSandbox(edit), '--skip-git-repo-check', '-o', outFile]
  if (web) args.push('-c', 'web_search="live"')   // 調べもの：最新のネット検索
  if (opt('codexModel')) args.push('--model', opt('codexModel'))
  if (opt('codexEffort')) args.push('-c', `model_reasoning_effort="${opt('codexEffort')}"`)
  if (shot) args.push('--image', path.resolve(folder, shot), '--')
  args.push(prompt)

  let answer = ''
  let plainText = ''
  let failed = ''
  let commandId
  const blocked = []
  const r = await run('codex', cmdFor('codex'), args, folder, (line) => {
    let event
    try { event = JSON.parse(line) } catch {
      plainText += line + '\n'
      say('codex', 'log', line)
      return
    }

    if (event?.type === 'turn.failed') failed = event.error?.message || 'Codexがエラーを返したよ'
    if (event?.type === 'error' && event.message) say('codex', 'log', event.message)
    const item = event?.item
    if (event?.type === 'item.started' && item?.type === 'command_execution' && item.command) {
      commandId = item.id
      say('codex', 'doing', 'コマンドを実行中… ' + item.command.split('\n')[0].slice(0, 110))
    }
    if (event?.type !== 'item.completed' || !item) return
    if (item.type === 'agent_message' && item.text) { answer = item.text; findEta('codex', item.text) }
    if (item.type === 'command_execution') {
      // サンドボックスに止められたコマンドを覚えておく
      // 失敗したコマンドだけを見る（成功したコマンドの出力に「sandbox」などの言葉があっても、止められたわけではない）
      const failedRun = item.status === 'failed' || (item.exit_code != null && item.exit_code !== 0)
      const denied = /Operation not permitted|Read-only file system|permission denied|denied by (the )?sandbox|blocked by (the )?sandbox|sandbox (denied|blocked)/i
      if (item.status === 'declined' || (failedRun && denied.test(item.aggregated_output || ''))) {
        blocked.push(item.command)
      }
      if (commandId === item.id) say('codex', 'doing', 'コマンドの結果を確認してる…')
      if (item.aggregated_output) say('codex', 'log', item.aggregated_output)
    }
    if (item.type === 'file_change' && item.status === 'failed') blocked.push('ファイルの書き換え')
    if (item.type === 'file_change' && item.changes?.length) {
      const files = item.changes.map((change) => change.path).join(', ')
      say('codex', 'doing', (item.status === 'failed' ? 'ファイル変更に失敗: ' : 'ファイルの変更: ') + files.slice(0, 110))
      if (files.length > 110) say('codex', 'log', files)
    }
  })

  if (fs.existsSync(outFile)) {
    answer = fs.readFileSync(outFile, 'utf8').trim() || answer
    fs.unlinkSync(outFile)
  }
  answer ||= plainText.trim()
  if (blocked.length) notifyBlocked('codex', folder, [...new Set(blocked)].slice(0, 5).join('\n'))
  if (stopped) { say('codex', 'state', 'idle'); return { ok: false } }
  say('boss', 'usage', getUsage())
  if (!r.ok || failed) { showFail('codex', failed || r.error); return { ok: false } }
  if (!answer.trim()) { showFail('codex', '返事が空っぽだったよ（何もできずに終わったみたい）'); return { ok: false } }
  say('codex', 'answer', answer)
  say('codex', 'state', 'done')
  return { ok: true, text: answer }
}

// ===== Gemini =====
async function askGemini(folder, prompt, edit = null) {
  const args = ['-p', prompt, '--print-timeout', settings.timeLimit + 'm']
  args.push(...geminiArgs(edit))
  if (opt('geminiModel')) args.push('--model', opt('geminiModel'))

  const r = await run('gemini', cmdFor('agy'), args, folder, (line) => { say('gemini', 'log', line); findEta('gemini', line) })

  // エラーの文は stderr に出ることがあるので、全部まとめて見る
  const said = [r.error, r.errText, r.text].filter(Boolean).join('\n')
  saveGeminiLimit(said)
  if (stopped) { say('gemini', 'state', 'idle'); return { ok: false } }

  // ヘッドレスでは確認できないので、止められたら「失敗」にして通知する
  // （agy は止められても正常終了することがあるので、ここで見分ける）
  const denied = /cannot prompt|auto-denied/i.test(said)
  if (denied) {
    const what = /"(\w+)" permission/.exec(said)?.[1] || 'command'
    notifyBlocked('gemini', folder, `Gemini が「${what}」の許可が必要な操作をしようとして止められたよ`, 'allow-safe-gemini')
    showFail('gemini', `許可が必要な操作（${what}）で止められたよ。🔔 から安全なコマンドを許可するか、⚙️ → 動き方 で Gemini の許可の範囲を変えてね`)
    return { ok: false }
  }
  if (!r.ok) { showFail('gemini', r.error); return { ok: false } }
  if (!r.text.trim()) { showFail('gemini', '返事が空っぽだったよ（何もできずに終わったみたい）'); return { ok: false } }
  say('gemini', 'answer', r.text.trim())
  say('gemini', 'state', 'done')
  return { ok: true, text: r.text }
}

// ===== スクリーンショット =====
// 「確認するページ」が空なら、フォルダの index.html を撮る
// ===== 作ったサイトの場所 =====
// 「確認するページ」が書いてあればそれ。なければフォルダの中の index.html を探す
const SITE_PLACES = ['index.html', 'dist/index.html', 'build/index.html', 'out/index.html',
  'public/index.html', 'docs/index.html', 'site/index.html']

function findSite(folder, page) {
  const text = (page || '').trim()
  if (/^https?:\/\//.test(text)) return text
  if (text) {
    if (/^file:/.test(text)) return text
    const file = path.resolve(folder, text)
    return fs.existsSync(file) ? pathToFileURL(file).href : null
  }
  for (const place of SITE_PLACES) {
    const file = path.join(folder, place)
    if (fs.existsSync(file)) return pathToFileURL(file).href
  }
  return null
}

function siteOf(folder, page) {
  if (typeof folder !== 'string' || !validFolder(folder) || typeof page !== 'string') return null
  // コード開発以外は、成果物のファイル
  const out = outputOf(kindOf(folder))
  if (out) {
    const file = path.join(folder, out)
    return fs.existsSync(file) ? pathToFileURL(file).href : null
  }
  try { return findSite(folder, page) } catch { return null }
}
ipcMain.handle('find-site', (e, folder, page = '') => siteOf(folder, page))

// ===== 文章のプレビューと書き出し =====
ipcMain.handle('doc-read', (e, folder, kind) => documents.readDoc(folder, kind))

// ===== 前回動かしたときのログ（アプリを開き直しても残す。プロジェクトごとに1つのファイル） =====
const logFile = (folder) => path.join(app.getPath('userData'), 'logs', crypto.createHash('sha1').update(String(folder)).digest('hex').slice(0, 16) + '.json')
ipcMain.handle('log-load', (e, folder) => {
  try { return JSON.parse(fs.readFileSync(logFile(folder), 'utf8')) } catch { return null }
})
ipcMain.handle('log-save', (e, folder, data) => {
  try {
    fs.mkdirSync(path.dirname(logFile(folder)), { recursive: true })
    fs.writeFileSync(logFile(folder), JSON.stringify(data))
    return true
  } catch { return false }
})
ipcMain.handle('doc-export', async (e, folder, kind, type) => {
  const r = type === 'docx' ? await documents.toDocx(folder, kind)
    : type === 'pdf' ? await documents.toPdf(folder, kind)
    : type === 'google' ? await documents.toGoogle(folder, kind)
    : { ok: false, error: 'できない書き出しだよ' }
  if (r.ok && r.file) shell.showItemInFolder(r.file)   // できたファイルを Finder で見せる
  if (r.ok && r.url) shell.openExternal(r.url)         // Google ドキュメントはブラウザで開く
  return r
})
ipcMain.handle('open-site', async (e, folder, page = '') => {
  const url = siteOf(folder, page)
  if (!url) return false
  // .html はブラウザ、.md などはいつものアプリで開く
  if (/^file:/.test(url) && !/\.html?$/i.test(url)) return (await shell.openPath(fileURLToPath(url))) === ''
  await shell.openExternal(url)
  return true
})

async function takeShot(folder, page, agent) {
  if (stopped) return null
  const url = findSite(folder, page)
  if (!url) return null

  say(agent, 'state', 'work')
  say(agent, 'doing', 'スクショを撮ってる…')
  const shotWin = new BrowserWindow({ show: false, width: 1280, height: 800, webPreferences: { offscreen: true } })
  captureWindow = shotWin
  try {
    await shotWin.loadURL(url)
    await new Promise((r) => setTimeout(r, 2000))   // アニメーションが落ち着くまで待つ
    if (stopped) return null
    const img = await shotWin.webContents.capturePage()
    const dir = path.join(folder, '.ai-team')
    fs.mkdirSync(dir, { recursive: true })
    const file = path.join(dir, 'screen.png')
    fs.writeFileSync(file, img.toPNG())
    say(agent, 'shot', pathToFileURL(file).href + '?t=' + Date.now())
    return '.ai-team/screen.png'
  } catch (e) {
    if (!stopped) say(agent, 'log', `スクショ失敗: ${e.message}`)
    return null
  } finally {
    captureWindow = null
    if (!shotWin.isDestroyed()) shotWin.destroy()
  }
}

// 「判定: 要修正」があるか
function needFix(text) {
  return /判定\s*[:：]\s*要修正/.test(text || '')
}

// ===== 開発の流れ =====
ipcMain.handle('pick-folder', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] })
  return r.canceled ? null : fs.realpathSync(r.filePaths[0])
})

function validFolder(folder) {
  return typeof folder === 'string' && path.isAbsolute(folder) && !folder.includes('\0')
}

ipcMain.handle('get-projects', () => {
  try {
    const list = JSON.parse(fs.readFileSync(projectsFile, 'utf8'))
    return Array.isArray(list) ? [...new Set(list.filter(validFolder))] : []
  } catch {
    return []
  }
})

function writeJson(file, value) {
  const temp = file + '.' + randomUUID()
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(temp, JSON.stringify(value, null, 2), { mode: 0o600 })
    fs.renameSync(temp, file)
  } finally {
    try { fs.rmSync(temp, { force: true }) } catch {}
  }
}

ipcMain.handle('save-projects', (e, list) => {
  if (!Array.isArray(list) || !list.every(validFolder)) return false
  try {
    writeJson(projectsFile, [...new Set(list)])
    return true
  } catch {
    return false
  }
})

// 新しいプロジェクトを ~/AI Team Projects の中に作る
ipcMain.handle('create-project', async (e, name) => {
  // フォルダ名に使えない文字をのぞく
  const clean = String(name || '').replace(/[\/\\:*?"<>|\0]/g, '').replace(/^\.+/, '').trim().slice(0, 60)
  if (!clean) return { ok: false, error: '名前を入れてね' }
  const folder = path.join(projectsHome, clean)
  if (fs.existsSync(folder)) return { ok: false, error: '同じ名前のプロジェクトがもうあるよ' }
  try {
    fs.mkdirSync(folder, { recursive: true })
    fs.writeFileSync(path.join(folder, 'README.md'), `# ${clean}\n\nAI Crew で作ったプロジェクト。\n`)
    // git の準備（レビュー担当が git diff で変更を見られるように）
    try { await command('git', ['init', '-q'], folder) } catch {}
    return { ok: true, folder: fs.realpathSync(folder) }
  } catch (err) {
    return { ok: false, error: 'フォルダを作れなかったよ: ' + err.message }
  }
})

ipcMain.handle('projects-home', () => projectsHome)

// プロジェクトを消す
// ~/AI Team Projects の中に作ったものはフォルダもゴミ箱へ。既存のフォルダは一覧から外すだけ
function madeByApp(folder) {
  try {
    const home2 = fs.realpathSync(projectsHome)
    const real = fs.realpathSync(folder)
    return real !== home2 && real.startsWith(home2 + path.sep)
  } catch {
    return false
  }
}

ipcMain.handle('project-made-by-app', (e, folder) => validFolder(folder) && madeByApp(folder))

ipcMain.handle('delete-project', async (e, folder) => {
  if (!validFolder(folder)) return { ok: false, error: 'フォルダがおかしいよ' }
  if (active && activeFolder === folder) return { ok: false, error: '作業中のプロジェクトは消せないよ。終わってからにしてね' }
  let trashed = false
  if (madeByApp(folder)) {
    try {
      await shell.trashItem(folder)   // 完全には消さず、ゴミ箱に入れる
      trashed = true
    } catch (err) {
      return { ok: false, error: 'フォルダをゴミ箱に入れられなかったよ: ' + err.message }
    }
  }
  // 一覧と設定から外す
  try {
    const list = JSON.parse(fs.readFileSync(projectsFile, 'utf8'))
    if (Array.isArray(list)) writeJson(projectsFile, list.filter((f) => f !== folder))
  } catch {}
  if (projectSets[folder]) {
    delete projectSets[folder]
    writeJson(projectSetFile, projectSets)
  }
  return { ok: true, trashed }
})

// プロジェクトの名前（＝フォルダの名前）を変える。中身はそのまま
ipcMain.handle('rename-project', (e, folder, name) => {
  if (!validFolder(folder) || !fs.existsSync(folder)) return { ok: false, error: 'フォルダが見つからないよ' }
  if (active && activeFolder === folder) return { ok: false, error: '作業中は名前を変えられないよ。終わってからにしてね' }
  // フォルダ名に使えない文字をのぞく（新しく作るときと同じ）
  const clean = String(name || '').replace(/[\/\\:*?"<>|\0]/g, '').replace(/^\.+/, '').trim().slice(0, 60)
  if (!clean) return { ok: false, error: '名前を入れてね' }
  const next = path.join(path.dirname(folder), clean)
  if (next === folder) return { ok: true, folder }
  // 大文字・小文字だけ変えるときは、Macでは同じフォルダあつかいなのでOK
  if (fs.existsSync(next) && next.toLowerCase() !== folder.toLowerCase()) {
    return { ok: false, error: '同じ名前のフォルダがもうあるよ' }
  }
  try {
    fs.renameSync(folder, next)
  } catch (err) {
    return { ok: false, error: '名前を変えられなかったよ: ' + err.message }
  }
  // 一覧と設定も新しい場所に
  try {
    const list = JSON.parse(fs.readFileSync(projectsFile, 'utf8'))
    if (Array.isArray(list)) writeJson(projectsFile, list.map((f) => (f === folder ? next : f)))
  } catch {}
  if (projectSets[folder]) {
    projectSets[next] = projectSets[folder]
    delete projectSets[folder]
    writeJson(projectSetFile, projectSets)
  }
  return { ok: true, folder: next }
})

// Finder でフォルダを開く
ipcMain.handle('show-folder', async (e, folder) => {
  try {
    if (!validFolder(folder) || !fs.statSync(folder).isDirectory()) return false
  } catch {
    return false
  }
  return (await shell.openPath(folder)) === ''
})

ipcMain.handle('stop', () => {
  if (!active || stopped) return false
  stopped = true
  say('boss', 'step', 'stopping')
  denyAllWaiting('停止されたよ')
  running.forEach((run) => run.stop())
  if (captureWindow && !captureWindow.isDestroyed()) captureWindow.destroy()
  return true
})

// ===== 製品コード =====
ipcMain.handle('license-status', () => license.status())
ipcMain.handle('license-quick', () => license.quick())
setupTalk({ cmdFor, throughShell, settings, getWin: () => win })
if (IS_WIN) app.setAppUserModelId('com.cookie.aiteam')   // Windows の通知に名前を出す
ipcMain.handle('license-activate', (e, code, password) => license.activate(code, password))
ipcMain.handle('license-login', (e, password) => license.login(password))
ipcMain.handle('license-release', (e, password) => license.release(password))
ipcMain.handle('license-copy', () => license.copyCode())
ipcMain.handle('admin-login', (e, key) => license.adminLogin(key))
ipcMain.handle('admin-logout', () => license.adminLogout())
ipcMain.handle('admin', (e, action, data) => license.admin(action, data && typeof data === 'object' ? data : {}))

ipcMain.handle('start', async (e, payload) => {
  if (active) return { ok: false, error: 'ほかの作業が終わってからスタートしてね' }
  const { folder, request, page = '', maxFix = settings.maxFix, agent, asDev = false } = payload || {}
  try {
    if (!validFolder(folder) || !fs.statSync(folder).isDirectory()) throw new Error()
  } catch {
    return { ok: false, error: '開発フォルダが見つからないよ。選び直してね' }
  }
  if (typeof request !== 'string' || !request.trim() || request.includes('\0') ||
      typeof page !== 'string' || page.includes('\0') || (agent !== undefined && !agents.includes(agent)) ||
      (!agent && (!Number.isInteger(maxFix) || maxFix < 0 || maxFix > 3))) {
    return { ok: false, error: '依頼の内容や設定を確認してね' }
  }

  const roles = rolesOf(folder)
  if (agent && !usedOf(roles).includes(agent)) {
    return { ok: false, error: `${agentNames[agent]}はこのプロジェクトの役割に入っていないよ（上の「編成・モデル」で入れられる）` }
  }
  // 製品コード：実行するたびに1回数える（上限をこえていたら動かさない）
  const pass = await license.useOnce()
  if (!pass.ok) return { ok: false, error: pass.error }
  if (active) return { ok: false, error: 'ほかの作業が終わってからスタートしてね' }
  // 脆弱性チェックの報告書から「直す」ときだけ、コード開発の流れで動かす
  const kind = asDev === true ? 'dev' : kindOf(folder)

  active = true
  activeFolder = folder
  activeKind = kind
  stopped = false
  keepAwake(true)
  // このプロジェクトだけのモデル・使用量
  override = {}
  for (const key of MODEL_KEYS) {
    if (projectSets[folder]?.[key] !== undefined) override[key] = projectSets[folder][key]
  }
  let step = 'error'
  try {
    for (const who of agent ? [agent] : agents) say(who, 'state', 'idle')
    if (!agent) say('boss', 'roles', roles)
    step = agent ? await runSingle(agent, folder, request, page, roles.visual.includes(agent))
      : await runTeam(folder, request, page, maxFix, roles, kind)
  } catch (e) {
    if (!stopped) {
      if (agent) showFail(agent, e.message)
      say('boss', 'step', 'error')
      return { ok: false, step: 'error', error: e.message }
    }
  } finally {
    denyAllWaiting()
    active = false
    keepAwake(false)
    override = {}
  }
  if (stopped) {
    for (const who of agent ? [agent] : agents) say(who, 'state', 'idle')
    step = 'stop'
  }
  say('boss', 'step', step)
  return { ok: step === 'single-finish' || step === 'finish' || step === 'half', step }
})

let activeKind = 'dev'

// 3Dの社員の上に出す「今やってること」（種類ごと）
const workText = {
  dev: { build: 'コードを作ってる…', review: 'コードを読んでる…', visual: '画面を見てる…', fix: '指摘を直してる…' },
  security: { build: '危ないところを探してる…', review: '本当に危ないか確かめてる…', visual: 'ライブラリと設定を見てる…', fix: '報告書を直してる…' },
  research: { build: '調べてまとめてる…', review: '事実を確かめてる…', visual: '足りない情報を探してる…', fix: 'まとめを直してる…' },
  writing: { build: '文章を書いてる…', review: '中身と流れを読んでる…', visual: '読みやすさを見てる…', fix: '書き直してる…' },
  data: { build: 'データを分析してる…', review: '計算を確かめてる…', visual: 'グラフの見せ方を見てる…', fix: '分析を直してる…' },
}

// 種類ごとの権限。作る担当がファイルを書けるか、ネットで調べてよいか
const KIND_RULES = {
  dev: { makerEdit: true },
  security: { makerEdit: false },             // 報告書はアプリが保存する。AIは読むだけ
  research: { makerEdit: false, web: true },  // 調べものは、ネット検索を自動でOK
  writing: { makerEdit: true },
  data: { makerEdit: true },
}

function askAgent(agent, folder, prompt, work, shot, resume = '') {
  if (stopped) return { ok: false }
  say(agent, 'state', 'work')
  say(agent, 'doing', work === 'single' ? '個別の指示を進めてる…' : workText[activeKind][work])
  etaSent.delete(agent)   // 新しい作業なので、完了予定をもう一回聞く
  // 担当に合わせて権限を切り替える
  const rule = KIND_RULES[activeKind]
  const edit = work === 'build' || work === 'fix' ? rule.makerEdit : work === 'single' ? null : false
  const web = work !== 'single' && Boolean(rule.web)
  if (agent === 'claude') return askClaude(folder, prompt, work === 'fix', edit, resume, web)
  if (agent === 'codex') return askCodex(folder, prompt, shot, edit, web)
  if (agent === 'gemini') return askGemini(folder, prompt, edit)
  if (agent === 'cursor') return askCursor(folder, prompt, edit)
  return askPlain(agent, folder, prompt, edit)
}

// ===== 新しく足したAI =====
// 書き換えてよいか（レビュー中・「すべて許可が必要」のときはだめ）
const mayEdit = (edit, level) => edit !== false && level !== 'ask'

// Copilot・Qwen・Kimi：画面なしで動かして、出てきた文がそのまま返事
const PLAIN = {
  copilot: {
    cmd: 'copilot',
    args(prompt, edit, level) {
      // 画面なしでは、ツールを先に許可しておく必要がある（--allow-all-tools）
      const a = ['-p', prompt, '-s', '--no-ask-user', '--allow-all-tools', '--no-color']
      if (!mayEdit(edit, level)) a.push('--deny-tool', 'write')
      if (opt('copilotModel')) a.push('--model', opt('copilotModel'))
      return a
    },
  },
  qwen: {
    cmd: 'qwen',
    args(prompt, edit, level) {
      const mode = !mayEdit(edit, level) ? 'plan' : level === 'full' ? 'yolo' : 'auto-edit'
      const a = ['-p', prompt, '--approval-mode', mode]
      if (opt('qwenModel')) a.push('--model', opt('qwenModel'))
      return a
    },
  },
  kimi: {
    cmd: 'kimi',
    // Kimi Code は -p で画面なし。いつも自動で許可するモード（読むだけにはできないので、指示文で伝える）
    // 返事は stdout に「• 」つきの段落で出る（考え中の様子は stderr）
    args(prompt) {
      const a = ['-p', prompt]
      if (opt('kimiModel')) a.push('--model', opt('kimiModel'))
      return a
    },
  },
}

async function askPlain(who, folder, prompt, edit = null) {
  const tool = PLAIN[who]
  const r = await run(who, cmdFor(tool.cmd), tool.args(prompt, edit, levelOf(who)), folder, (line) => {
    say(who, 'log', line)
    findEta(who, line)
  })
  if (stopped) { say(who, 'state', 'idle'); return { ok: false } }
  let answer = (r.text || '').trim()
  if (who === 'kimi') answer = answer.replace(/^• /gm, '')   // Kimi の段落の印をとる
  if (!r.ok) { showFail(who, r.error || r.errText); return { ok: false } }
  if (!answer) { emptyFail(who, r); return { ok: false } }
  say(who, 'answer', answer)
  say(who, 'state', 'done')
  return { ok: true, text: answer }
}

// Cursor：Claude Code と同じ形（stream-json）で返ってくる
async function askCursor(folder, prompt, edit = null) {
  const args = ['-p', prompt, '--output-format', 'stream-json', '--trust']
  if (mayEdit(edit, levelOf('cursor'))) args.push('--force')   // --force がないと、書き換えは提案だけ
  if (opt('cursorModel')) args.push('--model', opt('cursorModel'))
  let answer = ''
  let failed = ''
  const r = await run('cursor', cmdFor('cursor-agent'), args, folder, (line) => {
    let ev
    try { ev = JSON.parse(line) } catch { return say('cursor', 'log', line) }
    if (ev.type === 'assistant' && ev.message) {
      for (const part of ev.message.content || []) {
        if (part.type === 'text') { say('cursor', 'text', part.text); findEta('cursor', part.text) }
      }
    }
    if (ev.type === 'tool_call' && ev.subtype === 'started') say('cursor', 'doing', 'ツールを使ってる…')
    if (ev.type === 'result') {
      answer = ev.result || ''
      if (ev.is_error) failed = answer || 'Cursorがエラーを返したよ'
    }
  })
  if (stopped) { say('cursor', 'state', 'idle'); return { ok: false } }
  if (!r.ok || failed) { showFail('cursor', failed || r.error); return { ok: false } }
  if (!answer.trim()) { emptyFail('cursor', r); return { ok: false } }
  say('cursor', 'answer', answer)
  say('cursor', 'state', 'done')
  return { ok: true, text: answer }
}

async function runSingle(agent, folder, request, page, visualAgent = false) {
  say('boss', 'step', 'single')
  // 画面チェックの担当（とGemini）には、これまでどおり画面を渡す
  const shot = agent === 'gemini' || visualAgent ? await takeShot(folder, page, agent) : null
  if (stopped) return 'stop'
  const prompt = settings.singlePrompt(request, shot, agent)
  const result = await askAgent(agent, folder, prompt, 'single', shot)
  return result.ok ? 'single-finish' : 'error'
}

// 種類ごとの指示文（コード開発は、my-settings.js で変えた指示文も使えるように settings から）
function promptsOf(kind) {
  if (kind !== 'dev') return settings.kinds[kind]
  return {
    make: (request) => settings.claudePrompt(request),
    check: (request, report, maker) => settings.codexPrompt(request, report, maker),
    look: (request, report, maker, shot, agent) => settings.geminiPrompt(request, report, shot, maker, agent),
    fix: (...a) => settings.fixPrompt(...a),
  }
}

// 成果物の場所（コード開発はなし）
function outputOf(kind) {
  return settings.outputs?.[kind] || ''
}

// 脆弱性チェックと調べものは、作る担当の返事をそのまま報告書としてアプリが保存する
function saveOutput(kind, folder, text) {
  if (kind !== 'security' && kind !== 'research') return
  const file = path.join(folder, outputOf(kind))
  const body = String(text || '').replace(/^\s*完了予定[^\n]*\n+/, '').trim()
  if (!body) return
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, body + '\n')
  say('boss', 'output', outputOf(kind))
}

async function runTeam(folder, request, page, maxFix, roles, kind = 'dev') {
  const fixMode = settings.fixMode
  const P = promptsOf(kind)
  const out = outputOf(kind)
  if (out) fs.mkdirSync(path.join(folder, path.dirname(out)), { recursive: true })
  const maker = roles.build
  // 確認の仕事の一覧（1人が両方の確認に入っていることもある）
  const checks = [
    ...roles.review.map((who) => ({ who, role: 'review' })),
    ...roles.visual.map((who) => ({ who, role: 'visual' })),
  ]
  // 画面のスクショ：コード開発は作ったサイト、データ分析は結果のページ
  const shotOf = (who) => kind === 'dev' ? takeShot(folder, page, who)
    : kind === 'data' ? takeShot(folder, out, who) : Promise.resolve(null)

  // 1. 作る（実装・調査・執筆・分析）
  say('boss', 'step', 'build')
  const builder = agentNames[maker]
  let build = await askAgent(maker, folder, P.make(request, out), 'build')
  if (stopped) return 'stop'
  if (!build.ok) return 'error'
  saveOutput(kind, folder, build.text)
  let buildSession = build.session || ''   // Claude の会話ID
  // 確かめる人がいなければ、作ったら完了
  if (!checks.length) return 'finish'

  for (let round = 0; round <= maxFix; round++) {
    // 2. 確認の担当みんなで確かめる（ちがうAIは同時に、同じAIは順番に）
    say('boss', 'step', 'review')
    say(maker, 'state', 'wait')
    const one = async ({ who, role }) => {
      if (role === 'review') return askAgent(who, folder, P.check(request, build.text, builder, out), 'review')
      const shot = await shotOf(who)
      return askAgent(who, folder, P.look(request, build.text, builder, shot, who, out), 'visual', shot)
    }
    const byWho = {}
    for (const job of checks) (byWho[job.who] ||= []).push(job)
    const results = []
    await Promise.all(Object.values(byWho).map(async (jobs) => {
      for (const job of jobs) {
        if (stopped) return
        try {
          results.push({ ...job, ...(await one(job)) })
        } catch (error) {
          showFail(job.who, error.message)
          results.push({ ...job, ok: false })
        }
      }
    }))
    if (stopped) return 'stop'
    say(maker, 'state', 'done')

    const good = results.filter((r) => r.ok)
    // みんな失敗したら止める
    if (!good.length) return 'error'
    for (const r of good) say(r.who, 'verdict', needFix(r.text) ? 'fix' : 'ok')

    const fixes = good.filter((r) => needFix(r.text))
    if (!fixes.length) {
      // 失敗した人がいたら「一部だけ」と伝える
      return good.length === results.length ? 'finish' : 'half'
    }
    if (round === maxFix) return 'limit'

    if (fixMode === 'ask') {
      const detail = fixes.map((item) => `【${agentNames[item.who]}】\n${item.text.slice(0, 600)}`).join('\n\n')
      const allowed = await confirmFix(folder, maker, detail)
      if (stopped) return 'stop'
      if (!allowed) return 'fix-declined'
    }

    // 3. 作る担当が、みんなの指摘をまとめて直す
    say('boss', 'step', 'fix')
    say('boss', 'round', round + 1)
    const joined = (role) => {
      const list = results.filter((r) => r.role === role)
      if (!list.length) return '（今回はこの担当なし）'
      return list.map((r) => `【${agentNames[r.who]}】\n${r.ok ? r.text : '（失敗）'}`).join('\n\n')
    }
    const names = (role) => [...new Set(checks.filter((c) => c.role === role).map((c) => agentNames[c.who]))].join('・') || 'なし'
    const prompt = P.fix(request, joined('review'), joined('visual'), names('review'), names('visual'), build.text, out)
    build = await askAgent(maker, folder, prompt, 'fix', null, build.session || buildSession)
    if (build.session) buildSession = build.session
    if (stopped) return 'stop'
    if (!build.ok) return 'error'
    saveOutput(kind, folder, build.text)
  }
}

// ===== 設定画面 =====
ipcMain.handle('get-settings', () => {
  const now = {}
  for (const key of EDIT_KEYS) now[key] = settings[key]
  now.hasFixMailKey = Boolean(settings.fixMailSecret)
  return now
})

ipcMain.handle('save-settings', (e, values) => {
  const save = {}
  for (const key of EDIT_KEYS) {
    if (values?.[key] !== undefined) save[key] = values[key]
    else if (savedSettings[key] !== undefined) save[key] = settings[key]
  }
  const next = { ...settings, ...save }
  if (!['auto', 'ask'].includes(next.fixMode)) throw new Error('修正の進め方を選んでね')
  const email = /^[^\s@,<>]+@[^\s@,<>]+\.[^\s@,<>]+$/
  if (next.fixMailFrom || next.fixMailTo) {
    if (![next.fixMailFrom, next.fixMailTo].every((value) => typeof value === 'string' && email.test(value))) {
      throw new Error('送信元と通知先のメールアドレスを確認してね')
    }
    const key = values?.fixMailKey
    if (key) {
      if (typeof key !== 'string' || !/^re_[a-zA-Z0-9_-]+$/.test(key) || !safeStorage.isEncryptionAvailable()) {
        throw new Error('ResendのAPIキーまたはキーチェーンを確認してね')
      }
      save.fixMailSecret = safeStorage.encryptString(key).toString('base64')
    } else if (settings.fixMailSecret) {
      save.fixMailSecret = settings.fixMailSecret
    } else {
      throw new Error('メール通知にはResendのAPIキーが必要だよ')
    }
  } else {
    save.fixMailSecret = ''
  }
  if (!validRoles(teamRoles(next))) throw new Error('3つの担当にそれぞれ別のAIを選んでね')
  if (!styles.includes(next.characterStyle)) throw new Error('キャラクターの見た目を選び直してね')
  if (!['office', 'chat'].includes(next.viewMode)) throw new Error('画面の見た目を選び直してね')
  next.docsUrl = String(next.docsUrl || '').trim()
  if (next.docsUrl && !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(next.docsUrl)) {
    throw new Error('Google ドキュメントの URL は https://script.google.com/macros/s/…/exec の形で入れてね')
  }
  if (typeof next.docsKey !== 'string' || next.docsKey.length > 200) throw new Error('合言葉を確認してね')
  if (save.docsUrl !== undefined) save.docsUrl = next.docsUrl
  writeJson(saveFile, save)
  savedSettings = save
  Object.assign(settings, save)
  return true
})

// ===== アカウント（インストール・ログイン・テスト） =====
const TOOLS = {
  claude: {
    cmd: 'claude',
    install: 'curl -fsSL https://claude.ai/install.sh | bash',
    win_install: 'irm https://claude.ai/install.ps1 | iex',
    login: 'claude auth login',
    logout: 'claude auth logout',
    test: ['-p', '「OK」とだけ返事して', '--output-format', 'stream-json', '--verbose'],
    usage: 'claude',                    // 中で /usage と打つ
  },
  codex: {
    cmd: 'codex',
    install: 'npm install -g @openai/codex',
    login: 'codex login',
    logout: 'codex logout',
    test: ['exec', '--skip-git-repo-check', '--sandbox', 'read-only', '「OK」とだけ返事して'],
    usage: 'codex',                     // 中で /status と打つ
  },
  gemini: {
    cmd: 'agy',
    install: 'curl -fsSL https://antigravity.google/cli/install.sh | bash',
    login: 'agy',                       // 起動するとログイン画面が出る
    logout: 'agy',                      // 中で /logout と打つ
    test: ['-p', '「OK」とだけ返事して'],
    usage: 'agy',                       // 中で /usage と打つ
  },
  copilot: {
    cmd: 'copilot',
    install: 'npm install -g @github/copilot',
    login: 'copilot',                   // 中で /login と打つ
    logout: 'copilot',                  // 中で /logout と打つ
    test: ['-p', '「OK」とだけ返事して', '-s', '--allow-all-tools', '--no-color'],
    usage: 'copilot',
  },
  cursor: {
    cmd: 'cursor-agent',
    install: 'curl https://cursor.com/install -fsSL | bash',
    login: 'cursor-agent login',
    logout: 'cursor-agent logout',
    test: ['-p', '「OK」とだけ返事して', '--output-format', 'text', '--trust'],
    usage: 'cursor-agent',
  },
  qwen: {
    cmd: 'qwen',
    install: 'npm install -g @qwen-code/qwen-code',
    login: 'qwen',                      // 起動するとログインの案内が出る
    logout: 'qwen',
    test: ['-p', '「OK」とだけ返事して'],
    usage: 'qwen',
  },
  kimi: {
    cmd: 'kimi',
    install: 'curl -fsSL https://code.kimi.com/kimi-code/install.sh | bash',
    login: 'kimi login',
    logout: 'kimi',
    test: ['-p', '「OK」とだけ返事して'],
    usage: 'kimi',
  },
}

// 短いコマンドを動かして結果をもらう
function quick(cmd, args, seconds, who = '') {
  return new Promise((done) => {
    ;[cmd, args] = throughShell(who, cmd, args)
    let more
    ;[cmd, args, more] = fixSpawn(cmd, args)
    const p = spawn(cmd, args, { cwd: os.tmpdir(), env: process.env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], ...more })
    let out = ''
    const timer = setTimeout(() => { out += '\n（時間切れ）'; p.kill() }, seconds * 1000)
    p.stdout.on('data', (d) => (out += d))
    p.stderr.on('data', (d) => (out += d))
    p.on('error', (e) => { clearTimeout(timer); done({ ok: false, out: '', missing: e.code === 'ENOENT' }) })
    p.on('close', (code) => { clearTimeout(timer); done({ ok: code === 0, out: out.trim() }) })
  })
}

ipcMain.handle('check-account', async (e, who) => {
  const tool = TOOLS[who]
  const cmd = cmdFor(tool.cmd)
  const v = await quick(cmd, ['--version'], 15)
  if (v.missing) {
    // ファイルはあるのに起動できない → たいてい node が見つからない
    if (path.isAbsolute(cmd) && fs.existsSync(cmd)) {
      return { installed: true, broken: true, where: cmd, version: '', login: null,
        detail: `${cmd} はあるけど起動できない（node が見つからないかも）` }
    }
    return { installed: false }
  }

  // 「env: node: No such file or directory」→ codex はあるけど node がない
  if (!v.ok && /env:.*node.*No such file/i.test(v.out)) {
    return { installed: true, broken: true, where: cmd, version: '', login: null,
      detail: `${cmd} はあるけど node が見つからない` }
  }

  const result = { installed: true, where: cmd, version: v.out.split('\n')[0], login: null, detail: '' }

  if (who === 'claude') {
    const s = await quick(cmd, ['auth', 'status', '--json'], 15)
    try {
      const j = JSON.parse(s.out)
      result.login = !!(j.loggedIn ?? j.logged_in ?? j.authenticated)
      result.detail = j.email || j.account?.email || j.authMethod || ''
    } catch {
      result.login = s.ok ? true : null
      result.detail = s.out.split('\n')[0]
    }
  }
  if (who === 'codex') {
    const s = await quick(cmd, ['login', 'status'], 15)
    result.login = s.ok
    result.detail = s.out.split('\n').pop()
  }
  if (who === 'cursor') {
    const s = await quick(cmd, ['status'], 15)
    result.login = /not (logged|authenticated)/i.test(s.out) ? false : /logged in|authenticated/i.test(s.out) ? true : null
    result.detail = s.out.split('\n').find((line) => /@|logged|authenticated/i.test(line)) || ''
  }
  // agy・Copilot・Qwen・Kimi にはログイン確認のコマンドがないので「テスト」で確かめる
  return result
})

ipcMain.handle('test-account', async (e, who) => {
  const tool = TOOLS[who]
  const r = await quick(cmdFor(tool.cmd), tool.test, 120, who)
  if (r.missing) return { ok: false, out: 'インストールされてないよ' }
  let out = r.out

  // Claude は JSON で返ってくるので、使用量を覚えて、返事だけ取り出す
  if (who === 'claude') {
    const texts = []
    for (const line of r.out.split('\n')) {
      try {
        const ev = JSON.parse(line)
        if (ev.type === 'rate_limit_event') saveClaudeLimit(ev.rate_limit_info)
        if (ev.type === 'result') texts.push(ev.result)
      } catch { texts.push(line) }
    }
    out = texts.join('\n')
  }
  if (who === 'gemini') saveGeminiLimit(r.out)
  say('boss', 'usage', getUsage())
  return { ok: r.ok, out: out.split('\n').slice(-8).join('\n') }
})

// 見つからないときのヒント用：node と PATH を教える
ipcMain.handle('where-node', () => ({ node: findCmd('node'), path: process.env.PATH }))

// ターミナルを開いてコマンドを打つ（ログインはブラウザが開くので、ターミナルでやる）
ipcMain.handle('open-terminal', (e, who, what) => {
  const command = (IS_WIN && TOOLS[who]['win_' + what]) || TOOLS[who][what]
  openTerminal(command)
  return command
})

// ===== アップデート =====

// a のほうが新しい？（例: "1.2.0" と "1.1.5"）
function isNewer(a, b) {
  // 「0.6.0-beta」→ 数字 [0, 6, 0] と ベータかどうか
  const read = (v) => {
    const [nums, tag] = String(v).replace(/^v/, '').split('-')
    return { n: nums.split('.').map((x) => Number(x) || 0), beta: Boolean(tag) }
  }
  const x = read(a)
  const y = read(b)
  for (let i = 0; i < 3; i++) {
    if ((x.n[i] || 0) > (y.n[i] || 0)) return true
    if ((x.n[i] || 0) < (y.n[i] || 0)) return false
  }
  // 数字が同じなら、正式版（-beta なし）の方が新しい
  return !x.beta && y.beta
}

// コマンドを動かして終わるまで待つ（失敗したらエラー）
function command(cmd, args, folder) {
  return new Promise((ok, ng) => {
    const [c, a, more] = fixSpawn(cmd, args)
    const p = spawn(c, a, { cwd: folder, env: process.env, windowsHide: true, ...more })
    let err = ''
    p.stderr.on('data', (d) => (err += d))
    p.on('error', () => ng(new Error(`${cmd} が見つからないよ`)))
    p.on('close', (code) => (code === 0 ? ok() : ng(new Error(err.trim() || `${cmd} が失敗したよ`))))
  })
}

ipcMain.handle('version', () => myVersion)

// GitHub の main ブランチの package.json を見て、新しいバージョンがあるか調べる
// CHANGELOG.md を、バージョンごとに分ける
// 「## 2026-11-30 v0.14.2-beta（Claude）」の下の行が、そのバージョンの内容
function readChangelog(text) {
  const list = []
  for (const line of String(text || '').split('\n')) {
    const head = line.match(/^##\s+(\d{4}-\d{2}-\d{2})\s+v([0-9][^\s（(]*)\s*[（(]?([^）)]*)/)
    if (head) list.push({ date: head[1], version: head[2], who: head[3].trim(), body: '' })
    else if (list.length && !line.startsWith('# ')) list.at(-1).body += line + '\n'
  }
  for (const item of list) item.body = item.body.trim()
  return list
}

// 見せる分だけ：新しいバージョン全部 ＋ 今のバージョン ＋ その前を少し
// （最新より新しい番号は、昔の 1.x の記録なので出さない）
function pickChangelog(text, latest = myVersion) {
  const all = readChangelog(text)
  const fresh = all.filter((item) => isNewer(item.version, myVersion) && !isNewer(item.version, latest))
    .map((item) => ({ ...item, fresh: true }))
  const old = all.filter((item) => !isNewer(item.version, myVersion)).slice(0, 3)
    .map((item) => ({ ...item, mine: item.version === myVersion }))
  return [...fresh.slice(0, 20), ...old]
}

function localChangelog() {
  try { return pickChangelog(fs.readFileSync(path.join(__dirname, 'CHANGELOG.md'), 'utf8')) } catch { return [] }
}

// アップデートの確認：GitHub の Release（GitHub Actions が作ったアプリ版）を見る
// 更新内容は、そのバージョンの CHANGELOG.md から
ipcMain.handle('check-update', async () => {
  const time = Date.now()
  if (!settings.github || !settings.github.includes('/')) {
    return { now: myVersion, time, log: localChangelog(), error: '設定でGitHubのリポジトリを入れてね' }
  }
  const url = `https://github.com/${settings.github}/releases`
  try {
    const found = await updater.latest(settings.github)
    if (!found) return { now: myVersion, time, url, log: localChangelog(), error: 'GitHubにまだアプリ版（Release）がないみたい' }
    const latest = found.version
    // フォルダ版（npm start・前の入口だけのアプリ）は、バージョンが同じでもアプリ版への引っ越しを出す
    const move = !app.isPackaged
    let log = []
    try {
      const c = await fetch(`https://raw.githubusercontent.com/${settings.github}/v${latest}/CHANGELOG.md?t=${time}`, { headers: { 'User-Agent': 'ai-crew' } })
      if (c.ok) log = pickChangelog(await c.text(), latest)
    } catch {}
    if (!log.length) log = localChangelog()
    if (found.notReady) {
      return { now: myVersion, latest, time, url, log, notes: found.notes, hasNew: false, error: `v${latest} をGitHubが作っている途中だよ（数分待ってね）` }
    }
    return { now: myVersion, latest, time, url, log, notes: found.notes, move, size: found.size,
      hasNew: move || isNewer(latest, myVersion) }
  } catch {
    return { now: myVersion, time, url, log: localChangelog(), error: 'ネットにつながらないみたい' }
  }
})

// ダウンロードして入れかえの準備（入れかえるのは「再起動する」を押したとき）
ipcMain.handle('do-update', async () => {
  const show = (text) => say('boss', 'update', text)
  const mb = (n) => (n / 1024 / 1024).toFixed(1)
  show(app.isPackaged ? 'ダウンロード中…' : 'アプリ版をダウンロード中…')
  const r = await updater.prepare((got, total) => show(`ダウンロード中… ${mb(got)} / ${mb(total)} MB`))
  if (!r.ok) return r
  if (!app.isPackaged) show('「再起動する」で、アプリケーションフォルダに AI Crew.app を入れて開くよ（Dock の古いアイコンは外してね）')
  return { ok: true }
})

// ===== 画面が開けなかったとき =====
// 画面のファイルが足りないなどで動かないと、アップデートのボタンも押せない
// → 15秒たっても画面から「開けたよ」が来なければ、main から直接アップデートを聞く
let rendererReady = false
ipcMain.handle('renderer-ready', () => { rendererReady = true })
function watchRenderer() {
  setTimeout(async () => {
    if (rendererReady || !win || win.isDestroyed()) return
    const found = settings.github ? await updater.latest(settings.github).catch(() => null) : null
    const canUpdate = found && !found.notReady && (isNewer(found.version, myVersion) || !app.isPackaged)
    const pick = dialog.showMessageBoxSync(win, {
      type: 'warning',
      message: '画面がうまく開けなかったよ',
      detail: canUpdate ? `新しいバージョン（v${found.version}）にすると直るかも。アップデートする？` : 'アプリを終わらせて、もう一度開いてみてね。',
      buttons: canUpdate ? ['アップデートする', 'あとで'] : ['OK'],
    })
    if (!canUpdate || pick !== 0) return
    const r = await updater.prepare(() => {})
    if (!r.ok) return dialog.showMessageBoxSync(win, { type: 'error', message: 'アップデートできなかったよ', detail: r.error })
    if (updater.apply()) { quitting = true; setTimeout(() => app.quit(), 300) }
  }, 15000)
}

ipcMain.handle('restart', () => {
  // ダウンロードしたものがあれば、閉じたあとに入れかえて開き直す
  if (updater.apply()) {
    quitting = true
    setTimeout(() => app.quit(), 300)
    return
  }
  app.relaunch()
  app.exit(0)
})

ipcMain.handle('open-url', (e, url) => shell.openExternal(url))
