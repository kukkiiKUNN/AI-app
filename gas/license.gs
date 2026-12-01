// AI Crew の製品コードのサーバー（Google Apps Script）
// スプレッドシートの「拡張機能 → Apps Script」か、script.google.com で作ったプロジェクトに、このファイルをまるごと貼る
// （スプレッドシートとつながっていないときは、「AI Team 製品コード」というスプレッドシートを自動で作って使う）
// 管理者キーは「プロジェクトの設定 → スクリプト プロパティ」の ADMIN_KEY に入れる（ここには書かない）
//
// シート「codes」の列：
// コード | Macの上限 | 回数の上限 | 使った回数 | 使っているMac | メモ | 使える | 作った日 | パスワード
// パスワードは「塩:ハッシュ」の形で入る（そのままの文字は入らない）。空にすると、次に使う人が新しく作れる
// 上限が 0 のときは「無制限」

const SHEET = 'codes'
const HEAD = ['コード', 'Macの上限', '回数の上限', '使った回数', '使っているMac', 'メモ', '使える', '作った日', 'パスワード']

function doPost(e) {
  let data = {}
  try { data = JSON.parse(e.postData.contents) } catch (err) { return reply({ ok: false, error: '送られてきた内容が読めないよ' }) }

  // 同時に書きこまないように、1つずつ順番に
  const lock = LockService.getScriptLock()
  lock.waitLock(20000)
  try {
    return reply(handle(data))
  } catch (err) {
    return reply({ ok: false, error: 'サーバーでエラーが出たよ: ' + err.message })
  } finally {
    lock.releaseLock()
  }
}

// ブラウザで開いたとき用（動いているかの確認だけ）
function doGet() {
  return reply({ ok: true, message: 'AI Crew の製品コードのサーバーだよ' })
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON)
}

function book() {
  // スプレッドシートの中で作った GAS なら、そのスプレッドシート
  const here = SpreadsheetApp.getActiveSpreadsheet()
  if (here) return here
  // script.google.com で作った GAS なら、自分でスプレッドシートを作って、その場所を覚えておく
  const props = PropertiesService.getScriptProperties()
  const id = props.getProperty('SHEET_ID')
  if (id) return SpreadsheetApp.openById(id)
  const made = SpreadsheetApp.create('AI Team 製品コード')
  props.setProperty('SHEET_ID', made.getId())
  return made
}

function sheet() {
  const b = book()
  let sh = b.getSheetByName(SHEET)
  if (!sh) {
    sh = b.insertSheet(SHEET)
    sh.appendRow(HEAD)
    sh.setFrozenRows(1)
  }
  return sh
}

// コードの行をさがす（見つからなければ null）
function findRow(code) {
  const sh = sheet()
  const rows = sh.getDataRange().getValues()
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).trim().toUpperCase() === code) return { sh, at: i + 1, row: rows[i] }
  }
  return null
}

function info(row) {
  const macs = String(row[4] || '').split(',').filter(Boolean)
  return {
    code: String(row[0]),
    maxMacs: Number(row[1]) || 0,
    maxRuns: Number(row[2]) || 0,
    usedRuns: Number(row[3]) || 0,
    macList: macs,
    macs: macs.length,
    memo: String(row[5] || ''),
    active: row[6] !== false && String(row[6]).toUpperCase() !== 'FALSE',
    created: row[7] ? Utilities.formatDate(new Date(row[7]), 'Asia/Tokyo', 'yyyy/MM/dd') : '',
    pass: String(row[8] || ''),
  }
}

// パスワード：塩をまぜてハッシュにする
function hashOf(password, salt) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + ':' + password, Utilities.Charset.UTF_8)
  return Utilities.base64Encode(bytes)
}
function passOk(c, password) {
  if (!c.pass) return true
  const [salt, hash] = c.pass.split(':')
  return typeof password === 'string' && password.length > 0 && hashOf(password, salt) === hash
}

function publicInfo(c) {
  return { ok: true, maxMacs: c.maxMacs, macs: c.macs, maxRuns: c.maxRuns, usedRuns: c.usedRuns, memo: c.memo }
}

