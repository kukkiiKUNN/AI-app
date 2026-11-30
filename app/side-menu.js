// ===== 左メニュー =====
// 左はしから、紙を指でつまんで引っぱり出すメニュー。
// ・つまんだ所（先っぽ）は指にぴったりついてくる
// ・紙の本体は少しおくれてついてくる → そのぶん、ふちが大きくふくらむ
// ・はなすと、ばねで「ぷるん」と落ち着く
const menu = document.getElementById('sideMenu')
const panel = document.getElementById('sidePanel')
const sheet = document.getElementById('sideSheet')
const grab = document.getElementById('sideGrab')
const dim = document.getElementById('sideDim')
const button = document.getElementById('sideBtn')
const calm = matchMedia('(prefers-reduced-motion: reduce)')

let W = 0, H = 0
let body = 0, vBody = 0     // 紙の本体のはば と 速さ
let tip = 0, vTip = 0       // ふくらみの先っぽの位置 と 速さ
let goal = 0                // 落ち着く先のはば（0 か 開いたはば）
let y = 0                   // ふくらむ高さ
let drag = null
let hover = null            // 閉じているとき、左はしにマウスがあると少しめくれる
let last = performance.now()

const openWidth = () => Math.min(340, W * 0.4)

function size() {
  W = menu.clientWidth
  H = menu.clientHeight
  sheet.setAttribute('viewBox', `0 0 ${W} ${H}`)
  if (goal > 0) goal = openWidth()
  if (!y) y = H / 2
}

// ふちの形を作る。b = 本体のはば、t = 先っぽ
function shape(b, t) {
  const pull = Math.abs(t - b)
  const s = Math.min(H * 0.9, 110 + pull * 1.7)   // 大きく引っぱるほど、すそが広がる
  const top = Math.min(0, y - s)
  const bot = Math.max(H, y + s)
  return `M0 ${top} L${b} ${top} L${b} ${y - s}` +
    ` C${b} ${y - s * 0.42} ${t} ${y - s * 0.5} ${t} ${y}` +
    ` C${t} ${y + s * 0.5} ${b} ${y + s * 0.42} ${b} ${y + s}` +
    ` L${b} ${bot} L0 ${bot} Z`
}

function draw() {
  const b = Math.max(0, body)
  const t = Math.max(0, tip)
  const d = shape(b.toFixed(1), t.toFixed(1))
  sheet.querySelector('path').setAttribute('d', d)
  panel.style.clipPath = `path('${d}')`
  const p = Math.max(0, Math.min(1, b / openWidth()))
  dim.style.opacity = p
  dim.style.pointerEvents = goal > 0 ? 'auto' : 'none'
  panel.style.setProperty('--p', Math.max(0, Math.min(1, (p - 0.35) / 0.5)))
}

// ばねで動かす
function tick(now) {
  const dt = Math.min(0.032, (now - last) / 1000)
  last = now
  if (calm.matches) {
    body = tip = drag ? drag.finger : goal
  } else if (drag) {
    // 先っぽは指にぴったり。本体はゆっくり追いかける
    tip = drag.finger
    const want = Math.max(0, Math.min(openWidth() * 1.08, drag.finger - 30))
    vBody += ((want - body) * 55 - vBody * 11) * dt
    body += vBody * dt
  } else {
    // 紙全体がいっしょに、軽く1〜2回ゆれて止まる
    // （先っぽだけがびよんびよんしないように、ふくらみは本体にくっついて早めに消える）
    const rest = hover !== null && goal === 0 ? 12 : 0
    vBody += ((goal - body) * 200 - vBody * 15) * dt
    body += vBody * dt
    let bulge = tip - body
    vTip += ((rest - bulge) * 300 - vTip * 26) * dt
    bulge += vTip * dt
    tip = body + bulge
  }
  draw()
  requestAnimationFrame(tick)
}

function setOpen(open, at) {
  goal = open ? openWidth() : 0
  if (at !== undefined) y = at
  if (!calm.matches) vTip += open ? 240 : -180     // ボタンで開け閉めしても、少しふくらませる
  menu.classList.toggle('open', open)
  panel.inert = !open
  button?.setAttribute('aria-expanded', String(open))
  button?.setAttribute('aria-label', open ? '左メニューを閉じる' : '左メニューを開く')
}

// ===== 指（マウス）で引っぱる =====
function startDrag(event) {
  if (event.button !== 0 || drag) return
  if (event.target.closest('#sidePanel button, #sidePanel a, #sidePanel input')) return
  event.preventDefault()
  drag = { id: event.pointerId, from: event.clientX, offset: tip - event.clientX, finger: tip, vx: 0,
    x: event.clientX, at: event.timeStamp, moved: false }
  y = event.clientY - menu.getBoundingClientRect().top
  event.currentTarget.setPointerCapture(event.pointerId)
}
grab.addEventListener('pointerdown', startDrag)
panel.addEventListener('pointerdown', startDrag)

window.addEventListener('pointermove', (event) => {
  if (drag?.id !== event.pointerId) return
  if (Math.abs(event.clientX - drag.from) > 4) drag.moved = true
  const dt = Math.max(1, event.timeStamp - drag.at)
  drag.vx = drag.vx * 0.6 + ((event.clientX - drag.x) / dt) * 1000 * 0.4
  drag.x = event.clientX
  drag.at = event.timeStamp
  // 引っぱりすぎると、ゴムみたいに重くなる
  let want = event.clientX + drag.offset
  const max = openWidth() + 180
  if (want > max) want = max + (want - max) * 0.3
  drag.finger = Math.max(0, want)
  const top = menu.getBoundingClientRect().top
  y += (event.clientY - top - y) * 0.4
})

function endDrag(event) {
  if (drag?.id !== event.pointerId) return
  const { moved, vx } = drag
  drag = null
  if (!moved) {
    if (goal === 0) setOpen(true)          // 左はしを軽くさわったら開く
    return
  }
  vTip = 0
  vBody = calm.matches ? 0 : Math.max(-1500, Math.min(1500, vx * 0.4))   // 指の勢いで、紙全体が少し行きすぎて戻る
  const open = vx > 350 || (vx > -350 && body > openWidth() * 0.4)
  setOpen(open)
}
window.addEventListener('pointerup', endDrag)
window.addEventListener('pointercancel', endDrag)

// 閉じているとき、左はしにマウスを乗せると少しめくれる（引っぱれる合図）
grab.addEventListener('pointerenter', (event) => {
  if (drag || goal > 0) return
  hover = true
  y = event.clientY - menu.getBoundingClientRect().top
})
grab.addEventListener('pointermove', (event) => {
  if (drag || goal > 0) return
  y += (event.clientY - menu.getBoundingClientRect().top - y) * 0.3
})
grab.addEventListener('pointerleave', () => { hover = null })

// ===== ボタン・キー =====
dim.addEventListener('pointerdown', () => setOpen(false))
button?.addEventListener('click', () => setOpen(goal === 0, 40))
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && goal > 0) {
    setOpen(false)
    button?.focus()
  }
})

new ResizeObserver(size).observe(menu)
size()
requestAnimationFrame(tick)

export { setOpen as setSideMenu }
