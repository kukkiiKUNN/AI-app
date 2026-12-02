import { Office, PEOPLE } from './office.js'
import { makeProjectProgress, renderProjectProgress } from './project-progress.js'
import { setSideMenu } from './side-menu.js'
import { KINDS, kindOf } from './kinds.js'
import { openDoc, closeDoc, docOpen, DOC_KINDS } from './doc-view.js'
import { setView, chatRender, chatAdd, chatPeople } from './chat-view.js'
import { initTalk, openTalk, closeTalk, talkOpen } from './talk.js'

const $ = (id) => document.getElementById(id)
const IS_WIN = /Windows/i.test(navigator.userAgent)
const AGENTS = Object.keys(PEOPLE)   // 使えるAI全部（office.js の PEOPLE）
const ROLE_KEYS = { build: 'buildAgent', review: 'reviewAgent', visual: 'visualAgent' }
const ROLE_LABELS = { build: '実装', review: 'コードレビュー', visual: '画面チェック' }
const DEFAULT_ROLES = { build: 'claude', review: 'codex', visual: 'gemini' }   // 設定の「チームの担当」の初期値
const STATE_TEXT = { idle: '待機中', work: '作業中', wait: 'レビュー待ち', done: '完了', error: 'エラー' }
const STEP_TEXT = {
  ask: '依頼を送っています',
  finish: '依頼完了。レビューも通ったよ',
  limit: '修正の上限に達したよ',
  'fix-approval': '修正しますか？ お知らせから回答してね',
  'fix-declined': '修正せずに停止したよ',
  stopping: '停止しています…',
  stop: '停止したよ',
  error: 'エラーで止まったよ。エージェントのログを確認してね',
  half: '要確認。片方のレビューは失敗したよ',
  interrupted: '前回は実行途中で中断したよ',
}
const ORDER = ['ask', 'build', 'review', 'fix', 'finish']
const PHASES = ['ask', 'build', 'review', 'fix', 'single']
const END_STEPS = ['finish', 'half', 'limit', 'error', 'stop', 'single-finish', 'fix-declined']
const projects = new Map()
const cards = {}
let current = null
let active = null
let endRun = null
let office = null
let officeTried = false
let characterStyle = 'mini'
let roles = DEFAULT_ROLES
let agentIcons = {}
let modelOptions = null   // 各AIから取ってきたモデルの選択肢
let defaults = {}         // ⚙️ 設定の標準値

// 設定の「チームの担当」（新しいプロジェクトの、はじめの役割に使う）
function readRoles(settings) {
  const selected = Object.fromEntries(Object.entries(ROLE_KEYS).map(([role, key]) => [role, settings[key]]))
  const names = Object.values(selected)
  return names.every((name) => AGENTS.includes(name)) && new Set(names).size === names.length ? selected : DEFAULT_ROLES
}

// プロジェクトの役割 { build: 'claude', review: ['codex'], visual: ['gemini'] }
// build = 作る（1人）/ review・visual = 確認（何人でも）
function projectRoles(project) {
  const r = project?.roles
  if (r && AGENTS.includes(r.build)) return { build: r.build, review: r.review || [], visual: r.visual || [] }
  return { build: roles.build, review: [roles.review], visual: [roles.visual] }
}

// そのAIが持っている担当の一覧（例: ['review', 'visual']）
function jobsOf(project, who) {
  const r = projectRoles(project)
  return ['build', 'review', 'visual'].filter((role) => (role === 'build' ? r.build === who : r[role].includes(who)))
}

// このプロジェクトでそのAIを使うか（役割に入っていれば使う）
function inTeam(project, who) {
  return jobsOf(project, who).length > 0
}

function statusText(project) {
  const team = projectRoles(project)
  const builder = PEOPLE[team.build].name
  const k = kindOf(project)
  if (project.step === 'build') return `${builder}が${k.steps.build}しています`
  if (project.step === 'review') {
    const names = [...new Set([...team.review, ...team.visual])].map((who) => PEOPLE[who].name)
    const who = names.length > 3 ? `${names.slice(0, 3).join('・')}ほか${names.length - 3}人` : names.join('と')
    return who + (project.kind && project.kind !== 'dev' ? 'が確かめています' : 'がレビューしています')
  }
  if (project.step === 'fix') return project.kind && project.kind !== 'dev' ? `${builder}が指摘を取り入れて直しています` : builder + 'が指摘を直しています'
  const name = PEOPLE[project.agent]?.name
  if (project.step === 'single') return name + 'が個別の依頼に対応しています'
  if (project.step === 'single-finish') return name + 'への個別依頼が完了したよ'
  return STEP_TEXT[project.step] || '待機中'
}

function readProjectStatus(folder) {
  try {
    const saved = JSON.parse(localStorage.getItem('ai-team-project:' + folder))
    if (!saved) return {}
    const { step, phase, agent, round, complete } = saved
    return {
      step: END_STEPS.includes(step) || step === 'interrupted' ? step : step ? 'interrupted' : '',
      phase: PHASES.includes(phase) ? phase : '',
      agent: AGENTS.includes(agent) ? agent : null,
      round: Number.isSafeInteger(round) && round > 0 ? round : 0,
      complete: complete === true,
    }
  } catch {
    return {}
  }
}

function saveProjectStatus(project) {
  const { step, phase, agent, round, complete } = project
  try {
    localStorage.setItem('ai-team-project:' + project.folder, JSON.stringify({ step, phase, agent, round, complete }))
    return true
  } catch {
    return false
  }
}

// ===== 前回のログを残す（アプリを開き直しても見られる。次に動かしたら新しいログに入れかえ） =====
const logTimers = new Map()
function saveLog(project, now = false) {
  clearTimeout(logTimers.get(project))
  const write = () => {
    logTimers.delete(project)
    const people = Object.fromEntries(AGENTS.map((who) => [who, { messages: project.people[who].messages, verdict: project.people[who].verdict }]))
    window.api.saveLog?.(project.folder, { people, chat: project.chat || [], time: Date.now() })
  }
  if (now) write()
  else logTimers.set(project, setTimeout(write, 800))   // まとめて保存（1行ごとに書かない）
}

async function loadLog(project) {
  const saved = await window.api.loadLog?.(project.folder).catch(() => null)
  if (!saved || active === project) return
  for (const who of AGENTS) {
    const old = saved.people?.[who]
    if (!old || project.people[who].messages.length) continue
    project.people[who].messages = old.messages || []
    project.people[who].verdict ||= old.verdict || ''
  }
  if (!project.chat?.length) project.chat = saved.chat || []
  if (project === current) openProject(project)
}

function addProject(folder) {
  const entry = document.createElement('article')
  entry.className = 'project-card'
  const project = {
    folder, name: folder.split('/').filter(Boolean).at(-1) || folder,
    step: '', phase: '', agent: null, round: 0, complete: false, selected: 'claude', request: '', teamDraft: '', page: '',
    ...readProjectStatus(folder),
    people: Object.fromEntries(AGENTS.map((who) => [who, { state: 'idle', doing: '', verdict: '', draft: '', messages: [] }])),
  }
  loadLog(project)

  entry.innerHTML = `
    <div class="project-icon" aria-hidden="true"></div>
    <div class="project-info">
      <span class="project-kind"></span>
      <h2></h2>
      <p class="project-path"></p>
    </div>
    <div class="project-more">
      <button class="more-btn" title="その他" aria-haspopup="menu" aria-expanded="false">⋯</button>
      <div class="more-menu hidden" role="menu">
        <button role="menuitem" data-do="rename">名前を変更</button>
        <button role="menuitem" data-do="kind">種類を変更</button>
        <button role="menuitem" data-do="finder">${IS_WIN ? "エクスプローラー" : "Finder"}で開く</button>
        <button role="menuitem" data-do="delete" class="more-danger">削除</button>
      </div>
    </div>
    <div class="project-team" aria-label="使用するAI"></div>
    <span class="project-state"></span>
    <p class="project-work"></p>
    <div class="project-actions">
      <button class="ghost project-open">プロジェクト詳細 <span aria-hidden="true">→</span></button>
      <button class="project-complete"></button>
    </div>`
  makeProjectProgress(entry)
  entry.querySelector('h2').textContent = project.name
  entry.querySelector('.project-path').textContent = folder
  entry.querySelector('.project-path').title = folder
  const open = entry.querySelector('.project-open')
  open.setAttribute('aria-label', project.name + 'のプロジェクト詳細')
  open.onclick = () => openProject(project)
  project.completeButton = entry.querySelector('.project-complete')
  project.completeButton.onclick = () => {
    if (project === active) return
    project.complete = !project.complete
    const saved = saveProjectStatus(project)
    if (!saved) project.complete = !project.complete
    $('menuMessage').textContent = saved ? '' : '完成状態を保存できなかったよ。'
    renderSummary(project)
  }
  // ⋯ のメニュー
  const moreBtn = entry.querySelector('.more-btn')
  const moreMenu = entry.querySelector('.more-menu')
  moreBtn.onclick = (event) => {
    event.stopPropagation()
    const open = moreMenu.classList.contains('hidden')
    closeMenus()
    if (open) {
      moreMenu.classList.remove('hidden')
      moreBtn.setAttribute('aria-expanded', 'true')
      moreMenu.querySelector('button').focus()
    }
  }
  moreMenu.onclick = (event) => {
    const what = event.target.closest('button')?.dataset.do
    if (!what) return
    closeMenus()
    if (what === 'rename') askRename(project)
    if (what === 'kind') openProjBox('edit', project)
    if (what === 'finder') window.api.showFolder(project.folder)
    if (what === 'delete') askDelete(project)
  }
  project.entry = entry
  project.team = { claude: 1, codex: 1, gemini: 1 }
  window.api.getProjectSettings(folder).then((s) => {
    project.team = s.team
    project.roles = s.roles
    project.kind = s.kind
    renderProjectTeam(project)
    renderKind(project)
    if (project === current) { office?.setTeam(s.team); applyKind(project) }
  }).catch(() => {})
  projects.set(folder, project)
  renderProjectTeam(project)
  $('projectList').append(entry)
  renderSummary(project)
  return project
}

// プロジェクトの種類（カードの小さな札と、開いているときの画面）
function renderKind(project) {
  const k = kindOf(project)
  project.entry.querySelector('.project-kind').textContent = `${k.icon} ${k.name}`
  renderSummary(project)
}

