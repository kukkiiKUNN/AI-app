// 役割で形、AIごとの色で見分けられるオフィスのキャラ
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

function piece(group, geometry, material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.set(x, y, z)
  mesh.castShadow = true
  group.add(mesh)
  return mesh
}

function shell(group, material, w, h, d, radius, x, y, z) {
  return piece(group, new RoundedBoxGeometry(w, h, d, 2, radius), material, x, y, z)
}

function ball(group, material, radius, x, y, z) {
  return piece(group, new THREE.SphereGeometry(radius, 16, 12), material, x, y, z)
}

function disk(group, material, radius, depth, x, y, z) {
  const mesh = piece(group, new THREE.CylinderGeometry(radius, radius, depth, 24), material, x, y, z)
  mesh.rotation.x = Math.PI / 2
  return mesh
}

function lens(head, colors, x, z) {
  disk(head, colors.dark, 0.245, 0.11, x, 0, z)
  disk(head, colors.accent, 0.205, 0.035, x, 0, z + 0.065)
  const glass = ball(head, colors.glass, 0.178, x, 0, z + 0.088)
  glass.scale.z = 0.38
  const dot = ball(head, colors.light, 0.056, x, 0, z + 0.151)
  ball(head, colors.cream, 0.024, x - 0.082, 0.075, z + 0.147)
  return [dot]
}

function makeMiniHead(head, role, colors) {
  const { cream, accent, dark, metal, light } = colors
  shell(head, cream, 0.86, 0.65, 0.62, 0.23, 0, 0, 0)
  shell(head, dark, 0.72, 0.45, 0.13, 0.065, 0, 0, 0.28)

  let eyes
  let gem
  if (role === 'visual') {
    eyes = lens(head, colors, 0, 0.365)
    ball(head, light, 0.032, 0.25, -0.09, 0.356)
    gem = piece(head, new THREE.OctahedronGeometry(0.105), light, 0, 0.53, 0)
  } else {
    eyes = [-0.14, 0.14].map(x => ball(head, light, 0.064, x, 0.015, 0.355))
    const smile = piece(head, new THREE.TorusGeometry(0.066, 0.015, 8, 16, Math.PI), light, 0, -0.07, 0.352)
    smile.rotation.z = Math.PI
  }

  if (role === 'build') {
    piece(head, new THREE.SphereGeometry(0.425, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), accent, 0, 0.195, 0)
    const brim = piece(head, new THREE.CylinderGeometry(0.485, 0.46, 0.074, 24), accent, 0, 0.192, 0.03)
    brim.scale.z = 0.88
    piece(head, new THREE.CylinderGeometry(0.025, 0.025, 0.19, 12), metal, 0.22, 0.57, 0)
    ball(head, light, 0.063, 0.22, 0.69, 0)
  }

  if (role === 'review') {
    piece(head, new THREE.TorusGeometry(0.445, 0.048, 10, 24, Math.PI), dark, 0, -0.018, -0.08)
    shell(head, metal, 0.09, 0.036, 0.045, 0.015, 0, 0.026, 0.373)
    for (const side of [-1, 1]) {
      const cup = disk(head, accent, 0.145, 0.115, side * 0.43, -0.025, 0)
      cup.rotation.set(0, 0, Math.PI / 2)
      const ring = piece(head, new THREE.TorusGeometry(0.128, 0.022, 8, 18), metal, side * 0.145, 0.021, 0.372)
      ring.scale.y = 0.78
    }
    const mic = shell(head, dark, 0.25, 0.047, 0.05, 0.021, 0.30, -0.16, 0.334)
    mic.rotation.z = 0.35
  }
  return { eyes, gem }
}

