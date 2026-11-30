// ===== プロジェクトの種類ごとの、部屋の背景 =====
// コード開発（夜のオフィス）は office.js にあるので、ここはそれ以外の4つ
// makeTheme(kind) は { group, bg, floor, wall, update(t, busy) } を返す
// 部屋の大きさ：床は横15（x -7.5〜7.5）、奥のかべは z -4.05、高さ4.9。机は手前（z -0.6〜0.5）
import * as THREE from 'three'

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...extra })
const flat = (color, extra = {}) => new THREE.MeshBasicMaterial({ color, ...extra })   // 自分で光って見える

function box(group, w, h, d, m, x, y, z) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m)
  mesh.position.set(x, y, z)
  mesh.castShadow = true
  mesh.receiveShadow = true
  group.add(mesh)
  return mesh
}
function plane(group, w, h, m, x, y, z) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m)
  mesh.position.set(x, y, z)
  group.add(mesh)
  return mesh
}

export function makeTheme(kind) {
  if (kind === 'security') return controlRoom()
  if (kind === 'research') return library()
  if (kind === 'writing') return newsroom()
  if (kind === 'data') return lab()
  return null   // コード開発は、いつものオフィス
}

// ----- 脆弱性チェック：セキュリティ管制室 -----
function controlRoom() {
  const group = new THREE.Group()
  const screens = []
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 8; col++) {
      box(group, 1.62, 1.02, 0.08, mat(0x1b2230), -6.15 + col * 1.76, 1.35 + row * 1.12, -3.98)
      const color = col % 3 ? 0x1d4fa8 : 0x24304a
      const screen = plane(group, 1.5, 0.9, flat(color), -6.15 + col * 1.76, 1.35 + row * 1.12, -3.93)
      screen.userData.color = color
      screens.push(screen)
    }
  }
  // 画面の中の「線グラフ」っぽい細い線
  for (const s of screens.filter((_, i) => i % 4 === 1)) {
    plane(group, 1.1, 0.04, flat(0x7fd4ff), s.position.x, s.position.y - 0.1, -3.92).rotation.z = 0.25
  }
  // 回る警告ランプ
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.36, 20), flat(0x5a1414))
  lamp.position.set(6.7, 4.6, -3.7)
  group.add(lamp)
  const red = new THREE.PointLight(0xff3b3b, 0, 14)
  red.position.set(6.2, 4.2, -3)
  group.add(red)
  const blue = new THREE.PointLight(0x4a7bff, 1.4, 16)
  blue.position.set(0, 3, -2.6)
  group.add(blue)

  return {
    group, bg: 0x05070d, floor: 0x111722, wall: 0x0c111b,
    update(t, busy) {
      // 作業中は、ランプが回って、ときどき画面が赤く光る
      const on = busy && Math.sin(t * 5) > 0
      red.intensity = on ? 2.6 : 0
      lamp.material.color.setHex(on ? 0xff3b3b : 0x5a1414)
      screens.forEach((s, i) => {
        const alert = busy && (Math.floor(t * 1.5) + i * 7) % 23 === 0
        s.material.color.setHex(alert ? 0xc0263b : s.userData.color)
      })
    },
  }
}

// ----- 調べもの：巨大な図書館 -----
function library() {
  const group = new THREE.Group()
  const colors = [0x8b2e2e, 0x2e4a8b, 0x2e7a4f, 0xc9a227, 0x6b3f8b, 0xb5643a]
  // 本はたくさんあるので、まとめて1つの形にする（InstancedMesh）
  const shelves = [-5.6, -2.8, 0, 2.8, 5.6]
  const perShelf = 5 * 10
  const books = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 0.62, 0.34), mat(0xffffff), shelves.length * perShelf)
  const m = new THREE.Matrix4()
  const c = new THREE.Color()
  let n = 0
  for (const [s, x] of shelves.entries()) {
    box(group, 2.6, 4.7, 0.5, mat(0x4a2e1a), x, 2.35, -3.85)
    for (let row = 0; row < 5; row++) {
      box(group, 2.5, 0.06, 0.46, mat(0x5b3a22), x, 0.55 + row * 0.86, -3.72)
      for (let b = 0; b < 10; b++) {
        const h = 0.85 + ((b * 7 + row * 3 + s) % 4) * 0.08
        m.makeScale(1, h, 1)
        m.setPosition(x - 1.08 + b * 0.24, 0.58 + row * 0.86 + 0.31 * h, -3.6)
        books.setMatrixAt(n, m)
        books.setColorAt(n, c.setHex(colors[(b + row * 2 + s) % colors.length]))
        n++
      }
    }
  }
  books.castShadow = true
  group.add(books)
  // 飛んでくる本
  const flying = colors.slice(0, 4).map((color) => box(group, 0.24, 0.6, 0.4, mat(color), 0, -5, 0))
  const warm = new THREE.PointLight(0xffc27a, 1.6, 18)
  warm.position.set(0, 4, -1)
  group.add(warm)

  const from = new THREE.Vector3()
  const to = new THREE.Vector3()
  return {
    group, bg: 0x1a130d, floor: 0x5b3b24, wall: 0x3a2716,
    update(t, busy) {
      flying.forEach((b, i) => {
        if (!busy) { b.position.y = -5; return }
        const p = (t * 0.32 + i / flying.length) % 1
        from.set(shelves[i] ?? 0, 2.6 + i * 0.4, -3.4)
        to.set((i % 3 - 1) * 3.5, 1.1, 0.2)
        b.position.lerpVectors(from, to, p)
        b.position.y += Math.sin(p * Math.PI) * 1.8
        b.rotation.set(t + i, t * 1.2, 0)
      })
    },
  }
}