function applyKind(project, fade = false) {
  if (project !== current) return
  const k = kindOf(project)
  $('kindBtn').textContent = `${k.icon} ${k.name} ▾`
  if (fade && office && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    // 背景がふわっと切りかわる
    $('office').classList.add('swap')
    setTimeout(() => {
      office.setKind(project.kind || 'dev', k.jobs)
      $('office').classList.remove('swap')
    }, 260)
  } else {
    office?.setKind(project.kind || 'dev', k.jobs)
  }
  $('request').placeholder = `${k.ask}（${IS_WIN ? 'Ctrl' : '⌘'}+Enterで送信）`
  for (const li of document.querySelectorAll('#steps li')) if (k.steps[li.dataset.step]) li.textContent = k.steps[li.dataset.step]
  // 確認するページはコード開発だけ
  $('page').closest('label').classList.toggle('hidden', (project.kind || 'dev') !== 'dev')
  renderSite(project)
}

// ===== 種類を変える（上のバーのボタン） =====
$('kindMenu').innerHTML = Object.entries(KINDS).map(([id, k]) =>
  `<button role="menuitemradio" data-kind="${id}"><span aria-hidden="true">${k.icon}</span><span><b>${k.name}</b><small>${k.desc}</small></span></button>`).join('')

function closeKindMenu() {
  $('kindMenu').classList.add('hidden')
  $('kindBtn').setAttribute('aria-expanded', 'false')
}
$('kindBtn').onclick = (event) => {
  event.stopPropagation()
  if (!current) return
  const open = $('kindMenu').classList.contains('hidden')
  closeMenus()
  closeKindMenu()
  if (!open) return
  for (const b of $('kindMenu').children) {
    b.setAttribute('aria-checked', String(b.dataset.kind === (current.kind || 'dev')))
    b.disabled = active === current
  }
  $('kindMenu').classList.remove('hidden')
  $('kindBtn').setAttribute('aria-expanded', 'true')
  $('kindMenu').querySelector('[aria-checked="true"]')?.focus()
}
$('kindMenu').onclick = async (event) => {
  event.stopPropagation()
  const b = event.target.closest('[data-kind]')
  if (!b || !current) return
  closeKindMenu()
  await changeKind(current, b.dataset.kind)
}
document.addEventListener('click', closeKindMenu)
document.addEventListener('keydown', (event) => { if (event.key === 'Escape') closeKindMenu() })

async function changeKind(project, kind) {
  if ((project.kind || 'dev') === kind) return
  if (project === active) {
    $('status').textContent = '作業中は種類を変えられないよ。終わってからにしてね'
    return
  }
  const r = await window.api.setProjectKind(project.folder, kind)
  if (!r?.ok) {
    if (project === current) $('status').textContent = r?.error || '種類を変えられなかったよ'
    return
  }
  project.kind = kind
  project.siteFresh = false
  renderKind(project)
  applyKind(project, true)
  renderStep(project)
  for (const who of AGENTS) if (project === current) renderAgent(who)
}

function renderProjectTeam(project) {
  const row = project.entry.querySelector('.project-team')
  row.replaceChildren(...AGENTS.filter((who) => inTeam(project, who)).map((who) => {
    const badge = document.createElement('span')
    const name = PEOPLE[who].name
    badge.style.setProperty('--agent-color', 'var(--' + who + ')')
    badge.title = name
    if (agentIcons[who]) {
      const image = new Image()
      image.src = agentIcons[who]
      image.alt = name
      badge.append(image)
    } else {
      badge.textContent = { claude: 'Cl', codex: 'Cx', gemini: 'G' }[who] || PEOPLE[who].name.slice(0, 2)
      badge.setAttribute('aria-label', name)
    }
    return badge
  }))
}

function renderSummary(project) {
  renderSideProjects()
  const { entry, completeButton } = project
  renderProjectProgress(entry, project, projectRoles(project), project === active)
  const work = entry.querySelector('.project-work')
  work.textContent = project.request
  work.title = project.request
  work.hidden = !project.request
  completeButton.textContent = project.complete ? '未完成に戻す' : '完成にする'
  completeButton.disabled = project === active
}

function renderAppearance() {
  if (!current) return
  office?.setAppearance(characterStyle, projectRoles(current))
  for (const who of AGENTS) renderAgent(who)
  office?.setSelected(current.selected)
}

function openProject(project) {
  closeTalk()
  if (project !== current) closeDoc()
  current = project
  chatRender(project)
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
      office = new Office($('office'), $('tags'), (who) => selectAgent(who), characterStyle, projectRoles(project))
    } catch (error) {
      console.warn('3Dオフィスを表示できません', error)
      $('office').textContent = '3D表示を使えないときは、右のエージェント一覧から選んでね。'
    }
  }
  renderAppearance()
  office?.setTeam(project.team)
  applyKind(project)
  $('teamBtn').classList.remove('hidden')
  $('kindBtn').classList.remove('hidden')
  for (const who of AGENTS) {
    const feed = cards[who].feed
    feed.replaceChildren()
    for (const message of project.people[who].messages) appendMsg(who, message)
  }
  selectAgent(project.selected)
  renderApprovals()
  renderSite(project)
  renderStep(project)
  renderButtons()
  $('projectMenuBtn').focus()
}

$('projectMenuBtn').onclick = () => {
  const previous = current
  current = null
  $('projectView').classList.add('hidden')
  closeDoc()
  $('projectMenu').classList.remove('hidden')
  $('projectMenuBtn').classList.add('hidden')
  $('folderPath').classList.add('hidden')
  $('teamBtn').classList.add('hidden')
  $('kindBtn').classList.add('hidden')
  closeKindMenu()
  previous?.entry.querySelector('.project-open').focus()
}

$('folderBtn').onclick = () => openProjBox('new')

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
      <div><div class="name">${p.name}</div><div class="job"></div></div>
      <div class="chip">待機中</div>
    </div>
    <p class="agent-doing"></p>
    <p class="agent-eta"></p>
    <div class="agent-helpers"></div>
    <div class="approvals"></div>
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
    usage: card.querySelector('.usage'), doing: card.querySelector('.agent-doing'), job: card.querySelector('.job'),
    approvals: card.querySelector('.approvals'), eta: card.querySelector('.agent-eta'),
    helpers: card.querySelector('.agent-helpers'),
  }
}

function selectAgent(who) {
  if (!current || !cards[who]) return
  if (!inTeam(current, who)) who = projectRoles(current).build   // 使わないAIは選べない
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
  const jobs = kindOf(current).jobs
  const mine = jobsOf(current, who)
  c.job.textContent = mine.length ? mine.map((role) => jobs[role] || ROLE_LABELS[role]).join('・') + ' 担当'
    : 'このプロジェクトでは使わない'
  c.tab.classList.toggle('hidden', !inTeam(current, who))
  c.doing.textContent = person.state === 'work' || person.state === 'error' ? person.doing : ''
  c.eta.textContent = person.state === 'work' && person.eta ? etaText(person.eta) : ''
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
  // チャットの見た目用に、みんなの発言を時間の順にためておく
  project.chat ||= []
  const last = project.chat.at(-1)
  if (kind === 'round' && last?.kind === 'round' && last.text === text) return   // 「修正 1回目」はみんなの分で1つだけ
  const line = { who, kind, text, time: Date.now() }
  project.chat.push(line)
  if (project.chat.length > 600) project.chat.shift()
  if (project === current) chatAdd(project, line)
  saveLog(project)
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
  // 実行ボタンは、このプロジェクトが動いているあいだは「停止」になる
  const running = Boolean(current && active === current)
  $('startBtn').textContent = running ? (current.step === 'stopping' ? '止めてる…' : '停止') : '実行'
  $('startBtn').classList.toggle('stop', running)
  renderSendTo()
  $('startBtn').disabled = busy && !running || (running && current.step === 'stopping')
  $('agentSend').disabled = busy
  $('stopBtn').disabled = !current || active !== current || current.step === 'stopping'
  const tip = busy && active !== current ? active.name + 'が作業中だよ' : ''
  $('startBtn').title = tip
  $('agentSend').title = tip
  for (const select of $('roleFields').querySelectorAll('select')) select.disabled = busy
  showRoleHint()
}

window.api.onMessage(({ who, type, data }) => {
  if (who === 'boss') {
    if (type === 'usage') return showUsage(data)
    if (type === 'approval') {
      addNote({ ...data, kind: 'approval' })
      if (data.reviewFix && $('setBox').classList.contains('hidden')) $('bellPanel').classList.remove('hidden')
      return
    }
    if (type === 'approval-done') return answeredNote(data.id, data.allow)
    if (type === 'notify') return addNote(data)
    if (type === 'update') return ($('upMsg').textContent = data)
  }
  const project = active
  if (!project) return
  if (who === 'boss') {
    if (type === 'output') return renderSite(project, true)   // 報告書やまとめができた
    if (type === 'roles') {
      if (data && AGENTS.includes(data.build)) project.roles = data
      if (project === current) renderAppearance()
      renderSummary(project)
    }
    if (type === 'step') {
      project.step = data
      if (PHASES.includes(data)) project.phase = data
      saveProjectStatus(project)
      renderSummary(project)
      renderStep(project)
      renderButtons()
      if (END_STEPS.includes(data)) {
        noteForEnd(project, data)
        renderSite(project, ['finish', 'half', 'single-finish'].includes(data))
        endRun()
      }
    }
    if (type === 'round') {
      project.round = data
      saveProjectStatus(project)
      renderSummary(project)
      for (const who of AGENTS) addMsg(project, who, 'round', `── 修正 ${data} 回目 ──`)
    }
    return
  }

  const person = project.people[who]
  if (!person) return
  if (type === 'state') {
    person.state = data
    if (data !== 'work') person.eta = null   // 作業が終わったら完了予定は消す
  }
  if (type === 'eta') person.eta = data
  if (type === 'doing') {
    person.doing = data
    addMsg(project, who, 'log', '→ ' + data)
    // 作業の内容に合わせて、サブ社員を動かす（見た目だけ）
    if (project === current) office?.helperWork(who, data)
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
  if (type === 'state' || type === 'doing') { renderSummary(project); if (project === current) chatPeople(project) }
  if (project === current && ['state', 'doing', 'verdict', 'fail', 'eta'].includes(type)) renderAgent(who)
})

async function start(agent = null, asDev = false) {
  const project = current
  if (!project || active) return
  const input = $('request')   // 入力の箱は1つ（宛先で、チーム全員か1人かを選ぶ）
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
  project.phase = 'ask'
  project.round = 0
  saveProjectStatus(project)
  // 前回のログは消して、新しいログにする
  for (const who of AGENTS) {
    Object.assign(project.people[who], { state: 'idle', doing: '', verdict: '', messages: [] })
    cards[who].feed.replaceChildren()
    renderAgent(who)
  }
  project.chat = []
  chatRender(project)
  addMsg(project, agent || projectRoles(project).build, 'answer', '依頼: ' + request)
  renderSummary(project)
  renderStep(project)
  renderButtons()

  try {
    const result = await window.api.start({
      folder: project.folder, request, agent: agent ?? undefined,
      page: $('page').value, maxFix: Number($('maxFix').value), asDev,
    })
    if (result?.step) await finished
    if (result?.error && (!result.step || !agent)) throw new Error(result.error)
  } catch (error) {
    project.step = 'error'
    addMsg(project, agent || projectRoles(project).build, 'fail', error.message)
  } finally {
    endRun = null
    active = null
    saveProjectStatus(project)
    saveLog(project, true)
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

$('startBtn').onclick = () => {
  if (current && active === current) return window.api.stop()
  const to = $('sendTo').value
  start(to === 'team' ? null : to)
}

// 宛先：チーム全員か、チームの中の1人
function renderSendTo() {
  const select = $('sendTo')
  if (!current) return
  const was = select.value
  const people = AGENTS.filter((who) => inTeam(current, who))
  const html = '<option value="team">チーム全員</option>' + people.map((who) => `<option value="${who}">${PEOPLE[who].name}だけ</option>`).join('')
  if (select.dataset.html !== html) {
    select.innerHTML = html
    select.dataset.html = html
    select.value = people.includes(was) ? was : 'team'
  }
  select.disabled = Boolean(active)
}
$('stopBtn').onclick = () => window.api.stop()
$('agentForm').onsubmit = (event) => {
  event.preventDefault()
  if (current) start(current.selected)
}
$('request').oninput = (event) => { if (current) current.teamDraft = event.target.value }
$('page').oninput = (event) => {
  if (!current) return
  current.page = event.target.value
  renderSite(current)
}
$('agentRequest').oninput = (event) => { if (current) current.people[current.selected].draft = event.target.value }
$('request').addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && (event.metaKey || (IS_WIN && event.ctrlKey)) && !active) $('startBtn').click()
})

