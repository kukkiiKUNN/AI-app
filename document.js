// 文章のプレビューと書き出し（main.js から使う）
// 「文章を書く」「調べもの」「脆弱性チェック」でできたファイルを、アプリの中で紙のように見せる
// 書き出し：Word（.docx）・PDF・Google ドキュメント（gas/docs.gs）
const fs = require('fs')
const path = require('path')
const os = require('os')
const { execFile } = require('child_process')
const { BrowserWindow } = require('electron')
const settings = require('./settings')

const DOC_KINDS = ['writing', 'research', 'security']
const MAX = 2 * 1024 * 1024   // 2MB より大きいファイルは読まない

function fileOf(folder, kind) {
  if (!DOC_KINDS.includes(kind)) return ''
  const name = settings.outputs?.[kind]
  if (!name || typeof folder !== 'string' || !path.isAbsolute(folder)) return ''
  return path.join(folder, name)
}

// 今の文章を読む（なければ text は空）
function readDoc(folder, kind) {
  const file = fileOf(folder, kind)
  if (!file) return { ok: false, error: 'この種類のプロジェクトには文章がないよ' }
  try {
    const info = fs.statSync(file)
    if (info.size > MAX) return { ok: false, error: '文章が大きすぎて表示できないよ' }
    const text = fs.readFileSync(file, 'utf8')
    return { ok: true, text, blocks: blocksOf(text), file, name: path.basename(file), time: info.mtimeMs }
  } catch {
    return { ok: true, text: '', blocks: [], file, name: path.basename(file), time: 0 }
  }
}

// ===== 文章 → HTML（# 見出し、- 箇条書き、**太字** だけわかる。それ以外はふつうの段落）=====
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const inline = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')

