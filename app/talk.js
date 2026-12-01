// ===== ふつうのAIチャット（画面） =====
// 左メニューの「チャット」から開く。プロジェクトとは別の、1人のAIとの会話
const $ = (id) => document.getElementById(id)

const AIS = {
  claude: 'Claude', codex: 'Codex', gemini: 'Gemini', copilot: 'Copilot',
  cursor: 'Cursor', qwen: 'Qwen', kimi: 'Kimi',
}
const EFFORT_TEXT = {
  none: 'なし', minimal: 'ほんの少し', low: '少なめ', medium: 'ふつう', high: '多め', xhigh: 'かなり多め', max: '最大', ultra: '最大+',
}

let talks = []          // 全部のチャット
let now = null          // 開いているチャット
let models = null       // AIごとのモデル一覧（main からもらう）
let icons = {}          // AIのアイコン（Mac に入っているアプリのアイコン。なければ色の丸）
let help = {}           // app.js からもらう（leaveProject, closeSettings, setSideMenu, ready）
const live = {}         // チャットID → { text, doing }（返事を書いている途中）

try { talks = JSON.parse(localStorage.getItem('ai-crew-talks') || '[]') } catch {}
let pick = { who: 'claude', model: '', effort: '' }
try { pick = { ...pick, ...JSON.parse(localStorage.getItem('ai-crew-talk-pick') || '{}') } } catch {}

const save = () => {
  try { localStorage.setItem('ai-crew-talks', JSON.stringify(talks.slice(0, 200))) } catch {}
}
export const talkOpen = () => !$('talkView').classList.contains('hidden')

// ===== 開く・閉じる =====
export function initTalk(given) {
  help = given
  window.api.getModelOptions?.().then((m) => { models = m; renderPick() }).catch(() => {})
  window.api.agentIcons?.().then((i) => { icons = i || {}; renderPick(); renderList(); renderTalk() }).catch(() => {})
  window.api.onTalk?.(onTalk)
  $('talkNew').onclick = () => openTalk(null)
  $('sideTalk').onclick = () => openTalk(lastTalk())
  $('talkFind').oninput = renderList
  for (const b of $('modeSwitch').children) {
    b.onclick = () => (b.dataset.mode === 'talk' ? openTalk(lastTalk()) : closeTalk())
  }
  renderList()
  renderPick()
  // 前にチャットを開いていたら、チャットから始める
  if (localStorage.getItem('ai-crew-mode') === 'talk') openTalk(lastTalk())
}

// 最後に見ていたチャット（なければ新しいチャット）
function lastTalk() {
  const id = localStorage.getItem('ai-crew-talk-last')
  return talks.find((t) => t.id === id) || null
}
function setMode(mode) {
  try { localStorage.setItem('ai-crew-mode', mode) } catch {}
  $('sideTalk').toggleAttribute('aria-current', mode === 'talk')
  for (const b of $('modeSwitch').children) b.setAttribute('aria-selected', String(b.dataset.mode === mode))
}

export function openTalk(talk) {
  help.setSideMenu?.(false)
  help.closeSettings?.()
  help.leaveProject?.()
  now = talk
  $('projectMenu').classList.add('hidden')
  $('talkView').classList.remove('hidden')
  document.body.classList.add('talk-mode')
  if (talk) pick = { who: talk.who, model: talk.model, effort: talk.effort }
  try { localStorage.setItem('ai-crew-talk-last', talk?.id || '') } catch {}
  setMode('talk')
  renderTalk()
  renderPick()
  renderList()
  $('talkInput').focus()
}

export function closeTalk() {
  if (!talkOpen()) return
  $('talkView').classList.add('hidden')
  document.body.classList.remove('talk-mode')
  $('projectMenu').classList.remove('hidden')
  now = null
  setMode('project')
}

// ===== 左のチャット履歴（今日・昨日・…に分ける） =====
function dayGroup(time) {
  const day = 86400000
  const today = new Date().setHours(0, 0, 0, 0)
  if (time >= today) return '今日'
  if (time >= today - day) return '昨日'
  if (time >= today - 7 * day) return '7日以内'
  if (time >= today - 30 * day) return '30日以内'
  return 'それより前'
}

