import { Office, PEOPLE } from './office.js'

const $ = (id) => document.getElementById(id)
const office = new Office($('office'), $('tags'))

const STATE_TEXT = { idle: '待機中', work: '作業中', wait: 'レビュー待ち', done: '完了', error: 'エラー' }
const STEP_TEXT = {
  build: 'Claudeが実装しています',
  review: 'CodexとGeminiがレビューしています',
  fix: 'Claudeが指摘を直しています',
  finish: '✅ 完了！レビューも通りました',
  limit: '⚠️ 修正の上限に達しました。指摘を見て、もう一度依頼してね',
  stop: '⏹ 停止しました',
  error: '❌ エラーで止まったよ。赤いメッセージを見てね（⚙️ 設定 → アカウント で確認できるよ）',
  half: '⚠️ 終わったけど、レビューが1人失敗したよ',
}
const ORDER = ['ask', 'build', 'review', 'fix', 'finish']

let folder = null
let busy = false

// ----- 右のカードを作る -----
const cards = {}
for (const who of ['claude', 'codex', 'gemini']) {
  const p = PEOPLE[who]
  const card = document.createElement('div')
  card.className = 'card hideLogs'
  card.style.setProperty('--c', '#' + p.color.toString(16).padStart(6, '0'))
  card.innerHTML = `
    <div class="card-head">
      <div class="dot"></div>
      <div><div class="name">${p.name}</div><div class="job">${p.job} 担当</div></div>
      <button class="logBtn">ログ表示</button>
      <div class="chip">待機中</div>
    </div>
    <div class="usage"></div>
    <div class="feed"></div>`
  $('cards').appendChild(card)

  const logBtn = card.querySelector('.logBtn')
  logBtn.onclick = () => {
    card.classList.toggle('hideLogs')
    logBtn.textContent = card.classList.contains('hideLogs') ? 'ログ表示' : 'ログ非表示'
  }
  cards[who] = { card, feed: card.querySelector('.feed'), chip: card.querySelector('.chip'), usage: card.querySelector('.usage') }
}

// カードにメッセージを足す
function addMsg(who, kind, text) {
  const { feed } = cards[who]
  const atBottom = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 40
  const div = document.createElement('div')
  div.className = 'msg ' + kind
  div.textContent = text
  feed.appendChild(div)
  if (atBottom) feed.scrollTop = feed.scrollHeight
  return div
}

function setState(who, state) {
  const c = cards[who]
  c.card.className = c.card.className.replace(/\b(idle|work|wait|done|error)\b/g, '').trim() + ' ' + state
  c.chip.textContent = STATE_TEXT[state]
  office.setState(who, state)
}

function setStep(step) {
  $('status').textContent = STEP_TEXT[step] || ''
  const now = ORDER.indexOf(step)
  document.querySelectorAll('#steps li').forEach((li, i) => {
    li.classList.toggle('now', i === now)
    li.classList.toggle('past', now !== -1 && i < now)
  })
  if (['finish', 'limit', 'stop', 'error', 'half'].includes(step)) setBusy(false)
}

function setBusy(on) {
  busy = on
  $('startBtn').disabled = on
  $('stopBtn').disabled = !on
  $('folderBtn').disabled = on
}

// ----- AIからのメッセージ -----
window.api.onMessage(({ who, type, data }) => {
  if (who === 'boss') {
    if (type === 'usage') showUsage(data)
    if (type === 'update') $('upMsg').textContent = data
    if (type === 'step') setStep(data)
    if (type === 'round') {
      for (const w in cards) addMsg(w, 'round', `── 修正 ${data} 回目 ──`)
    }
    return
  }
  if (type === 'state') setState(who, data)
  if (type === 'doing') { office.setDoing(who, data); addMsg(who, 'log', '→ ' + data) }
  if (type === 'text' && who !== 'gemini') addMsg(who, 'text', data)
  if (type === 'text' && who === 'gemini') addMsg(who, 'log', data)
  if (type === 'log') addMsg(who, 'log', data.trim())
  if (type === 'answer') addMsg(who, 'answer', data.trim())
  if (type === 'fail') {
    addMsg(who, 'fail', '❌ うまく動かなかった\n' + data)
    office.setDoing(who, 'エラー…')
  }
  if (type === 'verdict') office.setVerdict(who, data)
  if (type === 'shot') {
    const div = addMsg(who, 'shot', '')
    const img = document.createElement('img')
    img.src = data
    div.appendChild(img)
  }
})

