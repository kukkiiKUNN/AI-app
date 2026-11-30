import { Office, PEOPLE } from './office.js'

const $ = (id) => document.getElementById(id)
const AGENTS = ['claude', 'codex', 'gemini']
const STATE_TEXT = { idle: '待機中', work: '作業中', wait: 'レビュー待ち', done: '完了', error: 'エラー' }
const STEP_TEXT = {
  ask: '依頼を送っています',
  build: 'Claudeが実装しています',
  review: 'CodexとGeminiがレビューしています',
  fix: 'Claudeが指摘を直しています',
  finish: '完了。レビューも通ったよ',
  limit: '修正の上限に達したよ',
  stopping: '停止しています…',
  stop: '停止したよ',
  error: 'エラーで止まったよ。エージェントのログを確認してね',
  half: '完了。片方のレビューは失敗したよ',
}
const ORDER = ['ask', 'build', 'review', 'fix', 'finish']
const END_STEPS = ['finish', 'half', 'limit', 'error', 'stop', 'single-finish']
const projects = new Map()
const cards = {}
let current = null
let active = null
let endRun = null
let office = null
let officeTried = false

function statusText(project) {
  const name = PEOPLE[project.agent]?.name
  if (project.step === 'single') return name + 'が個別の依頼に対応しています'
  if (project.step === 'single-finish') return name + 'への個別依頼が完了したよ'
  return STEP_TEXT[project.step] || '待機中'
}

function addProject(folder) {
  const entry = document.createElement('article')
  entry.className = 'project-card'
  const project = {
    folder, name: folder.split('/').filter(Boolean).at(-1) || folder,
    step: '', agent: null, selected: 'claude', request: '', teamDraft: '', page: '',
    people: Object.fromEntries(AGENTS.map((who) => [who, { state: 'idle', doing: '', verdict: '', draft: '', messages: [] }])),
  }

  entry.innerHTML = `
    <div class="project-icon" aria-hidden="true"></div>
    <div class="project-info">
      <h2></h2>
      <p class="project-path"></p>
    </div>
    <span class="project-state"></span>
    <p class="project-work"></p>
    <button class="ghost project-open">プロジェクト詳細 <span aria-hidden="true">→</span></button>`
  entry.querySelector('h2').textContent = project.name
  entry.querySelector('.project-path').textContent = folder
  entry.querySelector('.project-path').title = folder
  const open = entry.querySelector('.project-open')
  open.setAttribute('aria-label', project.name + 'のプロジェクト詳細')
  open.onclick = () => openProject(project)
  project.entry = entry
  projects.set(folder, project)
  $('projectList').append(entry)
  renderSummary(project)
  return project
}

function renderSummary(project) {
  project.entry.dataset.step = project.step
  project.entry.classList.toggle('active-project', project === active)
  project.entry.querySelector('.project-state').textContent = statusText(project)
  project.entry.querySelector('.project-work').textContent = project.request || '依頼はまだありません'
}

function openProject(project) {
  current = project
  $('projectMenu').classList.add('hidden')
  $('projectView').classList.remove('hidden')
  $('projectMenuBtn').classList.remove('hidden')
  $('folderPath').classList.remove('hidden')
  $('folderPath').textContent = project.name
  $('folderPath').title = project.folder
  $('request').value = project.teamDraft
  $('page').value = project.page
  if (!officeTried) {
    officeTried = true
    try {
      office = new Office($('office'), $('tags'), (who) => selectAgent(who))
    } catch (error) {
      console.warn('3Dオフィスを表示できません', error)
      $('office').textContent = '3D表示を使えないときは、右のエージェント一覧から選んでね。'
    }
  }
  for (const who of AGENTS) {
    renderAgent(who)
    const feed = cards[who].feed
    feed.replaceChildren()
    for (const message of project.people[who].messages) appendMsg(who, message)
  }
  selectAgent(project.selected)
  renderStep(project)
  renderButtons()
  $('projectMenuBtn').focus()
}

$('projectMenuBtn').onclick = () => {
  const previous = current
  current = null
  $('projectView').classList.add('hidden')
  $('projectMenu').classList.remove('hidden')
  $('projectMenuBtn').classList.add('hidden')
  $('folderPath').classList.add('hidden')
  previous?.entry.querySelector('.project-open').focus()
}

