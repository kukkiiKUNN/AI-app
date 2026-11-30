// 製品コードの画面（設定 → アカウント、最初のロック画面、管理者のコード作り）
import { startBlob, stopBlob } from './lock-blob.js'
const $ = (id) => document.getElementById(id)
const esc = (text) => String(text ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]))
const limit = (used, max, unit) => (max ? `${used} / ${max}${unit}` : `${used}${unit}（無制限）`)
const row = (title, note, ctl = '') => `<div class="srow"><div class="srow-text"><b>${title}</b><small>${note}</small></div><div class="srow-ctl">${ctl}</div></div>`

let state = null

// ===== 設定 → アカウント の「製品コード」 =====
function renderLicense() {
  const st = state
  const box = $('licRows')
  if (!st) { box.innerHTML = row('製品コード', '確認中…'); return }
  if (!st.needed) { box.innerHTML = row('製品コード', '今は製品コードなしで使えるよ'); return }
  if (st.admin) { box.innerHTML = row('製品コード', '管理者として使っているよ（コードはいらない）'); return }

  if (st.ok && st.code) {
    const runsLeft = st.maxRuns ? `あと ${Math.max(0, st.maxRuns - st.usedRuns)} 回` : '回数の上限なし'
    box.innerHTML =
      row('製品コード', st.warn ? esc(st.warn) : '使えているよ', `<span class="set-value">${esc(st.code)}</span><button id="licRelease" class="set-btn">このMacから外す</button>`) +
      row('使っているMac', 'このコードを入れているMacの台数', `<span class="set-value">${limit(st.macs, st.maxMacs, '台')}</span>`) +
      row('チームで実行した回数', runsLeft, `<span class="set-value">${limit(st.usedRuns, st.maxRuns, '回')}</span>`)
    $('licRelease').onclick = async () => {
      $('licRelease').disabled = true
      state = await window.api.licenseRelease()
      renderLicense()
      showLock()
    }
    return
  }

  box.innerHTML = row('製品コード', st.error ? esc(st.error) : 'アプリを使うためのコードを入れてね',
    `<input id="licCode" placeholder="AITM-XXXX-XXXX-XXXX" autocomplete="off" spellcheck="false"><button id="licGo" class="set-btn">使う</button>`)
  $('licGo').onclick = () => useCode($('licCode').value, $('licGo'))
  $('licCode').onkeydown = (e) => { if (e.key === 'Enter') useCode($('licCode').value, $('licGo')) }
}

async function useCode(code, button) {
  if (!code.trim()) return
  button.disabled = true
  state = await window.api.licenseActivate(code)
  button.disabled = false
  renderLicense()
  showLock()
  return state
}

// ===== ロック画面 =====
function showLock() {
  const locked = state && state.needed && !state.ok
  $('lockBox').classList.toggle('hidden', !locked)
  if (locked) startBlob($('lockBlob'))
  else stopBlob()
  $('lockMsg').textContent = locked ? (state.error || state.warn || '') : ''
  if (locked) setTimeout(() => $('lockCode').focus(), 50)
}
$('lockGo').onclick = async () => {
  const r = await useCode($('lockCode').value, $('lockGo'))
  if (r && !r.ok) $('lockMsg').textContent = r.error || 'このコードは使えないよ'
}
// ロック中でもアップデートはできるように（設定のボタンと同じ動き）
$('lockUpdate').onclick = () => $('setUpdate').click()
$('lockCode').onkeydown = (e) => { if (e.key === 'Enter') $('lockGo').click() }
$('lockAdminOpen').onclick = () => { $('lockAdmin').classList.toggle('hidden'); $('lockAdminKey').focus() }
$('lockAdminGo').onclick = async () => {
  const r = await adminLogin($('lockAdminKey').value, $('lockAdminGo'))
  if (!r.ok) $('lockMsg').textContent = r.error
}
$('lockAdminKey').onkeydown = (e) => { if (e.key === 'Enter') $('lockAdminGo').click() }

// ===== 管理者：コードを作る =====
let codes = null     // コードの一覧（管理者のときだけ）
let sheetUrl = ''    // 記録しているスプレッドシート
let made = []        // 今作ったコード

async function adminLogin(key, button) {
  button.disabled = true
  const r = await window.api.adminLogin(key)
  button.disabled = false
  if (r.ok) {
    codes = r.codes
    sheetUrl = r.sheetUrl || ''
    await refresh()
  }
  return r
}

