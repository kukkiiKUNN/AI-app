// 3Dのオフィス。3人のAI社員がそれぞれのデスクで働く
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

export const PEOPLE = {
  codex:  { name: 'Codex',  job: 'コードレビュー', color: 0x10a37f, x: -3.5, z: 0.5 },
  claude: { name: 'Claude', job: '実装',         color: 0xd97757, x: 0,    z: -0.6 },
  gemini: { name: 'Gemini', job: '画面チェック',   color: 0x5b8cff, x: 3.5,  z: 0.5 },
}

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
  constructor(holder, tagLayer) {
    this.holder = holder
    this.tagLayer = tagLayer
    this.workers = {}

    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color(0x0b0d12)
    this.scene.fog = new THREE.Fog(0x0b0d12, 16, 32)

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100)
    this.camera.position.set(0, 5.6, 11.8)

    this.renderer = new THREE.WebGLRenderer({ antialias: true })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    holder.appendChild(this.renderer.domElement)

    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.target.set(0, 1.7, 0)
    this.controls.enableDamping = true
    this.controls.enablePan = false
    this.controls.minDistance = 7
    this.controls.maxDistance = 18
    this.controls.maxPolarAngle = Math.PI * 0.46
    this.controls.autoRotate = true
    this.controls.autoRotateSpeed = 0.25

    this.makeRoom()
    for (const who in PEOPLE) this.workers[who] = this.makeWorker(who)

    this.clock = new THREE.Clock()
    new ResizeObserver(() => this.resize()).observe(holder)
    this.resize()
    this.loop()
  }

  // ----- 部屋 -----
  makeRoom() {
    const s = this.scene
    s.add(new THREE.HemisphereLight(0x8899ff, 0x221a14, 0.6))

    const sun = new THREE.DirectionalLight(0xffffff, 1.6)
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
    const floor = new THREE.Mesh(new THREE.CircleGeometry(14, 64), mat(0x161922, { roughness: 0.9 }))
    floor.rotation.x = -Math.PI / 2
    floor.receiveShadow = true
    s.add(floor)

    // 床の光るライン
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(6.8, 6.85, 96),
      new THREE.MeshBasicMaterial({ color: 0x3a4170, transparent: true, opacity: 0.6 })
    )
    ring.rotation.x = -Math.PI / 2
    ring.position.y = 0.01
    s.add(ring)

    // 奥のかべと夜景の窓
    const wall = box(22, 6, 0.3, mat(0x12141b))
    wall.position.set(0, 3, -4.2)
    s.add(wall)
    for (let i = 0; i < 7; i++) {
      const win = new THREE.Mesh(
        new THREE.PlaneGeometry(2.2, 3.2),
        new THREE.MeshBasicMaterial({ color: 0x1b2440 })
      )
      win.position.set(-7.5 + i * 2.5, 3.2, -4.04)
      s.add(win)
      // 窓の中の小さな明かり（ビルの灯り）
      for (let k = 0; k < 6; k++) {
        const dot = new THREE.Mesh(
          new THREE.PlaneGeometry(0.12, 0.08),
          new THREE.MeshBasicMaterial({ color: Math.random() > 0.5 ? 0xffd28a : 0x8fb3ff })
        )
        dot.position.set(win.position.x + (Math.random() - 0.5) * 1.8, 2 + Math.random() * 2.2, -4.03)
        s.add(dot)
      }
    }

    // 観葉植物
    for (const x of [-7, 7]) {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.28, 0.6, 20), mat(0xe8e2d6))
      pot.position.set(x, 0.3, -2.8)
      pot.castShadow = true
      s.add(pot)
      for (let i = 0; i < 5; i++) {
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 10), mat(0x2f7a4a))
        leaf.scale.set(0.6, 1.3, 0.6)
        leaf.position.set(x + Math.cos(i * 1.3) * 0.25, 1.1 + i * 0.12, -2.8 + Math.sin(i * 1.3) * 0.25)
        leaf.castShadow = true
        s.add(leaf)
      }
    }
  }

  // ----- 1人分（デスク＋キャラ） -----
  makeWorker(who) {
    const info = PEOPLE[who]
    const color = new THREE.Color(info.color)
    const group = new THREE.Group()
    group.position.set(info.x, 0, info.z)
    group.rotation.y = -info.x * 0.09   // 少し真ん中を向く
    this.scene.add(group)

    // 足元のカラーマット
    const rug = new THREE.Mesh(
      new THREE.CircleGeometry(1.8, 48),
      new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.12 })
    )
    rug.rotation.x = -Math.PI / 2
    rug.position.y = 0.02
    group.add(rug)

    // 机
    const top = box(2.4, 0.1, 1.2, mat(0xd9cfbf, { roughness: 0.5 }))
    top.position.set(0, 0.95, 0.35)
    group.add(top)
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

    // ----- キャラ -----
    const body = new THREE.Group()
    body.position.set(0, 0, -0.55)
    group.add(body)

    const shell = mat(color, { roughness: 0.35 })
    const white = mat(0xf2f0eb, { roughness: 0.4 })

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.33, 0.35, 8, 20), shell)
    torso.position.y = 1.12
    torso.castShadow = true
    body.add(torso)

    const head = new THREE.Group()
    head.position.y = 1.88
    body.add(head)
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.36, 32, 24), white)
    skull.castShadow = true
    head.add(skull)
    const visor = new THREE.Mesh(
      new THREE.SphereGeometry(0.3, 32, 16),
      new THREE.MeshStandardMaterial({ color: 0x0d0f16, roughness: 0.15, metalness: 0.5 })
    )
    visor.scale.set(0.95, 0.55, 0.45)
    visor.position.set(0, 0.0, 0.2)
    head.add(visor)

    const eyeMat = new THREE.MeshBasicMaterial({ color })
    const eyes = []
    for (const ex of [-0.1, 0.1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 12), eyeMat)
      eye.position.set(ex, 0.01, 0.33)
      head.add(eye)
      eyes.push(eye)
    }

    // それぞれの目印（アクセサリー）
    if (who === 'claude') {
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.25), white)
      stick.position.y = 0.45
      head.add(stick)
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 16), new THREE.MeshBasicMaterial({ color }))
      ball.position.y = 0.6
      head.add(ball)
    }
    if (who === 'codex') {
      const phones = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.04, 10, 32, Math.PI), mat(0x22252e))
      phones.position.y = 0.02
      head.add(phones)
      for (const px of [-0.38, 0.38]) {
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.08, 20), mat(0x22252e))
        cup.rotation.z = Math.PI / 2
        cup.position.set(px, 0, 0)
        head.add(cup)
      }
    }
    let gem = null
    if (who === 'gemini') {
      gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.12), new THREE.MeshBasicMaterial({ color }))
      gem.position.y = 0.62
      head.add(gem)
    }

    // うで（肩を中心に回す）
    const arms = []
    for (const side of [-1, 1]) {
      const shoulder = new THREE.Group()
      shoulder.position.set(side * 0.4, 1.32, 0)
      body.add(shoulder)
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.35, 6, 12), shell)
      arm.position.y = -0.25
      arm.castShadow = true
      shoulder.add(arm)
      arms.push(shoulder)
    }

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
    tag.innerHTML = `<div class="tag-bubble"></div><div class="tag-badge"></div>`
    this.tagLayer.appendChild(tag)

    const worker = {
      who, info, color, group, body, head, arms, eyes, glow, screen, gem,
      canvas, texture, tag, state: 'idle', since: 0, doing: '', verdict: null,
    }
    this.drawBoard(worker)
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
    g.fillText(w.info.job + ' 担当', 40, 150)

    g.fillStyle = w.state === 'error' ? '#ff6b6b' : c
    g.font = 'bold 36px -apple-system, "Hiragino Sans", sans-serif'
    const dots = w.state === 'work' ? '.'.repeat(1 + Math.floor(performance.now() / 400) % 3) : ''
    g.fillText('● ' + STATE_TEXT[w.state] + dots, 40, 210)
    w.texture.needsUpdate = true
  }

  // ----- 外から呼ぶもの -----
  setState(who, state) {
    const w = this.workers[who]
    if (!w) return
    w.state = state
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
    if (!w || !h) return
    this.renderer.setSize(w, h)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  // ----- 毎フレームのアニメーション -----
  loop() {
    requestAnimationFrame(() => this.loop())
    const t = this.clock.getElapsedTime()
    this.controls.update()

    for (const who in this.workers) {
      const w = this.workers[who]
      const age = t - w.since
      const [left, right] = w.arms
      let bodyY = Math.sin(t * 1.6 + w.info.x) * 0.015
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
        if (Math.floor(t * 2.5) !== w.lastDraw) { w.lastDraw = Math.floor(t * 2.5); this.drawBoard(w) }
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
      const blink = (t + w.info.x) % 4 < 0.12 ? 0.1 : 1
      w.eyes.forEach((e) => {
        e.scale.y = blink
        e.material.color.set(w.state === 'error' ? 0xff4d4d : w.color)
      })
      if (w.gem) {
        w.gem.rotation.y = t * 2
        w.gem.position.y = 0.62 + Math.sin(t * 3) * 0.04
      }

      this.moveTag(w)
    }

    this.renderer.render(this.scene, this.camera)
  }

  // 3Dの頭の上にHTMLの吹き出しを置く
  moveTag(w) {
    const p = new THREE.Vector3()
    w.head.getWorldPosition(p)
    p.y += 0.7
    p.project(this.camera)
    const x = (p.x * 0.5 + 0.5) * this.holder.clientWidth
    const y = (-p.y * 0.5 + 0.5) * this.holder.clientHeight
    w.tag.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`

    const bubble = w.tag.firstChild
    if (bubble.textContent !== w.doing) bubble.textContent = w.doing
    w.tag.classList.toggle('show', !!w.doing)

    const badge = w.tag.lastChild
    const v = w.verdict === 'ok' ? 'OK' : w.verdict === 'fix' ? '要修正' : ''
    if (badge.textContent !== v) badge.textContent = v
    badge.className = 'tag-badge ' + (w.verdict || '')
  }
}
