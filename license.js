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
  const r = await ask('check', { code: saved.code })
  if (r.ok) { remember(saved, r); return view(saved) }
  if (r.offline) {
    // つながらないときは、最後に確認できてから7日まで使える
    const fresh = saved.okAt && Date.now() - saved.okAt < OFFLINE_DAYS * 86400000
    return view(saved, { ok: !!fresh, warn: r.error })
  }
  // コードが止められた・このMacが外された など
  delete saved.okAt
  writeSaved(saved)
  return view(saved, { ok: false, error: r.error })
}

// コードを入れる
async function activate(code) {
  code = String(code || '').trim().toUpperCase()
  if (!/^[A-Z0-9-]{8,40}$/.test(code)) return view(readSaved(), { ok: false, error: 'コードの形がちがうよ' })
  const r = await ask('activate', { code })
  const saved = readSaved()
  if (!r.ok) return view(saved, { error: r.error })   // 前のコードが使えていれば、そのまま使える
  saved.code = code
  remember(saved, r)
  return view(saved)
}

// このMacからコードを外す（台数が1つ空く）
async function release() {
  const saved = readSaved()
  if (saved.code) {
    const result = await ask('release', { code: saved.code })
    if (!result.ok) return view(saved, { error: result.error })
  }
  const mac = saved.mac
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

module.exports = { needed, status, activate, release, copyCode, useOnce, adminLogin, adminLogout, admin, isAdmin }