// ===== アップデート =====
let update = null     // 最後に確認した結果
let checking = false  // 今、確認中か
let myVersion = ''

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const verText = (v) => 'v' + String(v).replace('-beta', '') + (String(v).includes('-beta') ? ' β' : '')

async function checkUpdate(openBox) {
  if (openBox) showUpdate()
  if (checking) return
  checking = true
  renderUpdate()
  try {
    // すぐ終わっても「確認中」が一瞬は見えるように
    ;[update] = await Promise.all([window.api.checkUpdate(), wait(openBox ? 600 : 0)])
  } catch {
    update = { error: '確認できなかったよ', time: Date.now() }
  }
  checking = false
  if (update.hasNew) {
    $('verBtn').textContent = update.move ? 'アプリ版にできるよ' : `v${update.latest.replace('-beta', '')} が出たよ`
    $('verBtn').classList.add('new')
  }
  renderUpdate()
}

function showUpdate() {
  $('upBox').classList.remove('hidden')
  if (!$('upGo').dataset.restart) $('upProgress').classList.add('hidden')
  renderUpdate()
  $('upClose').focus()
}

// 上の大きなバージョンと状態
function renderUpdate() {
  const u = update
  $('upNow').textContent = verText(u?.now || myVersion)
  const fresh = Boolean(u?.hasNew)
  $('upArrow').classList.toggle('hidden', !fresh)
  $('upLatest').classList.toggle('hidden', !fresh)
  if (fresh) $('upLatest').textContent = verText(u.latest)
  $('upNow').classList.toggle('old', fresh)

  const state = checking ? 'checking' : !u ? 'checking' : u.error ? 'error' : fresh ? 'new' : 'latest'
  $('upState').dataset.state = state
  $('upStateText').textContent = {
    checking: '確認中…',
    error: u?.error || '確認できなかったよ',
    new: '新しいバージョンがあるよ',
    latest: '最新版だよ',
  }[state]
  $('upCheck').disabled = checking
  $('upCheck').classList.toggle('spinning', checking)
  $('upTime').textContent = u?.time
    ? new Date(u.time).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' }) + ' に確認したよ'
    : 'まだ確認してないよ'
  $('upLink').classList.toggle('hidden', !u?.url)
  if (!$('upGo').dataset.restart) {
    $('upGo').classList.toggle('hidden', !fresh || checking)
    $('upGo').textContent = u?.move ? 'アプリ版にする' : '更新する'   // フォルダ版からアプリ版への引っ越し
  }
  if (u?.move) $('upStateText').textContent = 'アプリ版にできるよ'
  $('upTitle').textContent = fresh ? 'この更新で変わること' : 'アップデート内容'
  renderLog(u)
}

// CHANGELOG の「- 」や **太字** や `コード` を、見やすくする（中身は文字としてあつかう）
function lite(text) {
  const esc = (t) => t.replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';')
  return text.split('\n').filter((line) => line.trim()).map((line) => {
    const m = line.match(/^(\s*)[-*]\s+(.*)$/)
    const body = esc(m ? m[2] : line.trim())
      .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
    if (!m) return `<p>${body}</p>`
    const level = Math.min(3, Math.floor(m[1].length / 2))
    return `<li class="lv${level}">${body}</li>`
  }).join('')
}

function renderLog(u) {
  const box = $('upLog')
  const log = u?.log || []
  if (!log.length && !u?.notes) {
    box.innerHTML = `<p class="up-empty">${checking ? '更新内容を読みこみ中…' : '更新内容は見つからなかったよ'}</p>`
    return
  }
  const who = (w) => (/claude/i.test(w) ? 'claude' : /gpt|codex/i.test(w) ? 'codex' : 'other')
  const same = (a, b) => String(a || '').replace(/^v/, '') === String(b || '').replace(/^v/, '')
  const extra = u?.notes && !log.some((item) => same(item.version, u.latest)) ? `<article class="up-item fresh"><div class="up-head"><b>${verText(u.latest)}</b><span class="up-tag">これから入る</span></div><ul>${lite(u.notes)}</ul></article>` : ''
  box.innerHTML = extra + log.map((item) => `
    <article class="up-item${item.fresh ? ' fresh' : ''}${item.mine ? ' mine' : ''}">
      <div class="up-head">
        <b>${verText(item.version).replace(/[<>&]/g, '')}</b>
        ${item.fresh ? '<span class="up-tag">これから入る</span>' : item.mine ? '<span class="up-tag now">今のバージョン</span>' : ''}
        <span class="up-date">${item.date.replace(/[<>&]/g, '')}</span>
        ${item.who ? `<span class="up-who ${who(item.who)}">${item.who.replace(/[<>&]/g, '')}</span>` : ''}
      </div>
      <ul>${lite(item.body)}</ul>
    </article>`).join('')
}

$('verBtn').onclick = () => checkUpdate(true)   // 押すたびに確認しなおす
$('upCheck').onclick = () => checkUpdate(false)
$('upClose').onclick = () => $('upBox').classList.add('hidden')
$('upLink').onclick = () => update && update.url && window.api.openUrl(update.url)

$('upGo').onclick = async () => {
  // 更新後の「再起動」ボタン
  if ($('upGo').dataset.restart) return window.api.restart()
  const progress = $('upProgress')
  progress.classList.remove('hidden')
  if (active) {
    progress.dataset.state = 'error'
    $('upMsg').textContent = 'AIの作業が終わってから更新してね'
    return
  }
  progress.dataset.state = 'busy'
  $('upMsg').textContent = '更新をはじめるよ…'
  $('upGo').disabled = true
  $('upClose').disabled = true
  $('upCheck').disabled = true
  const r = await window.api.doUpdate()
  $('upClose').disabled = false
  $('upGo').disabled = false
  $('upCheck').disabled = false
  if (r.ok) {
    progress.dataset.state = r.warn ? 'error' : 'done'
    $('upMsg').textContent = r.warn ? r.warn : '更新できたよ。再起動すると新しいバージョンになるよ'
    $('upGo').textContent = '再起動する'
    $('upGo').dataset.restart = '1'
    $('upGo').classList.remove('hidden')
  } else {
    progress.dataset.state = 'error'
    $('upMsg').textContent = '更新できなかったよ: ' + r.error
  }
}

// 起動したらバージョンを表示して、こっそり確認
// バージョン表示。ベータ版のあいだは「BETA」の印をつける
window.api.version().then((v) => {
  const beta = v.includes('-beta')
  myVersion = v
  $('verBtn').textContent = verText(v)
  $('betaMark').classList.toggle('hidden', !beta)
})
checkUpdate(false)


// ===== 設定 =====
const NAMES = Object.fromEntries(AGENTS.map((who) => [who, PEOPLE[who].name]))
const CMDS = { claude: 'claude', codex: 'codex', gemini: 'agy（Antigravity CLI）' }

// 設定は画面いっぱいのページ。左の項目を押すと、右に中身が出る
const OLD_TABS = { account: 'ai', work: 'permission', appearance: 'look' }   // 前のタブの名前
let setSection = 'account'

function openSection(name) {
  setSection = name
  document.querySelectorAll('.set-nav-item').forEach((b) => {
    if (b.dataset.sec === name) b.setAttribute('aria-current', 'page')
    else b.removeAttribute('aria-current')
  })
  document.querySelectorAll('.set-sec').forEach((sec) => sec.classList.toggle('hidden', sec.dataset.sec !== name))
  document.querySelector('.set-main').scrollTop = 0
  if (name === 'license') document.dispatchEvent(new Event('license-pane'))
}
const openTab = (name) => openSection(OLD_TABS[name] || name)   // 前のタブの名前で呼ばれたとき
document.querySelectorAll('.set-nav-item').forEach((b) => (b.onclick = () => openSection(b.dataset.sec)))

// 検索：項目の名前か、中に書いてある言葉で絞りこむ
$('setSearch').oninput = () => {
  const word = $('setSearch').value.trim().toLowerCase()
  let first = null
  document.querySelectorAll('.set-nav-item').forEach((b) => {
    const sec = document.querySelector(`.set-sec[data-sec="${b.dataset.sec}"]`)
    const text = (b.dataset.words + ' ' + sec.textContent).toLowerCase()
    const hit = !word || text.includes(word)
    b.classList.toggle('hidden', !hit)
    if (hit && !first) first = b.dataset.sec
  })
  document.querySelectorAll('.set-group').forEach((g) => {
    let next = g.nextElementSibling, any = false
    while (next && !next.classList.contains('set-group')) { if (!next.classList.contains('hidden')) any = true; next = next.nextElementSibling }
    g.classList.toggle('hidden', !any)
  })
  $('setNoHit').classList.toggle('hidden', Boolean(first))
  const now = document.querySelector(`.set-nav-item[data-sec="${setSection}"]`)
  if (first && now.classList.contains('hidden')) openSection(first)
}

