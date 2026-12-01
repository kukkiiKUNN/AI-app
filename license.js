// 製品コード（main.js から使う）
// コードと回数は、Google スプレッドシート＋GAS（gas/license.gs）に記録する
// settings.js の licenseUrl が空のあいだは、製品コードなしで使える
const fs = require('fs')
const path = require('path')
const os = require('os')
const crypto = require('crypto')
const { app, safeStorage, clipboard } = require('electron')
const settings = require('./settings')

const file = () => path.join(app.getPath('userData'), 'license.json')
const OFFLINE_DAYS = 7   // ネットにつながらなくても、最後に確認できてから7日は使える

function readSaved() {
  try { return JSON.parse(fs.readFileSync(file(), 'utf8')) } catch { return {} }
}
function writeSaved(data) {
  fs.writeFileSync(file(), JSON.stringify(data, null, 2))
}

// このMacの番号（最初に1回だけ作る。コードの「台数」を数えるのに使う）
function macId() {
  const saved = readSaved()
  if (saved.mac) return saved.mac
  saved.mac = crypto.randomUUID()
  writeSaved(saved)
  return saved.mac
}

const needed = () => !!(settings.licenseUrl || '').trim()

// ===== パスワード（このMacの中では、塩をまぜたハッシュだけ持つ）=====
let unlocked = false   // このアプリを開いているあいだ、パスワードでログインしたか
function passHash(password, salt = crypto.randomBytes(16).toString('hex')) {
  return salt + ':' + crypto.scryptSync(String(password), salt, 32).toString('hex')
}
function passOk(saved, password) {
  if (!saved.pass) return false
  const [salt, hash] = saved.pass.split(':')
  const test = crypto.scryptSync(String(password || ''), salt, 32)
  return crypto.timingSafeEqual(test, Buffer.from(hash, 'hex'))
}

// GAS に送る（GAS は POST のあと別の場所に飛ぶので、fetch についていってもらう）
async function ask(action, data = {}) {
  const url = (settings.licenseUrl || '').trim()
  if (!url) return { ok: false, error: '製品コードのサーバーが設定されていないよ' }
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },   // GAS は text/plain だと素直に受け取れる
      body: JSON.stringify({ action, mac: macId(), ...data }),
      redirect: 'follow',
      signal: AbortSignal.timeout(20000),
    })
    const text = await res.text()
    try { return JSON.parse(text) } catch { return { ok: false, offline: true, error: 'サーバーの返事が読めなかったよ（GASのURLとデプロイを確認してね）' } }
  } catch {
    return { ok: false, offline: true, error: '製品コードを確認できなかったよ（ネットにつながってる？）' }
  }
}

// 画面に見せる形（コードは前と後ろだけ見せる）
function view(saved, extra = {}) {
  const code = saved.code || ''
  return {
    needed: needed(),
    deviceName: os.hostname().replace(/\.local$/i, '') || 'このMac',
    ok: !needed() || !!saved.okAt,
    code: code ? code.slice(0, 5) + '…' + code.slice(-4) : '',
    maxMacs: saved.maxMacs ?? 0,
    macs: saved.macs ?? 0,
    maxRuns: saved.maxRuns ?? 0,
    usedRuns: saved.usedRuns ?? 0,
    memo: saved.memo || '',
    ...extra,
  }
}
function remember(saved, r) {
  Object.assign(saved, {
    okAt: Date.now(), maxMacs: r.maxMacs, macs: r.macs, maxRuns: r.maxRuns, usedRuns: r.usedRuns, memo: r.memo || '',
  })
  writeSaved(saved)
}

// 起動したとき・設定を開いたときの確認
async function status() {
  if (!needed()) return view({})
  const saved = readSaved()
  if (isAdmin()) return view(saved, { ok: true, admin: true })   // 管理者はコードなしで使える
  if (!saved.code) return view(saved, { ok: false })
  // 前のバージョンでコードを入れた人は、まずパスワードを作る（作るまで使えない）
  if (!saved.pass) return view(saved, { ok: false, need: 'create', again: true })
  const r = await ask('check', { code: saved.code })
  // 2回目からは、コードではなくパスワードでログイン
  if (r.ok) { remember(saved, r); return view(saved, unlocked ? {} : { ok: false, login: true }) }
  if (r.offline) {
    // つながらないときは、最後に確認できてから7日まで使える
    const fresh = saved.okAt && Date.now() - saved.okAt < OFFLINE_DAYS * 86400000
    if (fresh && !unlocked) return view(saved, { ok: false, login: true, warn: r.error })
    return view(saved, { ok: !!fresh, warn: r.error })
  }
  // コードが止められた・このMacが外された など
  delete saved.okAt
  writeSaved(saved)
  return view(saved, { ok: false, error: r.error })
}

// 起動してすぐ用：サーバーに聞かずに、このMacに保存してあるものだけで決める（ロック画面をすぐ出すため）
// ログイン済みのときは null（ちゃんとした確認は status() でやる）
function quick() {
  if (!needed()) return view({})
  const saved = readSaved()
  if (isAdmin()) return view(saved, { ok: true, admin: true })
  if (!saved.code) return view(saved, { ok: false })
  if (!saved.pass) return view(saved, { ok: false, need: 'create', again: true })
  if (!unlocked) return view(saved, { ok: false, login: true })
  return null
}

