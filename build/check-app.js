// できたアプリに、画面が読みこむファイルが全部入っているか確かめる（GitHub Actions で使う）
// 足りなければ失敗にして、こわれたアプリを Release に出さない
// 使い方：node build/check-app.js "dist/mac-arm64/AI Crew.app"（Windows は dist/win-unpacked）
const fs = require('fs')
const path = require('path')

// Mac は「AI Crew.app/Contents/Resources/app」、Windows は「win-unpacked/resources/app」
const given = path.resolve(process.argv[2])
const root = fs.existsSync(path.join(given, 'Contents')) ? path.join(given, 'Contents', 'Resources', 'app') : path.join(given, 'resources', 'app')
const html = fs.readFileSync(path.join(root, 'app', 'index.html'), 'utf8')
const map = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports

// import の名前 → アプリの中の場所
function resolve(name, from) {
  if (name.startsWith('.')) return path.resolve(path.dirname(from), name)
  for (const [key, to] of Object.entries(map)) {
    if (name === key) return path.resolve(root, 'app', to)
    if (key.endsWith('/') && name.startsWith(key)) return path.resolve(root, 'app', to + name.slice(key.length))
  }
  return null
}

const missing = []
const seen = new Set()
function check(file) {
  if (seen.has(file)) return
  seen.add(file)
  if (!fs.existsSync(file)) { missing.push(path.relative(root, file)); return }
  if (!file.endsWith('.js')) return
  const text = fs.readFileSync(file, 'utf8')
  for (const m of text.matchAll(/(?:^|\n)\s*(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    const name = m[1] || m[2]
    const to = resolve(name, file)
    if (to) check(to)
  }
}

// index.html が読みこむスクリプト
for (const m of html.matchAll(/<script[^>]+src="([^"]+)"/g)) check(path.resolve(root, 'app', m[1]))
for (const [, to] of Object.entries(map)) if (!to.endsWith('/')) check(path.resolve(root, 'app', to))
// main 側（package.json の build.files）。require('./〇〇') で読むファイルもたどる
function checkMain(file) {
  if (seen.has(file)) return
  seen.add(file)
  if (!fs.existsSync(file)) { missing.push(path.relative(root, file)); return }
  if (!file.endsWith('.js')) return
  // my-settings.js は自分のMacだけのファイル（なくてもいい）
  for (const m of fs.readFileSync(file, 'utf8').matchAll(/require\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g)) {
    if (/my-settings/.test(m[1])) continue
    let to = path.resolve(path.dirname(file), m[1])
    if (!fs.existsSync(to) && fs.existsSync(to + '.js')) to += '.js'
    else if (!path.extname(to)) to += '.js'
    checkMain(to)
  }
}
for (const name of ['main.js', 'preload.js', 'approve-mcp.js', 'icon.png']) checkMain(path.join(root, name))

if (missing.length) {
  console.error('アプリに入っていないファイルがあるよ:\n' + missing.map((f) => '  ' + f).join('\n'))
  process.exit(1)
}
console.log(`OK：${seen.size} 個のファイルを確かめた`)