// ===== AIの連携（プラグインの一覧みたいに） =====
// 行は index.html にある。ログインしていて使えるAIは上、まだ使えないAIは下に並べる
// aiReady: true = 使える / false = まだ使えない / null = 確認中
const aiReady = Object.fromEntries(AGENTS.map((who) => [who, null]))

function sortAi() {
  for (const who of AGENTS) {
    const item = $('acc-' + who)
    ;(aiReady[who] === false ? $('aiOff') : $('aiOn')).append(item)
    item.classList.toggle('off', aiReady[who] === false)
  }
  const ready = Object.values(aiReady)
  $('aiOnEmpty').classList.toggle('hidden', ready.some((v) => v !== false))
  $('aiOffHead').classList.toggle('hidden', !ready.some((v) => v === false))
  renderProjAi()   // プロジェクトを作る小窓が開いていたら、そっちも
}

// プロジェクトの小窓の「設定を開く」から来たとき：そのAIの行を開いて、少し光らせる
function openAiSetting(who) {
  openSettings()
  openSection('ai')
  const row = $('acc-' + who)
  row.querySelector('.ai-detail').classList.remove('hidden')
  row.querySelector('.ai-open').setAttribute('aria-expanded', 'true')
  row.classList.add('opened')
  row.scrollIntoView({ block: 'center', behavior: 'smooth' })
  row.classList.remove('flash')
  void row.offsetWidth   // アニメーションをもう一回
  row.classList.add('flash')
  setTimeout(() => row.classList.remove('flash'), 3200)
}

for (const who of AGENTS) {
  const row = $('acc-' + who)
  // 「>」で詳しい設定を開く
  const open = row.querySelector('.ai-open')
  open.onclick = () => {
    const show = row.querySelector('.ai-detail').classList.toggle('hidden') === false
    open.setAttribute('aria-expanded', String(show))
    row.classList.toggle('opened', show)
  }
  row.querySelectorAll('[data-do]').forEach((b) => {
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
      result.textContent = `ターミナルで「${cmd}」を開いたよ。終わったら右上の ↻ を押してね`
      if (who === 'gemini' && b.dataset.do === 'logout') result.textContent += '\n（agy の中で /logout と打ってね）'
    }
  })
}
sortAi()

// 見つからないときに、node の場所などのヒントを出す
async function whyMissing(row) {
  const w = await window.api.whereNode()
  row.querySelector('.result').textContent =
    `node: ${w.node || '見つからない'}\n` +
    'インストール済みなのに見つからないときは、ターミナルで which と打って、出てきた場所を、このAIの「>」の中の「コマンドの場所」に貼ってね'
}