// ----- ボタン -----
$('folderBtn').onclick = async () => {
  const f = await window.api.pickFolder()
  if (!f) return
  folder = f
  $('folderPath').textContent = f
}

$('startBtn').onclick = () => {
  const request = $('request').value.trim()
  if (!folder) return ($('status').textContent = '先に開発フォルダを選んでね')
  if (!request) return ($('status').textContent = '依頼を入力してね')

  for (const w in cards) cards[w].feed.innerHTML = ''
  addMsg('claude', 'answer', '📝 依頼: ' + request)
  setBusy(true)
  setStep('ask')
  window.api.start({ folder, request, page: $('page').value, maxFix: Number($('maxFix').value) })
}

$('stopBtn').onclick = () => window.api.stop()

$('request').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.metaKey && !busy) $('startBtn').click()
})

// ===== アップデート =====
let update = null   // 最後に確認した結果

async function checkUpdate(openBox) {
  update = await window.api.checkUpdate()
  if (update.hasNew) {
    $('verBtn').textContent = `🎉 v${update.latest} が出たよ`
    $('verBtn').classList.add('new')
  }
  if (openBox) showUpdate()
}

function showUpdate() {
  const u = update
  $('upBox').classList.remove('hidden')
  $('upMsg').textContent = ''
  $('upGo').textContent = '更新する'
  $('upGo').disabled = false
  $('upLink').classList.toggle('hidden', !u || !u.url)

  if (!u || u.error) {
    $('upTitle').textContent = 'アップデート'
    $('upVersions').textContent = u ? u.error : '確認中…'
    $('upNotes').textContent = ''
    $('upGo').classList.add('hidden')
    return
  }
  $('upTitle').textContent = u.hasNew ? '新しいバージョンがあるよ' : '最新版を使ってるよ ✅'
  $('upVersions').innerHTML = u.hasNew
    ? `今 v${u.now} <span>→</span> <b>v${u.latest}</b>`
    : `v${u.now}`
  $('upNotes').textContent = u.hasNew ? u.notes : ''
  $('upGo').classList.toggle('hidden', !u.hasNew)
}

$('verBtn').onclick = () => {
  showUpdate()
  checkUpdate(true)   // 押すたびに確認しなおす
}
$('upClose').onclick = () => $('upBox').classList.add('hidden')
$('upLink').onclick = () => update && update.url && window.api.openUrl(update.url)

$('upGo').onclick = async () => {
  // 更新後の「再起動」ボタン
  if ($('upGo').dataset.restart) return window.api.restart()
  if (busy) return ($('upMsg').textContent = 'AIの作業が終わってから更新してね')

  $('upGo').disabled = true
  $('upClose').disabled = true
  const r = await window.api.doUpdate()
  $('upClose').disabled = false
  $('upGo').disabled = false
  if (r.ok) {
    $('upMsg').textContent = r.warn ? '⚠️ ' + r.warn : '✅ 更新できた！再起動すると新しいバージョンになるよ'
    $('upGo').textContent = '再起動'
    $('upGo').dataset.restart = '1'
  } else {
    $('upMsg').textContent = '❌ 更新できなかった: ' + r.error
  }
}

// 起動したらバージョンを表示して、こっそり確認
window.api.version().then((v) => ($('verBtn').textContent = 'v' + v))
checkUpdate(false)


// ===== 設定 =====
const NAMES = { claude: 'Claude', codex: 'Codex', gemini: 'Gemini' }
const CMDS = { claude: 'claude', codex: 'codex', gemini: 'agy（Antigravity CLI）' }

function openTab(name) {
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.dataset.tab === name))
  $('tab-account').classList.toggle('hidden', name !== 'account')
  $('tab-work').classList.toggle('hidden', name !== 'work')
  $('setSave').classList.toggle('hidden', name !== 'work')
}
document.querySelectorAll('.tab').forEach((t) => (t.onclick = () => openTab(t.dataset.tab)))

