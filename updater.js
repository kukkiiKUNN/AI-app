// ===== アップデート（GitHub の Release から）=====
// アプリ版（AI Crew.app）：
//   ふつうは「変わったファイルだけ」ダウンロードして入れかえる（数KB〜。速い）
//     Release の update.json にファイルの一覧（ハッシュ）があるので、自分のファイルとくらべる
//     ファイルは GitHub のそのバージョンのところから取って、ハッシュが合うか確かめる
//   Electron や部品（dependencies）が変わったときだけ、アプリまるごと（zip）を入れかえる
// フォルダ版（npm start や、前の「入口だけのアプリ」）：
//   Release のアプリ版をダウンロードして「アプリケーション」に入れる（アプリ版への引っ越し）
const { app } = require('electron')
const { spawn } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')

const crypto = require('crypto')
const { IS_WIN } = require('./platform')
const UPDATE_FORMAT = 3   // アップデートのしくみを変えたら上げる（古いアプリには、まるごとアップデートを使ってもらう）
const appDir = path.join(__dirname)   // アプリの中身（Resources/app）

let found = null   // 見つけたアップデート { version, small, file, notes }
let ready = null   // ダウンロードが終わって、入れかえを待っているもの

// 今のアプリの「土台」（これが同じなら、ファイルだけ入れかえればOK。build/manifest.js と同じ作り方）
function myBase() {
  const deps = require('./package.json').dependencies || {}
  const hash = crypto.createHash('sha256').update(JSON.stringify(deps)).digest('hex').slice(0, 12)
  return `electron-${process.versions.electron}+deps-${hash}+u${UPDATE_FORMAT}`
}

// 自分のファイルとくらべて、変わったもの・なくなったものを出す
function diffFiles(files) {
  const changed = []
  for (const [rel, [sha, size]] of Object.entries(files)) {
    const full = path.join(appDir, rel)
    let mine = ''
    try { mine = crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex') } catch {}
    if (mine !== sha) changed.push({ rel, sha, size })
  }
  const gone = []
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name)
      const rel = path.relative(appDir, full).split(path.sep).join('/')
      if (rel === 'node_modules') continue
      if (fs.statSync(full).isDirectory()) walk(full)
      else if (!files[rel]) gone.push(rel)
    }
  }
  walk(appDir)
  return { changed, gone }
}

async function getJson(url) {
  const res = await fetch(url, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'ai-crew' } })
  if (!res.ok) throw new Error(String(res.status))
  return res.json()
}

// いちばん新しい Release を見る
// 返すもの：{ version, notes, small, size } か null（まだ Release がない）
async function latest(repo) {
  found = null
  let release
  try {
    release = await getJson(`https://api.github.com/repos/${repo}/releases/latest`)
  } catch (err) {
    if (err.message === '404') return null
    throw err
  }
  const version = release.tag_name.replace(/^v/, '')
  // まるごとのとき：Mac は zip、Windows はインストーラー（.exe）
  const zip = release.assets.find((a) => a.name.endsWith(`-${process.arch}.${IS_WIN ? 'exe' : 'zip'}`))
  const info = release.assets.find((a) => a.name === 'update.json')
  if (!zip) return { version, notes: release.body || '', notReady: true }   // GitHub がまだアプリを作っている途中

  // 土台が同じで、アプリの中身がふつうのフォルダ（asar ではない）なら、変わったファイルだけ
  if (app.isPackaged && info && !__dirname.includes('app.asar')) {
    try {
      const manifest = await getJson(info.browser_download_url)
      if (manifest.base === myBase() && manifest.files) {
        const { changed, gone } = diffFiles(manifest.files)
        const pkg = release.assets.find((a) => a.name === 'app-package.json')   // package.json はアプリ用に書きかえられているので Release から
        const size = changed.reduce((n, f) => n + f.size, 0)
        found = { version, delta: true, changed, gone, repo, pkg, file: { size } }
        return { version, notes: release.body || '', small: true, size, count: changed.length }
      }
    } catch {}
  }
  found = { version, small: false, file: zip }
  return { version, notes: release.body || '', small: false, size: zip.size }
}