$('folderBtn').onclick = async () => {
  const button = $('folderBtn')
  button.disabled = true
  $('menuMessage').textContent = ''
  let open
  try {
    const folder = await window.api.pickFolder()
    if (!folder) return
    if (projects.has(folder)) {
      open = projects.get(folder).entry.querySelector('.project-open')
      $('menuMessage').textContent = 'このフォルダは登録済みだよ。'
      return
    }
    const saved = await window.api.saveProjects([...projects.keys(), folder])
    if (!saved) throw new Error('保存できませんでした')
    open = addProject(folder).entry.querySelector('.project-open')
  } catch {
    $('menuMessage').textContent = 'プロジェクトを追加できなかったよ。もう一度試してね。'
  } finally {
    button.disabled = false
    if (open) open.focus()
    else button.focus()
  }
}

async function loadProjects() {
  const button = $('folderBtn')
  button.disabled = true
  try {
    for (const folder of await window.api.getProjects()) {
      if (!projects.has(folder)) addProject(folder)
    }
  } catch {
    $('menuMessage').textContent = '登録したプロジェクトを読み込めなかったよ。'
  } finally {
    button.disabled = false
  }
}
loadProjects()

for (const who of AGENTS) {
  const p = PEOPLE[who]
  const color = '#' + p.color.toString(16).padStart(6, '0')
  const tab = document.createElement('button')
  tab.className = 'agent-tab'
  tab.dataset.agent = who
  tab.setAttribute('aria-controls', 'agent-' + who)
  tab.style.setProperty('--c', color)
  tab.textContent = p.name
  tab.onclick = () => selectAgent(who)
  $('agentTabs').append(tab)

  const card = document.createElement('article')
  card.id = 'agent-' + who
  card.dataset.agent = who
  card.className = 'card hidden'
  card.style.setProperty('--c', color)
  card.innerHTML = `
    <div class="card-head">
      <div class="dot" aria-hidden="true"></div>
      <div><div class="name">${p.name}</div><div class="job">${p.job} 担当</div></div>
      <div class="chip">待機中</div>
    </div>
    <p class="agent-doing"></p>
    <div class="usage"></div>
    <div class="log-head"><h3>作業ログ</h3><button class="logBtn">詳細を隠す</button></div>
    <div class="feed" role="log" aria-label="${p.name}の作業ログ" tabindex="0"></div>`
  $('cards').append(card)

  const logBtn = card.querySelector('.logBtn')
  logBtn.onclick = () => {
    const hidden = card.classList.toggle('hideLogs')
    logBtn.textContent = hidden ? '詳細を表示' : '詳細を隠す'
  }
  cards[who] = {
    card, tab, feed: card.querySelector('.feed'), chip: card.querySelector('.chip'),
    usage: card.querySelector('.usage'), doing: card.querySelector('.agent-doing'),
  }
}

function selectAgent(who) {
  if (!current || !cards[who]) return
  current.selected = who
  for (const name of AGENTS) {
    cards[name].card.classList.toggle('hidden', who !== name)
    cards[name].tab.setAttribute('aria-pressed', String(who === name))
  }
  office?.setSelected(who)
  $('agentLabel').textContent = PEOPLE[who].name + 'に個別に指示'
  $('agentRequest').value = current.people[who].draft
  const feed = cards[who].feed
  feed.scrollTop = feed.scrollHeight
}

function renderAgent(who) {
  const person = current.people[who]
  const c = cards[who]
  for (const state in STATE_TEXT) c.card.classList.toggle(state, state === person.state)
  c.tab.dataset.state = person.state
  c.chip.textContent = STATE_TEXT[person.state]
  c.doing.textContent = person.state === 'work' || person.state === 'error' ? person.doing : ''
  office?.setDoing(who, person.state === 'work' ? person.doing : '')
  office?.setState(who, person.state)
  office?.setVerdict(who, person.verdict)
}

function appendMsg(who, { kind, text }) {
  const { feed } = cards[who]
  const atBottom = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 40
  const div = document.createElement('div')
  div.className = 'msg ' + kind
  if (kind === 'shot') {
    const img = document.createElement('img')
    img.src = text
    img.alt = '画面チェックのスクリーンショット'
    div.append(img)
  } else {
    div.textContent = text
  }
  feed.append(div)
  if (feed.childElementCount > 250) feed.firstElementChild.remove()
  if (atBottom) feed.scrollTop = feed.scrollHeight
}

function addMsg(project, who, kind, text) {
  const messages = project.people[who].messages
  const message = { kind, text }
  messages.push(message)
  if (messages.length > 250) messages.shift()
  if (project === current) appendMsg(who, message)
}