function renderList() {
  const list = $('talkList')
  const word = $('talkFind').value.trim().toLowerCase()
  const shown = talks.filter((t) => !word || (t.title || '').toLowerCase().includes(word) ||
    t.msgs.some((m) => m.text.toLowerCase().includes(word)))
  const rows = []
  let group = ''
  for (const t of shown) {
    const g = dayGroup(t.time || 0)
    if (g !== group) {
      group = g
      const p = document.createElement('p')
      p.className = 'talk-group'
      p.textContent = g
      rows.push(p)
    }
    const row = document.createElement('div')
    row.className = 'talk-row'
    const b = document.createElement('button')
    if (t === now) b.setAttribute('aria-current', 'page')
    b.innerHTML = '<span></span>'
    b.prepend(avatar(t.who, 'av-xs'))
    b.querySelector('span').textContent = t.title || '新しいチャット'
    b.title = t.title || ''
    b.onclick = () => openTalk(t)
    const del = document.createElement('button')
    del.className = 'side-talk-del'
    del.setAttribute('aria-label', `「${t.title}」を消す`)
    del.textContent = '×'
    del.onclick = () => {
      if (!confirm(`「${t.title || '新しいチャット'}」を消す？`)) return
      window.api.talkStop(t.id)
      talks = talks.filter((x) => x !== t)
      save()
      if (now === t) openTalk(null)
      else renderList()
    }
    row.append(b, del)
    rows.push(row)
  }
  if (!rows.length) {
    const p = document.createElement('p')
    p.className = 'talk-none'
    p.textContent = word ? '見つからなかったよ' : 'まだチャットはないよ'
    rows.push(p)
  }
  list.replaceChildren(...rows)
}

// タイトルをダブルクリックで名前を変える
function rename() {
  if (!now) return
  const title = $('talkTitle')
  const input = document.createElement('input')
  input.className = 'talk-title-edit'
  input.value = now.title
  title.replaceWith(input)
  input.focus()
  input.select()
  let ended = false
  const done = (keep) => {
    if (ended) return
    ended = true
    if (keep && input.value.trim() && now) { now.title = input.value.trim().slice(0, 60); save() }
    title.textContent = now?.title || '新しいチャット'
    input.replaceWith(title)
    renderList()
  }
  input.onkeydown = (e) => { if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false) }
  input.onblur = () => done(true)
}
$('talkTitle').ondblclick = rename

// ===== モデルと考える量のえらぶところ =====
const short = (name) => String(name || '').split('（')[0].trim()
function modelList(who) {
  return models?.[who]?.models || []
}
function effortList(who, model) {
  const m = modelList(who).find((x) => x.id === model)
  return m?.efforts?.length ? m.efforts : models?.[who]?.efforts || []
}
function modelText() {
  const m = modelList(pick.who).find((x) => x.id === pick.model)
  return pick.model ? short(m?.name || pick.model) : ''
}

function renderPick() {
  const btn = $('talkAi')
  btn.querySelector('.talk-avatar')?.remove()
  btn.prepend(avatar(pick.who, 'av-s'))
  btn.querySelector('b').textContent = AIS[pick.who]
  $('talkModel').classList.toggle('hidden', !modelList(pick.who).length)
  $('talkModel').querySelector('b').textContent = modelText() || 'いつもの'
  const efforts = effortList(pick.who, pick.model)
  if (pick.effort && !efforts.includes(pick.effort)) pick.effort = ''
  $('talkEffort').classList.toggle('hidden', !efforts.length)
  $('talkEffort').querySelector('b').textContent = pick.effort ? EFFORT_TEXT[pick.effort] || pick.effort : 'いつもの'
}

function remember() {
  try { localStorage.setItem('ai-crew-talk-pick', JSON.stringify(pick)) } catch {}
  if (now) Object.assign(now, pick), save()
  renderPick()
  renderList()
}

