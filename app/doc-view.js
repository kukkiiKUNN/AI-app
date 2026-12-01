// 文章のプレビュー：Google ドキュメントみたいに、白い A4 の紙に文章を並べる
// AI が書いている途中も、少しずつ紙が増えていく。新しく変わったところは色がつく
const $ = (id) => document.getElementById(id)
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const inline = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>')

export const DOC_KINDS = ['writing', 'research', 'security']

let project = null    // 今見ているプロジェクト
let lastTime = -1     // 前に読んだときのファイルの時間
let lastSeen = null   // 前に見えていた段落（変わったところに色をつけるため）
let timer = null

// ===== 開く・閉じる =====
export function openDoc(p) {
  project = p
  lastTime = -1
  lastSeen = null
  $('docView').classList.remove('hidden')
  $('docMsg').textContent = ''
  load()
  clearInterval(timer)
  timer = setInterval(load, 1500)   // 書いている途中も見えるように、ときどき読み直す
}
export function closeDoc() {
  $('docView').classList.add('hidden')
  clearInterval(timer)
  timer = null
}
export const docOpen = () => !$('docView').classList.contains('hidden')

// ===== 読みこみ =====
async function load() {
  if (!project) return
  const p = project
  const r = await window.api.readDoc(p.folder, p.kind)
  if (p !== project) return
  if (!r.ok) { draw([], r.error); return }
  $('docName').textContent = r.name
  if (r.time === lastTime) return
  lastTime = r.time
  const chars = r.text.replace(/\s/g, '').length
  $('docCount').textContent = r.text ? `${chars.toLocaleString()} 文字` : ''
  draw(r.blocks, r.text ? '' : 'まだ文章がないよ。チームで実行すると、ここに書かれていくよ')
}

// ===== 紙に並べる（1ページに入りきらなくなったら、次の紙へ）=====
function draw(blocks, empty) {
  const pages = $('docPages')
  fit()
  pages.innerHTML = ''
  if (!blocks.length) {
    pages.innerHTML = `<div class="doc-page"><div class="doc-body"><p class="doc-empty">${esc(empty)}</p></div></div>`
    return
  }
  const before = lastSeen
  lastSeen = new Set(blocks.map((b) => b.type + b.text))

  let body = newPage(pages)
  let list = null
  for (const b of blocks) {
    const fresh = before && !before.has(b.type + b.text)   // 前になかった段落
    let el
    if (b.type === 'li') {
      if (!list) { list = document.createElement('ul'); body.appendChild(list) }
      el = document.createElement('li')
      list.appendChild(el)
    } else {
      list = null
      el = document.createElement(b.type === 'p' ? 'p' : b.type)
      body.appendChild(el)
    }
    el.innerHTML = inline(b.text)
    if (fresh) el.classList.add('doc-new')
    // あふれたら次の紙へ（1つの段落が紙より長いときは、そのまま）
    if (body.scrollHeight > body.clientHeight + 1 && body.childElementCount > 1) {
      el.remove()
      if (list && !list.childElementCount) list.remove()
      // 見出しだけがページの最後に残らないように、見出しも次の紙へ連れていく
      const head = /^H[1-3]$/.test(body.lastElementChild?.tagName || '') && body.childElementCount > 1 ? body.lastElementChild : null
      body = newPage(pages)
      if (head) body.appendChild(head)
      if (b.type === 'li') { list = document.createElement('ul'); body.appendChild(list); list.appendChild(el) }
      else { list = null; body.appendChild(el) }
    }
  }
  const total = pages.childElementCount
  pages.querySelectorAll('.doc-num').forEach((n, i) => (n.textContent = `${i + 1} / ${total}`))
  pages.querySelector('.doc-new')?.scrollIntoView({ block: 'center', behavior: 'smooth' })
}

// 画面がせまいときは、紙ごと小さくする
function fit() {
  const pages = $('docPages')
  pages.style.setProperty('--z', Math.min(1, (pages.clientWidth - 48) / 794).toFixed(3))
}
new ResizeObserver(fit).observe($('docPages'))

function newPage(pages) {
  const page = document.createElement('div')
  page.className = 'doc-page'
  page.innerHTML = '<div class="doc-body"></div><div class="doc-num"></div>'
  pages.appendChild(page)
  return page.firstChild
}

// ===== ボタン =====
$('docClose').onclick = closeDoc
addEventListener('keydown', (e) => { if (e.key === 'Escape' && docOpen()) closeDoc() })

$('docCopy').onclick = async () => {
  if (!project) return
  const r = await window.api.readDoc(project.folder, project.kind)
  try { await navigator.clipboard.writeText(r.text || ''); say('コピーしたよ') } catch { say('コピーできなかったよ', true) }
}

for (const [id, type, label] of [['docWord', 'docx', 'Word'], ['docPdf', 'pdf', 'PDF'], ['docGoogle', 'google', 'Google ドキュメント']]) {
  $(id).onclick = async () => {
    if (!project) return
    const btn = $(id)
    btn.disabled = true
    say(`${label} に書き出してるよ…`)
    const r = await window.api.exportDoc(project.folder, project.kind, type)
    btn.disabled = false
    if (!r.ok) return say(r.error, true)
    say(type === 'google' ? (r.updated ? 'Google ドキュメントを新しくしたよ（ブラウザで開いたよ）' : 'Google ドキュメントを作ったよ（ブラウザで開いたよ）') : `${label} にしたよ（Finder で見せたよ）`)
  }
}

function say(text, bad = false) {
  $('docMsg').textContent = text
  $('docMsg').classList.toggle('bad', bad)
}