async function checkAccounts() {
  for (const who of AGENTS) {
    const row = $('acc-' + who)
    const state = row.querySelector('.state')
    state.className = 'state'
    state.textContent = '確認中…'
    aiReady[who] = null
    window.api.checkAccount(who).then((r) => {
      aiReady[who] = r.installed && !r.broken && r.login !== false
      sortAi()
      renderSetUsage()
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

const roleSelects = Object.entries(ROLE_KEYS).map(([role, key]) => {
  const label = document.createElement('label')
  label.textContent = ROLE_LABELS[role]
  const select = document.createElement('select')
  select.dataset.key = key
  select.replaceChildren(...AGENTS.map((who) => new Option(PEOPLE[who].name, who)))
  label.append(select)
  $('roleFields').append(label)
  select.onchange = () => {
    const other = roleSelects.find((field) => field !== select && field.value === select.value)
    if (other) other.value = select.dataset.previous
    for (const field of roleSelects) field.dataset.previous = field.value
    showRoleHint()
  }
  return select
})

function showRoleHint() {
  if (active) {
    $('roleHint').textContent = '担当は実行中の依頼が終わってから変えられるよ。'
    return
  }
  // ここで選んだ担当は、新しいプロジェクトの「はじめの編成」になる
  $('roleHint').textContent = '新しくプロジェクトを作るときの、はじめの編成だよ。プロジェクトごとに「編成」で変えられる（確認の担当は何人でも入れられる）。'
}

// 許可の範囲の説明を出す
function showLevelHints() {
  for (const select of document.querySelectorAll('.level-select')) {
    const hint = document.querySelector(`.level-hint[data-for="${select.dataset.key}"]`)
    hint.textContent = select.selectedOptions[0]?.dataset.hint || ''
    select.onchange = showLevelHints
  }
}

// 画面の見た目（3Dオフィス／チャット）
const ROLE_LABELS_CHAT = (project, who) => {
  const jobs = kindOf(project).jobs
  const mine = jobsOf(project, who)
  return mine.length ? mine.map((role) => jobs[role] || ROLE_LABELS[role]).join('・') + ' 担当' : ''
}
function applyView(mode) {
  setView(mode, { roleOf: ROLE_LABELS_CHAT, team: (p) => AGENTS.filter((who) => inTeam(p, who)), stateText: STATE_TEXT })
  if (current) chatRender(current)
}
document.addEventListener('change', (e) => { if (e.target.matches?.('[data-key="viewMode"]')) applyView(e.target.value) })

function applySettings(s) {
  roles = readRoles(s)
  characterStyle = s.characterStyle || 'mini'
  applyView(s.viewMode)
  renderAppearance()
  renderButtons()
}

async function loadSettings() {
  const s = await window.api.getSettings()
  document.querySelectorAll('[data-key]').forEach((el) => {
    if (s[el.dataset.key] !== undefined) el.value = s[el.dataset.key]
  })
  $('fixMailKey').value = ''
  $('fixMailKey').placeholder = s.hasFixMailKey ? '登録済み（変更するときだけ入力）' : ''
  defaults = s
  fillSettingsModels()
  showLevelHints()
  const selected = readRoles(s)
  roleSelects.forEach((select, index) => {
    select.value = Object.values(selected)[index]
    select.dataset.previous = select.value
  })
  applySettings(s)
  return s
}

function openSettings() {
  $('setBox').classList.remove('hidden')
  $('saveMsg').textContent = ''
  $('setSearch').value = ''
  $('setSearch').oninput()
  openSection('account')
  $('setVersion').textContent = verText(myVersion)
  loadSettings().catch(() => showSaved('設定を読み込めなかったよ', true))
  checkAccounts()
  renderSetUsage()
  markSide()
  $('setSearch').focus()
}
function closeSettings() {
  $('setBox').classList.add('hidden')
  markSide()
}
$('setUpdate').onclick = () => checkUpdate(true)
document.addEventListener('keydown', (event) => {
  // Esc で閉じる（ほかの小窓が上に出ているときは、そっちが先）
  if (event.key !== 'Escape' || $('setBox').classList.contains('hidden') || !$('upBox').classList.contains('hidden')) return
  closeSettings()
})
$('recheckBtn').onclick = checkAccounts

// ===== 左メニューの中身 =====
$('sideProjects').onclick = () => {
  setSideMenu(false)
  closeSettings()
  closeTalk()
  if (current) $('projectMenuBtn').click()
}
$('sideNew').onclick = () => {
  setSideMenu(false)
  closeSettings()
  closeTalk()
  if (current) $('projectMenuBtn').click()
  $('folderBtn').click()
}

// 左メニューのプロジェクト一覧（押すとすぐ切りかわる）
function renderSideProjects() {
  const list = $('sideProjectList')
  if (!list) return
  list.replaceChildren(...[...projects.values()].map((p) => {
    const b = document.createElement('button')
    b.className = 'side-proj'
    if (p === current) b.setAttribute('aria-current', 'page')
    const dot = p === active ? 'run' : p.step === 'error' ? 'bad' : p.complete ? 'done' : ''
    b.innerHTML = '<i class="side-kind"></i><span></span><b class="side-dot"></b>'
    b.querySelector('.side-kind').textContent = kindOf(p).icon
    b.querySelector('span').textContent = p.name
    b.querySelector('.side-dot').dataset.dot = dot
    b.title = p.folder
    b.onclick = () => {
      setSideMenu(false)
      closeSettings()
      openProject(p)
    }
    return b
  }))
}

$('sideSettings').onclick = () => {
  setSideMenu(false)
  openSettings()
}
// 今どの画面か（プロジェクト一覧のときは、そこに印）
function markSide() {
  renderSideProjects()
  const setting = !$('setBox').classList.contains('hidden')
  $('sideProjects').toggleAttribute('aria-current', !setting && !current && !talkOpen())
  $('sideSettings').toggleAttribute('aria-current', setting)
}
new MutationObserver(markSide).observe($('projectMenu'), { attributes: true, attributeFilter: ['class'] })

// ふつうのAIチャット（プロジェクトを開いていたら、一覧にもどってから開く）
initTalk({
  leaveProject: () => { if (current) $('projectMenuBtn').click() },
  closeSettings,
  setSideMenu,
  ready: () => aiReady,
})
markSide()
$('projectMenuBtn').addEventListener('click', closeSettings)   // 上のバーの「← プロジェクト一覧」でも閉じる

// 連携を変えたら、プロジェクトの社員（使うAI）も見なおす
async function refreshTeams() {
  for (const project of projects.values()) {
    try {
      const now = await window.api.getProjectSettings(project.folder)
      project.team = now.team
      project.roles = now.roles
    } catch { continue }
    renderProjectTeam(project)
    if (project === current) { office?.setTeam(project.team); renderAppearance() }
  }
}

// 変えたらすぐ保存（保存ボタンはなし）
let saveTimer = null
function showSaved(text, bad = false) {
  const toast = $('saveMsg')
  toast.textContent = text
  toast.classList.toggle('bad', bad)
  toast.classList.add('show')
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => toast.classList.remove('show'), bad ? 4000 : 1600)
}

async function saveAll() {
  const values = {}
  document.querySelectorAll('[data-key]').forEach((el) => {
    values[el.dataset.key] = el.type === 'number' ? Number(el.value) : el.value.trim()
  })
  values.fixMailKey = $('fixMailKey').value.trim()
  try {
    const saved = await window.api.saveSettings(values)
    if (!saved) throw new Error('保存できなかったよ')
    if (values.fixMailKey) {
      $('fixMailKey').value = ''
      $('fixMailKey').placeholder = '登録済み（変更するときだけ入力）'
    }
    delete values.fixMailKey
    applySettings(values)
    $('maxFix').value = String(values.maxFix)
    showSaved('保存したよ')
    checkUpdate(false)
    refreshTeams()
  } catch (error) {
    showSaved(error.message.replace(/^Error invoking remote method '[^']+': Error: /, ''), true)
  }
}
$('setBox').addEventListener('change', (event) => {
  if (event.target.matches('[data-key], #fixMailKey')) saveAll()
})

loadSettings().then((s) => {
  if (s.maxFix !== undefined) $('maxFix').value = String(Math.min(3, s.maxFix))
}).catch(console.warn)

// ===== 残り使用量 =====
const WINDOW_NAMES = {
  five_hour: '5時間',
  seven_day: '1週間',
  seven_day_opus: '1週間(Opus)',
  seven_day_sonnet: '1週間(Sonnet)',
  quota: '上限',
}
const EMPTY_TEXT = {
  claude: '読みこみ中…',
  codex: 'まだ情報なし（Codexを1回使うと出るよ）',
  gemini: '上限に当たったときだけ出るよ',
  copilot: '使用量はアプリでは見られないよ',
  cursor: '使用量はアプリでは見られないよ',
  qwen: '使用量はアプリでは見られないよ',
  kimi: '使用量はアプリでは見られないよ',
}
const DETAIL_HINT = {
  claude: 'claude の中で /usage と打つと詳しく見られるよ',
  codex: 'codex の中で /status と打つと詳しく見られるよ',
  gemini: 'agy の中で /usage と打つと詳しく見られるよ',
  copilot: 'copilot を開いて確認してね',
  cursor: 'cursor-agent を開いて確認してね',
  qwen: 'qwen を開いて確認してね',
  kimi: 'kimi を開いて /status と打ってね',
}

// まだ情報がないときの文（Claude は取れなかった理由も）
function emptyText(who) {
  const why = who === 'claude' ? lastUsage?.claudeError : ''
  return why ? `取れなかった：${why.replace(/[<>&]/g, '')}` : EMPTY_TEXT[who]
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
  renderSetUsage()
  for (const who of AGENTS) {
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
    box.innerHTML = (html || `<div class="u-empty">${emptyText(who)}</div>`) +
      `<button class="u-more" title="${DETAIL_HINT[who]}">詳しく</button>`
    box.querySelector('.u-more').onclick = async () => {
      const project = current
      await window.api.openTerminal(who, 'usage')
      if (project) addMsg(project, who, 'answer', `ターミナルを開いたよ。${DETAIL_HINT[who]}`)
    }
  }
}

// 設定の「使用状況」：使えるAI（連携ずみ）を全部、メーターを大きく
function renderSetUsage() {
  const box = $('setUsage')
  const shown = AGENTS.filter((who) => aiReady[who] !== false)   // 確認中のAIも出しておく
  if (!shown.length) { box.innerHTML = '<div class="srow"><div class="srow-text"><small>連携しているAIがまだないよ。「AIの連携」から登録してね</small></div></div>'; return }
  box.innerHTML = shown.map((who) => {
    const color = '#' + PEOPLE[who].color.toString(16).padStart(6, '0')
    return `<div class="set-u" style="--c:${color}">
      <h3 class="set-sub"><span class="dot"></span>${NAMES[who]}<button class="set-btn" data-more="${who}" title="${DETAIL_HINT[who]}">詳しく見る</button></h3>
      <div class="set-u-list" data-who="${who}"></div>
    </div>`
  }).join('')
  for (const who of shown) {
    const list = lastUsage?.[who] || {}
    const rows = Object.entries(list).map(([name, w]) => {
      const done = w.resetAt && w.resetAt < Date.now()
      let left = w.used == null ? null : Math.max(0, Math.round(100 - w.used))
      let label
      if (done) { left = 100; label = 'リセット済み' }
      else if (left != null) label = `残り ${left}%`
      else if (w.status === 'rejected') { left = 0; label = '上限に達した' }
      else if (w.status === 'allowed_warning') label = 'もうすぐ上限'
      else label = 'まだ大丈夫'
      const tone = left == null ? (w.status === 'allowed_warning' ? 'mid' : 'unknown') : left < 15 ? 'low' : left < 40 ? 'mid' : 'ok'
      return `<div class="srow"><div class="srow-text"><b>${WINDOW_NAMES[name] || name}</b><small>${done ? '' : resetText(w.resetAt) || 'リセットの時間はわからないよ'}</small></div>
        <div class="srow-ctl set-meter"><span class="u-bar"><i class="${tone}" style="width:${left == null ? 100 : left}%"></i></span><b>${label}</b></div></div>`
    }).join('')
    box.querySelector(`[data-who="${who}"]`).innerHTML = rows || `<div class="srow"><div class="srow-text"><small>${emptyText(who)}</small></div></div>`
  }
  box.querySelectorAll('[data-more]').forEach((b) => (b.onclick = () => window.api.openTerminal(b.dataset.more, 'usage')))
}

async function refreshUsage(force = false) {
  showUsage(await window.api.getUsage(force))
  usageAt = Date.now()
  showUsageAge()
}
refreshUsage()
setInterval(refreshUsage, 60 * 1000)   // 1分ごとに更新（残り時間のため）

// 「○分前に更新」
let usageAt = 0
function showUsageAge() {
  if (!usageAt) return
  const min = Math.floor((Date.now() - usageAt) / 60000)
  $('usageAge').textContent = min < 1 ? 'たった今更新' : `${min}分前に更新`
}
setInterval(showUsageAge, 20 * 1000)
$('usageNow').onclick = async () => {
  $('usageNow').disabled = true
  $('usageNow').classList.add('spinning')
  await refreshUsage(true).catch(() => {})
  $('usageNow').disabled = false
  $('usageNow').classList.remove('spinning')
}

// ===== モデルと使用量 =====
// 思考量の名前は、それぞれのアプリの画面と同じ言い方にする
const EFFORT_NAMES = {
  claude: { low: 'low', medium: 'medium', high: 'high', xhigh: 'xhigh', max: 'max' },          // Claude Code の /effort
  codex: { none: 'None', minimal: 'Minimal', low: 'Low', medium: 'Medium', high: 'High',
    xhigh: 'Extra High', max: 'Max', ultra: 'Ultra' },                                       // ChatGPT / Codex の画面
}

function modelName(who, id) {
  if (!id) return 'いつもの'
  return modelOptions?.[who]?.models.find((m) => m.id === id)?.name || id
}

function effortName(id, who) {
  return id ? EFFORT_NAMES[who]?.[id] || id : 'いつもの'
}

// そのモデルで選べる使用量
function effortsFor(who, model) {
  const o = modelOptions?.[who]
  if (!o) return []
  const m = o.models.find((x) => x.id === model)
  return m?.efforts?.length ? m.efforts : o.efforts
}

// セレクトに選択肢を入れる。今の値が一覧になくても消さない
function fillSelect(select, items, value, first) {
  select.replaceChildren(...first.map(([v, label]) => new Option(label, v)),
    ...items.map(([v, label]) => new Option(label, v)))
  if (value && ![...select.options].some((o) => o.value === value)) select.append(new Option(value, value))
  select.value = value ?? first[0][0]
}

function fillSettingsModels() {
  for (const select of document.querySelectorAll('[data-models]')) {
    const who = select.dataset.models
    const list = (modelOptions?.[who]?.models || []).map((m) => [m.id, m.name])
    fillSelect(select, list, defaults[select.dataset.key] || '', [['', 'いつもの（CLIの標準）']])
    select.onchange = () => fillSettingsEfforts(who)
  }
  for (const who of ['claude', 'codex']) fillSettingsEfforts(who)
}

function fillSettingsEfforts(who) {
  const select = document.querySelector(`[data-efforts="${who}"]`)
  if (!select) return
  const model = document.querySelector(`[data-models="${who}"]`)?.value
  const now = select.options.length ? select.value : defaults[select.dataset.key] || ''
  fillSelect(select, effortsFor(who, model).map((e) => [e, effortName(e, who)]), now, [['', 'いつもの']])
}

async function loadModelOptions(again = false) {
  try {
    modelOptions = await window.api.getModelOptions(again)
    fillSettingsModels()
  } catch {}
}
loadModelOptions()
$('reloadModels').onclick = async () => {
  $('reloadModels').disabled = true
  $('reloadModels').textContent = '取ってきてる…'
  await loadModelOptions(true)
  $('reloadModels').disabled = false
  $('reloadModels').textContent = 'モデル一覧を更新'
}

// ===== プロジェクトの追加・編成 =====
let projMode = 'new'     // new = 追加 / edit = 編成を変える
let projWhere = 'new'    // new = 新しく作る / old = 既存のフォルダ
let pickedFolder = null
let editProject = null

function setWhere(where) {
  projWhere = where
  document.querySelectorAll('.where-tab').forEach((t) => t.classList.toggle('on', t.dataset.where === where))
  $('whereNew').classList.toggle('hidden', where !== 'new')
  $('whereOld').classList.toggle('hidden', where !== 'old')
}
document.querySelectorAll('.where-tab').forEach((t) => (t.onclick = () => setWhere(t.dataset.where)))

// ===== 種類を選ぶカード（作るときだけ） =====
let projKind = 'dev'
$('projKinds').innerHTML = Object.entries(KINDS).map(([id, k]) =>
  `<button type="button" class="kind-pick" role="radio" data-kind="${id}" aria-checked="false">
    <span class="kind-icon" aria-hidden="true">${k.icon}</span><b>${k.name}</b><small>${k.desc}</small></button>`).join('')
function setKind(id) {
  projKind = id
  document.querySelectorAll('.kind-pick').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.kind === id)))
  if (!$('projBox').classList.contains('hidden')) renderZones()
}
$('projKinds').onclick = (event) => {
  const b = event.target.closest('.kind-pick')
  if (b) setKind(b.dataset.kind)
}

// ===== チームの編成（役割の場所にAIをドラッグ） =====
// projRoles = { build: 'claude', review: ['codex'], visual: ['gemini'] }
let projSaved = { team: {} }
let projRoles = { build: null, review: [], visual: [] }
let dragWho = null       // ドラッグ中のAI
let dragFrom = null      // どこから持ってきたか（パレットなら null）

function aiIconHtml(who) {
  if (agentIcons?.[who]) return `<span class="pa-icon has-icon"><img src="${agentIcons[who]}" alt=""></span>`
  const color = '#' + PEOPLE[who].color.toString(16).padStart(6, '0')
  return `<span class="pa-icon" style="--c:${color}">${PEOPLE[who].name[0]}</span>`
}

const usedInBox = () => [...new Set([projRoles.build, ...projRoles.review, ...projRoles.visual].filter(Boolean))]

// 役割にAIを入れる。作るは1人だけなので入れかえ。確認は何人でも
let projTouched = false   // 自分で編成をさわったか
function putRole(who, role, from = null) {
  if (aiReady[who] === false) return
  projTouched = true
  if (from && from !== role) takeRole(who, from)
  if (role === 'build') projRoles.build = who
  else if (!projRoles[role].includes(who)) projRoles[role].push(who)
  renderZones()
}
function takeRole(who, role) {
  projTouched = true
  if (role === 'build') { if (projRoles.build === who) projRoles.build = null }
  else projRoles[role] = projRoles[role].filter((x) => x !== who)
}

// 有料プランのみのAIにつける札
const paidTag = (who) => PEOPLE[who].paid ? '<span class="paid-tag" title="無料プランでは使えないよ">有料のみ</span>' : ''

function chipHtml(who, where) {
  const color = '#' + PEOPLE[who].color.toString(16).padStart(6, '0')
  const bad = aiReady[who] === false
  const remove = where ? `<span class="chip-x" role="button" tabindex="-1" aria-label="${PEOPLE[who].name} を外す" data-remove="${where}">×</span>` : ''
  return `<button type="button" class="ai-chip${bad ? ' bad' : ''}" draggable="${!bad}" data-who="${who}" data-from="${where || ''}" style="--c:${color}">
    ${aiIconHtml(who)}<span class="chip-name">${PEOPLE[who].name}</span>${where ? '' : paidTag(who)}${remove}</button>`
}

function renderZones() {
  const box = $('projBox')
  if (!box || box.classList.contains('hidden') && !$('teamRows').children.length) return
  const k = KINDS[projKind] || KINDS.dev
  for (const zone of document.querySelectorAll('#roleZones .zone')) {
    zone.querySelector('.zone-name').textContent = k.jobs[zone.dataset.role]
  }
  // パレット（使えないAIは灰色で「設定を開く」）
  const used = usedInBox()
  $('aiPalette').innerHTML = AGENTS.map((who) => {
    const state = aiReady[who] === null ? '確認中…' : aiReady[who] === false ? 'まだ使えない' : used.includes(who) ? '編成中' : ''
    return `<div class="pal-item${used.includes(who) ? ' used' : ''}">${chipHtml(who, null)}<small>${state}</small>${
      aiReady[who] === false ? `<button type="button" class="pal-setting" data-setting="${who}">設定を開く</button>` : ''}</div>`
  }).join('')
  const fill = (role, list) => {
    const drop = document.querySelector(`.zone-drop[data-role="${role}"]`)
    drop.innerHTML = list.length ? list.map((who) => chipHtml(who, role)).join('')
      : `<p class="zone-empty">${role === 'build' ? 'ここに1人入れてね' : 'ここに入れる（いなくてもOK）'}</p>`
  }
  fill('build', projRoles.build ? [projRoles.build] : [])
  fill('review', projRoles.review)
  fill('visual', projRoles.visual)
  renderTeamSet()
}

// ドラッグ
$('projBox').addEventListener('dragstart', (event) => {
  const chip = event.target.closest('.ai-chip')
  if (!chip || chip.classList.contains('bad')) return event.preventDefault()
  dragWho = chip.dataset.who
  dragFrom = chip.dataset.from || null
  event.dataTransfer.setData('text/plain', dragWho)
  event.dataTransfer.effectAllowed = 'copyMove'
  chip.classList.add('dragging')
  document.querySelectorAll('#roleZones .zone').forEach((z) => z.classList.add('can-drop'))
})
$('projBox').addEventListener('dragend', (event) => {
  event.target.closest?.('.ai-chip')?.classList.remove('dragging')
  document.querySelectorAll('#roleZones .zone').forEach((z) => z.classList.remove('can-drop', 'over'))
  dragWho = dragFrom = null
})
for (const zone of document.querySelectorAll('#roleZones .zone')) {
  zone.addEventListener('dragover', (event) => {
    if (!dragWho) return
    event.preventDefault()
    zone.classList.add('over')
  })
  zone.addEventListener('dragleave', (event) => { if (!zone.contains(event.relatedTarget)) zone.classList.remove('over') })
  zone.addEventListener('drop', (event) => {
    event.preventDefault()
    zone.classList.remove('over')
    if (dragWho) putRole(dragWho, zone.dataset.role, dragFrom)
  })
}
// 役割の外（パレット）に落としたら、その役割から外す
$('aiPalette').addEventListener('dragover', (event) => { if (dragFrom) event.preventDefault() })
$('aiPalette').addEventListener('drop', (event) => {
  event.preventDefault()
  if (dragWho && dragFrom) { takeRole(dragWho, dragFrom); renderZones() }
})

// クリックでも入れられる（どこに入れるかのメニュー）
function closeChipMenu() { $('chipMenu').classList.add('hidden') }
$('projBox').addEventListener('click', (event) => {
  const x = event.target.closest('[data-remove]')
  if (x) {
    const who = x.closest('.ai-chip').dataset.who
    takeRole(who, x.dataset.remove)
    renderZones()
    return
  }
  const set = event.target.closest('[data-setting]')
  if (set) {
    $('projBox').classList.add('hidden')
    openAiSetting(set.dataset.setting)
    return
  }
  const pick = event.target.closest('[data-put]')
  if (pick) {
    putRole($('chipMenu').dataset.who, pick.dataset.put)
    closeChipMenu()
    return
  }
  const chip = event.target.closest('#aiPalette .ai-chip')
  if (!chip) return closeChipMenu()
  const who = chip.dataset.who
  if (aiReady[who] === false) { $('projBox').classList.add('hidden'); openAiSetting(who); return }
  const k = KINDS[projKind] || KINDS.dev
  const menu = $('chipMenu')
  menu.dataset.who = who
  menu.innerHTML = `<p>${PEOPLE[who].name} を…</p>` + ['build', 'review', 'visual'].map((role) =>
    `<button type="button" role="menuitem" data-put="${role}" class="put-${role}">${k.jobs[role]} に入れる</button>`).join('')
  const card = $('projBox').querySelector('.modal-card')
  const r = chip.getBoundingClientRect()
  const c = card.getBoundingClientRect()
  menu.style.left = (r.left - c.left) + 'px'
  menu.style.top = (r.bottom - c.top + card.scrollTop + 6) + 'px'
  menu.classList.remove('hidden')
  menu.querySelector('button').focus()
})

// AIごとの設定（人数・モデル・思考量）。編成に入っているAIだけ
function renderTeamSet() {
  const used = usedInBox()
  const rows = $('teamRows')
  // 前に選んだ値は残す
  const keep = {}
  for (const row of rows.querySelectorAll('.pa-row')) {
    keep[row.dataset.agent] = {
      count: row.querySelector('.count').value, model: row.querySelector('.model').value,
      effort: row.querySelector('.effort')?.value,
    }
  }
  const k = KINDS[projKind] || KINDS.dev
  rows.replaceChildren(...used.map((who) => {
    const old = keep[who]
    const row = document.createElement('div')
    row.className = 'team-row pa-row open' + (old ? '' : ' enter')
    row.dataset.agent = who
    const mine = ['build', 'review', 'visual'].filter((role) => role === 'build' ? projRoles.build === who : projRoles[role].includes(who))
    const efforts = (modelOptions?.[who]?.efforts || []).length > 0
    row.innerHTML = `
      <div class="pa-head">${aiIconHtml(who)}
        <div class="pa-text"><b>${PEOPLE[who].name}</b><small class="pa-state">${mine.map((r) => k.jobs[r]).join('・')} 担当</small></div>
      </div>
      <div class="pa-more"><div class="pa-inner">
        <label>人数 <select class="count"></select></label>
        <label>モデル <select class="model"></select></label>
        ${efforts ? '<label>思考量 <select class="effort"></select></label>' : '<div class="none">思考量の設定なし</div>'}
      </div></div>`
    const count = row.querySelector('.count')
    fillSelect(count, [['2', '2人'], ['3', '3人']], old?.count || String(Math.max(1, projSaved.team?.[who] || 1)), [['1', '1人']])
    const model = row.querySelector('.model')
    const list = (modelOptions?.[who]?.models || []).map((m) => [m.id, m.name])
    fillSelect(model, list, old?.model ?? projSaved[who + 'Model'] ?? '__default', [
      ['__default', `標準（${modelName(who, defaults[who + 'Model']) || 'いつもの'}）`],
      ['', 'いつもの（CLIの標準）'],
    ])
    const effort = row.querySelector('.effort')
    const fillEffort = () => {
      if (!effort) return
      const pick = model.value === '__default' ? defaults[who + 'Model'] : model.value
      const was = effort.options.length ? effort.value : old?.effort ?? projSaved[who + 'Effort'] ?? '__default'
      fillSelect(effort, effortsFor(who, pick).map((e) => [e, effortName(e, who)]), was, [
        ['__default', `標準（${effortName(defaults[who + 'Effort'], who)}）`],
        ['', 'いつもの'],
      ])
    }
    fillEffort()
    model.onchange = fillEffort
    return row
  }))
  if (!used.length) rows.innerHTML = '<p class="hint">まだだれも編成に入っていないよ</p>'
}

function makeTeamRows(saved, project) {
  projSaved = saved
  const r = project ? projectRoles(project) : { build: roles.build, review: [roles.review], visual: [roles.visual] }
  projRoles = { build: r.build, review: [...r.review], visual: [...r.visual] }
  projTouched = false
  $('teamRows').replaceChildren()
  renderZones()
}

// ログインの確認が終わったら、パレットの見た目を合わせる
function renderProjAi() {
  if ($('projBox').classList.contains('hidden')) return
  // 新しく作るときは、はじめの編成から「まだ使えないAI」を外しておく
  if (projMode === 'new' && !projTouched) {
    const ok = (who) => aiReady[who] !== false
    projRoles.review = projRoles.review.filter(ok)
    projRoles.visual = projRoles.visual.filter(ok)
    if (projRoles.build && !ok(projRoles.build)) projRoles.build = AGENTS.find((who) => aiReady[who] === true) || null
  }
  renderZones()
}

function readTeamRows() {
  const values = { team: {}, roles: { ...projRoles } }
  for (const row of $('teamRows').querySelectorAll('.pa-row')) {
    const who = row.dataset.agent
    values.team[who] = Number(row.querySelector('.count').value)
    values[who + 'Model'] = row.querySelector('.model').value
    const effort = row.querySelector('.effort')
    if (effort) values[who + 'Effort'] = effort.value
  }
  values.kind = projKind
  return values
}

async function openProjBox(mode, project = null) {
  projMode = mode
  editProject = project
  pickedFolder = null
  $('projMsg').textContent = ''
  $('projName').value = ''
  $('projPicked').textContent = 'まだ選ばれてないよ'
  $('projWhere').classList.toggle('hidden', mode !== 'new')
  $('projTitle').textContent = mode === 'new' ? 'プロジェクトを追加' : project.name + ' の編成とモデル'
  $('projSave').textContent = mode === 'new' ? '作成' : '保存'
  setWhere('new')
  setKind(project?.kind || 'dev')
  $('projKindNow').classList.add('hidden')
  // 作業中は種類を変えられない
  const busy = Boolean(project && project === active)
  document.querySelectorAll('.kind-pick').forEach((b) => (b.disabled = busy))
  try { $('projHome').textContent = (await window.api.projectsHome()).replace(/^\/Users\/[^/]+/, '~') } catch {}
  try { defaults = await window.api.getSettings() } catch {}
  const saved = project ? await window.api.getProjectSettings(project.folder) : { team: {} }
  $('projBox').classList.remove('hidden')
  makeTeamRows(saved, project)
  checkAccounts()   // ログインしているか、もう一回確かめる
  if (mode === 'new') $('projName').focus()
}

$('projPick').onclick = async () => {
  const folder = await window.api.pickFolder()
  if (!folder) return
  pickedFolder = folder
  $('projPicked').textContent = folder
}
$('projCancel').onclick = () => $('projBox').classList.add('hidden')
$('teamBtn').onclick = () => current && openProjBox('edit', current)

$('projSave').onclick = async () => {
  const button = $('projSave')
  const values = readTeamRows()
  if (!values.roles.build) {
    $('projMsg').textContent = '❌ 「' + (KINDS[projKind] || KINDS.dev).jobs.build + '」に1人入れてね'
    return
  }
  const notReady = usedInBox().filter((who) => aiReady[who] === false)
  if (notReady.length && projMode === 'new') {
    $('projMsg').textContent = `❌ ${notReady.map((who) => PEOPLE[who].name).join('・')} はまだ使えないよ。外すか、設定でログインしてね`
    return
  }
  button.disabled = true
  $('projMsg').textContent = ''
  try {
    if (projMode === 'edit') {
      if (!await window.api.saveProjectSettings(editProject.folder, values)) throw new Error('保存できなかったよ')
      const now = await window.api.getProjectSettings(editProject.folder)
      editProject.team = now.team
      editProject.roles = now.roles
      if (now.kind !== (editProject.kind || 'dev')) {
        editProject.kind = now.kind
        editProject.siteFresh = false
        renderKind(editProject)
        applyKind(editProject, true)
        renderStep(editProject)
      }
      renderProjectTeam(editProject)
      if (editProject === current) { office?.setTeam(editProject.team); renderAppearance() }
      renderSummary(editProject)
      $('projBox').classList.add('hidden')
      return
    }

    // 追加：新しく作る or 既存のフォルダ
    let folder = pickedFolder
    if (projWhere === 'new') {
      const r = await window.api.createProject($('projName').value)
      if (!r.ok) throw new Error(r.error)
      folder = r.folder
    }
    if (!folder) throw new Error('フォルダを選んでね')
    if (projects.has(folder)) throw new Error('このフォルダは登録済みだよ')
    if (!await window.api.saveProjects([...projects.keys(), folder])) throw new Error('プロジェクトを保存できなかったよ')
    await window.api.saveProjectSettings(folder, values)
    const project = addProject(folder)
    const made = await window.api.getProjectSettings(folder)
    project.team = made.team
    project.roles = made.roles
    project.kind = made.kind
    renderKind(project)
    renderProjectTeam(project)
    $('projBox').classList.add('hidden')
    openProject(project)
  } catch (error) {
    $('projMsg').textContent = '❌ ' + error.message
  } finally {
    button.disabled = false
  }
}
$('projName').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('projSave').click() })