// ファイルをダウンロード（進み具合つき）
async function download(url, savePath, onProgress = () => {}) {
  const res = await fetch(url, { headers: { 'User-Agent': 'ai-crew' } })
  if (!res.ok) throw new Error('ダウンロードできなかったよ（' + res.status + '）')
  // 圧縮して送られてくるとき（GitHub の raw など）は content-length が圧縮後の大きさなので、比べない（中身はハッシュで確かめる）
  const zipped = res.headers.get('content-encoding')
  const total = zipped ? 0 : Number(res.headers.get('content-length')) || 0
  const file = fs.createWriteStream(savePath)
  let got = 0
  let last = 0
  const reader = res.body.getReader()
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    file.write(Buffer.from(value))
    got += value.length
    if (Date.now() - last > 300) { onProgress(got, total); last = Date.now() }
  }
  await new Promise((resolve, reject) => file.end((err) => (err ? reject(err) : resolve())))
  if (total && got !== total) throw new Error('ダウンロードが途中で切れたみたい')
}

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args)
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(cmd + ' がうまくいかなかったよ'))))
    p.on('error', reject)
  })
}

// アプリが閉じたあとに動く、入れかえ用のスクリプト
// （変わったファイルだけ。$WORK/files の中身を Resources/app に上書きする。なくなったファイルは apply() で消す）
const DELTA_SCRIPT = `
  while kill -0 "$OLD_PID" 2>/dev/null; do sleep 0.3; done
  cp -R "$WORK/files/." "$NOW_APP/Contents/Resources/app/" || exit 1
  plutil -replace CFBundleShortVersionString -string "$VERSION" "$NOW_APP/Contents/Info.plist"
  plutil -replace CFBundleVersion -string "$VERSION" "$NOW_APP/Contents/Info.plist"
  codesign --force --deep --sign - "$NOW_APP" 2>/dev/null
  xattr -dr com.apple.quarantine "$NOW_APP" 2>/dev/null
  open "$NOW_APP"
  rm -rf "$WORK"
`
// （まるごと。フォルダ版からの引っ越しもこれ。前の「入口だけのアプリ」は消す）
const FULL_SCRIPT = `
  while kill -0 "$OLD_PID" 2>/dev/null; do sleep 0.3; done
  mkdir -p "$(dirname "$NOW_APP")"
  if [ -d "$NOW_APP" ]; then mv "$NOW_APP" "$NOW_APP.old" || exit 1; fi
  if mv "$NEW_FILE" "$NOW_APP"; then rm -rf "$NOW_APP.old"; else [ -d "$NOW_APP.old" ] && mv "$NOW_APP.old" "$NOW_APP"; fi
  if [ -d "$OLD_LAUNCHER" ] && grep -q "ai-team-launcher" "$OLD_LAUNCHER/Contents/Resources/app/package.json" 2>/dev/null; then rm -rf "$OLD_LAUNCHER"; fi
  xattr -dr com.apple.quarantine "$NOW_APP" 2>/dev/null
  open "$NOW_APP"
  rm -rf "$WORK"
`

// 入れる場所
function placeOf() {
  if (IS_WIN) return app.isPackaged ? path.dirname(process.execPath) : path.join(os.tmpdir(), 'ai-crew-install')   // Windows はインストーラーが入れる
  if (app.isPackaged) return path.resolve(process.execPath, '..', '..', '..')   // .../AI Crew.app
  return path.join(os.homedir(), 'Applications', 'AI Crew.app')                // フォルダ版からの引っ越し先
}

