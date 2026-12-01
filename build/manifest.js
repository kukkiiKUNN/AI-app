// できたアプリの中身（Resources/app）のファイルの一覧を作る（GitHub Actions で使う）
// アプリは、この一覧と自分のファイルをくらべて、変わったファイルだけダウンロードする
// 使い方：node build/manifest.js "dist/mac-arm64/AI Crew.app" 0.27.0-beta > dist/update.json
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

const [appPath, version] = process.argv.slice(2)
const root = path.resolve(appPath, 'Contents', 'Resources', 'app')   // require で読むので、ちゃんとした場所にする
const pkg = require(path.join(root, 'package.json'))

const files = {}
function walk(dir) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name)
    const rel = path.relative(root, full).split(path.sep).join('/')
    if (rel === 'node_modules') continue   // 部品は「土台」に入る（変わったら、まるごとアップデート）
    if (fs.statSync(full).isDirectory()) walk(full)
    else {
      const data = fs.readFileSync(full)
      files[rel] = [crypto.createHash('sha256').update(data).digest('hex'), data.length]
    }
  }
}
walk(root)

// 土台：Electron と部品（dependencies）が同じなら、ファイルだけ入れかえればOK
const deps = crypto.createHash('sha256').update(JSON.stringify(pkg.dependencies || {})).digest('hex').slice(0, 12)
const base = `electron-${require('electron/package.json').version}+deps-${deps}+u3`   // updater.js の UPDATE_FORMAT と同じ数にする
process.stdout.write(JSON.stringify({ version, base, files }))
