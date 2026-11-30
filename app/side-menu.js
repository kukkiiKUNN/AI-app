// 同じ曲線でメニューを切り抜き、境界そのものをつかめるようにする
const menu = document.getElementById('sideMenu')
const panel = document.getElementById('sidePanel')
const mask = document.getElementById('sideMaskPath')
const line = document.getElementById('sideEdge')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let edge = 0
let tip = 0
let point = 0.5
let opened = false
let drag = null
let frame

function width() {
  return Math.min(410, menu.clientWidth * 0.38)
}

function draw(base, pull) {
  edge = base
  tip = pull
  const h = menu.clientHeight
  const y = point * h
  const path = `M${edge} 0 C${edge} ${y * 0.2} ${tip} ${y * 0.62} ${tip} ${y} C${tip} ${y + (h - y) * 0.38} ${edge} ${h - (h - y) * 0.2} ${edge} ${h}`
  mask.setAttribute('d', path + ` H0 V0 Z`)
  line.setAttribute('d', path)
}

function settle(open) {
  cancelAnimationFrame(frame)
  opened = open
  panel.inert = !open
  line.setAttribute('aria-expanded', String(open))
  line.setAttribute('aria-label', open ? '左メニューを閉じる' : '左メニューを開く')
  const nextEdge = open ? width() * 0.82 : 0
  const nextTip = open ? width() : 0
  if (reduced.matches) return draw(nextEdge, nextTip)
  const fromEdge = edge
  const fromTip = tip
  const start = performance.now()
  const animate = (now) => {
    const t = Math.min(1, (now - start) / 480)
    const ease = 1 - (1 - t) ** 3
    const spring = Math.sin(t * Math.PI * 2) * (1 - t) ** 2
    draw(Math.max(0, fromEdge + (nextEdge - fromEdge) * ease),
      Math.max(0, fromTip + (nextTip - fromTip) * ease + (open ? 29 : -24) * spring))
    if (t < 1) frame = requestAnimationFrame(animate)
  }
  frame = requestAnimationFrame(animate)
}

line.addEventListener('pointerdown', (event) => {
  if (drag || event.button !== 0) return
  event.preventDefault()
  cancelAnimationFrame(frame)
  const ratio = event.clientY / menu.clientHeight
  drag = { id: event.pointerId, x: event.clientX, edge, tip, point, at: Math.min(0.995, Math.max(0.005, ratio)), dx: 0 }
  line.setPointerCapture(event.pointerId)
})

window.addEventListener('pointermove', (event) => {
  if (drag?.id !== event.pointerId) return
  const dx = event.clientX - drag.x
  drag.dx = dx
  if (Math.abs(dx) < 3 && !drag.moved) return
  drag.moved = true
  panel.inert = false
  const max = width()
  const nextTip = Math.max(0, Math.min(max * 1.18, drag.tip + dx))
  const nextEdge = Math.max(0, Math.min(max, drag.edge + dx * (opened ? 0.44 : 0.58)))
  point = drag.at
  draw(reduced.matches ? nextTip : nextEdge, nextTip)
})

window.addEventListener('pointerup', (event) => {
  if (drag?.id !== event.pointerId) return
  const open = drag.moved && Math.abs(drag.dx) >= 32 ? drag.dx > 0 : opened
  drag = null
  settle(open)
})

function cancelDrag() {
  if (!drag) return
  point = drag.point
  drag = null
  settle(opened)
}

window.addEventListener('pointercancel', cancelDrag)
window.addEventListener('blur', cancelDrag)
line.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' && event.key !== ' ') return
  event.preventDefault()
  settle(!opened)
})
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && (drag || opened)) {
    drag = null
    settle(false)
  }
})
new ResizeObserver(() => {
  if (!drag) settle(opened)
}).observe(menu)
draw(0, 0)
