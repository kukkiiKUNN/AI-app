// ===== ふつうのAIチャット（プロジェクトとは別の、1対1のおしゃべり） =====
// ファイルをいじらない「読むだけ」の設定で AI を動かして、返事を少しずつ画面に送る
const { ipcMain, app } = require('electron')
const { spawn } = require('child_process')
const path = require('path')
const os = require('os')
const fs = require('fs')
const { randomUUID } = require('crypto')
const { IS_WIN, fixSpawn, killTree } = require('./platform')

let tools = null           // main.js からもらう { cmdFor, throughShell, settings, getWin }
const going = new Map()    // チャットID → 動いている AI

// ひとつ前までの会話を文にして、今の質問の前につける（どのAIでも同じやり方）
function makePrompt(history, text) {
  const head = 'あなたはふつうのチャット相手です。ファイルを作ったり書き換えたり、コマンドを動かしたりせず、会話で答えてください。読みやすいように Markdown を使ってOKです。'
  const past = (history || []).slice(-20).map((m) => (m.role === 'me' ? 'ユーザー: ' : 'あなた: ') + m.text).join('\n\n')
  return past ? `${head}\n\n--- これまでの会話 ---\n${past}\n--- ここまで ---\n\nユーザー: ${text}` : `${head}\n\n${text}`
}

// AIごとの動かし方。読むだけ（書きかえなし）にする
function howToRun(who, prompt, model, effort, outFile) {
  const c = tools.cmdFor
  if (who === 'claude') {
    const a = ['-p', prompt, '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
      '--allowedTools', 'WebSearch,WebFetch', '--disallowedTools', 'Bash,Edit,Write,MultiEdit,NotebookEdit']
    if (model) a.push('--model', model)
    if (effort) a.push('--effort', effort)
    return [c('claude'), a]
  }
  if (who === 'codex') {
    const a = ['exec', '--json', '--sandbox', 'read-only', '--skip-git-repo-check', '-o', outFile]
    if (model) a.push('--model', model)
    if (effort) a.push('-c', `model_reasoning_effort="${effort}"`)
    a.push(prompt)
    return [c('codex'), a]
  }
  if (who === 'gemini') {
    const a = ['-p', prompt, '--mode', 'plan']
    if (model) a.push('--model', model)
    return [c('agy'), a]
  }
  if (who === 'cursor') {
    const a = ['-p', prompt, '--output-format', 'stream-json', '--trust']
    if (model) a.push('--model', model)
    return [c('cursor-agent'), a]
  }
  if (who === 'copilot') {
    const a = ['-p', prompt, '-s', '--no-ask-user', '--allow-all-tools', '--deny-tool', 'write', '--no-color']
    if (model) a.push('--model', model)
    return [c('copilot'), a]
  }
  if (who === 'qwen') {
    const a = ['-p', prompt, '--approval-mode', 'plan']
    if (model) a.push('--model', model)
    return [c('qwen'), a]
  }
  if (who === 'kimi') {
    const a = ['-p', prompt]
    if (model) a.push('--model', model)
    return [c('kimi'), a]
  }
  return null
}

function send(id, type, text = '') {
  const win = tools.getWin()
  if (win && !win.isDestroyed()) win.webContents.send('talk', { id, type, text })
}

