// つまみの高さを中心に、開くときは外へ、閉じるときは内へ曲がる
const menu = document.getElementById('sideMenu')
const grip = document.getElementById('sideGrip')
const title = document.getElementById('sideMenuTitle')
const outline = document.querySelector('#sideShape path')
const panelWidth = 190
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let amount = 0
let opened = false
let point = 0.5
let drag = null
let frame
let closing = false

function draw(value, bend = true) {
  amount = value
  const height = menu.clientHeight
  const y = point * height
  const edge = panelWidth * value
  const bendWidth = bend ? Math.sin(value * Math.PI) * (closing ? -35 : 48) : 0
  const tip = Math.max(0, edge + bendWidth)
  const reach = Math.min(108, height * 0.2)
  const upper = Math.max(0, y - reach)
  const lower = Math.min(height, y + reach)
  outline.setAttribute('d', `M0 0 H${edge} V${upper} C${edge} ${y - (y - upper) / 2},${tip} ${y - 18},${tip} ${y} C${tip} ${y + 18},${edge} ${y + (lower - y) / 2},${edge} ${lower} V${height} H0 Z`)
  grip.style.left = tip + 'px'
  grip.style.top = y + 'px'
  title.hidden = value < 0.55
  menu.style.width = edge + 'px'
}

function settle(open) {
  cancelAnimationFrame(frame)
  opened = open
  grip.textContent = open ? '‹' : '›'
  grip.setAttribute('aria-expanded', String(open))
  grip.setAttribute('aria-label', open ? '左メニューを閉じる' : '左メニューを開く')
  const goal = open ? 1 : 0
  if (reduced.matches) return draw(goal, false)
  const from = amount
  closing = !open
  const start = performance.now()
  const animate = (now) => {
    const time = Math.min(1, (now - start) / 390)
    draw(from + (goal - from) * (1 - (1 - time) ** 3))
    if (time < 1) frame = requestAnimationFrame(animate)
  }
  frame = requestAnimationFrame(animate)
}

grip.addEventListener('pointerdown', (event) => {
  if (drag || event.button !== 0) return
  cancelAnimationFrame(frame)
  const area = menu.getBoundingClientRect()
  point = Math.min(0.92, Math.max(0.08, (event.clientY - area.top) / area.height))
  drag = { id: event.pointerId, x: event.clientX, amount, moved: false }
  grip.setPointerCapture(event.pointerId)
})

window.addEventListener('pointermove', (event) => {
  if (drag?.id !== event.pointerId) return
  const dx = event.clientX - drag.x
  if (Math.abs(dx) > 5) drag.moved = true
  if (!drag.moved) return
  closing = dx < 0
  draw(Math.max(0, Math.min(1, drag.amount + dx / panelWidth)), !reduced.matches)
})

window.addEventListener('pointerup', (event) => {
  if (drag?.id !== event.pointerId) return
  const open = drag.moved ? amount >= 0.42 : !opened
  drag = null
  settle(open)
})

window.addEventListener('pointercancel', (event) => {
  if (drag?.id !== event.pointerId) return
  drag = null
  settle(opened)
})

grip.addEventListener('click', (event) => {
  if (event.detail === 0) settle(!opened)
})
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && opened) settle(false)
})
new ResizeObserver(() => draw(amount, !reduced.matches)).observe(document.body)
draw(0)