// コードを入れる（パスワードも）
// 1回目：コードだけ送る → サーバーが「パスワードを作って」(create) か「パスワードを入れて」(enter) と返す
// 2回目：コードとパスワードを送る → OKならこのMacで使えるようになる
async function activate(code, password) {
  const saved = readSaved()
  code = String(code || saved.code || '').trim().toUpperCase()
  if (!/^[A-Z0-9-]{8,40}$/.test(code)) return view(saved, { ok: false, error: 'コードの形がちがうよ' })
  if (password !== undefined && (typeof password !== 'string' || password.length < 6 || password.length > 100)) {
    return view(saved, { ok: false, need: 'create', pendingCode: code, error: 'パスワードは6文字以上にしてね' })
  }
  const r = await ask('activate', password === undefined ? { code } : { code, password })
  if (!r.ok) return view(saved, { ok: !r.need && unlocked && !!saved.okAt, need: r.need, pendingCode: r.need ? code : '', error: r.error })
  // 古い GAS（パスワードを知らない）だと、パスワードなしでも OK が返ってくる → パスワードを作ってもらう
  if (password === undefined) return view(saved, { ok: false, need: 'create', pendingCode: code })
  saved.code = code
  saved.pass = passHash(password)
  unlocked = true
  remember(saved, r)
  return view(saved)
}

// 2回目から：パスワードでログイン（このMacの中だけで確かめる。ネットがなくてもOK）
async function login(password) {
  const saved = readSaved()
  if (!saved.code || !saved.pass) return view(saved, { ok: false, error: '先にコードを入れてね' })
  let right = false
  try { right = passOk(saved, password) } catch {}
  if (!right) return view(saved, { ok: false, login: true, error: 'パスワードがちがうよ' })
  unlocked = true
  return status()
}

// このMacからコードを外す（台数が1つ空く）
async function release(password) {
  const saved = readSaved()
  if (saved.pass) {
    let right = false
    try { right = passOk(saved, password) } catch {}
    if (!right) return view(saved, { error: 'パスワードがちがうよ' })
  }
  if (saved.code) {
    const result = await ask('release', { code: saved.code, password })
    if (!result.ok) return view(saved, { error: result.error })
  }
  const mac = saved.mac
  unlocked = false
  writeSaved({ mac })
  return view({ mac }, { ok: !needed() })
}

function copyCode() {
  const { code, okAt } = readSaved()
  if (!code || !okAt || !needed()) return false
  clipboard.writeText(code)
  return true
}

// チームで実行するたびに1回数える。使えないときは { ok:false, error }
async function useOnce() {
  if (!needed() || isAdmin()) return { ok: true }
  const saved = readSaved()
  if (!saved.code) return { ok: false, error: '製品コードを入れてね（⚙️ 設定 → ライセンス）' }
  if (!unlocked) return { ok: false, error: 'パスワードでログインしてね' }
  // 回数の上限がないコードは、サーバーに聞かずに数えるだけ（つながらなくても動く）
  if (!saved.maxRuns) {
    ask('use', { code: saved.code }).then((r) => {
      const current = readSaved()
      if (r.ok && current.okAt && current.code === saved.code) remember(current, r)
    })
    return { ok: true }
  }
  const r = await ask('use', { code: saved.code })
  if (!r.ok) return { ok: false, error: r.error }
  remember(saved, r)
  return { ok: true, left: r.maxRuns - r.usedRuns }
}

// ===== 管理者（コードを作る人）=====
// 管理者キーは、このMacの中に暗号化して保存する（リポジトリには入れない）
function adminKey() {
  const saved = readSaved()
  if (!saved.admin || !safeStorage.isEncryptionAvailable()) return ''
  try { return safeStorage.decryptString(Buffer.from(saved.admin, 'base64')) } catch { return '' }
}
async function adminLogin(key) {
  key = String(key || '').trim()
  if (!key) return { ok: false, error: '管理者キーを入れてね' }
  if (!safeStorage.isEncryptionAvailable()) return { ok: false, error: 'このMacでは暗号化して保存できないよ' }
  const r = await ask('list', { admin: key })
  if (!r.ok) return r
  const saved = readSaved()
  saved.admin = safeStorage.encryptString(key).toString('base64')
  writeSaved(saved)
  return r
}
function adminLogout() {
  const saved = readSaved()
  delete saved.admin
  writeSaved(saved)
  return { ok: true }
}
async function admin(action, data = {}) {
  const key = adminKey()
  if (!key) return { ok: false, error: '管理者キーが入っていないよ', noAdmin: true }
  if (!['list', 'create', 'update'].includes(action)) return { ok: false, error: 'できない操作だよ' }
  return ask(action, { admin: key, ...data })
}
const isAdmin = () => !!adminKey()

module.exports = { needed, quick, status, activate, login, release, copyCode, useOnce, adminLogin, adminLogout, admin, isAdmin }