// ダウンロードして、入れかえの準備をする（入れかえはアプリを閉じたあと）
async function prepare(onProgress) {
  if (!found) return { ok: false, error: '先にアップデートを確認してね' }
  const place = placeOf()
  if (place.startsWith('/Volumes/') || place.includes('AppTranslocation')) {
    return { ok: false, error: 'AI Crew を「アプリケーション」フォルダに入れてから開いてね（ダウンロードした dmg の中から直接開いているみたい）' }
  }
  try {
    fs.mkdirSync(path.dirname(place), { recursive: true })
    fs.accessSync(path.dirname(place), fs.constants.W_OK)
  } catch {
    return { ok: false, error: 'アプリの場所に書きこめないみたい' }
  }
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-crew-update-'))
  try {
    let file
    if (found.delta) {
      // 変わったファイルだけ。GitHub のそのバージョンのところから取って、ハッシュが合うか確かめる
      file = path.join(work, 'files')
      const total = found.file.size
      let got = 0
      for (const f of found.changed) {
        if (f.rel.includes('..')) throw new Error('ファイルの名前がおかしいよ')
        const save = path.join(file, f.rel)
        fs.mkdirSync(path.dirname(save), { recursive: true })
        const url = f.rel === 'package.json' && found.pkg
          ? found.pkg.browser_download_url
          : `https://raw.githubusercontent.com/${found.repo}/v${found.version}/${f.rel.split('/').map(encodeURIComponent).join('/')}`
        await download(url, save)
        const sha = crypto.createHash('sha256').update(fs.readFileSync(save)).digest('hex')
        if (sha !== f.sha) throw new Error(`${f.rel} の中身が合わなかったよ（もう一度ためしてね）`)
        got += f.size
        onProgress(got, total)
      }
      fs.mkdirSync(file, { recursive: true })
    } else if (IS_WIN) {
      // Windows：インストーラーをダウンロード（入れかえはアプリを閉じたあと、インストーラーがやる）
      file = path.join(work, 'AI-Crew-Setup.exe')
      await download(found.file.browser_download_url, file, onProgress)
    } else {
      const zip = path.join(work, 'update.zip')
      const dir = path.join(work, 'new')
      await download(found.file.browser_download_url, zip, onProgress)
      await run('/usr/bin/ditto', ['-x', '-k', zip, dir])
      const name = fs.readdirSync(dir).find((n) => n.endsWith('.app'))
      if (!name) throw new Error('zip の中にアプリがなかったよ')
      file = path.join(dir, name)
    }
    ready = { file, work, place, delta: Boolean(found.delta), gone: found.gone || [], version: found.version }
    return { ok: true }
  } catch (err) {
    fs.rmSync(work, { recursive: true, force: true })
    return { ok: false, error: err.message }
  }
}

// アプリを閉じて入れかえる（入れかえたら自動で開く）
function apply() {
  if (!ready) return false
  // 新しいバージョンでなくなったファイルを消す（アプリの中身のフォルダの中だけ）
  for (const rel of ready.gone) {
    const full = path.resolve(appDir, rel)
    if (full.startsWith(appDir + path.sep) && !rel.includes('..')) fs.rmSync(full, { force: true })
  }
  if (IS_WIN) return applyWin()
  const home = os.homedir()
  const helper = spawn('/bin/bash', ['-c', ready.delta ? DELTA_SCRIPT : FULL_SCRIPT], {
    detached: true,
    stdio: 'ignore',
    env: {
      ...process.env,
      OLD_PID: String(process.pid),
      NOW_APP: ready.place,
      NEW_FILE: ready.file,
      VERSION: ready.version,
      WORK: ready.work,
      // 名前を変える前の「入口だけのアプリ」（make-app.sh で作ったもの）。中身が入口のときだけ消す
      OLD_LAUNCHER: path.join(home, 'Applications', 'AI Team.app'),
    },
  })
  helper.unref()
  return true
}

// Windows：変わったファイルはその場で上書きして開きなおす。まるごとのときはインストーラーを静かに動かす
function applyWin() {
  if (ready.delta) {
    fs.cpSync(ready.file, appDir, { recursive: true, force: true })
    fs.rmSync(ready.work, { recursive: true, force: true })
    app.relaunch()
    return true
  }
  // /S = 何も聞かずに入れる、--force-run = 入れ終わったら開く
  const args = app.isPackaged ? ['/S', '--force-run'] : []
  spawn(ready.file, args, { detached: true, stdio: 'ignore' }).unref()
  return true
}

module.exports = { latest, prepare, apply, myBase }