function openMenu(button, items) {
  closeMenu()
  const menu = document.createElement('div')
  menu.className = 'talk-menu'
  menu.setAttribute('role', 'menu')
  for (const it of items) {
    if (it.head) {
      const h = document.createElement('p')
      h.className = 'talk-menu-head'
      h.innerHTML = '<span></span><small></small>'
      h.querySelector('span').textContent = it.head
      h.querySelector('small').textContent = it.note || ''
      menu.append(h)
      continue
    }
    const b = document.createElement('button')
    b.setAttribute('role', 'menuitemradio')
    b.setAttribute('aria-checked', String(!!it.on))
    b.innerHTML = '<span></span><small></small>'
    if (it.who) { b.prepend(avatar(it.who, 'av-s')); b.classList.add('with-icon') }
    b.querySelector('span').textContent = it.label
    b.querySelector('small').textContent = it.sub || ''
    b.onclick = () => { closeMenu(); it.go() }
    menu.append(b)
  }
  button.parentElement.append(menu)
  button.setAttribute('aria-expanded', 'true')
  menu.querySelector('[aria-checked="true"]')?.scrollIntoView({ block: 'nearest' })
  ;(menu.querySelector('[aria-checked="true"]') || menu.querySelector('button'))?.focus()
}
function closeMenu() {
  document.querySelectorAll('.talk-menu').forEach((m) => m.remove())
  document.querySelectorAll('.talk-pill[aria-expanded="true"]').forEach((b) => b.setAttribute('aria-expanded', 'false'))
}
document.addEventListener('click', (e) => { if (!e.target.closest('.talk-pill, .talk-menu')) closeMenu() })
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu() })

// 1. AIの種類
$('talkAi').onclick = () => {
  if ($('talkAi').getAttribute('aria-expanded') === 'true') return closeMenu()
  const ready = help.ready?.() || {}
  // 使えるAIを上に
  const order = Object.keys(AIS).sort((a, b) => (ready[b] === true) - (ready[a] === true))
  const items = [{ head: 'AI' }]
  for (const who of order) {
    items.push({ who, label: AIS[who], sub: ready[who] === false ? '未連携' : '', on: pick.who === who,
      go: () => { if (who !== pick.who) pick = { who, model: '', effort: '' }; remember() } })
  }
  openMenu($('talkAi'), items)
}

// 2. そのAIのモデル
$('talkModel').onclick = () => {
  if ($('talkModel').getAttribute('aria-expanded') === 'true') return closeMenu()
  const items = [{ head: AIS[pick.who] + ' のモデル' },
    { label: 'いつもの', sub: 'CLIの標準', on: !pick.model, go: () => { pick.model = ''; remember() } }]
  for (const m of modelList(pick.who)) {
    const name = String(m.name || m.id)
    items.push({ label: short(name), sub: name.match(/（(.+)）/)?.[1] || '', on: pick.model === m.id, go: () => { pick.model = m.id; remember() } })
  }
  openMenu($('talkModel'), items)
}

// 3. 使用量
$('talkEffort').onclick = () => {
  if ($('talkEffort').getAttribute('aria-expanded') === 'true') return closeMenu()
  const items = [{ head: '使用量（多いほどじっくり考えるけど、遅くなって使用量も増える）' },
    { label: 'いつもの', sub: 'CLIの標準', on: !pick.effort, go: () => { pick.effort = ''; remember() } }]
  for (const e of effortList(pick.who, pick.model)) {
    items.push({ label: EFFORT_TEXT[e] || e, sub: e, on: pick.effort === e, go: () => { pick.effort = e; remember() } })
  }
  openMenu($('talkEffort'), items)
}

// ===== 会話を出す =====
function renderTalk() {
  const feed = $('talkFeed')
  feed.replaceChildren()
  const empty = !now || !now.msgs.length
  $('talkView').classList.toggle('talk-empty', empty)
  $('talkTitle').textContent = now?.title || '新しいチャット'
  if (!empty) for (const m of now.msgs) feed.append(msgBox(m))
  if (now && live[now.id]) feed.append(liveBox())
  renderSend()
  feed.scrollTop = feed.scrollHeight
}

// AIのアイコン（アプリのアイコンがあればそれ、なければ色の丸に頭文字）
function avatar(who, size = '') {
  const a = document.createElement('i')
  a.className = 'talk-avatar' + (size ? ' ' + size : '')
  if (icons[who]) {
    a.classList.add('has-icon')
    const img = document.createElement('img')
    img.src = icons[who]
    img.alt = ''
    a.append(img)
  } else {
    a.style.background = `var(--${who})`
    a.textContent = (AIS[who] || '?').slice(0, who === 'codex' ? 2 : 1)
  }
  return a
}

function aiHead(who, model) {
  const head = document.createElement('div')
  head.className = 'talk-ai-head'
  const name = document.createElement('b')
  name.textContent = AIS[who] || who
  const sub = document.createElement('small')
  const m = modelList(who).find((x) => x.id === model)
  sub.textContent = model ? short(m?.name || model) : ''
  head.append(avatar(who), name, sub)
  return head
}