// アカウントの行を作る
for (const who of ['claude', 'codex', 'gemini']) {
  const row = document.createElement('div')
  row.className = 'account'
  row.id = 'acc-' + who
  row.style.setProperty('--c', '#' + PEOPLE[who].color.toString(16).padStart(6, '0'))
  row.innerHTML = `
    <div class="face">${NAMES[who][0]}</div>
    <div class="title">${NAMES[who]}<small>${CMDS[who]}</small></div>
    <div class="btns">
      <button class="ghost" data-do="install">インストール</button>
      <button class="ghost" data-do="login">ログイン</button>
      <button class="ghost" data-do="logout">ログアウト</button>
      <button class="ghost" data-do="test">テスト</button>
    </div>
    <div class="state">確認中…</div>
    <div class="result"></div>`
  $('accounts').appendChild(row)

  row.querySelectorAll('button').forEach((b) => {
    b.onclick = async () => {
      const result = row.querySelector('.result')
      if (b.dataset.do === 'test') {
        b.disabled = true
        result.textContent = '「OK」と返事してもらってる…（少しかかるよ）'
        const r = await window.api.testAccount(who)
        b.disabled = false
        result.textContent = (r.ok ? '✅ 動いた！\n' : '❌ 動かなかった\n') + r.out
        return
      }
      const cmd = await window.api.openTerminal(who, b.dataset.do)
      result.textContent = `ターミナルで「${cmd}」を開いたよ。終わったら「もう一回チェック」を押してね`
      if (who === 'gemini' && b.dataset.do === 'logout') result.textContent += '\n（agy の中で /logout と打ってね）'
    }
  })
}

// 見つからないときに、node の場所などのヒントを出す
async function whyMissing(row) {
  const w = await window.api.whereNode()
  row.querySelector('.result').textContent =
    `node: ${w.node || '見つからない'}\n` +
    'インストール済みなのに見つからないときは、ターミナルで which と打って、出てきた場所を ⚙️ 動き方 の「コマンドの場所」に貼ってね'
}

async function checkAccounts() {
  for (const who of ['claude', 'codex', 'gemini']) {
    const row = $('acc-' + who)
    const state = row.querySelector('.state')
    state.className = 'state'
    state.textContent = '確認中…'
    window.api.checkAccount(who).then((r) => {
      row.querySelector('[data-do="install"]').classList.toggle('hidden', r.installed)
      row.querySelector('[data-do="login"]').classList.toggle('hidden', !r.installed)
      row.querySelector('[data-do="logout"]').classList.toggle('hidden', !r.installed || r.login === false)
      row.querySelector('[data-do="test"]').classList.toggle('hidden', !r.installed)
      if (!r.installed) {
        state.className = 'state bad'
        state.textContent = '❌ 見つからない（インストールしてない、または場所がわからない）'
        whyMissing(row)
      } else if (r.broken) {
        state.className = 'state bad'
        state.textContent = '⚠️ ' + r.detail
        whyMissing(row)
      } else if (r.login === true) {
        state.className = 'state good'
        state.textContent = `✅ ログイン中 ${r.detail || ''} ・ ${r.version}`
        row.querySelector('.result').textContent = ''
      } else if (r.login === false) {
        state.className = 'state bad'
        state.textContent = `⚠️ ログインしてない ・ ${r.version}`
      } else {
        state.textContent = `インストール済み ・ ${r.version}（ログインは「テスト」で確認してね）`
      }
    })
  }
}

async function loadSettings() {
  const s = await window.api.getSettings()
  document.querySelectorAll('[data-key]').forEach((el) => {
    el.value = s[el.dataset.key] ?? ''
  })
  return s
}

$('setBtn').onclick = () => {
  $('setBox').classList.remove('hidden')
  $('saveMsg').textContent = ''
  openTab('account')
  loadSettings()
  checkAccounts()
}
$('recheckBtn').onclick = checkAccounts
$('setClose').onclick = () => $('setBox').classList.add('hidden')