// ----- 文章を書く：新聞社の編集部 -----
function newsroom() {
  const group = new THREE.Group()
  // かべいっぱいの記事（ときどき黄色い付せんと赤ペンの印）
  for (let i = 0; i < 44; i++) {
    const col = i % 11, row = Math.floor(i / 11)
    const x = -6.4 + col * 1.28 + ((i * 37) % 10) / 40
    const y = 1.4 + row * 0.86
    const paper = plane(group, 0.8 + ((i * 13) % 4) / 10, 0.66, mat(i % 7 ? 0xf7f5ef : 0xffe08a), x, y, -4.02)
    paper.rotation.z = (((i * 29) % 9) - 4) / 60
    if (i % 4 === 0) plane(group, 0.36, 0.05, flat(0xe03c3c), x, y - 0.1, -4.01)
    if (i % 3 === 0) plane(group, 0.5, 0.03, mat(0x9aa0ab), x, y + 0.12, -4.01)
  }
  // 印刷機（左の奥）
  box(group, 2.2, 1.2, 1.3, mat(0x2b2f3a, { metalness: 0.4, roughness: 0.4 }), -5.6, 0.6, -3.1)
  box(group, 1.6, 0.08, 0.9, mat(0x9aa3b0), -5.6, 1.24, -3.1)
  const sheets = []
  for (let i = 0; i < 4; i++) sheets.push(box(group, 0.8, 0.02, 1.0, mat(0xffffff), -5.6, -5, -3.1))
  // 刷り上がりの山
  const pile = []
  for (let i = 0; i < 10; i++) pile.push(box(group, 0.8, 0.03, 1.0, mat(0xf4f1e8), -3.6, 0.02 + i * 0.035, -3.1))
  const light = new THREE.PointLight(0xffffff, 0.9, 16)
  light.position.set(0, 4.2, -1.5)
  group.add(light)

  return {
    group, bg: 0x1d1d22, floor: 0x3a3a42, wall: 0xd8d2c4,
    update(t, busy) {
      sheets.forEach((s, i) => {
        if (!busy) { s.position.y = -5; return }
        const p = (t * 0.45 + i / sheets.length) % 1
        s.position.set(-5.6 + p * 2, 1.3 + Math.sin(p * Math.PI) * 0.9, -3.1)
        s.rotation.y = p * 1.5
      })
      const count = busy ? 3 + Math.floor(t * 0.6) % 8 : 10
      pile.forEach((s, i) => { s.visible = i < count })
    },
  }
}

// ----- データ分析：データの研究室 -----
function lab() {
  const group = new THREE.Group()
  // ガラスのかべ（左右）
  const glass = new THREE.MeshStandardMaterial({ color: 0x7fd8ff, transparent: true, opacity: 0.1, roughness: 0.1 })
  for (const x of [-7.2, 7.2]) box(group, 0.06, 4.6, 7.5, glass, x, 2.3, 0)
  // 奥のホワイトボード
  box(group, 5, 2.4, 0.06, mat(0xeef3f5), -3.6, 2.9, -3.98)
  for (let i = 0; i < 5; i++) plane(group, 3.6 - i * 0.5, 0.04, flat(0x2a6f8f), -3.8, 3.6 - i * 0.32, -3.94)
  // 空中の棒グラフ
  const bars = []
  const colors = [0x5b8cff, 0x10a37f, 0xffd23f]
  for (let i = 0; i < 9; i++) {
    const bar = box(group, 0.42, 1, 0.42, mat(colors[i % 3], { emissive: colors[i % 3], emissiveIntensity: 0.55 }), 1.4 + i * 0.6, 3, -3.2)
    bars.push(bar)
  }
  box(group, 5.8, 0.04, 0.6, mat(0x9fe8ff, { emissive: 0x9fe8ff, emissiveIntensity: 0.6 }), 3.8, 2.35, -3.2)
  // まわりを回る点（データ）
  const dots = []
  for (let i = 0; i < 26; i++) {
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), flat(0x9fe8ff))
    group.add(dot)
    dots.push(dot)
  }
  const light = new THREE.PointLight(0x9fe8ff, 1.3, 16)
  light.position.set(3, 4, -1.5)
  group.add(light)

  return {
    group, bg: 0x0a1418, floor: 0x14232a, wall: 0x0f1a1f,
    update(t, busy) {
      // 作業中はグラフがよく動く
      const speed = busy ? 1.2 : 0.25
      bars.forEach((bar, i) => {
        const h = 0.4 + (Math.sin(t * speed + i * 0.7) + 1) * 0.75
        bar.scale.y = h
        bar.position.y = 2.37 + h / 2
      })
      dots.forEach((dot, i) => {
        const a = (i / dots.length) * Math.PI * 2 + t * (busy ? 0.5 : 0.15)
        dot.position.set(3.8 + Math.cos(a) * 3.4, 4.5 + Math.sin(a * 3 + t) * 0.25, -2.6 + Math.sin(a) * 0.9)
      })
    },
  }
}