function handle(data) {
  const action = String(data.action || '')
  const mac = String(data.mac || '').slice(0, 60)

  // ===== 管理者だけ =====
  if (['list', 'create', 'update'].includes(action)) {
    const key = PropertiesService.getScriptProperties().getProperty('ADMIN_KEY')
    if (!key || data.admin !== key) return { ok: false, error: '管理者キーがちがうよ' }
    if (action === 'list') return { ok: true, codes: listCodes(), sheetUrl: book().getUrl() }
    if (action === 'create') return createCodes(data)
    if (action === 'update') return updateCode(data)
  }

  // ===== アプリから =====
  const code = String(data.code || '').trim().toUpperCase()
  if (!code || !mac) return { ok: false, error: 'コードがないよ' }
  const found = findRow(code)
  if (!found) return { ok: false, error: 'そのコードは見つからないよ' }
  const c = info(found.row)
  if (!c.active) return { ok: false, error: 'このコードは使えなくなっているよ' }
  const has = c.macList.includes(mac)

  if (action === 'activate') {
    // パスワード：まだなければ作ってもらう。もうあれば、合っているときだけ
    const password = typeof data.password === 'string' ? data.password : ''
    if (!c.pass) {
      if (!password) return { ok: false, need: 'create' }
      if (password.length < 6 || password.length > 100) return { ok: false, need: 'create', error: 'パスワードは6文字以上にしてね' }
      const salt = Utilities.getUuid()
      c.pass = salt + ':' + hashOf(password, salt)
      found.sh.getRange(found.at, 9).setValue(c.pass)
    } else if (!password) {
      return { ok: false, need: 'enter' }
    } else if (!passOk(c, password)) {
      return { ok: false, need: 'enter', error: 'パスワードがちがうよ' }
    }
    if (!has) {
      if (c.maxMacs && c.macs >= c.maxMacs) return { ok: false, error: `このコードは上限の${c.maxMacs}台まで使われているよ` }
      c.macList.push(mac)
      found.sh.getRange(found.at, 5).setValue(c.macList.join(','))
      c.macs = c.macList.length
    }
    return publicInfo(c)
  }
  if (!has) return { ok: false, error: 'このMacではこのコードが外されているよ。もう一度コードを入れてね' }

  if (action === 'check') return publicInfo(c)
  if (action === 'use') {
    if (c.maxRuns && c.usedRuns >= c.maxRuns) return { ok: false, error: `このコードは上限の${c.maxRuns}回まで使い切ったよ` }
    c.usedRuns += 1
    found.sh.getRange(found.at, 4).setValue(c.usedRuns)
    return publicInfo(c)
  }
  if (action === 'release') {
    if (!passOk(c, data.password)) return { ok: false, error: 'パスワードがちがうよ' }
    found.sh.getRange(found.at, 5).setValue(c.macList.filter((m) => m !== mac).join(','))
    return { ok: true }
  }
  return { ok: false, error: 'できない操作だよ' }
}

function listCodes() {
  const rows = sheet().getDataRange().getValues().slice(1)
  return rows.filter((r) => r[0]).map((r) => {
    const c = info(r)
    delete c.macList   // Macの番号は送らない
    c.hasPass = Boolean(c.pass)
    delete c.pass      // パスワードのハッシュも送らない
    return c
  }).reverse()   // 新しいものが上
}

// コードを作る（AITM-XXXX-XXXX-XXXX）
function createCodes(data) {
  const maxMacs = Math.max(0, Math.min(1000, Math.floor(Number(data.maxMacs) || 0)))
  const maxRuns = Math.max(0, Math.min(1000000, Math.floor(Number(data.maxRuns) || 0)))
  const count = Math.max(1, Math.min(50, Math.floor(Number(data.count) || 1)))
  const memo = String(data.memo || '').slice(0, 100)
  const sh = sheet()
  const made = []
  for (let i = 0; i < count; i++) {
    let code
    do { code = newCode() } while (findRow(code))
    sh.appendRow([code, maxMacs, maxRuns, 0, '', memo, true, new Date()])
    made.push(code)
  }
  return { ok: true, made, codes: listCodes() }
}

function newCode() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'   // まちがえやすい 0 O 1 I はなし
  const part = () => Array.from({ length: 4 }, () => letters[Math.floor(Math.random() * letters.length)]).join('')
  return `AITM-${part()}-${part()}-${part()}`
}

// 使える／止める、上限を変える、Macを全部外す
function updateCode(data) {
  const code = String(data.code || '').trim().toUpperCase()
  const found = findRow(code)
  if (!found) return { ok: false, error: 'そのコードは見つからないよ' }
  if (data.active !== undefined) found.sh.getRange(found.at, 7).setValue(!!data.active)
  if (data.maxMacs !== undefined) found.sh.getRange(found.at, 2).setValue(Math.max(0, Math.floor(Number(data.maxMacs) || 0)))
  if (data.maxRuns !== undefined) found.sh.getRange(found.at, 3).setValue(Math.max(0, Math.floor(Number(data.maxRuns) || 0)))
  if (data.resetMacs) found.sh.getRange(found.at, 5).setValue('')
  if (data.resetRuns) found.sh.getRange(found.at, 4).setValue(0)
  if (data.resetPass) found.sh.getRange(found.at, 9).setValue('')   // パスワードを忘れたとき
  return { ok: true, codes: listCodes() }
}
