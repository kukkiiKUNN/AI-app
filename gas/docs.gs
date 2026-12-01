// AI Crew の「Google ドキュメントに書き出す」用の GAS
// script.google.com で新しいプロジェクトを作って、このファイルをまるごと貼る（製品コードの GAS とは別にする）
// 作ったドキュメントは、この GAS を作った人の Google ドライブに入る
//
// 合言葉（なくてもOK）：「プロジェクトの設定 → スクリプト プロパティ」に DOC_KEY を作ると、
// アプリの 設定 → 一般 の「合言葉」が同じときだけ書き出せる

function doPost(e) {
  let data = {}
  try { data = JSON.parse(e.postData.contents) } catch (err) { return reply({ ok: false, error: '送られてきた内容が読めないよ' }) }

  const key = PropertiesService.getScriptProperties().getProperty('DOC_KEY')
  if (key && data.key !== key) return reply({ ok: false, error: '合言葉がちがうよ（設定 → 一般 の「合言葉」）' })

  try {
    return reply(save(data))
  } catch (err) {
    return reply({ ok: false, error: 'Google ドキュメントを作れなかったよ: ' + err.message })
  }
}

// ブラウザで開いたとき用（動いているかの確認だけ）
function doGet() {
  return reply({ ok: true, message: 'AI Crew の Google ドキュメント書き出しだよ' })
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON)
}

function save(data) {
  const title = String(data.title || 'AI Crew の文章').slice(0, 200)
  const blocks = Array.isArray(data.blocks) ? data.blocks.slice(0, 5000) : []

  // 前に作ったドキュメントがあれば、中身を入れかえる（なければ新しく作る）
  let doc = null
  let updated = false
  if (data.docId) {
    try { doc = DocumentApp.openById(String(data.docId)); updated = true } catch (err) { doc = null }
  }
  if (!doc) doc = DocumentApp.create(title)
  doc.setName(title)

  const body = doc.getBody()
  body.clear()
  const H = DocumentApp.ParagraphHeading
  const heading = { h1: H.HEADING1, h2: H.HEADING2, h3: H.HEADING3 }
  for (const b of blocks) {
    const text = String(b.text || '').replace(/\*\*(.+?)\*\*/g, '$1')
    if (b.type === 'li') {
      body.appendListItem(text).setGlyphType(DocumentApp.GlyphType.BULLET)
    } else {
      const p = body.appendParagraph(text)
      p.setHeading(heading[b.type] || H.NORMAL)
    }
  }
  // clear() のあとに残る、最初の空の段落を消す
  if (body.getNumChildren() > 1 && body.getChild(0).asText().getText() === '') body.removeChild(body.getChild(0))
  doc.saveAndClose()
  return { ok: true, id: doc.getId(), url: doc.getUrl(), updated }
}
