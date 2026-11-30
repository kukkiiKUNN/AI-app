// ロック画面のうしろの「粒でできた、ぶよぶよ動く大きな玉」
import * as THREE from 'three'

const COLORS = [0xd97757, 0x10a37f, 0x5b8cff, 0x8b5cf6, 0xec4899, 0x22c5dd]   // AIたちの色

let renderer = null
let scene, camera, blob, stuff
let running = false
let startAt = 0

function setup(canvas) {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  scene = new THREE.Scene()
  camera = new THREE.PerspectiveCamera(40, 1, 0.1, 50)
  camera.position.z = 6.4

  // 玉の表面に、ひまわりの種みたいにまんべんなく粒をならべる
  const count = 14000
  const spot = new Float32Array(count * 3)
  const color = new Float32Array(count * 3)
  const seed = new Float32Array(count)
  const golden = Math.PI * (3 - Math.sqrt(5))
  const c = new THREE.Color()
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 2
    const r = Math.sqrt(1 - y * y)
    const a = golden * i
    spot.set([Math.cos(a) * r, y, Math.sin(a) * r], i * 3)
    // 上から下へ、AIの色がグラデーションでまざる
    const k = ((y + 1) / 2) * (COLORS.length - 1)
    const from = Math.floor(k)
    c.set(COLORS[from]).lerp(new THREE.Color(COLORS[Math.min(from + 1, COLORS.length - 1)]), k - from)
    color.set([c.r, c.g, c.b], i * 3)
    seed[i] = Math.random()
  }
  const shape = new THREE.BufferGeometry()
  shape.setAttribute('position', new THREE.BufferAttribute(spot, 3))
  shape.setAttribute('color', new THREE.BufferAttribute(color, 3))
  shape.setAttribute('seed', new THREE.BufferAttribute(seed, 1))

  stuff = {
    time: { value: 0 },
    size: { value: 3.8 * renderer.getPixelRatio() },
  }
  blob = new THREE.Points(shape, new THREE.ShaderMaterial({
    uniforms: stuff,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      uniform float time;
      uniform float size;
      attribute float seed;
      varying vec3 tint;
      varying float fade;
      // いくつかの波をかさねて、ぶよぶよさせる
      float wobble(vec3 n, float t) {
        return sin(n.x * 2.6 + t * 0.9) * 0.22
             + sin(n.y * 3.4 - t * 1.2) * 0.17
             + sin(n.z * 4.1 + t * 0.7) * 0.12
             + sin((n.x + n.y) * 5.3 + t * 1.6) * 0.07
             + sin((n.y - n.z) * 7.0 - t * 2.1) * 0.04;
      }
      void main() {
        vec3 n = normalize(position);
        float w = wobble(n, time);
        float r = 1.85 + w + sin(time * 2.0 + seed * 40.0) * 0.012;
        vec4 view = modelViewMatrix * vec4(n * r, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = size * (0.6 + seed * 0.8) * (6.0 / -view.z);
        tint = color * (0.95 + w * 1.4);
        fade = smoothstep(-2.2, 1.2, view.z + 6.4);   // うしろ側の粒はうすく
      }`,
    fragmentShader: `
      varying vec3 tint;
      varying float fade;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float soft = smoothstep(0.5, 0.0, d);
        gl_FragColor = vec4(tint, soft * (0.35 + fade * 0.65));
      }`,
  }))
  scene.add(blob)
}

function resize() {
  const canvas = renderer.domElement
  const w = canvas.clientWidth
  const h = canvas.clientHeight
  if (!w || !h) return
  renderer.setSize(w, h, false)
  camera.aspect = w / h
  // 横長でも縦長でも、玉が画面からはみ出しすぎないように
  camera.position.z = w / h < 1 ? 6.4 / (w / h) * 0.8 : 6.4
  camera.updateProjectionMatrix()
}

const still = matchMedia('(prefers-reduced-motion: reduce)').matches

function loop() {
  if (!running) return
  const t = (performance.now() - startAt) / 1000
  stuff.time.value = still ? 2 : t
  blob.rotation.y = still ? 0.4 : t * 0.08
  blob.rotation.x = 0.35 + (still ? 0 : Math.sin(t * 0.2) * 0.1)
  renderer.render(scene, camera)
  if (!still) requestAnimationFrame(loop)
}

export function startBlob(canvas) {
  if (running) return
  if (!renderer) {
    try { setup(canvas) } catch { return }   // WebGL が使えなくても、ロック画面は使えるように
    new ResizeObserver(resize).observe(canvas)
    startAt = performance.now()
  }
  running = true
  resize()
  loop()
}

export function stopBlob() {
  running = false
}
