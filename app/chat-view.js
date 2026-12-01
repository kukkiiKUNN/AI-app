// チャットの見た目：3D のかわりに、AI たちの発言やログをチャットのように流す
// 設定 → 外観 →「画面の見た目」で、3Dオフィスとチャットを切りかえる
import { PEOPLE } from './office.js'

const $ = (id) => document.getElementById(id)
const short = { claude: 'C', codex: 'Cx', gemini: 'G', copilot: 'Co', cursor: 'Cu', qwen: 'Q', kimi: 'K' }
const clock = (t) => new Date(t).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })

let shown = null   // 今チャットに出しているプロジェクト
let lastWho = ''   // 最後に出した発言の人（つづけて同じ人なら、名前を出さない）
let helpers = {}   // app.js からもらう：役割の名前や、チームにいるかどうか

export const isChat = () => document.body.classList.contains('chat-mode')

export function setView(mode, help) {
  if (help) helpers = help
  const chat = mode === 'chat'
  document.body.classList.toggle('chat-mode', chat)
  // 「作ったものを開く」「編成」のボタンは、チャットでは上のバーの中に入れる（メンバーと重ならないように）
  const acts = document.querySelector('.stage-acts')
  if (chat) $('chatActs').append(acts)
  else document.querySelector('.stage-col').prepend(acts)
}

// アイコン（AIの色の丸に、短い名前）
function face(who) {
  const f = document.createElement('div')
  f.className = 'chat-face'
  f.style.setProperty('--c', '#' + PEOPLE[who].color.toString(16).padStart(6, '0'))
  f.textContent = short[who] || who[0].toUpperCase()
  return f
}

// ===== 全部かきなおす（プロジェクトを開いたとき・見た目を切りかえたとき）=====
export function chatRender(project) {
  shown = project
  lastWho = ''
  $('chatFeed').replaceChildren()
  if (!(project.chat || []).length) $('chatFeed').append(emptyState(project))
  for (const m of project.chat || []) chatAdd(project, m, false)
  chatPeople(project)
  scrollDown(true)
}

// ===== 1つ足す =====
export function chatAdd(project, m, follow = true) {
  if (project !== shown) return
  const feed = $('chatFeed')
  feed.querySelector('.chat-empty')?.remove()
  const near = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 80
  let row

  if (m.kind === 'round') {
    row = div('chat-divider', m.text.replace(/─/g, '').trim())
    lastWho = ''
  } else if (m.kind === 'answer' && m.text.startsWith('依頼: ')) {
    // 自分（くっきー）の依頼は右がわ
    row = div('chat-row me')
    const bubble = div('chat-bubble', m.text.slice(4))
    row.append(bubble, div('chat-time', clock(m.time)))
    lastWho = ''
  } else if (m.kind === 'log') {
    // 「→ コードを書いてる…」みたいな作業の様子は、小さな1行
    row = div('chat-act')
    const dot = document.createElement('i')
    dot.style.setProperty('--c', '#' + PEOPLE[m.who].color.toString(16).padStart(6, '0'))
    row.append(dot, document.createTextNode(`${PEOPLE[m.who].name} ${m.text.replace(/^→\s*/, '')}`))
    lastWho = ''
  } else {
    row = div('chat-row')
    const same = lastWho === m.who
    row.classList.toggle('same', same)
    if (!same) row.append(face(m.who))
    const body = div('chat-body')
    if (!same) {
      const head = div('chat-head')
      head.append(b(PEOPLE[m.who].name), span(helpers.roleOf?.(project, m.who) || ''), span(clock(m.time), 'chat-time'))
      body.append(head)
    }
    const bubble = div('chat-bubble' + (m.kind === 'fail' ? ' bad' : ''))
    if (m.kind === 'shot') {
      const img = document.createElement('img')
      img.src = m.text
      img.alt = '画面チェックのスクリーンショット'
      bubble.append(img)
    } else {
      bubble.textContent = m.text
    }
    body.append(bubble)
    row.append(body)
    lastWho = m.who
  }
  feed.append(row)
  if (feed.childElementCount > 600) feed.firstElementChild.remove()
  if (follow) scrollDown(near)
}

// まだ何も話していないとき：ここがチャットだとわかるように
function emptyState(project) {
  const box = div('chat-empty')
  const faces = div('chat-empty-faces')
  for (const who of helpers.team?.(project) || []) faces.append(face(who))
  const title = document.createElement('h2')
  title.textContent = 'AIたちとのチャット'
  const p = document.createElement('p')
  p.textContent = '下の入力欄から依頼すると、AIたちの発言や作業のようすが、ここにチャットのように流れるよ。宛先で、チーム全員か1人だけかを選べる。'
  box.append(faces, title, p)
  return box
}

// ===== 上の「メンバー」と、下の「〇〇が作業中…」=====
export function chatPeople(project) {
  if (project !== shown) return
  const team = (helpers.team?.(project) || [])
  $('chatCrew').replaceChildren(...team.map((who) => {
    const p = project.people[who]
    const chip = div('chat-crew-item' + (p.state === 'work' ? ' work' : ''))
    chip.append(face(who), b(PEOPLE[who].name), span(helpers.stateText?.[p.state] || ''))
    chip.title = helpers.roleOf?.(project, who) || ''
    return chip
  }))
  const working = team.filter((who) => project.people[who].state === 'work')
  $('chatTyping').replaceChildren(...working.map((who) => {
    const row = div('chat-typing')
    row.append(face(who), span(`${PEOPLE[who].name}：${project.people[who].doing || '考えてる'}`), div('dots', '<i></i><i></i><i></i>', true))
    return row
  }))
  scrollDown(false)
}

function scrollDown(force) {
  const feed = $('chatFeed')
  if (force || feed.scrollHeight - feed.scrollTop - feed.clientHeight < 140) feed.scrollTop = feed.scrollHeight
}
function div(cls, text = '', html = false) {
  const d = document.createElement('div')
  d.className = cls
  if (html) d.innerHTML = text
  else if (text) d.textContent = text
  return d
}
function b(text) { const e = document.createElement('b'); e.textContent = text; return e }
function span(text, cls = '') { const e = document.createElement('span'); e.textContent = text; if (cls) e.className = cls; return e }