// ===== ⋯ のメニュー =====
function closeMenus() {
  document.querySelectorAll('.more-menu').forEach((menu) => menu.classList.add('hidden'))
  document.querySelectorAll('.more-btn').forEach((btn) => btn.setAttribute('aria-expanded', 'false'))
}
document.addEventListener('click', closeMenus)
document.addEventListener('keydown', (event) => { if (event.key === 'Escape') closeMenus() })

// ===== プロジェクトの名前の変更 =====
let renaming = null

function askRename(project) {
  if (project === active) {
    $('menuMessage').textContent = '作業中は名前を変えられないよ。終わってからにしてね。'
    return
  }
  renaming = project
  $('renameInput').value = project.name
  $('renameMsg').textContent = ''
  $('renameBox').classList.remove('hidden')
  $('renameInput').focus()
  $('renameInput').select()
}

$('renameCancel').onclick = () => $('renameBox').classList.add('hidden')
$('renameInput').addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.isComposing) $('renameGo').click()   // 変換中のEnterは無視
})
$('renameGo').onclick = async () => {
  const project = renaming
  if (!project) return
  $('renameGo').disabled = true
  try {
    const old = project.folder
    const r = await window.api.renameProject(old, $('renameInput').value)
    if (!r.ok) throw new Error(r.error)
    if (r.folder !== old) moveProject(project, old, r.folder)
    $('renameBox').classList.add('hidden')
    $('menuMessage').textContent = `名前を「${project.name}」に変えたよ。`
    renaming = null
  } catch (error) {
    $('renameMsg').textContent = '❌ ' + error.message
  } finally {
    $('renameGo').disabled = false
  }
}