function renderStep(project) {
  if (project !== current) return
  $('status').textContent = project.step ? statusText(project) : '依頼を入力してスタートしてね'
  $('steps').classList.toggle('hidden', Boolean(project.agent))
  const now = ORDER.indexOf(project.step)
  document.querySelectorAll('#steps li').forEach((li, i) => {
    li.classList.toggle('now', i === now)
    li.classList.toggle('past', now !== -1 && i < now)
  })
}

function renderButtons() {
  const busy = Boolean(active)
  $('startBtn').disabled = busy
  $('agentSend').disabled = busy
  $('stopBtn').disabled = !current || active !== current || current.step === 'stopping'
  const tip = busy && active !== current ? active.name + 'が作業中だよ' : ''
  $('startBtn').title = tip
  $('agentSend').title = tip
}

window.api.onMessage(({ who, type, data }) => {
  if (who === 'boss') {
    if (type === 'usage') return showUsage(data)
    if (type === 'update') return ($('upMsg').textContent = data)
  }
  const project = active
  if (!project) return
  if (who === 'boss') {
    if (type === 'step') {
      project.step = data
      renderSummary(project)
      renderStep(project)
      renderButtons()
      if (END_STEPS.includes(data)) endRun()
    }
    if (type === 'round') {
      for (const who of AGENTS) addMsg(project, who, 'round', `── 修正 ${data} 回目 ──`)
    }
    return
  }

  const person = project.people[who]
  if (!person) return
  if (type === 'state') person.state = data
  if (type === 'doing') {
    person.doing = data
    addMsg(project, who, 'log', '→ ' + data)
  }
  if (type === 'verdict') person.verdict = data
  if (type === 'fail') {
    person.doing = 'エラーで止まったよ'
    addMsg(project, who, 'fail', 'うまく動かなかったよ\n' + data)
  }
  if (['text', 'log', 'answer', 'shot'].includes(type)) {
    const kind = type === 'text' && who === 'gemini' ? 'log' : type
    addMsg(project, who, kind, data.trim())
  }
  if (project === current && ['state', 'doing', 'verdict', 'fail'].includes(type)) renderAgent(who)
})

async function start(agent = null) {
  const project = current
  if (!project || active) return
  const input = $(agent ? 'agentRequest' : 'request')
  const request = input.value.trim()
  if (!request) {
    $('status').textContent = '依頼を入力してね'
    input.focus()
    return
  }

  // 実行結果と最後の画面イベントの両方が届くまで、次の作業を待つ
  const finished = new Promise((resolve) => { endRun = resolve })
  active = project
  project.request = request
  project.agent = agent
  project.step = 'ask'
  for (const who of agent ? [agent] : AGENTS) {
    Object.assign(project.people[who], { state: 'idle', doing: '', verdict: '', messages: [] })
    cards[who].feed.replaceChildren()
    renderAgent(who)
  }
  addMsg(project, agent || 'claude', 'answer', '依頼: ' + request)
  renderSummary(project)
  renderStep(project)
  renderButtons()

  try {
    const result = await window.api.start({
      folder: project.folder, request, agent: agent ?? undefined,
      page: $('page').value, maxFix: Number($('maxFix').value),
    })
    if (result?.step) await finished
    if (result?.error && (!result.step || !agent)) throw new Error(result.error)
  } catch (error) {
    project.step = 'error'
    addMsg(project, agent || 'claude', 'fail', error.message)
  } finally {
    endRun = null
    active = null
    for (const who of AGENTS) {
      const person = project.people[who]
      if (person.state === 'work' || person.state === 'wait') {
        person.state = 'idle'
        if (project === current) renderAgent(who)
      }
    }
    renderSummary(project)
    renderStep(project)
    renderButtons()
  }
}

$('startBtn').onclick = () => start()
$('stopBtn').onclick = () => window.api.stop()
$('agentForm').onsubmit = (event) => {
  event.preventDefault()
  if (current) start(current.selected)
}
$('request').oninput = (event) => { if (current) current.teamDraft = event.target.value }
$('page').oninput = (event) => { if (current) current.page = event.target.value }
$('agentRequest').oninput = (event) => { if (current) current.people[current.selected].draft = event.target.value }
$('request').addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && event.metaKey && !active) $('startBtn').click()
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
  if (active) return ($('upMsg').textContent = 'AIの作業が終わってから更新してね')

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