// 文章を「かたまり」に分ける（画面のプレビューでも、書き出しでも同じものを使う）
function blocksOf(text) {
  const blocks = []
  let para = []
  const flush = () => { if (para.length) blocks.push({ type: 'p', text: para.join('\n') }); para = [] }
  for (const raw of String(text || '').replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trimEnd()
    const head = line.match(/^(#{1,3})\s+(.*)$/)
    const item = line.match(/^\s*[-*・]\s+(.*)$/)
    if (!line.trim()) { flush(); continue }
    if (head) { flush(); blocks.push({ type: 'h' + head[1].length, text: head[2] }); continue }
    if (item) { flush(); blocks.push({ type: 'li', text: item[1] }); continue }
    para.push(line)
  }
  flush()
  return blocks
}

function htmlOf(text, title) {
  let body = ''
  let inList = false
  for (const b of blocksOf(text)) {
    if (b.type === 'li' && !inList) { body += '<ul>'; inList = true }
    if (b.type !== 'li' && inList) { body += '</ul>'; inList = false }
    if (b.type === 'p') body += `<p>${inline(b.text).replace(/\n/g, '<br>')}</p>`
    else body += `<${b.type}>${inline(b.text)}</${b.type}>`
  }
  if (inList) body += '</ul>'
  return `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
    @page { size: A4; margin: 25mm 22mm; }
    body { font-family: "Hiragino Mincho ProN", "Yu Mincho", serif; font-size: 11pt; line-height: 1.9; color: #111; }
    h1 { font-size: 18pt; margin: 0 0 14pt; } h2 { font-size: 14pt; margin: 18pt 0 8pt; } h3 { font-size: 12pt; margin: 14pt 0 6pt; }
    h1, h2, h3 { font-family: "Hiragino Sans", sans-serif; line-height: 1.4; }
    p { margin: 0 0 10pt; text-indent: 1em; } ul { margin: 0 0 10pt; padding-left: 1.4em; }
  </style></head><body>${body}</body></html>`
}

const baseName = (file) => file.replace(/\.[^.\/]+$/, '')

// Word（.docx）：Mac にはじめから入っている textutil で変換する
function toDocx(folder, kind) {
  const doc = readDoc(folder, kind)
  if (!doc.ok || !doc.text.trim()) return Promise.resolve({ ok: false, error: doc.error || 'まだ文章がないよ' })
  // Windows には textutil がないので、Word で開ける .doc（中身は HTML）にする
  if (process.platform === 'win32') {
    const out = baseName(doc.file) + '.doc'
    fs.writeFileSync(out, htmlOf(doc.text, path.basename(out)).replace('<head>', '<head><meta name="ProgId" content="Word.Document">'))
    return Promise.resolve({ ok: true, file: out })
  }
  const tmp = path.join(os.tmpdir(), `ai-crew-doc-${Date.now()}.html`)
  const out = baseName(doc.file) + '.docx'
  fs.writeFileSync(tmp, htmlOf(doc.text, path.basename(out)))
  return new Promise((done) => {
    execFile('/usr/bin/textutil', ['-convert', 'docx', '-output', out, tmp], (err) => {
      fs.rmSync(tmp, { force: true })
      done(err ? { ok: false, error: 'Word に変換できなかったよ：' + err.message } : { ok: true, file: out })
    })
  })
}

// PDF：見えない窓で文章を開いて、印刷のしくみで PDF にする
async function toPdf(folder, kind) {
  const doc = readDoc(folder, kind)
  if (!doc.ok || !doc.text.trim()) return { ok: false, error: doc.error || 'まだ文章がないよ' }
  const out = baseName(doc.file) + '.pdf'
  const win = new BrowserWindow({ show: false, webPreferences: { javascript: false } })
  try {
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(htmlOf(doc.text, path.basename(out))))
    const pdf = await win.webContents.printToPDF({ pageSize: 'A4', printBackground: true, preferCSSPageSize: true })
    fs.writeFileSync(out, pdf)
    return { ok: true, file: out }
  } catch (err) {
    return { ok: false, error: 'PDF にできなかったよ：' + err.message }
  } finally {
    win.destroy()
  }
}

// Google ドキュメント：自分の GAS（gas/docs.gs）に送って作ってもらう
// 同じプロジェクトは、前に作ったドキュメントを上書きする（.ai-team/google-doc.json に覚える）
async function toGoogle(folder, kind) {
  const url = String(settings.docsUrl || '').trim()
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)) {
    return { ok: false, needSetup: true, error: '設定 → 一般 の「Google ドキュメント」に、書き出し用の GAS の URL を入れてね' }
  }
  const doc = readDoc(folder, kind)
  if (!doc.ok || !doc.text.trim()) return { ok: false, error: doc.error || 'まだ文章がないよ' }
  const memo = path.join(folder, '.ai-team', 'google-doc.json')
  let saved = {}
  try { saved = JSON.parse(fs.readFileSync(memo, 'utf8')) } catch {}
  const title = `${path.basename(folder)} - ${path.basename(baseName(doc.file))}`
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ key: settings.docsKey || '', title, docId: saved[kind] || '', blocks: blocksOf(doc.text) }),
      redirect: 'follow',
      signal: AbortSignal.timeout(60000),
    })
    const r = JSON.parse(await res.text())
    if (!r.ok) return { ok: false, error: r.error || 'Google ドキュメントを作れなかったよ' }
    if (!/^https:\/\/docs\.google\.com\//.test(r.url || '')) return { ok: false, error: 'GAS の返事がおかしいよ' }
    saved[kind] = r.id
    fs.mkdirSync(path.dirname(memo), { recursive: true })
    fs.writeFileSync(memo, JSON.stringify(saved, null, 2))
    return { ok: true, url: r.url, updated: r.updated }
  } catch {
    return { ok: false, error: 'GAS につながらなかったよ（URL とデプロイの「全員」を確認してね）' }
  }
}

module.exports = { readDoc, toDocx, toPdf, toGoogle, DOC_KINDS }