function talk({ id, who, model, effort, history, text }) {
  if (going.has(id)) return { ok: false, error: 'まだ返事を書いてるよ' }
  const outFile = path.join(os.tmpdir(), `ai-crew-talk-${randomUUID()}.txt`)
  const how = howToRun(who, makePrompt(history, text), model, effort, outFile)
  if (!how) return { ok: false, error: 'このAIはまだチャットで使えないよ' }

  // 作業場所は、からっぽの専用フォルダ（大事なファイルにさわらないように）
  const room = path.join(app.getPath('userData'), 'talk-room')
  fs.mkdirSync(room, { recursive: true })

  const [cmd0, args0] = tools.throughShell(who, ...how)
  const [cmd, args, more] = fixSpawn(cmd0, args0)
  const p = spawn(cmd, args, { cwd: room, env: process.env, detached: !IS_WIN, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], ...more })
  const job = { p, stopped: false }
  going.set(id, job)

  let shown = ''       // 今まで画面に出した文
  let final = ''       // 最後の答え（あれば）
  let failed = ''
  let errText = ''
  let rest = ''
  const add = (t) => { shown += t; send(id, 'delta', t) }
  const setAll = (t) => { if (t && t !== shown) { shown = t; send(id, 'set', t) } }

  const onLine = (line) => {
    if (who === 'claude' || who === 'cursor') {
      let ev
      try { ev = JSON.parse(line) } catch { return }
      // 少しずつ届く文（Claude）
      if (ev.type === 'stream_event' && ev.event?.delta?.type === 'text_delta') return add(ev.event.delta.text)
      if (ev.type === 'stream_event' && ev.event?.type === 'message_start' && shown && !shown.endsWith('\n\n')) return add('\n\n')
      // まとめて届く文（Cursor や、少しずつが使えない Claude）
      if (ev.type === 'assistant' && who === 'cursor') {
        for (const part of ev.message?.content || []) if (part.type === 'text') add(part.text)
      }
      if (ev.type === 'assistant' && ev.message) {
        for (const part of ev.message.content || []) if (part.type === 'tool_use') send(id, 'doing', part.name === 'WebSearch' ? 'ネットで調べてる…' : part.name === 'WebFetch' ? 'ページを読んでる…' : part.name + ' を使ってる…')
      }
      if (ev.type === 'result') {
        final = ev.result || ''
        if (ev.is_error) failed = final || 'エラーが返ってきたよ'
      }
      return
    }
    if (who === 'codex') {
      let ev
      try { ev = JSON.parse(line) } catch { return }
      if (ev.type === 'turn.failed') failed = ev.error?.message || 'Codexがエラーを返したよ'
      if (ev.type === 'item.started' && ev.item?.type === 'web_search') send(id, 'doing', 'ネットで調べてる…')
      if (ev.type === 'item.completed' && ev.item?.type === 'agent_message' && ev.item.text) setAll(ev.item.text)
      return
    }
    // そのほか：出てきた文がそのまま返事
    add((shown ? '\n' : '') + (who === 'kimi' ? line.replace(/^• /, '') : line))
  }

  p.stdout.setEncoding('utf8')
  p.stderr.setEncoding('utf8')
  p.stdout.on('data', (d) => {
    rest += d
    const lines = rest.split('\n')
    rest = lines.pop()
    for (const line of lines) if (line.trim() || who !== 'claude') onLine(line)
  })
  p.stderr.on('data', (d) => { errText += d })
  p.on('error', (e) => { errText += '\n' + (e.code === 'ENOENT' ? `「${path.basename(cmd)}」が見つからないよ。⚙️ 設定 → アカウント を見てね` : e.message) })

  const limit = setTimeout(() => { errText += '\n時間がかかりすぎたので止めたよ'; stop(id) }, (tools.settings.timeLimit || 20) * 60 * 1000)

  p.on('close', (code) => {
    clearTimeout(limit)
    going.delete(id)
    if (rest) onLine(rest)
    if (fs.existsSync(outFile)) {
      setAll(fs.readFileSync(outFile, 'utf8').trim())
      fs.unlinkSync(outFile)
    }
    if (final && !shown.trim()) setAll(final)
    if (job.stopped) return send(id, 'stopped')
    if (failed || (code !== 0 && !shown.trim())) {
      const tail = (failed || errText.trim() || `終了コード ${code} で止まったよ`).split('\n').slice(-6).join('\n')
      return send(id, 'fail', tail)
    }
    if (!shown.trim()) return send(id, 'fail', '返事が空っぽだったよ')
    send(id, 'done', shown.trim())
  })
  return { ok: true }
}

function stop(id) {
  const job = going.get(id)
  if (!job) return
  job.stopped = true
  killTree(job.p)
  setTimeout(() => killTree(job.p, true), 3000)
}

function setupTalk(given) {
  tools = given
  ipcMain.handle('talk-send', (e, ask) => talk(ask || {}))
  ipcMain.handle('talk-stop', (e, id) => stop(id))
}

module.exports = { setupTalk }
