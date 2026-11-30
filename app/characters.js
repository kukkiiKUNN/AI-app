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

export function makeCharacter(style, role, color) {
  const body = new THREE.Group()
  body.position.z = -0.55
  const head = new THREE.Group()
  head.position.y = 1.95
  body.add(head)

  const paint = value => new THREE.MeshStandardMaterial({ color: value, roughness: 0.4, metalness: 0.12 })
  const colors = {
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