// フォルダの場所が変わったので、覚えているものを全部つけかえる
function moveProject(project, old, folder) {
  project.folder = folder
  project.name = folder.split('/').filter(Boolean).at(-1) || folder
  // 一覧の順番はそのまま
  const list = [...projects.entries()].map(([key, value]) => (key === old ? [folder, value] : [key, value]))
  projects.clear()
  for (const [key, value] of list) projects.set(key, value)
  try {
    const saved = localStorage.getItem('ai-team-project:' + old)
    if (saved) localStorage.setItem('ai-team-project:' + folder, saved)
    localStorage.removeItem('ai-team-project:' + old)
  } catch {}
  for (const n of notes) if (n.folder === old) n.folder = folder
  saveNotes()
  renderBell()
  const entry = project.entry
  entry.querySelector('h2').textContent = project.name
  entry.querySelector('.project-path').textContent = folder
  entry.querySelector('.project-path').title = folder
  entry.querySelector('.project-open').setAttribute('aria-label', project.name + 'のプロジェクト詳細')
}

// ===== プロジェクトの削除 =====
let deleting = null

async function askDelete(project) {
  if (project === active) {
    $('menuMessage').textContent = '作業中のプロジェクトは消せないよ。終わってからにしてね。'
    return
  }
  deleting = project
  const mine = await window.api.projectMadeByApp(project.folder)
  $('delTitle').textContent = `「${project.name}」を削除する？`
  $('delText').textContent = mine
    ? 'このプロジェクトはアプリで新しく作ったものだから、フォルダの中身もまとめてゴミ箱に入れるよ。\n（ゴミ箱を空にするまでは、Finder から戻せるよ）'
    : 'このプロジェクトは既存のフォルダだから、一覧から外すだけだよ。\nフォルダとファイルはそのまま残るよ。'
  $('delPath').textContent = project.folder
  $('delGo').textContent = mine ? 'ファイルごと削除' : '一覧から外す'
  $('delMsg').textContent = ''
  $('delBox').classList.remove('hidden')
  $('delCancel').focus()
}

$('delCancel').onclick = () => $('delBox').classList.add('hidden')
$('delGo').onclick = async () => {
  const project = deleting
  if (!project) return
  $('delGo').disabled = true
  try {
    const r = await window.api.deleteProject(project.folder)
    if (!r.ok) throw new Error(r.error)
    project.entry.remove()
    projects.delete(project.folder)
    renderSideProjects()
    try { localStorage.removeItem('ai-team-project:' + project.folder) } catch {}
    $('delBox').classList.add('hidden')
    $('menuMessage').textContent = r.trashed ? `「${project.name}」をゴミ箱に入れたよ。` : `「${project.name}」を一覧から外したよ（ファイルは残ってるよ）。`
  } catch (error) {
    $('delMsg').textContent = '❌ ' + error.message
  } finally {
    $('delGo').disabled = false
    deleting = null
  }
}


// ===== 🔔 お知らせ =====
const NOTE_ICONS = { approval: '✋', blocked: '⛔', done: '✅', error: '❌', limit: '⚠️' }
let notes = []
try { notes = JSON.parse(localStorage.getItem('ai-team-notes') || '[]').filter((n) => n.kind !== 'approval') } catch {}

function saveNotes() {
  try {
    // 許可の確認は、アプリを閉じると使えなくなるので保存しない
    localStorage.setItem('ai-team-notes', JSON.stringify(notes.filter((n) => n.kind !== 'approval').slice(0, 50)))
  } catch {}
}

function projectName(folder) {
  return projects.get(folder)?.name || folder?.split('/').filter(Boolean).at(-1) || ''
}

function noteTitle(n) {
  const who = PEOPLE[n.agent]?.name || ''
  if (n.reviewFix) return '修正しますか？'
  if (n.kind === 'mail-error') return '通知メールを送れなかったよ'
  if (n.kind === 'approval') return who + 'が「やっていい？」って聞いてるよ'
  if (n.kind === 'blocked') return who + 'が止められた操作があるよ'
  if (n.kind === 'done') return '依頼が終わったよ'
  if (n.kind === 'limit') return '修正の上限で止まったよ'
  return 'エラーで止まったよ'
}

// まだ見てないもの（答えてない確認もふくむ）の数
function unread() {
  return notes.filter((n) => (n.kind === 'approval' ? !n.answered : !n.read)).length
}

