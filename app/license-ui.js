// 製品コードの画面（設定 → ライセンス、最初のロック画面、管理者のコード作り）
import { startBlob, stopBlob } from './lock-blob.js'
const $ = (id) => document.getElementById(id)
const esc = (text) => String(text ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]))
const limit = (used, max, unit) => (max ? `${used} / ${max}${unit}` : `${used}${unit}（無制限）`)

let state = null

// ===== 設定 → ライセンス =====
const macIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="5" width="14" height="12" rx="2"/><path d="M3 19h18"/></svg>'
const checkIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="6"/><path d="m7 12 3 3 6-6"/></svg>'

function renderLicense() {
  const st = state
  const box = $('licRows')
  const active = st?.needed && st.ok && !st.admin && st.code
  const status = !st ? '確認中…' : !st.needed ? 'コードなしで利用できます' :
    st.admin ? '管理者として利用中' : active ? 'ライセンス有効' : 'ライセンス未登録'
  const device = esc(st?.deviceName || 'このMac')
  box.innerHTML = `
    <h2 class="license-label">ステータス</h2>
    <div class="license-card license-status">
      <span class="license-symbol${active ? ' is-active' : ''}">${checkIcon}</span>
      <strong>${status}</strong>
      <span class="license-pill">${macIcon}${device}</span>
    </div>
    <p id="licenseMessage" class="license-message">${esc(st?.error || st?.warn || '')}</p>
    ${active ? `
      <h2 class="license-label">ライセンスキー</h2>
      <div class="license-card license-key"><code>${esc(st.code)}</code>
        <button id="licCopy" class="set-btn" type="button">コピー</button>
        <input id="licReleasePass" class="hidden" type="password" placeholder="パスワード" aria-label="無効化のパスワード" autocomplete="current-password">
        <button id="licRelease" class="set-btn" type="button">このMacで無効化</button>
      </div>
      <p class="license-hint">別のMacに移すときは、ここで無効化してから移行先でキーを入力してね。</p>
      <h2 class="license-label license-devices">デバイス <span class="license-pill">${esc(limit(st.macs, st.maxMacs, '台'))}</span></h2>
      <div class="license-card license-device">
        <span class="license-symbol">${macIcon}</span><strong>${device}</strong><span class="license-pill">このMac</span>
      </div>
      <p class="license-hint">チームの実行回数 ${esc(limit(st.usedRuns, st.maxRuns, '回'))}</p>` : ''}`
  const entry = $('licenseEntry')
  const showEntry = st?.needed && !st.admin
  entry.classList.toggle('hidden', !showEntry)
  $('licenseEntrySummary').classList.toggle('hidden', !active)
  $('licenseEntryTitle').classList.toggle('hidden', Boolean(active))
  if (showEntry && !active) entry.open = true
  if (!showEntry) {
    entry.open = false
    $('licCode').value = ''
    $('licCode').dispatchEvent(new Event('input'))
  }
  if (active) {
    $('licCopy').onclick = async () => {
      try {
        $('licenseMessage').textContent = await window.api.licenseCopy() ? 'ライセンスキーをコピーしたよ' : 'コピーできなかったよ'
      } catch { $('licenseMessage').textContent = 'コピーできなかったよ' }
    }
    // 無効化にはパスワードが必要（1回目に押すと入力欄が出る）
    $('licRelease').onclick = async () => {
      const pass = $('licReleasePass')
      if (pass.classList.contains('hidden')) {
        pass.classList.remove('hidden')
        $('licRelease').textContent = '無効化する'
        $('licenseMessage').textContent = '無効化するには、パスワードを入れてね'
        pass.focus()
        return
      }
      if (pending || !pass.value) return pass.focus()
      $('licRelease').disabled = true
      pending = true
      try {
        if (refreshJob) await refreshJob
        state = await window.api.licenseRelease(pass.value)
        pass.value = ''
        renderLicense()
        showLock()
      } catch {
        $('licenseMessage').textContent = '無効化できなかったよ。もう一度試してね。'
        if ($('licRelease')) $('licRelease').disabled = false
      } finally { pending = false }
    }
  }
}

let pending = false
let refreshJob
const lock = $('lockBox')
const field = lock.querySelector('.lock-field')
const mark = $('lockGo').querySelector('svg path')
const arrow = mark.getAttribute('d')

function clearUnlock() {
  lock.classList.remove('checking', 'approved', 'unlocking')
  lock.removeAttribute('aria-busy')
  mark.setAttribute('d', arrow)
  $('lockCode').readOnly = false
}

async function playUnlock() {
  const rect = field.getBoundingClientRect()
  lock.style.setProperty('--ripple-x', rect.left + rect.width / 2 + 'px')
  lock.style.setProperty('--ripple-y', rect.top + rect.height / 2 + 'px')
  lock.classList.remove('checking')
  lock.classList.add('approved', 'unlocking')
  mark.setAttribute('d', 'M4.5 10l3.7 3.7 7.5-7.5')
  $('lockMsg').textContent = '認証できたよ'
  await Promise.allSettled(lock.getAnimations().map((a) => a.finished))
}