function renderAdmin() {
  const box = $('adminRows')
  if (!state?.needed) {
    box.innerHTML = row('準備中', 'GAS のサーバーを作って、settings.js の licenseUrl に URL を入れると使えるよ（gas/README.md）')
    return
  }
  if (!state.admin) {
    box.innerHTML = row('管理者キー', 'コードを作る人だけが使うよ。GAS のスクリプト プロパティ ADMIN_KEY と同じもの',
      `<input id="adminKey" type="password" autocomplete="off"><button id="adminGo" class="set-btn">入る</button>`)
    const go = async () => {
      const r = await adminLogin($('adminKey').value, $('adminGo'))
      if (!r.ok) box.querySelector('small').textContent = r.error
    }
    $('adminGo').onclick = go
    $('adminKey').onkeydown = (e) => { if (e.key === 'Enter') go() }
    return
  }

  const list = codes || []
  box.innerHTML = `
    <form id="makeForm" class="make-form">
      <label>Macの上限 <input id="mkMacs" class="set-num" type="number" min="0" value="1"><small>台（0で無制限）</small></label>
      <label>回数の上限 <input id="mkRuns" class="set-num" type="number" min="0" value="0"><small>回（0で無制限）</small></label>
      <label>作る数 <input id="mkCount" class="set-num" type="number" min="1" max="50" value="1"><small>個</small></label>
      <label class="mk-memo">メモ <input id="mkMemo" maxlength="100" placeholder="だれにわたすか など"></label>
      <button class="set-btn main-btn" id="mkGo">コードを作る</button>
    </form>
    ${made.length ? `<div class="made-box"><b>作ったよ（シートにも入ったよ）</b><code>${made.map(esc).join('<br>')}</code><button type="button" id="madeCopy" class="set-btn">コピー</button></div>` : ''}
    <div class="lic-head"><span>${list.length}個のコード</span>${/^https:\/\/docs\.google\.com\//.test(sheetUrl) ? '<button id="adminSheet" class="set-btn">シートを開く</button>' : ''}<button id="adminReload" class="set-btn">更新</button><button id="adminOut" class="set-btn">管理者をやめる</button></div>
    <div class="lic-list">${list.map((c) => `
      <div class="lic-item${c.active ? '' : ' off'}" data-code="${esc(c.code)}">
        <div class="lic-main"><code>${esc(c.code)}</code><small>${esc(c.memo) || 'メモなし'}・${esc(c.created)}</small></div>
        <div class="lic-num"><span>Mac</span><b>${c.macs}</b>/<input class="set-num" type="number" min="0" data-set="maxMacs" value="${c.maxMacs}" aria-label="Macの上限"></div>
        <div class="lic-num"><span>回数</span><b>${c.usedRuns}</b>/<input class="set-num" type="number" min="0" data-set="maxRuns" value="${c.maxRuns}" aria-label="回数の上限"></div>
        <div class="lic-acts">
          <button class="set-btn" data-do="copy">コピー</button>
          <button class="set-btn" data-do="resetMacs" title="使っているMacを全部外す">台数を0に</button>
          <button class="set-btn" data-do="resetRuns">回数を0に</button>
          <label class="switch" title="使える／止める"><input type="checkbox" data-do="active" ${c.active ? 'checked' : ''} aria-label="使える"><i></i></label>
        </div>
      </div>`).join('') || '<p class="lic-empty">まだコードがないよ。上で作ってね</p>'}</div>
    <p class="lic-note">上限の 0 は無制限。数字を変えると、すぐシートに反映されるよ</p>`

  $('makeForm').onsubmit = async (e) => {
    e.preventDefault()
    $('mkGo').disabled = true
    const r = await window.api.admin('create', {
      maxMacs: +$('mkMacs').value, maxRuns: +$('mkRuns').value, count: +$('mkCount').value, memo: $('mkMemo').value,
    })
    $('mkGo').disabled = false
    if (!r.ok) return alertIn(r.error)
    made = r.made
    codes = r.codes
    renderAdmin()
  }
  if ($('madeCopy')) $('madeCopy').onclick = () => copy(made.join('\n'), $('madeCopy'))
  if ($('adminSheet')) $('adminSheet').onclick = () => window.api.openUrl(sheetUrl)
  $('adminReload').onclick = async () => { const r = await window.api.admin('list'); if (r.ok) { codes = r.codes; sheetUrl = r.sheetUrl || sheetUrl; renderAdmin() } else alertIn(r.error) }
  $('adminOut').onclick = async () => { await window.api.adminLogout(); codes = null; made = []; await refresh() }

  box.querySelectorAll('.lic-item').forEach((item) => {
    const code = item.dataset.code
    const update = async (data) => {
      const r = await window.api.admin('update', { code, ...data })
      if (!r.ok) return alertIn(r.error)
      codes = r.codes
      renderAdmin()
    }
    item.querySelector('[data-do=copy]').onclick = (e) => copy(code, e.target)
    item.querySelector('[data-do=resetMacs]').onclick = () => update({ resetMacs: true })
    item.querySelector('[data-do=resetRuns]').onclick = () => update({ resetRuns: true })
    item.querySelector('[data-do=active]').onchange = (e) => update({ active: e.target.checked })
    item.querySelectorAll('[data-set]').forEach((input) => {
      input.onchange = () => update({ [input.dataset.set]: Math.max(0, Math.floor(+input.value || 0)) })
    })
  })
}

function alertIn(text) {
  const note = $('adminRows').querySelector('.lic-note')
  if (note) { note.textContent = text; note.classList.add('bad') }
}
async function copy(text, button) {
  try { await navigator.clipboard.writeText(text); button.textContent = 'コピーした' } catch { button.textContent = 'コピーできなかった' }
  setTimeout(() => (button.textContent = 'コピー'), 1500)
}

async function refresh() {
  state = await window.api.licenseStatus()
  if (state.admin && !codes) {
    const r = await window.api.admin('list')
    codes = r.ok ? r.codes : []
    sheetUrl = r.sheetUrl || ''
  }
  renderLicense()
  renderAdmin()
  showLock()
}

// 設定の「アカウント」を開いたときにも新しくする
document.addEventListener('click', (e) => {
  if (e.target.closest('.set-nav-item[data-sec=account], #sideSettings')) refresh()
})
renderLicense()
refresh()
