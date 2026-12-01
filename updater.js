// ===== アップデート（GitHub の Release から）=====
// アプリ版（AI Crew.app）：
//   コードだけ変わったときは app.asar（数MB）だけ入れかえる（速い）
//   Electron が変わったときは、アプリまるごと（zip）を入れかえる
// フォルダ版（npm start や、前の「入口だけのアプリ」）：
//   Release のアプリ版をダウンロードして「アプリケーション」に入れる（アプリ版への引っ越し）
const { app } = require('electron')
const { spawn } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')

const UPDATE_FORMAT = 1   // アップデートのしくみを変えたら上げる（古いアプリには、まるごとアップデートを使ってもらう）

let found = null   // 見つけたアップデート { version, small, file, notes }
let ready = null   // ダウンロードが終わって、入れかえを待っているもの

// 今のアプリの「土台」（これが同じなら、コードだけ入れかえればOK）
const myBase = () => `electron-${process.versions.electron}+u${UPDATE_FORMAT}`

async function getJson(url) {
  const res = await fetch(url, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'ai-crew' } })
  if (!res.ok) throw new Error(String(res.status))
  return res.json()
}

// いちばん新しい Release を見る
// 返すもの：{ version, notes, small, size } か null（まだ Release がない）
async function latest(repo) {
  let release
  try {
    release = await getJson(`https://api.github.com/repos/${repo}/releases/latest`)
  } catch (err) {
    if (err.message === '404') return null
    throw err
  }
  const version = release.tag_name.replace(/^v/, '')
  const zip = release.assets.find((a) => a.name.endsWith(`-${process.arch}.zip`))
  const asar = release.assets.find((a) => a.name.endsWith('-app.asar'))
  const info = release.assets.find((a) => a.name === 'update.json')
  if (!zip) return { version, notes: release.body || '', notReady: true }   // GitHub がまだアプリを作っている途中

  let small = false
  if (app.isPackaged && asar && info) {
    try { small = (await getJson(info.browser_download_url)).base === myBase() } catch {}
  }
  found = { version, small, file: small ? asar : zip }
  return { version, notes: release.body || '', small, size: found.file.size }
}

// ファイルをダウンロード（進み具合つき）
async function download(url, savePath, onProgress) {
  const res = await fetch(url, { headers: { 'User-Agent': 'ai-crew' } })
  if (!res.ok) throw new Error('ダウンロードできなかったよ（' + res.status + '）')
  const total = Number(res.headers.get('content-length')) || found.file.size || 0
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
// （コードだけ）
const SMALL_SCRIPT = `
  while kill -0 "$OLD_PID" 2>/dev/null; do sleep 0.3; done
  RES="$NOW_APP/Contents/Resources"
  cp "$RES/app.asar" "$WORK/old.asar" || exit 1
  if ! cp "$NEW_FILE" "$RES/app.asar"; then cp "$WORK/old.asar" "$RES/app.asar"; fi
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
    if (found.small) {
      // 名前を .asar にすると Electron が特別あつかいするので、別の名前で保存する
      file = path.join(work, 'app-new.bin')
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
    ready = { file, work, place, small: found.small, version: found.version }
    return { ok: true }
  } catch (err) {
    fs.rmSync(work, { recursive: true, force: true })
    return { ok: false, error: err.message }
  }
}

// アプリを閉じて入れかえる（入れかえたら自動で開く）
function apply() {
  if (!ready) return false
  const home = os.homedir()
  const helper = spawn('/bin/bash', ['-c', ready.small ? SMALL_SCRIPT : FULL_SCRIPT], {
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

module.exports = { latest, prepare, apply, myBase }