$('setSave').onclick = async () => {
  const values = {}
  document.querySelectorAll('[data-key]').forEach((el) => {
    values[el.dataset.key] = el.type === 'number' ? Number(el.value) : el.value.trim()
  })
  await window.api.saveSettings(values)
  $('maxFix').value = String(values.maxFix)
  $('saveMsg').textContent = '✅ 保存したよ'
  checkUpdate(false)
}

// 起動したら、修正の上限を設定の値にしておく
loadSettings().then((s) => {
  if (s.maxFix !== undefined) $('maxFix').value = String(Math.min(3, s.maxFix))
})


// ===== 残り使用量 =====
const WINDOW_NAMES = {
  five_hour: '5時間',
  seven_day: '1週間',
  seven_day_opus: '1週間(Opus)',
  seven_day_sonnet: '1週間(Sonnet)',
  quota: '上限',
}
const EMPTY_TEXT = {
  claude: 'まだ情報なし（1回動かすと出るよ）',
  codex: 'まだ情報なし（Codexを1回使うと出るよ）',
  gemini: '上限に当たったときだけ出るよ',
}
const DETAIL_HINT = {
  claude: 'claude の中で /usage と打つと詳しく見られるよ',
  codex: 'codex の中で /status と打つと詳しく見られるよ',
  gemini: 'agy の中で /usage と打つと詳しく見られるよ',
}

// 「16:30にリセット（あと2時間5分）」みたいな文にする
function resetText(ms) {
  if (!ms) return ''
  const left = ms - Date.now()
  if (left <= 0) return 'リセット済み'
  const d = new Date(ms)
  const sameDay = d.toDateString() === new Date().toDateString()
  const when = (sameDay ? '' : `${d.getMonth() + 1}/${d.getDate()} `) +
    `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`
  const h = Math.floor(left / 3600000)
  const m = Math.floor((left % 3600000) / 60000)
  const howLong = h >= 24 ? `${Math.floor(h / 24)}日${h % 24}時間` : h ? `${h}時間${m}分` : `${m}分`
  return `${when}にリセット（あと${howLong}）`
}

let lastUsage = null

function showUsage(data) {
  if (data) lastUsage = data
  if (!lastUsage) return
  for (const who of ['claude', 'codex', 'gemini']) {
    const box = cards[who].usage
    const list = lastUsage[who] || {}
    let html = ''
    for (const [name, w] of Object.entries(list)) {
      const done = w.resetAt && w.resetAt < Date.now()   // もうリセットされた
      let left = w.used == null ? null : Math.max(0, Math.round(100 - w.used))
      let label
      if (done) { left = 100; label = 'リセット済み' }
      else if (left != null) label = `残り ${left}%`
      else if (w.status === 'rejected') { left = 0; label = '上限に達した' }
      else if (w.status === 'allowed_warning') label = 'もうすぐ上限'
      else label = 'まだ大丈夫'
      const color = left == null ? (w.status === 'allowed_warning' ? 'mid' : 'unknown') : left < 15 ? 'low' : left < 40 ? 'mid' : 'ok'
      html += `
        <div class="u-row">
          <span class="u-name">${WINDOW_NAMES[name] || name}</span>
          <span class="u-bar"><i class="${color}" style="width:${left == null ? 100 : left}%"></i></span>
          <span class="u-left">${label}</span>
          <span class="u-reset">${done ? '' : resetText(w.resetAt)}</span>
        </div>`
    }
    box.innerHTML = (html || `<div class="u-empty">${EMPTY_TEXT[who]}</div>`) +
      `<button class="u-more" title="${DETAIL_HINT[who]}">詳しく</button>`
    box.querySelector('.u-more').onclick = async () => {
      await window.api.openTerminal(who, 'usage')
      addMsg(who, 'answer', `ターミナルを開いたよ。${DETAIL_HINT[who]}`)
    }
  }
}

async function refreshUsage() {
  showUsage(await window.api.getUsage())
}
refreshUsage()
setInterval(refreshUsage, 60 * 1000)   // 1分ごとに更新（残り時間のため）