function msgBox(m) {
  const box = document.createElement('div')
  if (m.role === 'me') {
    box.className = 'talk-msg me'
    const bubble = document.createElement('div')
    bubble.className = 'talk-bubble'
    bubble.textContent = m.text
    box.append(bubble)
    return box
  }
  box.className = 'talk-msg ai' + (m.error ? ' bad' : '')
  const body = document.createElement('div')
  body.className = 'talk-text'
  if (m.error) body.textContent = m.text
  else body.innerHTML = markdown(m.text)
  const acts = document.createElement('div')
  acts.className = 'talk-acts'
  if (!m.error) {
    const copy = document.createElement('button')
    copy.textContent = 'コピー'
    copy.onclick = async () => {
      try { await navigator.clipboard.writeText(m.text); copy.textContent = 'コピーした' } catch { copy.textContent = 'コピーできなかった' }
      setTimeout(() => (copy.textContent = 'コピー'), 1400)
    }
    acts.append(copy)
  }
  if (now && m === now.msgs[now.msgs.length - 1]) {
    const again = document.createElement('button')
    again.textContent = m.error ? 'もう一度' : '作り直す'
    again.onclick = () => redo()
    acts.append(again)
  }
  box.append(aiHead(m.who, m.model), body, acts)
  wireLinks(body)
  return box
}

function liveBox() {
  const l = live[now.id]
  const box = document.createElement('div')
  box.className = 'talk-msg ai live'
  box.id = 'talkLive'
  const body = document.createElement('div')
  body.className = 'talk-text'
  if (l.text) body.innerHTML = markdown(l.text)
  const wait = document.createElement('div')
  wait.className = 'talk-wait'
  wait.innerHTML = '<i></i><i></i><i></i><span></span>'
  wait.querySelector('span').textContent = l.doing || (l.text ? '' : '考えてる…')
  box.append(aiHead(l.who, l.model), body, wait)
  wireLinks(body)
  return box
}

function renderLive() {
  if (!now) return
  const feed = $('talkFeed')
  const near = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 120
  $('talkLive')?.remove()
  if (live[now.id]) feed.append(liveBox())
  if (near) feed.scrollTop = feed.scrollHeight
}

function renderSend() {
  const going = now && live[now.id]
  $('talkSend').classList.toggle('hidden', !!going)
  $('talkStop').classList.toggle('hidden', !going)
  $('talkSend').disabled = !$('talkInput').value.trim()
}

// ===== 送る =====
function newTalk(first) {
  const t = {
    id: 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    title: first.replace(/\s+/g, ' ').slice(0, 30),
    ...pick,
    msgs: [],
    time: Date.now(),
  }
  talks.unshift(t)
  return t
}

async function ask(talk, text, history) {
  live[talk.id] = { text: '', doing: '', who: talk.who, model: talk.model }
  if (talk === now) renderTalk()
  const r = await window.api.talkSend({ id: talk.id, who: talk.who, model: talk.model, effort: talk.effort, history, text })
    .catch((e) => ({ ok: false, error: e.message }))
  if (!r.ok) finish(talk.id, 'fail', r.error || '送れなかったよ')
}

function sendNow() {
  const text = $('talkInput').value.trim()
  if (!text || (now && live[now.id])) return
  if (!now) now = newTalk(text)
  else {
    Object.assign(now, pick)
    // 前に失敗した返事は、会話の流れから外す
    while (now.msgs.length && now.msgs[now.msgs.length - 1].error) now.msgs.pop()
  }
  const history = now.msgs.filter((m) => !m.error).map((m) => ({ role: m.role, text: m.text }))
  now.msgs.push({ role: 'me', text, time: Date.now() })
  now.time = Date.now()
  talks = [now, ...talks.filter((t) => t !== now)]
  try { localStorage.setItem('ai-crew-talk-last', now.id) } catch {}
  save()
  $('talkInput').value = ''
  fit()
  renderList()
  ask(now, text, history)
}

// 最後の返事を作り直す（失敗したときの「もう一度」も）
function redo() {
  if (!now || live[now.id]) return
  Object.assign(now, pick)
  if (now.msgs[now.msgs.length - 1]?.role === 'ai') now.msgs.pop()
  const last = now.msgs[now.msgs.length - 1]
  if (!last || last.role !== 'me') return renderTalk()
  const history = now.msgs.slice(0, -1).filter((m) => !m.error).map((m) => ({ role: m.role, text: m.text }))
  save()
  ask(now, last.text, history)
}