function addNote(n) {
  notes.unshift({ read: false, time: Date.now(), ...n })
  notes = notes.slice(0, 80)
  saveNotes()
  renderBell()
  renderApprovals()
  // アプリを見てないときは、Macの通知でも知らせる
  if (!document.hasFocus()) {
    try {
      const pop = new Notification(noteTitle(n), { body: (projectName(n.folder) + '\n' + (n.detail || '')).trim() })
      pop.onclick = () => { window.api.showWindow(); jumpTo(n) }
    } catch {}
  }
}

function answeredNote(id, allow) {
  const n = notes.find((x) => x.id === id)
  if (n) Object.assign(n, { answered: true, allow, read: true })
  renderBell()
  renderApprovals()
}

// ===== 作ったサイトを開くボタン =====
// サイト（index.html か「確認するページ」）が見つかったときだけ出す
async function renderSite(project, fresh = false) {
  if (project !== current) return
  const url = await window.api.findSite(project.folder, project.page || '')
  if (project !== current) return
  if (fresh && url) project.siteFresh = true   // できたばかりは黄色
  const k = kindOf(project)
  const btn = $('siteBtn')
  btn.textContent = k.open
  btn.classList.toggle('hidden', !url)
  btn.classList.toggle('fresh', Boolean(url && project.siteFresh))
  btn.title = url ? decodeURI(url.replace(/^file:\/\//, '')) + ' を開く' : ''
  // 脆弱性チェックの報告書があれば、そのまま直しに行けるボタン
  $('secFixBtn').classList.toggle('hidden', !url || project.kind !== 'security')
  // 文章・調べもの・報告書は、アプリの中で紙のように見られる
  const doc = DOC_KINDS.includes(project.kind)
  $('docBtn').classList.toggle('hidden', !doc)
  if (doc) btn.classList.add('hidden')   // 報告書やまとめは「〇〇を見る」1つにまとめる（中から Word・PDF にもできる）
  $('docBtn').textContent = project.kind === 'writing' ? '文章を見る' : project.kind === 'research' ? 'まとめを見る' : '報告書を見る'
  if (docOpen() && !doc) closeDoc()
}

$('docBtn').onclick = () => { if (current) openDoc(current) }

// 報告書の問題を、コード開発の流れで直す
$('secFixBtn').onclick = () => {
  if (!current || active) return
  $('request').value = 'セキュリティ報告書（AI Team の成果物/セキュリティ報告書.md）に書かれた問題を、危険度の高いものから順に直してください。直したものと、直さなかったもの（理由つき）を報告してください。'
  current.teamDraft = $('request').value
  start(null, true)
}

$('siteBtn').onclick = () => {
  if (!current) return
  current.siteFresh = false
  $('siteBtn').classList.remove('fresh')
  window.api.openSite(current.folder, current.page || '')
}

// 依頼が終わったときのお知らせ
function noteForEnd(project, step) {
  const kind = ['finish', 'half', 'single-finish'].includes(step) ? 'done' : step === 'limit' ? 'limit' : step === 'error' ? 'error' : ''
  if (!kind) return
  addNote({ id: 'end-' + Date.now(), kind, folder: project.folder, agent: project.agent || projectRoles(project).build,
    detail: project.request })
}

function renderBell() {
  const count = unread()
  $('bellCount').textContent = count > 99 ? '99+' : String(count)
  $('bellCount').classList.toggle('hidden', count === 0)
  window.api.setBadge(count)

  const list = $('bellList')
  if (!notes.length) {
    list.innerHTML = '<p class="bell-empty">お知らせはまだないよ</p>'
    return
  }
  list.replaceChildren(...notes.map((n) => {
    const item = document.createElement('div')
    const waitingNow = n.kind === 'approval' && !n.answered
    item.className = 'note' + ((n.kind === 'approval' ? !n.answered : !n.read) ? ' new' : '')
    const time = new Date(n.time)
    item.innerHTML = `
      <div class="note-icon">${NOTE_ICONS[n.kind] || '•'}</div>
      <div class="note-body">
        <div class="note-title"></div>
        <div class="note-sub"></div>
        <div class="note-detail"></div>
        <div class="note-btns"></div>
      </div>`
    item.querySelector('.note-title').textContent = noteTitle(n)
    item.querySelector('.note-sub').textContent =
      `${projectName(n.folder)} ・ ${time.getHours()}:${String(time.getMinutes()).padStart(2, '0')}` +
      (n.kind === 'approval' && n.answered ? (n.reviewFix ? (n.allow ? ' ・ 修正する' : ' ・ 修正しない') : (n.allow ? ' ・ 許可した' : ' ・ 拒否した')) : '')
    item.querySelector('.note-detail').textContent = n.detail || ''
    const btns = item.querySelector('.note-btns')
    if (waitingNow) btns.append(...approvalButtons(n))
    if (n.action === 'allow-safe-gemini') btns.append(allowGeminiButton())
    if (n.kind === 'blocked') btns.append(levelButton())
    item.onclick = (e) => {
      if (e.target.closest('button')) return
      jumpTo(n)
    }
    return item
  }))
}

function approvalButtons(n) {
  const yes = document.createElement('button')
  yes.className = 'main small'
  yes.textContent = n.reviewFix ? '修正する' : '許可'
  yes.onclick = () => window.api.answerApproval(n.id, true)
  const no = document.createElement('button')
  no.className = 'ghost small'
  no.textContent = n.reviewFix ? '修正しない' : '拒否'
  no.onclick = () => window.api.answerApproval(n.id, false)
  return [yes, no]
}

function allowGeminiButton() {
  const b = document.createElement('button')
  b.className = 'ghost small'
  b.textContent = '読むだけの安全なコマンドを許可する'
  b.title = 'git status/diff/log, ls, cat, grep, npm test などを Gemini の許可リストに入れるよ'
  b.onclick = async () => {
    b.disabled = true
    const r = await window.api.allowSafeGemini()
    b.textContent = r.ok ? `✅ ${r.added.length}個 許可したよ（次から止まりにくくなるよ）` : '❌ ' + r.error
  }
  return b
}

// ⚙️ 動き方（許可の範囲）を開くボタン
function levelButton() {
  const b = document.createElement('button')
  b.className = 'ghost small'
  b.textContent = '⚙️ 許可の範囲を変える'
  b.onclick = () => {
    $('bellPanel').classList.add('hidden')
    openSettings()
    openTab('work')
  }
  return b
}

// お知らせを押したら、そのプロジェクトのそのAIのところへ飛ぶ
function jumpTo(n) {
  n.read = true
  saveNotes()
  renderBell()
  $('bellPanel').classList.add('hidden')
  const project = projects.get(n.folder)
  if (!project) return
  if (current !== project) openProject(project)
  if (n.agent && inTeam(project, n.agent)) selectAgent(n.agent)
  renderApprovals()
  const box = cards[n.agent]?.approvals
  if (box?.firstChild) {
    box.scrollIntoView({ block: 'nearest' })
    box.classList.remove('flash')
    void box.offsetWidth
    box.classList.add('flash')
  }
}

// カードの中に、答えてない確認を出す
function renderApprovals() {
  for (const who of AGENTS) {
    const box = cards[who].approvals
    const mine = notes.filter((n) => n.kind === 'approval' && !n.answered && n.agent === who && n.folder === current?.folder)
    box.replaceChildren(...mine.map((n) => {
      const div = document.createElement('div')
      div.className = 'approval'
      div.innerHTML = '<b>✋ やっていい？</b><code></code><div class="approval-btns"></div>'
      if (n.reviewFix) div.querySelector('b').textContent = '修正しますか？'
      div.querySelector('code').textContent = n.detail
      div.querySelector('.approval-btns').append(...approvalButtons(n))
      return div
    }))
  }
}

$('bellBtn').onclick = (e) => {
  e.stopPropagation()
  $('bellPanel').classList.toggle('hidden')
  renderBell()
}
$('bellPanel').onclick = (e) => e.stopPropagation()
document.addEventListener('click', () => $('bellPanel').classList.add('hidden'))
$('bellClear').onclick = () => {
  for (const n of notes) if (n.kind !== 'approval' || n.answered) n.read = true
  saveNotes()
  renderBell()
}
renderBell()


// ===== 完了予定 =====
// 「⏱ 完了予定 16:20ごろ（あと12分）」
function etaText(eta) {
  const at = new Date(eta.at)
  const left = Math.round((eta.at - Date.now()) / 60000)
  const time = `${at.getHours()}:${String(at.getMinutes()).padStart(2, '0')}ごろ`
  if (left <= 0) return `⏱ 完了予定 ${time}（予定をすぎてるよ）`
  const howLong = left >= 60 ? `${Math.floor(left / 60)}時間${left % 60}分` : `${left}分`
  return `⏱ 完了予定 ${time}（あと${howLong}）`
}
// 残り時間を1分ごとに更新
setInterval(() => {
  if (current) for (const who of AGENTS) if (current.people[who].eta) renderAgent(who)
}, 30 * 1000)

// ===== アカウントのアイコン（Mac に入っている各アプリのアイコン） =====
window.api.agentIcons().then((icons) => {
  agentIcons = icons || {}
  for (const project of projects.values()) renderProjectTeam(project)
  for (const who of AGENTS) {
    if (!icons?.[who]) continue
    const face = $('acc-' + who)?.querySelector('.face')
    if (!face) continue
    const img = new Image()
    img.src = icons[who]
    img.alt = PEOPLE[who].name
    face.replaceChildren(img)
    face.classList.add('has-icon')
  }
}).catch(() => {})


// ===== サブ社員の様子（カードの上に出す） =====
function renderHelpers() {
  if (!current || !office) return
  for (const who of AGENTS) {
    const list = office.helpersOf(who)
    const box = cards[who].helpers
    const html = list.map((h) => {
      const mark = h.state === 'work' ? '<span class="h-dot work"></span>作業中' : h.state === 'done' ? '✓ できた' : '待機中'
      return `<div class="helper-row ${h.state}"><b></b><span class="h-state">${mark}</span><span class="h-doing"></span></div>`
    }).join('')
    if (box.dataset.html !== html + list.map((h) => h.doing).join('|')) {
      box.dataset.html = html + list.map((h) => h.doing).join('|')
      box.innerHTML = html
      box.querySelectorAll('.helper-row').forEach((row, i) => {
        row.querySelector('b').textContent = `${list[i].name}・${list[i].job}`
        row.querySelector('.h-doing').textContent = list[i].state === 'work' ? list[i].doing : ''
      })
    }
  }
}
setInterval(renderHelpers, 500)

// ここまで来たら画面はちゃんと動いている（main.js の「画面が開けなかったとき」のため）
window.api.ready?.()