function makeRetroHead(head, role, colors) {
  const { cream, accent, dark, light } = colors
  if (role === 'visual') {
    shell(head, cream, 0.92, 0.52, 0.64, 0.13, 0, 0, 0)
    shell(head, accent, 0.48, 0.13, 0.39, 0.06, -0.13, 0.238, 0.28)
    const grip = piece(head, new THREE.TorusGeometry(0.205, 0.042, 8, 16, Math.PI), cream, 0.06, 0.26, -0.025)
    grip.scale.y = 0.62
    disk(head, accent, 0.095, 0.065, 0.30, -0.034, 0.328)
    return { eyes: lens(head, colors, -0.13, 0.35) }
  }

  const upright = role === 'review'
  const w = upright ? 0.59 : 0.88
  const h = upright ? 0.77 : 0.59
  const r = upright ? 0.10 : 0.15
  shell(head, accent, w, h, 0.62, r, 0, 0, -0.045)
  shell(head, cream, w, h, 0.19, 0.09, 0, 0, 0.26)
  shell(head, dark, w - 0.13, h - 0.135, 0.075, 0.034, 0, 0.011, 0.361)
  for (const y of upright ? [-0.27, -0.21, 0.27] : [-0.18, 0.18]) {
    shell(head, colors.dim, w - 0.22, 0.016, 0.018, 0.007, 0, y, 0.407)
  }
  if (upright) {
    shell(head, cream, 0.16, 0.34, 0.28, 0.06, 0.34, -0.08, 0.07)
    for (const y of [0.015, -0.055, -0.12]) {
      shell(head, dark, 0.075, 0.024, 0.03, 0.01, 0.35, y, 0.218)
    }
  } else {
    shell(head, light, 0.16, 0.027, 0.018, 0.006, 0, -0.08, 0.407)
    for (const x of [-0.078, 0.078]) shell(head, light, 0.029, 0.042, 0.018, 0.007, x, -0.066, 0.408)
  }
  const eyes = [-0.11, 0.11].map(x => shell(head, light, 0.061, 0.13, 0.028, 0.014, x, 0.048, 0.408))
  return { eyes }
}

// ===== 新しいキャラ（ぬいぐるみ・ブロック・うちゅうひこうし・スライム・どうぶつ・おりがみ） =====
// どれも「体の真ん中 y=1.17、頭 y=1.95、腕の付け根 y=1.34」に合わせてあるので、いすに座ってカタカタ打てる
export const STYLES = ['mini', 'retro', 'plush', 'block', 'astro', 'slime', 'animal', 'paper']

// 腕（付け根の玉・腕・手）。カタカタのときは office.js が rotation.x を動かす
function makeArms(body, joint, stick, x = 0.38, y = 1.34, hand = joint) {
  return [-1, 1].map(side => {
    const arm = new THREE.Group()
    arm.position.set(side * x, y, 0)
    body.add(arm)
    ball(arm, joint, 0.12, 0, 0, 0)
    piece(arm, new THREE.CapsuleGeometry(0.085, 0.22, 4, 10), stick, 0, -0.16, 0)
    ball(arm, hand, 0.1, 0, -0.32, 0)
    return arm
  })
}
// まるメガネ
function glasses(head, material, y, z, r = 0.12, gap = 0.16) {
  for (const side of [-1, 1]) piece(head, new THREE.TorusGeometry(r, 0.022, 8, 24), material, side * gap, y, z)
  piece(head, new THREE.BoxGeometry(gap * 2 - r * 2 + 0.02, 0.025, 0.025), material, 0, y + 0.02, z)
}
// 色を変えない目（ボタンの目など）。まばたきだけする
const keepColor = (mesh) => { mesh.userData.keepColor = true; return mesh }

function makePlush(body, head, role, c) {
  const felt = (color) => new THREE.MeshStandardMaterial({ color, roughness: 1, metalness: 0 })
  const cream = felt(0xf6ead8), accent = felt(c.base), dark = c.darkShiny, pink = felt(0xf2b4a8)
  ball(body, cream, 0.38, 0, 1.15, 0).scale.set(1, 1.0, 0.85)
  ball(body, accent, 0.21, 0, 1.1, 0.22).scale.set(1, 1, 0.35)
  const arms = makeArms(body, accent, cream)
  ball(head, cream, 0.5, 0, 0, 0).scale.set(1.05, 0.92, 0.9)
  const eyes = [-0.17, 0.17].map(x => keepColor(disk(head, dark, 0.07, 0.04, x, 0.03, 0.43)))
  ball(head, accent, 0.05, 0, -0.07, 0.44)
  for (const x of [-0.3, 0.3]) ball(head, pink, 0.07, x, -0.1, 0.36).scale.z = 0.4
  if (role === 'build') {   // ニット帽とポンポン
    piece(head, new THREE.SphereGeometry(0.5, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2.4), accent, 0, 0.1, 0).scale.set(1.08, 0.95, 0.95)
    piece(head, new THREE.TorusGeometry(0.47, 0.06, 10, 28), accent, 0, 0.13, 0).rotation.x = Math.PI / 2
    ball(head, felt(0xffffff), 0.12, 0, 0.62, 0)
  }
  if (role === 'review') {  // まるメガネとくま耳
    glasses(head, dark, 0.03, 0.47, 0.12, 0.17)
    for (const side of [-1, 1]) ball(head, accent, 0.15, side * 0.38, 0.36, -0.05).scale.z = 0.5
  }
  if (role === 'visual') {  // うさ耳とルーペ
    for (const side of [-1, 1]) {
      const ear = piece(head, new THREE.CylinderGeometry(0.09, 0.07, 0.6, 14), accent, side * 0.17, 0.62, -0.05)
      ear.rotation.z = -side * 0.15
      ear.scale.z = 0.5
    }
    piece(head, new THREE.TorusGeometry(0.13, 0.03, 8, 24), dark, 0.42, -0.3, 0.3)
  }
  return { arms, eyes }
}

