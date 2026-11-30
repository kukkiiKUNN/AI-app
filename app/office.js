// 3Dのオフィス。3人のAI社員がそれぞれのデスクで働く
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { makeCharacter, disposeCharacter, STYLES } from './characters.js'
import { makeTheme } from './themes.js'

const SEATS = {
  review: { job: 'コードレビュー', x: -3.5, z: 0.5 },
  build: { job: '実装', x: 0, z: -0.6 },
  visual: { job: '画面チェック', x: 3.5, z: 0.5 },
}
const DEFAULT_ROLES = { build: 'claude', review: ['codex'], visual: ['gemini'] }

// 使えるAI（色は3Dの社員・タブ・アイコンの色）
// paid: true = 有料プランのみ（無料プランでは使えない）
export const PEOPLE = {
  claude: { name: 'Claude', job: SEATS.build.job, color: 0xd97757, paid: true },
  codex: { name: 'Codex', job: SEATS.review.job, color: 0x10a37f },
  gemini: { name: 'Gemini', job: SEATS.visual.job, color: 0x5b8cff },
  copilot: { name: 'Copilot', job: '', color: 0x8b5cf6 },
  cursor: { name: 'Cursor', job: '', color: 0xb8c0cc },
  qwen: { name: 'Qwen', job: '', color: 0xec4899, paid: true },
  kimi: { name: 'Kimi', job: '', color: 0x22c5dd, paid: true },
}

// 確認の担当がたくさんいるときの席（左が1つ目の確認、右が2つ目の確認）
const SIDE_SLOTS = [[3.4, 0.5], [5.6, 1.5], [4.3, 3.5], [2.0, 3.7]]

const STATE_TEXT = { idle: '待機中', work: '作業中', wait: 'レビュー待ち', done: '完了', error: 'エラー' }

// よく使う材質
function mat(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.1, ...extra })
}
function box(w, h, d, m) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m)
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

export class Office {
  constructor(holder, tagLayer, onSelect = () => {}, style = 'mini', roles = DEFAULT_ROLES) {
    this.holder = holder
    this.tagLayer = tagLayer
    this.onSelect = onSelect
    this.workers = {}

    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color(0x0f1626)
    this.scene.fog = new THREE.Fog(0x0f1626, 16, 32)

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100)
    this.camera.position.set(0.9, 5.8, 12.8)

    this.renderer = new THREE.WebGLRenderer({ antialias: true })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    holder.appendChild(this.renderer.domElement)

    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.target.set(0, 1.6, 0)
    this.controls.enableDamping = true
    this.controls.enablePan = false
    this.controls.minDistance = 7
    this.controls.maxDistance = 18
    this.controls.maxPolarAngle = Math.PI * 0.46
    this.controls.minAzimuthAngle = -Math.PI / 2.5
    this.controls.maxAzimuthAngle = Math.PI / 2.5

    this.makeRoom()
    for (const who in PEOPLE) this.workers[who] = this.makeWorker(who)
    this.helpers = []                       // 見た目だけのサブ社員
    this.team = { claude: 1, codex: 1, gemini: 1 }
    this.turn = {}                          // 助っ人を順番に割り当てる用
    this.setAppearance(style, roles)
    this.watchSeats()