async function useCode(code, button) {
  if (pending || !code.trim()) return
  pending = true
  const fromLock = button === $('lockGo')
  button.disabled = true
  if (fromLock) {
    lock.classList.add('checking')
    lock.setAttribute('aria-busy', 'true')
    $('lockMsg').textContent = 'コードを確認中…'
    $('lockCode').readOnly = true
    mark.setAttribute('d', 'M15 12a5 5 0 1 1 .2-3')
    for (const id of ['lockAdminGo', 'lockUpdate']) $(id).disabled = true
  }
  try {
    if (refreshJob) await refreshJob
    state = await window.api.licenseActivate(code)
    if (state.need) {
      // コードは合っていた。次はパスワード（作る／入れる）
      setPassMode(state.need, state.pendingCode)
      $('lockMsg').textContent = state.error || ''
      return
    }
    if (state.ok && !state.error) {
      $('licCode').value = ''
      $('licCode').dispatchEvent(new Event('input'))
      $('licenseEntry').open = false
    }
    renderLicense()
    if (fromLock && state.ok && !state.error) await playUnlock()
    showLock()
    if (fromLock && lock.classList.contains('hidden')) {
      $('lockCode').value = ''
      updateComplete()
      focusUnlocked()
    }
    if (!state.ok && fromLock) $('lockMsg').textContent = state.error || 'このコードは使えないよ'
  } catch {
    (fromLock ? $('lockMsg') : $('licenseMessage')).textContent = 'コードを確認できなかったよ。もう一度試してね。'
  } finally {
    pending = false
    button.disabled = false
    if (fromLock) {
      clearUnlock()
      for (const id of ['lockAdminGo', 'lockUpdate']) $(id).disabled = false
      if (!lock.classList.contains('hidden')) $('lockCode').focus()
    }
  }
}

// ===== パスワード（はじめて：作る／ほかのMac：入れる／2回目から：ログイン）=====
let passMode = ''      // '' | 'create' | 'enter' | 'login'
let pendingCode = ''   // パスワードの前に入れたコード
const SUB = {
  '': '製品コードを入れて、クルーを呼ぼう',
  create: 'パスワードを作ってね。次からはコードではなく、これでログインするよ',
  enter: 'このコードのパスワードを入れてね',
  login: 'パスワードでログイン',
}
function setPassMode(mode, code = '') {
  passMode = mode
  if (code) pendingCode = code
  $('lockCodeField').classList.toggle('hidden', Boolean(mode))
  $('lockPassBox').classList.toggle('hidden', !mode)
  $('lockPass2Field').classList.toggle('hidden', mode !== 'create')
  $('lockOtherCode').classList.toggle('hidden', mode === 'create' && !state?.again)
  $('lockPass').autocomplete = mode === 'create' ? 'new-password' : 'current-password'
  lock.querySelector('.lock-sub').textContent = mode === 'login' && state?.code ? `${state.code} のパスワードでログイン` : SUB[mode]
  $('lockPass').value = ''
  $('lockPass2').value = ''
  if (mode && !lock.classList.contains('hidden')) setTimeout(() => $('lockPass').focus(), 30)
}
$('lockPassGo').onclick = async () => {
  if (pending) return
  const pass = $('lockPass').value
  if (!pass) return $('lockPass').focus()
  if (passMode === 'create') {
    if (pass.length < 6) { $('lockMsg').textContent = 'パスワードは6文字以上にしてね'; return }
    if (pass !== $('lockPass2').value) { $('lockMsg').textContent = '確認のパスワードが同じじゃないよ'; return $('lockPass2').focus() }
  }
  pending = true
  $('lockPassGo').disabled = true
  $('lockMsg').textContent = passMode === 'login' ? '確認中…' : 'コードとパスワードを確認中…'
  try {
    state = passMode === 'login' ? await window.api.licenseLogin(pass) : await window.api.licenseActivate(pendingCode || undefined, pass)
    if (state.ok && !state.error) {
      renderLicense()
      await playUnlock()
      passMode = ''
      showLock()
      clearUnlock()
      focusUnlocked()
    } else {
      $('lockMsg').textContent = state.error || 'うまくいかなかったよ'
      $('lockPass').select()
    }
  } catch {
    $('lockMsg').textContent = '確認できなかったよ。もう一度試してね。'
  } finally {
    pending = false
    $('lockPassGo').disabled = false
  }
}
$('lockPass').onkeydown = (e) => { if (e.key === 'Enter') (passMode === 'create' && !$('lockPass2').value ? $('lockPass2').focus() : $('lockPassGo').click()) }
$('lockPass2').onkeydown = (e) => { if (e.key === 'Enter') $('lockPassGo').click() }
$('lockOtherCode').onclick = () => { setPassMode(''); $('lockMsg').textContent = ''; $('lockCode').focus() }