function makeBlock(body, head, role, c) {
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d)
  const cream = c.creamMatte, accent = c.accentMatte, dark = c.dark, light = c.light
  piece(body, box(0.6, 0.62, 0.42), cream, 0, 1.15, 0)
  piece(body, box(0.36, 0.3, 0.06), accent, 0, 1.18, 0.23)
  const arms = [-1, 1].map(side => {
    const arm = new THREE.Group()
    arm.position.set(side * 0.4, 1.36, 0)
    body.add(arm)
    piece(arm, box(0.18, 0.18, 0.18), accent)
    piece(arm, box(0.15, 0.34, 0.15), cream, 0, -0.26, 0)
    return arm
  })
  head.position.y = 1.86
  piece(head, box(0.82, 0.66, 0.66), cream)
  piece(head, box(0.68, 0.46, 0.04), dark, 0, -0.02, 0.34)
  const dot = (x, y) => piece(head, box(0.075, 0.075, 0.03), light, x, y, 0.37)
  let eyes
  if (role === 'visual') {
    for (const [x, y] of [[-0.075, 0.075], [0, 0.075], [0.075, 0.075], [-0.075, 0], [0.075, 0], [-0.075, -0.075], [0, -0.075], [0.075, -0.075]]) dot(x, y)
    eyes = [keepColor(piece(head, box(0.075, 0.075, 0.03), c.white, 0, 0, 0.37))]
  } else {
    eyes = [-0.16, 0.16].map(x => piece(head, box(0.075, 0.15, 0.03), light, x, 0.025, 0.37))
    for (const x of [-0.075, 0, 0.075]) dot(x, -0.13)
  }
  if (role === 'build') {
    piece(head, box(0.9, 0.18, 0.74), accent, 0, 0.42, 0)
    piece(head, box(0.62, 0.14, 0.5), accent, 0, 0.56, 0)
    piece(head, box(0.9, 0.05, 0.2), accent, 0, 0.34, 0.42)
  }
  if (role === 'review') {
    piece(head, box(0.92, 0.08, 0.14), dark, 0, 0.37, 0)
    for (const side of [-1, 1]) piece(head, box(0.12, 0.26, 0.26), accent, side * 0.47, 0, 0)
    piece(head, box(0.22, 0.05, 0.05), dark, 0.33, -0.3, 0.3)
  }
  if (role === 'visual') {
    piece(head, box(0.05, 0.3, 0.05), dark, 0.25, 0.48, 0)
    piece(head, box(0.12, 0.12, 0.12), light, 0.25, 0.66, 0)
  }
  return { arms, eyes }
}