function finish(id, type, text) {
  const l = live[id]
  const talk = talks.find((t) => t.id === id)
  delete live[id]
  if (talk && l) {
    if (type === 'done') talk.msgs.push({ role: 'ai', who: l.who, model: l.model, text, time: Date.now() })
    else if (type === 'stopped' && l.text.trim()) talk.msgs.push({ role: 'ai', who: l.who, model: l.model, text: l.text.trim() + '\n\n（とちゅうで止めたよ）', time: Date.now() })
    else if (type === 'fail') talk.msgs.push({ role: 'ai', who: l.who, model: l.model, text, error: true, time: Date.now() })
    save()
  }
  if (talk === now) renderTalk()
}

function onTalk({ id, type, text }) {
  const l = live[id]
  if (!l) return
  if (type === 'delta') { l.text += text; l.doing = '' }
  else if (type === 'set') { l.text = text; l.doing = '' }
  else if (type === 'doing') l.doing = text
  else return finish(id, type, text)
  if (now?.id === id) renderLive()
}

$('talkSend').onclick = sendNow
$('talkStop').onclick = () => now && window.api.talkStop(now.id)
$('talkInput').addEventListener('keydown', (e) => {
  // Enter で送る（Shift+Enter で改行。日本語の変換中は送らない）
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
    e.preventDefault()
    sendNow()
  }
})
function fit() {
  const box = $('talkInput')
  box.style.height = 'auto'
  box.style.height = Math.min(box.scrollHeight, 220) + 'px'
  renderSend()
}
$('talkInput').addEventListener('input', fit)
$('talkStarters').addEventListener('click', (e) => {
  const b = e.target.closest('button')
  if (!b) return
  $('talkInput').value = b.dataset.say
  fit()
  $('talkInput').focus()
})

// ===== かんたんな Markdown =====
function esc(t) {
  return t.replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';')
}
function inline(t) {
  return esc(t)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/(^|[^*])\*([^*\s][^*]*?)\*/g, '$1<i>$2</i>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>')
}
export function markdown(text) {
  const out = []
  const lines = String(text || '').split('\n')
  let list = ''   // 'ul' か 'ol'
  let para = []
  const endPara = () => { if (para.length) out.push('<p>' + para.map(inline).join('<br>') + '</p>'); para = [] }
  const endList = () => { if (list) out.push(`</${list}>`); list = '' }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const fence = line.match(/^\s*```(\S*)/)
    if (fence) {
      endPara(); endList()
      const code = []
      while (++i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i])
      out.push(`<div class="talk-code"><div class="talk-code-head"><span>${esc(fence[1] || 'コード')}</span><button type="button" data-copy>コピー</button></div><pre><code>${esc(code.join('\n'))}</code></pre></div>`)
      continue
    }
    const head = line.match(/^(#{1,4})\s+(.*)/)
    const ul = line.match(/^\s*[-*•]\s+(.*)/)
    const ol = line.match(/^\s*\d+[.)]\s+(.*)/)
    if (head) { endPara(); endList(); out.push(`<h${Math.min(4, head[1].length + 1)}>${inline(head[2])}</h${Math.min(4, head[1].length + 1)}>`) }
    else if (ul || ol) {
      endPara()
      const kind = ul ? 'ul' : 'ol'
      if (list !== kind) { endList(); out.push(`<${kind}>`); list = kind }
      out.push(`<li>${inline((ul || ol)[1])}</li>`)
    } else if (/^\s*(---|\*\*\*)\s*$/.test(line)) { endPara(); endList(); out.push('<hr>') }
    else if (/^\s*>\s?/.test(line)) { endPara(); endList(); out.push(`<blockquote>${inline(line.replace(/^\s*>\s?/, ''))}</blockquote>`) }
    else if (!line.trim()) { endPara(); endList() }
    else { endList(); para.push(line) }
  }
  endPara(); endList()
  return out.join('')
}

// リンクはブラウザで開く。コードのコピー
function wireLinks(box) {
  for (const a of box.querySelectorAll('a')) {
    a.onclick = (e) => { e.preventDefault(); window.api.openUrl(a.href) }
  }
  for (const b of box.querySelectorAll('[data-copy]')) {
    b.onclick = async () => {
      try { await navigator.clipboard.writeText(b.closest('.talk-code').querySelector('code').textContent); b.textContent = 'コピーした' } catch {}
      setTimeout(() => (b.textContent = 'コピー'), 1400)
    }
  }
}