// ===== ロック画面 =====
function updateComplete() {
  field.classList.toggle('code-complete', /^AITM(?:-[A-Z0-9]{4}){3}$/i.test($('lockCode').value.trim()))
}
function showLock() {
  const locked = state && state.needed && !state.ok
  const opening = locked && lock.classList.contains('hidden')
  lock.classList.toggle('hidden', !locked)
  if (locked) startBlob($('lockBlob'))
  else stopBlob()
  // ログイン（2回目から）か、パスワードを作る・入れるところか
  if (locked) {
    const mode = state.login ? 'login' : state.need || (passMode && pendingCode ? passMode : '')
    if (mode !== passMode || opening) setPassMode(mode, state.pendingCode)
  } else if (passMode) {
    setPassMode('')
  }
  $('lockMsg').textContent = locked ? (state.error || state.warn || '') : ''
  if (opening) $('lockCode').focus()
}
function focusUnlocked() {
  const target = $('setBox').classList.contains('hidden') ? $('folderBtn') :
    document.querySelector('.set-nav-item[aria-current="page"]')
  target?.focus()
}

function bindEntry({ code, go, admin, token, enter, message, fromLock = false }) {
  const input = $(code), submit = $(go), box = $(admin), key = $(token), login = $(enter)
  const command = () => /^admin$/i.test(input.value.trim())
  const reveal = () => {
    const show = command()
    box.classList.toggle('hidden', !show)
    submit.setAttribute('aria-expanded', String(show))
    if (!show) key.value = ''
  }
  submit.setAttribute('aria-controls', admin)
  input.oninput = () => {
    if (fromLock) updateComplete()
    reveal()
  }
  submit.onclick = () => {
    if (pending) return
    if (command()) {
      reveal()
      key.focus()
      return
    }
    if (!fromLock && state?.ok) {
      if (input.value.trim()) $(message).textContent = '別のキーを使うには、先にこのMacで無効化してね。'
      return
    }
    useCode(input.value, submit)
  }
  input.onkeydown = (e) => { if (e.key === 'Enter') submit.click() }
  login.onclick = async () => {
    if (!command() || pending) return
    const value = key.value
    key.value = ''
    const result = await adminLogin(value, login)
    if (!result.ok) {
      $(message).textContent = result.error
      return
    }
    input.value = ''
    input.dispatchEvent(new Event('input'))
    if (fromLock && lock.classList.contains('hidden')) focusUnlocked()
    else $('licenseAdmin').querySelector('summary').focus()
  }
  key.onkeydown = (e) => { if (e.key === 'Enter') login.click() }
  reveal()
}

bindEntry({ code: 'lockCode', go: 'lockGo', admin: 'lockAdmin', token: 'lockAdminKey',
  enter: 'lockAdminGo', message: 'lockMsg', fromLock: true })
bindEntry({ code: 'licCode', go: 'licGo', admin: 'licAdmin', token: 'licAdminKey',
  enter: 'licAdminGo', message: 'licenseMessage' })
// ロック中でもアップデートはできるように（設定のボタンと同じ動き）
$('lockUpdate').onclick = () => $('setUpdate').click()

// ===== 管理者：コードを作る =====
let codes = null     // コードの一覧（管理者のときだけ）
let sheetUrl = ''    // 記録しているスプレッドシート
let made = []        // 今作ったコード

async function adminLogin(key, button) {
  if (pending) return { ok: false, error: '確認が終わるまで待ってね' }
  pending = true
  button.disabled = true
  try {
    if (refreshJob) await refreshJob
    const r = await window.api.adminLogin(key)
    if (r.ok) {
      codes = r.codes
      sheetUrl = r.sheetUrl || ''
      await refresh()
    }
    return r
  } catch {
    return { ok: false, error: '管理者として入れなかったよ。もう一度試してね。' }
  } finally {
    pending = false
    button.disabled = false
  }
}

function renderAdmin() {
  const box = $('adminRows')
  const section = $('licenseAdmin')
  const authorized = Boolean(state?.needed && state.admin)
  section.classList.toggle('hidden', !authorized)
  if (!authorized) {
    section.open = false
    box.replaceChildren()
    return
  }
  section.open = true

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
          <button class="set-btn" data-do="resetPass" title="パスワードを忘れたとき。次に使う人が新しく作れる" ${c.hasPass ? '' : 'disabled'}>${c.hasPass ? 'パスワードを消す' : 'パスワードなし'}</button>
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
    item.querySelector('[data-do=resetPass]').onclick = () => update({ resetPass: true })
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

function refreshLicense() {
  if (pending || refreshJob) return
  refreshJob = refresh().catch(() => {
    const message = $('licenseMessage')
    if (message) message.textContent = 'ライセンスの状態を確認できなかったよ'
  }).finally(() => { refreshJob = null })
}
document.addEventListener('license-pane', refreshLicense)
renderLicense()
// まずはこのMacに保存してある分だけで、すぐロック画面を出す（サーバーの確認はそのあと）
Promise.resolve(window.api.licenseQuick?.()).then((quick) => {
  if (quick && !state) { state = quick; showLock() }
}).catch(() => {}).finally(() => {
  document.documentElement.classList.remove('booting')
  refreshLicense()
})