function makeAstro(body, head, role, c) {
  const white = new THREE.MeshStandardMaterial({ color: 0xf4f6fa, roughness: 0.55 })
  const { accent, dark, light, metal } = c
  shell(body, white, 0.66, 0.7, 0.54, 0.22, 0, 1.16, 0)
  shell(body, dark, 0.3, 0.2, 0.06, 0.03, 0, 1.22, 0.28)
  for (const [x, color] of [[-0.07, 0xff5a5a], [0, 0xffd23f]]) ball(body, new THREE.MeshBasicMaterial({ color }), 0.025, x, 1.22, 0.32)
  ball(body, light, 0.025, 0.07, 1.22, 0.32)
  shell(body, new THREE.MeshStandardMaterial({ color: 0xdfe4ec, roughness: 0.6 }), 0.5, 0.56, 0.22, 0.08, 0, 1.2, -0.36)
  const arms = makeArms(body, accent, white, 0.4)
  head.position.y = 1.98
  piece(head, new THREE.TorusGeometry(0.33, 0.07, 10, 28), white, 0, -0.33, 0).rotation.x = Math.PI / 2
  ball(head, dark, 0.34, 0, -0.02, 0)
  const eyes = [-0.11, 0.11].map(x => ball(head, light, 0.05, x, 0.02, 0.31))
  const dome = ball(head, c.visor, 0.48, 0, 0, 0)
  dome.castShadow = false
  ball(head, c.white, 0.09, -0.2, 0.25, 0.36).scale.set(1, 0.5, 0.3)
  if (role === 'build') {
    piece(head, new THREE.CylinderGeometry(0.02, 0.02, 0.32, 10), metal, 0.22, 0.55, 0)
    ball(head, light, 0.06, 0.22, 0.72, 0)
  }
  if (role === 'review') {
    for (const side of [-1, 1]) disk(head, accent, 0.13, 0.12, side * 0.47, 0, 0).rotation.set(0, 0, Math.PI / 2)
    shell(head, dark, 0.25, 0.045, 0.05, 0.02, 0.3, -0.3, 0.3).rotation.z = 0.35
  }
  if (role === 'visual') {
    shell(head, accent, 0.26, 0.18, 0.22, 0.05, 0, 0.52, 0)
    disk(head, dark, 0.06, 0.08, 0, 0.52, 0.14)
  }
  return { arms, eyes }
}

function makeSlime(body, head, role, c) {
  const jelly = c.jelly, dark = c.darkShiny
  ball(body, jelly, 0.6, 0, 1.12, 0).scale.set(1, 0.72, 0.9)
  ball(body, jelly, 0.42, 0, 1.52, 0).scale.set(1, 0.88, 0.92)
  piece(body, new THREE.ConeGeometry(0.15, 0.28, 20), jelly, 0, 1.9, 0)
  ball(body, c.white, 0.06, -0.24, 1.66, 0.3).scale.set(1, 1.6, 0.5)
  const arms = [-1, 1].map(side => {
    const arm = new THREE.Group()
    arm.position.set(side * 0.56, 1.2, 0.08)
    body.add(arm)
    ball(arm, jelly, 0.12, 0, -0.08, 0)
    return arm
  })
  head.position.y = 1.5   // スライムは顔が体の中
  let eyes
  if (role === 'visual') {
    ball(head, c.white, 0.2, 0, 0, 0.32).scale.z = 0.6
    eyes = [keepColor(ball(head, dark, 0.1, 0, 0, 0.43))]
  } else {
    eyes = [-0.15, 0.15].map(x => {
      const e = keepColor(ball(head, dark, 0.075, x, 0.02, 0.38))
      e.scale.z = 0.6
      return e
    })
  }
  piece(head, new THREE.TorusGeometry(0.06, 0.014, 8, 16, Math.PI), dark, 0, -0.12, 0.4).rotation.z = Math.PI
  if (role === 'build') {
    const yellow = new THREE.MeshStandardMaterial({ color: 0xffd23f, roughness: 0.4 })
    piece(head, new THREE.SphereGeometry(0.3, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), yellow, 0, 0.42, 0)
    piece(head, new THREE.CylinderGeometry(0.36, 0.34, 0.05, 24), yellow, 0, 0.42, 0.04)
  }
  if (role === 'review') glasses(head, dark, 0.03, 0.43, 0.12, 0.16)
  return { arms, eyes }
}