    this.clock = new THREE.Clock()
    new ResizeObserver(() => this.resize()).observe(holder)
    this.resize()
    this.loop()
  }

  watchSeats() {
    const canvas = this.renderer.domElement
    const ray = new THREE.Raycaster()
    const seats = Object.values(this.workers).map((worker) => worker.seatTarget)
    const findSeat = (event) => {
      const rect = canvas.getBoundingClientRect()
      if (!rect.width || !rect.height) return null
      ray.setFromCamera({
        x: ((event.clientX - rect.left) / rect.width) * 2 - 1,
        y: 1 - ((event.clientY - rect.top) / rect.height) * 2,
      }, this.camera)
      // 0人で消えている席は押せない
      return ray.intersectObjects(seats.filter((seat) => seat.parent.visible), false)[0]?.object.userData.who
    }

    let press = null
    canvas.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || !event.isPrimary) {
        press = null
        return
      }
      press = { id: event.pointerId, x: event.clientX, y: event.clientY, who: findSeat(event) }
    })
    const moved = (event) => Math.hypot(event.clientX - press.x, event.clientY - press.y) > 5
    canvas.addEventListener('pointermove', (event) => {
      if (press?.id === event.pointerId && moved(event)) press = null
      canvas.style.cursor = event.buttons ? 'grabbing' : findSeat(event) ? 'pointer' : 'grab'
    })
    canvas.addEventListener('pointerup', (event) => {
      const who = findSeat(event)
      if (press?.id === event.pointerId && who && press.who === who && !moved(event)) {
        this.onSelect(press.who)
      }
      press = null
      canvas.style.cursor = who ? 'pointer' : 'grab'
    })
    canvas.addEventListener('pointercancel', () => { press = null })
  }

  // ----- 部屋 -----
  makeRoom() {
    const s = this.scene
    s.add(new THREE.HemisphereLight(0xc3d7ff, 0x70584d, 1.1))

    const sun = new THREE.DirectionalLight(0xffe8ce, 2)
    sun.position.set(4, 10, 6)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.camera.left = -10
    sun.shadow.camera.right = 10
    sun.shadow.camera.top = 10
    sun.shadow.camera.bottom = -10
    sun.shadow.bias = -0.0005
    s.add(sun)

    // 床
    const floor = box(15, 0.24, 9, mat(0x292b36, { roughness: 0.9 }))
    floor.position.set(0, -0.12, 0.2)
    s.add(floor)
    this.floor = floor
    // コード開発（夜のオフィス）だけの飾り。ほかの種類では隠す
    const d = this.officeDecor = new THREE.Group()
    s.add(d)

    // 奥のかべと夜景の窓
    const wall = box(15, 4.9, 0.3, mat(0x232938))
    wall.position.set(0, 2.45, -4.2)
    s.add(wall)
    this.wall = wall
    const sill = box(14.9, 0.16, 0.28, mat(0x987359))
    sill.position.set(0, 1.25, -3.99)
    d.add(sill)
    for (let i = 0; i < 6; i++) {
      const win = new THREE.Mesh(
        new THREE.PlaneGeometry(2.25, 3.1),
        new THREE.MeshBasicMaterial({ color: 0x23365c })
      )
      win.position.set(-6.05 + i * 2.42, 2.88, -4.04)
      d.add(win)
      // オフィスの奥に見える街と窓の明かり
      for (let k = 0; k < 3; k++) {
        const height = 0.7 + ((i * 3 + k * 2) % 7) * 0.24
        const x = win.position.x - 0.77 + k * 0.72
        const building = box(0.61, height, 0.01, new THREE.MeshBasicMaterial({ color: 0x142139 }))
        building.position.set(x, 1.33 + height / 2, -4.025)
        d.add(building)
        const windows = new THREE.Mesh(
          new THREE.PlaneGeometry(0.26, 0.055),
          new THREE.MeshBasicMaterial({ color: (i + k) % 3 ? 0xe5af7d : 0x94b7e2 })
        )
        windows.position.set(x, 1.33 + height * 0.74, -4.013)
        d.add(windows)
      }
    }

    // 観葉植物
    for (const x of [-5.9, 5.9]) {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.28, 0.6, 20), mat(0xe8e2d6))
      pot.position.set(x, 0.3, -2.8)
      pot.castShadow = true
      d.add(pot)
      for (let i = 0; i < 5; i++) {
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 10), mat(0x2f7a4a))
        leaf.scale.set(0.6, 1.3, 0.6)
        leaf.position.set(x + Math.cos(i * 1.3) * 0.25, 1.1 + i * 0.12, -2.8 + Math.sin(i * 1.3) * 0.25)
        leaf.castShadow = true
        d.add(leaf)
      }
    }

    this.makeLounge()
  }

  makeLounge() {
    const group = new THREE.Group()
    group.position.set(3.3, 0, -3.05)
    const cushion = mat(0x4d627c)
    const wood = mat(0xb98b66)
    const base = box(2.3, 0.32, 0.67, cushion)
    base.position.y = 0.32
    const back = box(2.22, 0.55, 0.15, cushion)
    back.position.set(0, 0.65, -0.26)
    const table = box(1.14, 0.11, 0.48, wood)
    table.position.set(0, 0.31, 0.78)
    const leg = box(0.38, 0.25, 0.36, wood)
    leg.position.set(0, 0.125, 0.78)
    group.add(base, back, table, leg)
    this.officeDecor.add(group)

    for (const x of [-3.5, 0, 3.5]) {
      const light = new THREE.Mesh(
        new THREE.CylinderGeometry(0.17, 0.42, 0.18, 24),
        new THREE.MeshStandardMaterial({ color: 0xead0a7, emissive: 0xffc47d, emissiveIntensity: 0.45 })
      )
      light.position.set(x, 4.35, -1.25)
      const cable = box(0.025, 0.38, 0.025, mat(0x60544d))
      cable.position.set(x, 4.61, -1.25)
      this.officeDecor.add(light, cable)
    }
  }

  // ----- 1人分（デスク＋キャラ） -----
  makeWorker(who) {
    const info = PEOPLE[who]
    const color = new THREE.Color(info.color)
    const group = new THREE.Group()
    this.scene.add(group)

    // キャラとデスクの範囲を、3D画面のボタンにする
    const seatTarget = new THREE.Mesh(new THREE.BoxGeometry(2.42, 2.72, 1.85))
    seatTarget.position.set(0, 1.36, 0.05)
    seatTarget.visible = false
    seatTarget.userData.who = who
    group.add(seatTarget)

    // 足元のカラーマット
    const rug = new THREE.Mesh(
      new THREE.CircleGeometry(1.8, 48),
      new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.12 })
    )
    rug.rotation.x = -Math.PI / 2
    rug.position.y = 0.02
    group.add(rug)

    // 机
    const top = box(2.4, 0.1, 1.2, mat(0xd5ac88, { roughness: 0.5 }))
    top.position.set(0, 0.95, 0.35)
    group.add(top)
    const stripe = box(2.26, 0.025, 0.024, mat(color, { emissive: color, emissiveIntensity: 0.22 }))
    stripe.position.set(0, 0.935, 0.958)
    group.add(stripe)
    for (const [lx, lz] of [[-1.1, -0.15], [1.1, -0.15], [-1.1, 0.85], [1.1, 0.85]]) {
      const leg = box(0.08, 0.9, 0.08, mat(0x2a2d36))
      leg.position.set(lx, 0.45, lz)
      group.add(leg)
    }

    // ノートPC（画面はキャラの方を向く）
    const pcBase = box(0.9, 0.04, 0.6, mat(0xb8bcc6, { metalness: 0.6, roughness: 0.3 }))
    pcBase.position.set(0, 1.02, 0.45)
    group.add(pcBase)
    const hinge = new THREE.Group()
    hinge.position.set(0, 1.04, 0.74)
    hinge.rotation.x = 0.25
    group.add(hinge)
    const lid = box(0.9, 0.6, 0.03, mat(0xb8bcc6, { metalness: 0.6, roughness: 0.3 }))
    lid.position.y = 0.3
    hinge.add(lid)
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.82, 0.52), new THREE.MeshBasicMaterial({ color: 0x0c1020 }))
    screen.position.set(0, 0.3, -0.017)
    screen.rotation.y = Math.PI
    hinge.add(screen)
    // ふたの裏の光るマーク
    const logo = new THREE.Mesh(new THREE.CircleGeometry(0.07, 24), new THREE.MeshBasicMaterial({ color }))
    logo.position.set(0, 0.3, 0.017)
    hinge.add(logo)

    // 画面の光（顔を照らす）
    const glow = new THREE.PointLight(color, 0, 3)
    glow.position.set(0, 1.4, 0.2)
    group.add(glow)

    // いす
    const seat = box(0.8, 0.1, 0.7, mat(0x2a2d36))
    seat.position.set(0, 0.55, -0.55)
    group.add(seat)
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.5), mat(0x555a66))
    pole.position.set(0, 0.27, -0.55)
    group.add(pole)

    // うしろのボード（名前と状態を表示）
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 256
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(2.2, 1.1),
      new THREE.MeshBasicMaterial({ map: texture, transparent: true })
    )
    board.position.set(0, 3.55, -1.5)
    group.add(board)

    // HTMLの名札（吹き出し）
    const tag = document.createElement('div')
    tag.className = 'tag'
    tag.style.setProperty('--c', '#' + color.getHexString())
    tag.innerHTML = `<div class="tag-bubble"></div><button type="button" class="tag-select" aria-pressed="false"></button><div class="tag-badge"></div>`
    const button = tag.querySelector('button')
    button.textContent = info.name
    button.addEventListener('click', () => this.onSelect(who))
    this.tagLayer.appendChild(tag)

    const worker = {
      info, color, group, seatTarget, stripe, glow, screen,
      canvas, texture, tag, button, state: 'idle', since: 0, doing: '', verdict: null,
    }
    return worker
  }

  // うしろのボードを描き直す
  drawBoard(w) {
    const g = w.canvas.getContext('2d')
    const c = '#' + w.color.getHexString()
    g.clearRect(0, 0, 512, 256)
    g.fillStyle = 'rgba(16,18,26,0.85)'
    g.beginPath()
    g.roundRect(4, 4, 504, 248, 28)
    g.fill()
    g.fillStyle = c
    g.fillRect(4, 40, 10, 176)

    g.fillStyle = '#fff'
    g.font = 'bold 64px -apple-system, "Hiragino Sans", sans-serif'
    g.fillText(w.info.name, 40, 100)
    g.fillStyle = '#9aa0b4'
    g.font = '32px -apple-system, "Hiragino Sans", sans-serif'
    g.font = (w.jobs?.length > 1 ? '26px' : '32px') + ' -apple-system, "Hiragino Sans", sans-serif'
    g.fillText(this.jobText(w) + ' 担当', 40, 150)

    g.fillStyle = w.state === 'error' ? '#ff6b6b' : c
    g.font = 'bold 36px -apple-system, "Hiragino Sans", sans-serif'
    const dots = w.state === 'work' ? '.'.repeat(1 + Math.floor(performance.now() / 400) % 3) : ''
    g.fillText('● ' + STATE_TEXT[w.state] + dots, 40, 210)
    w.texture.needsUpdate = true
  }

  // ----- 外から呼ぶもの -----
  // 担当の名前（2つ以上なら「・」でつなぐ）
  jobText(w) {
    const list = (w.jobs?.length ? w.jobs : [w.role || 'build']).map((role) => this.jobs?.[role] || SEATS[role].job)
    return list.join('・')
  }

  // roles = { build: 'claude', review: ['codex', ...], visual: ['gemini', ...] }
  // 作る担当はまん中の奥、1つ目の確認は左、2つ目の確認は右に並べる
  setAppearance(style, roles) {
    if (!roles || !Object.hasOwn(PEOPLE, roles.build)) roles = DEFAULT_ROLES
    const review = (roles.review || []).filter((who) => Object.hasOwn(PEOPLE, who))
    const visual = (roles.visual || []).filter((who) => Object.hasOwn(PEOPLE, who))
    style = STYLES.includes(style) ? style : 'mini'

    // だれがどの担当か（1人で何個も持つこともある）
    const jobs = {}
    const add = (who, role) => { (jobs[who] ||= []).includes(role) || jobs[who].push(role) }
    add(roles.build, 'build')
    review.forEach((who) => add(who, 'review'))
    visual.forEach((who) => add(who, 'visual'))

    // 席を決める。最初に持った担当の場所に座る
    const seats = { [roles.build]: { role: 'build', x: 0, z: -0.6 } }
    const left = []
    const right = []
    for (const who of review) if (!seats[who]) { seats[who] = { role: 'review' }; left.push(who) }
    for (const who of visual) if (!seats[who]) { seats[who] = { role: 'visual' }; right.push(who) }
    // 片方が4人をこえたら、空いている反対側へ
    while (left.length > SIDE_SLOTS.length && right.length < SIDE_SLOTS.length) right.push(left.pop())
    while (right.length > SIDE_SLOTS.length && left.length < SIDE_SLOTS.length) left.push(right.pop())
    left.forEach((who, i) => { const [x, z] = SIDE_SLOTS[i] || SIDE_SLOTS[0]; Object.assign(seats[who], { x: -x, z }) })
    right.forEach((who, i) => { const [x, z] = SIDE_SLOTS[i] || SIDE_SLOTS[0]; Object.assign(seats[who], { x, z }) })

    for (const [who, w] of Object.entries(this.workers)) {
      const seat = seats[who]
      w.seated = Boolean(seat)
      w.jobs = jobs[who] || []
      if (!seat) continue
      w.group.position.set(seat.x, 0, seat.z)
      w.group.rotation.y = -seat.x * 0.09
      if (w.role !== seat.role || w.style !== style) {
        if (w.body) {
          w.group.remove(w.body)
          disposeCharacter(w.body)
        }
        const character = makeCharacter(style, seat.role, w.color)
        w.group.add(character.body)
        Object.assign(w, character, { role: seat.role, style })
      }
      this.nameButton(w)
      this.drawBoard(w)
    }
    // AIが多いときは、カメラを少し引いて全員が見えるようにする
    const many = Object.keys(seats).length > 3
    if (this.many !== many) {
      this.many = many
      this.camera.position.set(0.9, many ? 7.4 : 5.8, many ? 16.6 : 12.8)
      this.controls.target.set(0, many ? 1.4 : 1.6, many ? 0.9 : 0)
      this.controls.maxDistance = many ? 22 : 18
    }
    const next = JSON.stringify({ build: roles.build, review, visual })
    const changed = this.style !== style || this.rolesKey !== next
    this.style = style
    this.rolesKey = next
    this.roles = { build: roles.build, review, visual }
    if (changed && this.helpers) this.setTeam(this.team)
  }

  // ----- プロジェクトの種類で、部屋の背景を変える -----
  // dev = 夜のオフィス / security = 管制室 / research = 図書館 / writing = 編集部 / data = 研究室
  setKind(kind, jobs) {
    this.jobs = jobs || null
    for (const w of Object.values(this.workers)) { this.drawBoard(w); this.nameButton(w) }
    if (this.kind === kind) return
    this.kind = kind
    if (this.theme) {
      this.scene.remove(this.theme.group)
      this.theme.group.traverse((part) => {
        if (part.isMesh || part.isPoints) { part.geometry.dispose(); part.material.dispose?.() }
      })
    }
    this.theme = makeTheme(kind)
    this.officeDecor.visible = !this.theme
    const look = this.theme || { bg: 0x0f1626, floor: 0x292b36, wall: 0x232938 }
    this.scene.background = new THREE.Color(look.bg)
    this.scene.fog.color.setHex(look.bg)
    this.floor.material.color.setHex(look.floor)
    this.wall.material.color.setHex(look.wall)
    if (this.theme) this.scene.add(this.theme.group)
  }

  // ----- サブ社員（見た目だけ） -----
  // team = { claude: 2, codex: 1, gemini: 1 } みたいな人数
  setTeam(team) {
    this.team = { ...(team || {}) }
    for (const h of this.helpers) {
      this.scene.remove(h.group)
      h.group.traverse((part) => {
        if (part.isMesh) { part.geometry.dispose(); part.material.dispose?.() }
      })
      h.tag.remove()
    }
    this.helpers = []
    // 0人のAIは席ごと消す。1人だけなら、その人が全部の担当
    const present = Object.keys(PEOPLE).filter((who) => this.workers[who].seated && (this.team[who] ?? 1) > 0)
    for (const who in PEOPLE) {
      const w = this.workers[who]
      const here = present.includes(who)
      w.group.visible = here
      w.tag.classList.toggle('gone', !here)
      if (w.canvas) this.drawBoard(w)
    }
    // サブ社員は、AIが4人以上のときは席が足りないので出さない
    if (present.length > 3) return
    for (const who of present) {
      const extra = Math.min(2, Math.max(0, (this.team[who] ?? 1) - 1))
      for (let i = 0; i < extra; i++) this.helpers.push(this.makeHelper(who, i))
    }
  }

  makeHelper(who, index) {
    const parent = this.workers[who]
    const kinds = [
      { kind: 'design', job: 'デザイン', shape: 'visual' },
      { kind: 'test', job: 'テスト', shape: 'review' },
    ]
    // コードレビュー担当は、1人目をテスト担当にする（テストを動かすことが多いから）
    if (parent.role === 'review') kinds.reverse()
    const { kind, job, shape } = kinds[index]
    const color = parent.color
    const group = new THREE.Group()
    // 本人の机の前の列に並べる。1人目は真ん中寄り（画面からはみ出さないように）
    const inward = parent.group.position.x > 0.5 ? -1 : parent.group.position.x < -0.5 ? 1 : -1
    const side = index === 0 ? inward : -inward
    group.position.set(parent.group.position.x + side * 0.95, 0, parent.group.position.z + 2.45)
    group.rotation.y = parent.group.rotation.y
    group.scale.setScalar(0.66)
    this.scene.add(group)

    // 小さい机とノートPC
    const top = box(2.0, 0.1, 1.1, mat(0xd5ac88, { roughness: 0.5 }))
    top.position.set(0, 0.95, 0.35)
    group.add(top)
    for (const [lx, lz] of [[-0.9, -0.1], [0.9, -0.1], [-0.9, 0.8], [0.9, 0.8]]) {
      const leg = box(0.08, 0.9, 0.08, mat(0x2a2d36))
      leg.position.set(lx, 0.45, lz)
      group.add(leg)
    }
    const pc = box(0.8, 0.04, 0.55, mat(0xb8bcc6, { metalness: 0.6, roughness: 0.3 }))
    pc.position.set(0, 1.02, 0.45)
    group.add(pc)
    const hinge = new THREE.Group()
    hinge.position.set(0, 1.04, 0.72)
    hinge.rotation.x = 0.25
    group.add(hinge)
    const lid = box(0.8, 0.52, 0.03, mat(0xb8bcc6, { metalness: 0.6, roughness: 0.3 }))
    lid.position.y = 0.26
    hinge.add(lid)
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.44), new THREE.MeshBasicMaterial({ color: 0x0c1020 }))
    screen.position.set(0, 0.26, -0.017)
    screen.rotation.y = Math.PI
    hinge.add(screen)
    const logo = new THREE.Mesh(new THREE.CircleGeometry(0.06, 20), new THREE.MeshBasicMaterial({ color }))
    logo.position.set(0, 0.26, 0.017)
    hinge.add(logo)
    const glow = new THREE.PointLight(color, 0, 2.2)
    glow.position.set(0, 1.4, 0.2)
    group.add(glow)
    const seat = box(0.7, 0.1, 0.6, mat(0x2a2d36))
    seat.position.set(0, 0.55, -0.55)
    group.add(seat)

    const character = makeCharacter(this.style || 'mini', shape, color)
    group.add(character.body)

    // 名札（押すと本人のカードを開く）
    const tag = document.createElement('div')
    tag.className = 'tag helper'
    tag.style.setProperty('--c', '#' + color.getHexString())
    // 名札の下に「● 作業中…」を出す（本人のボードと同じように）
    tag.innerHTML = `<div class="tag-bubble"></div><button type="button" class="tag-select"></button><div class="tag-state"></div><div class="tag-badge"></div>`
    const button = tag.querySelector('button')
    const name = `${parent.info.name} ${index + 2}`
    button.textContent = `${name}・${job}`
    button.setAttribute('aria-label', `${name}（${job}担当）。${parent.info.name}のログを開く`)
    button.addEventListener('click', () => this.onSelect(who))
    this.tagLayer.appendChild(tag)

    return {
      helper: true, parent: who, kind, info: { name }, color, group, glow, screen, tag, button,
      ...character, state: 'idle', since: 0, until: 0, doing: '', verdict: null,
    }
  }

  // そのAIのサブ社員の今の様子（カードに出す用）
  helpersOf(who) {
    return (this.helpers || []).filter((h) => h.parent === who)
      .map((h) => ({ name: h.info.name, job: h.button.textContent.split('・')[1] || '', state: h.state, doing: h.doing }))
  }

  // 作業の内容から、どのサブ社員を動かすか決める
  helperWork(who, text) {
    const mine = this.helpers.filter((h) => h.parent === who)
    if (!mine.length || !text) return
    let target = null
    if (text.startsWith('助っ人')) {
      // 助っ人（サブエージェント）は、空いている社員を優先。みんな働いていたら順番に
      const free = mine.filter((h) => h.state !== 'work')
      this.turn[who] = ((this.turn[who] ?? -1) + 1) % mine.length
      target = free[0] || mine[this.turn[who]]
    } else if (/\.(css|scss|sass|less|html?|svg|vue|png|jpe?g)\b|スクショ|画面/i.test(text)) {
      target = mine.find((h) => h.kind === 'design')
    } else if (/コマンド|テスト|test|npm|build|ビルド|結果を確認/i.test(text)) {
      target = mine.find((h) => h.kind === 'test')
    }
    if (!target) return
    const t = this.clock.getElapsedTime()
    if (target.state !== 'work') target.since = t
    target.state = 'work'
    target.doing = text.replace(/^助っ人:\s*/, '')
    target.until = t + 7     // 7秒たったら休けい
  }

  nameButton(w) {
    w.button.setAttribute('aria-label', `${w.info.name}、${this.jobText(w)}、${STATE_TEXT[w.state]}。状態とログを開く`)
  }

  setSelected(who) {
    for (const [key, worker] of Object.entries(this.workers)) {
      worker.button.setAttribute('aria-pressed', String(key === who))
      worker.stripe.material.emissiveIntensity = key === who ? 1.3 : 0.22
    }
  }

  setState(who, state) {
    const w = this.workers[who]
    if (!w) return
    // 本人の作業が終わったら、サブ社員も一緒に終わる
    if (state !== 'work') {
      for (const h of this.helpers || []) {
        if (h.parent !== who) continue
        const worked = h.state === 'work' || h.state === 'done'
        h.state = state === 'done' && worked ? 'done' : state === 'error' ? 'error' : 'idle'
        h.since = this.clock.getElapsedTime()
        h.doing = h.state === 'done' ? 'できた！' : ''
      }
    }
    w.state = state
    this.nameButton(w)
    w.since = this.clock.getElapsedTime()
    if (state === 'work') w.verdict = null
    if (state !== 'work') w.doing = state === 'done' ? 'できた！' : ''
    this.drawBoard(w)
  }
  setDoing(who, text) {
    const w = this.workers[who]
    if (w) w.doing = text
  }
  setVerdict(who, v) {
    const w = this.workers[who]
    if (w) w.verdict = v
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.holder
    this.visible = Boolean(w && h)
    if (!w || !h) return
    this.renderer.setSize(w, h)
    this.camera.aspect = w / h
    this.camera.zoom = Math.min(1, this.camera.aspect / 1.23)
    this.camera.updateProjectionMatrix()
  }

  // ----- 毎フレームのアニメーション -----
  loop() {
    requestAnimationFrame(() => this.loop())
    if (!this.visible || document.hidden) return
    const t = this.clock.getElapsedTime()
    this.controls.update()
    this.camera.updateMatrixWorld()

    for (const who in this.workers) this.animate(this.workers[who], t)
    this.theme?.update(t, Object.values(this.workers).some((w) => w.state === 'work'))
    for (const h of this.helpers) {
      // しばらく何もなければ休けい
      if (h.state === 'work' && t > h.until) { h.state = 'idle'; h.doing = '' }
      this.animate(h, t)
    }

    this.renderer.render(this.scene, this.camera)
  }

  // 1人分の動き（本人もサブ社員も同じ）
  animate(w, t) {
    if (!w.arms || !w.group.visible) return   // 席についていない社員は動かさない
    const age = t - w.since
    const [left, right] = w.arms
    let bodyY = Math.sin(t * 1.6 + w.group.position.x) * 0.015
    let headTurn = 0
    let headTilt = 0

    if (w.state === 'work') {
      // カタカタ打つ
      left.rotation.x = -1.15 + Math.sin(t * 18) * 0.12
      right.rotation.x = -1.15 + Math.sin(t * 18 + 1.6) * 0.12
      left.rotation.z = right.rotation.z = 0
      headTilt = 0.15 + Math.sin(t * 2) * 0.04
      w.glow.intensity = 2.2 + Math.random() * 0.8
      w.screen.material.color.setHSL(0.6, 0.4, 0.25 + Math.random() * 0.08)
      if (w.canvas && Math.floor(t * 2.5) !== w.lastDraw) { w.lastDraw = Math.floor(t * 2.5); this.drawBoard(w) }
    } else if (w.state === 'done' && age < 2.5) {
      // ぴょんぴょん喜ぶ
      bodyY = Math.abs(Math.sin(age * 7)) * 0.3
      left.rotation.x = right.rotation.x = -2.9
      left.rotation.z = 0.3
      right.rotation.z = -0.3
      w.glow.intensity = 1
    } else if (w.state === 'wait') {
      // まわりをきょろきょろ
      headTurn = Math.sin(t * 0.9) * 0.6
      left.rotation.x = right.rotation.x = -0.5
      left.rotation.z = right.rotation.z = 0
      w.glow.intensity = 0.6
    } else if (w.state === 'error') {
      headTilt = 0.4
      left.rotation.x = right.rotation.x = -0.2
      w.glow.intensity = 0.3
    } else {
      left.rotation.x = right.rotation.x = -0.45 + Math.sin(t * 1.6) * 0.03
      left.rotation.z = right.rotation.z = 0
      w.glow.intensity = w.state === 'done' ? 1 : 0.4
      w.screen.material.color.set(0x0c1020)
    }

    w.body.position.y = bodyY
    w.head.rotation.y += (headTurn - w.head.rotation.y) * 0.08
    w.head.rotation.x += (headTilt - w.head.rotation.x) * 0.08

    // まばたき
    const blink = (t + w.group.position.x) % 4 < 0.12 ? 0.1 : 1
    w.eyes.forEach((e) => {
      e.scale.y = blink
      if (!e.userData.keepColor) e.material.color.set(w.state === 'error' ? 0xff4d4d : w.color)   // ボタンの目などは色を変えない
    })
    if (w.gem) {
      w.gem.rotation.y = t * 2
      w.gem.position.y = 0.53 + Math.sin(t * 3) * 0.04
    }

    this.moveTag(w)
  }

  // 3Dの頭の上にHTMLの吹き出しを置く
  moveTag(w) {
    const p = new THREE.Vector3()
    w.head.getWorldPosition(p)
    p.y += 0.82
    p.project(this.camera)
    const x = (p.x * 0.5 + 0.5) * this.holder.clientWidth
    const y = (-p.y * 0.5 + 0.5) * this.holder.clientHeight
    w.button.tabIndex = p.z > 1 || Math.abs(p.x) > 1 || Math.abs(p.y) > 1 ? -1 : 0
    w.tag.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`

    const bubble = w.tag.firstChild
    if (bubble.textContent !== w.doing) bubble.textContent = w.doing
    w.tag.classList.toggle('show', !!w.doing)

    // サブ社員は、名札の下に今の状態を出す
    if (w.helper) {
      const state = w.tag.querySelector('.tag-state')
      const dots = '.'.repeat(1 + Math.floor(performance.now() / 400) % 3)
      const text = w.state === 'work' ? '● 作業中' + dots : w.state === 'done' ? '✓ できた' : w.state === 'error' ? '● エラー' : ''
      if (state.textContent !== text) state.textContent = text
      state.className = 'tag-state ' + w.state
    }

    const badge = w.tag.lastChild
    const v = w.verdict === 'ok' ? 'OK' : w.verdict === 'fix' ? '要修正' : ''
    if (badge.textContent !== v) badge.textContent = v
    badge.className = 'tag-badge ' + (w.verdict || '')
  }
}