function makeAnimal(body, head, role, c) {
  const { cream, accent, dark, light } = c
  const pink = new THREE.MeshStandardMaterial({ color: 0xf2a6a0, roughness: 0.5 })
  shell(body, cream, 0.62, 0.64, 0.5, 0.2, 0, 1.16, 0)
  ball(body, accent, 0.2, 0, 1.12, 0.2).scale.set(1, 1.1, 0.4)
  const arms = makeArms(body, accent, cream, 0.37)
  let eyes
  if (role === 'build') {   // ねこ
    shell(head, cream, 0.84, 0.6, 0.6, 0.24, 0, 0, 0)
    for (const side of [-1, 1]) {
      piece(head, new THREE.ConeGeometry(0.16, 0.3, 4), accent, side * 0.27, 0.38, 0).rotation.y = Math.PI / 4
      piece(head, new THREE.ConeGeometry(0.08, 0.16, 4), pink, side * 0.27, 0.36, 0.06).rotation.y = Math.PI / 4
    }
    shell(head, dark, 0.66, 0.36, 0.1, 0.05, 0, -0.02, 0.29)
    eyes = [-0.15, 0.15].map(x => shell(head, light, 0.1, 0.05, 0.02, 0.02, x, 0.02, 0.35))
    piece(head, new THREE.ConeGeometry(0.035, 0.04, 3), pink, 0, -0.07, 0.35).rotation.x = Math.PI
    for (const side of [-1, 1]) for (const y of [-0.08, -0.13]) {
      piece(head, new THREE.BoxGeometry(0.2, 0.012, 0.012), dark, side * 0.42, y, 0.25).rotation.z = side * (y + 0.1) * 2
    }
  }
  if (role === 'review') {  // ふくろう
    ball(head, accent, 0.46, 0, 0, 0).scale.set(1.05, 0.9, 0.85)
    ball(head, cream, 0.36, 0, -0.04, 0.12).scale.set(1.1, 0.82, 0.8)
    eyes = [-0.16, 0.16].map(x => {
      disk(head, c.white, 0.15, 0.06, x, 0.02, 0.38)
      return ball(head, light, 0.08, x, 0.02, 0.42)
    })
    piece(head, new THREE.ConeGeometry(0.05, 0.12, 8), new THREE.MeshStandardMaterial({ color: 0xffd23f }), 0, -0.14, 0.42).rotation.x = Math.PI
    for (const side of [-1, 1]) piece(head, new THREE.ConeGeometry(0.09, 0.26, 8), accent, side * 0.33, 0.42, -0.05).rotation.z = -side * 0.45
  }
  if (role === 'visual') {  // うさぎ（カメラの目）
    ball(head, cream, 0.42, 0, 0, 0).scale.set(1, 0.92, 0.9)
    for (const side of [-1, 1]) {
      const ear = piece(head, new THREE.CylinderGeometry(0.1, 0.07, 0.62, 14), accent, side * 0.16, 0.6, -0.05)
      ear.rotation.z = -side * 0.12
      ear.scale.z = 0.55
      piece(head, new THREE.CylinderGeometry(0.05, 0.035, 0.46, 12), pink, side * 0.165, 0.6, 0.01).rotation.z = -side * 0.12
    }
    disk(head, dark, 0.15, 0.08, 0.13, 0.02, 0.36)
    eyes = [ball(head, light, 0.07, 0.13, 0.02, 0.41), keepColor(ball(head, dark, 0.05, -0.15, 0.03, 0.37))]
    ball(head, pink, 0.035, 0, -0.1, 0.38)
  }
  return { arms, eyes }
}

function makePaper(body, head, role, c) {
  const fold = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.95, flatShading: true })
  const white = fold(0xf7f3ea), accent = fold(c.base), dark = fold(0x131720), light = c.light
  piece(body, new THREE.CylinderGeometry(0.2, 0.36, 0.72, 5), white, 0, 1.17, 0)
  piece(body, new THREE.CylinderGeometry(0.21, 0.27, 0.25, 5, 1, false, 0, Math.PI), accent, 0, 1.28, 0.02)
  const arms = [-1, 1].map(side => {
    const arm = new THREE.Group()
    arm.position.set(side * 0.3, 1.38, 0)
    body.add(arm)
    piece(arm, new THREE.ConeGeometry(0.11, 0.42, 4), accent, 0, -0.18, 0).rotation.z = Math.PI
    return arm
  })
  head.position.y = 1.92
  piece(head, new THREE.IcosahedronGeometry(0.44, 0), white, 0, 0, 0).scale.set(1.08, 0.92, 0.95)
  let eyes
  let gem = null
  if (role === 'visual') {
    const eye = piece(head, new THREE.OctahedronGeometry(0.13), light, 0, 0.02, 0.38)
    eye.scale.z = 0.4
    eyes = [eye]
    // 頭の上の折りづる（くるくる回る）
    gem = new THREE.Group()
    gem.position.y = 0.53
    head.add(gem)
    piece(gem, new THREE.ConeGeometry(0.1, 0.3, 4), accent, 0, 0, 0).rotation.z = Math.PI / 2
    for (const side of [-1, 1]) piece(gem, new THREE.ConeGeometry(0.06, 0.32, 3), accent, 0, 0.05, side * 0.12).rotation.x = side * 1.1
  } else {
    eyes = [-0.13, 0.13].map(x => piece(head, new THREE.TetrahedronGeometry(0.06), light, x, 0.03, 0.39))
  }
  if (role === 'build') {   // 紙のかぶと
    piece(head, new THREE.ConeGeometry(0.5, 0.42, 4), accent, 0, 0.42, 0).rotation.y = Math.PI / 4
    for (const side of [-1, 1]) piece(head, new THREE.ConeGeometry(0.14, 0.32, 3), accent, side * 0.36, 0.3, 0.12).rotation.z = -side * 0.7
  }
  if (role === 'review') {  // 紙のメガネ
    piece(head, new THREE.BoxGeometry(0.74, 0.06, 0.06), dark, 0, 0.05, 0.36)
    for (const x of [-0.13, 0.13]) piece(head, new THREE.TorusGeometry(0.1, 0.02, 4, 6), dark, x, 0.03, 0.4)
    for (const side of [-1, 1]) piece(head, new THREE.ConeGeometry(0.12, 0.3, 3), accent, side * 0.34, 0.36, -0.1).rotation.z = -side * 0.4
  }
  return { arms, eyes, gem }
}

const NEW_STYLES = { plush: makePlush, block: makeBlock, astro: makeAstro, slime: makeSlime, animal: makeAnimal, paper: makePaper }

export function makeCharacter(style, role, color) {
  const body = new THREE.Group()
  body.position.z = -0.55
  const head = new THREE.Group()
  head.position.y = 1.95
  body.add(head)

  const paint = value => new THREE.MeshStandardMaterial({ color: value, roughness: 0.4, metalness: 0.12 })
  const colors = {
    base: color,
    accent: paint(color),
    cream: paint(0xf3e5cf),
    dark: paint(0x131720),
    metal: paint(0xb8b0a9),
    glass: new THREE.MeshStandardMaterial({
      color: color.clone().multiplyScalar(0.27), roughness: 0.16, metalness: 0.28,
    }),
    light: new THREE.MeshBasicMaterial({ color }),
    dim: new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(0.24) }),
  }

  const build = NEW_STYLES[style]
  if (build) {
    Object.assign(colors, {
      white: new THREE.MeshBasicMaterial({ color: 0xffffff }),
      darkShiny: new THREE.MeshStandardMaterial({ color: 0x131720, roughness: 0.25 }),
      creamMatte: new THREE.MeshStandardMaterial({ color: 0xf3e5cf, roughness: 0.8 }),
      accentMatte: new THREE.MeshStandardMaterial({ color, roughness: 0.8 }),
      visor: new THREE.MeshPhysicalMaterial({
        color: color.clone().lerp(new THREE.Color(0xffffff), 0.6), transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0.1,
      }),
      jelly: new THREE.MeshPhysicalMaterial({
        color, roughness: 0.15, metalness: 0, transparent: true, opacity: 0.85, clearcoat: 1, clearcoatRoughness: 0.1,
      }),
    })
    const { arms, eyes, gem = null } = build(body, head, role, colors)
    return { body, head, arms, eyes, gem }
  }

  const { cream, accent, dark, light } = colors
  shell(body, cream, 0.65, 0.66, 0.52, 0.15, 0, 1.17, 0)
  shell(body, accent, 0.42, style === 'mini' ? 0.37 : 0.24, 0.08, 0.035, 0, 1.19, 0.274)
  piece(body, new THREE.CylinderGeometry(0.15, 0.175, 0.23, 16), dark, 0, 1.58, 0)

  if (role === 'build' && style === 'mini') {
    for (const x of [-0.15, 0.15]) shell(body, accent, 0.067, 0.18, 0.055, 0.017, x, 1.42, 0.247)
  } else {
    const badge = shell(body, light, 0.101, 0.101, 0.025, 0.012, 0, 1.19, 0.325)
    if (role === 'visual') badge.rotation.z = Math.PI / 4
  }

  const arms = [-1, 1].map(side => {
    const arm = new THREE.Group()
    arm.position.set(side * 0.38, 1.34, 0)
    body.add(arm)
    ball(arm, accent, 0.126, 0, 0, 0)
    piece(arm, new THREE.CapsuleGeometry(0.087, 0.235, 4, 10), cream, 0, -0.16, 0)
    ball(arm, accent, 0.104, 0, -0.325, 0)
    return arm
  })
  const { eyes, gem = null } = style === 'retro' ? makeRetroHead(head, role, colors) : makeMiniHead(head, role, colors)
  return { body, head, arms, eyes, gem }
}

export function disposeCharacter(body) {
  const materials = new Set()
  body.traverse((part) => {
    if (!part.isMesh) return
    part.geometry.dispose()
    materials.add(part.material)
  })
  for (const material of materials) material.dispose()
}
