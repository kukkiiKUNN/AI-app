// ===== 設定ファイル =====
// コマンドや指示文を変えたいときは、ここだけ直せばOK
// ※ 自分だけの設定は my-settings.js に書くと、アップデートしても消えない

// 作業の前に、完了予定を言ってもらう（アプリが時刻にして表示する）
const ETA = 'まず最初に、作業を始める前に1行だけ「完了予定: 約○分」と書いてください（だいたいの見積もりでOK）。\n\n'

module.exports = {

  // アップデートを確認するGitHubのリポジトリ（「ユーザー名/リポジトリ名」）
  github: 'kukkiiKUNN/AI-app',

  // 製品コードのサーバー（GAS のウェブアプリの URL。gas/README.md の手順で作る）
  // 空のあいだは、製品コードなしで使える
  // Google ドキュメントへの書き出し（自分で作る GAS の URL。gas/README.md の手順）
  docsUrl: '',
  docsKey: '',

  licenseUrl: 'https://script.google.com/macros/s/AKfycbwUe_W0HQt1AbRpr9SnvqVaK2WYsyZFfs9BeZFI5JeNGU_tVqjVetdHxy40TnJ4C_xcRQ/exec',

  // ↓ ここから下の「動き方」は、アプリの設定画面（⚙️）からも変えられる

  buildAgent: 'claude',
  reviewAgent: 'codex',
  visualAgent: 'gemini',
  viewMode: 'office',   // 画面の見た目：office（3Dオフィス）か chat（チャット）
  characterStyle: 'mini',

  // Claude Code
  // acceptEdits = ファイル編集はOK、コマンド実行は止まる（安全寄り）
  // bypassPermissions = 何でも勝手にやる（npm install なども）
  claudeMode: 'acceptEdits',
  claudeModel: '',          // 空ならいつものモデル（例: opus, sonnet）
  claudeEffort: '',         // 使用量（考える深さ）。空ならいつもの（low〜max）

  // Codex: read-only = ファイルは書き換えない
  codexSandbox: 'read-only',
  codexModel: '',
  codexEffort: '',          // 使用量（考える深さ）。空ならいつもの

  // Gemini（Antigravity CLI）: plan = 編集しないで考えるだけ
  geminiMode: 'plan',
  geminiModel: '',

  // コマンドの場所（空なら自動で探す）。例: /Users/あなた/.nvm/versions/node/v26.12.1/bin/codex
  claudePath: '',
  codexPath: '',
  agyPath: '',

  // あとから足したAI（モデル名は空ならいつもの）
  copilotModel: '',
  cursorModel: '',
  qwenModel: '',
  kimiModel: '',
  copilotPath: '',
  cursorPath: '',
  qwenPath: '',
  kimiPath: '',

  // 許可の範囲（AIごと）: ask = すべて許可が必要 / important = 重要なものだけ / full = フルアクセス
  claudeLevel: 'important',
  codexLevel: 'important',
  geminiLevel: 'important',
  copilotLevel: 'important',
  cursorLevel: 'important',
  qwenLevel: 'important',
  kimiLevel: 'important',

  // 1人あたりの制限時間（分）
  timeLimit: 15,

  // レビューで直す回数の上限（初期値）
  maxFix: 2,
  fixMode: 'auto',
  fixMailFrom: '',
  fixMailTo: '',

  // ----- 各AIに渡す指示文 -----

  singlePrompt(request, shot, agent = 'gemini') {
    const screenshot = shot ? `\n\n参考のスクリーンショット: ${agent === 'gemini' ? '@' : ''}${shot}\n画像を実際に開いて確認してください。` : ''
    return `${ETA}このフォルダで次の個別依頼に対応してください。設定されている権限の範囲で作業し、結果を日本語で伝えてください。

【個別依頼】
${request}${screenshot}`
  },

  claudePrompt(request) {
    return `${ETA}あなたはこのチームの実装担当です。次の依頼を、このフォルダのコードに実装してください。
日本語の細かいニュアンスもくみ取ってください。

【依頼】
${request}

終わったら「変更したファイル」と「何をどう変えたか」を日本語で短くまとめてください。`
  },

  fixPrompt(request, codeReview, visualReview, reviewer = 'Codex', visual = 'Gemini', previous = '') {
    return `${ETA}レビューで指摘が来ました。元の依頼を守ったまま、必要な修正をしてください。
的外れな指摘は直さなくてOKですが、その理由を書いてください。

【元の依頼】
${request}

【直前の実装報告】
${previous || '（報告なし）'}

【${reviewer}（コードレビュー）の指摘】
${codeReview}

【${visual}（画面チェック）の指摘】
${visualReview}

終わったら、何を直したかを日本語で短くまとめてください。`
  },

  codexPrompt(request, report, builder = 'Claude') {
    return `${ETA}あなたはコードレビューと動作確認の担当です。ファイルは編集しないでください。
gitがあれば git diff で変更を見てください。テストやビルドのコマンドがあれば実行して確認してください。

チェックすること:
1. 依頼どおりに実装されているか
2. 既存の機能が壊れていないか
3. バグや見落としがないか

【依頼】
${request}

【実装担当（${builder}）の報告】
${report}

日本語で、直すべき点を箇条書きで答えてください。
一番最後の行は必ず「判定: OK」か「判定: 要修正」のどちらかにしてください。`
  },

  geminiPrompt(request, report, shot, builder = 'Claude', agent = 'gemini') {
    const look = shot
      ? `画面のスクリーンショットはこれです: ${agent === 'gemini' ? '@' : ''}${shot}\nこのファイルか添付画像を開いて、実際の見た目を確認してください。`
      : `スクリーンショットは撮れませんでした。HTML/CSSなどのコードから見た目を想像して確認してください。`
    return `${ETA}あなたは画面デザインと使いやすさの確認担当です。ファイルは編集しないでください。
${look}

チェックすること:
1. 見た目のくずれ、読みにくさ、色やサイズのバランス
2. 操作が分かりにくいところ、押しにくいボタン
3. 依頼のイメージに合っているか

【依頼】
${request}

【実装担当（${builder}）の報告】
${report}

日本語で、気になる点を箇条書きで答えてください。
一番最後の行は必ず「判定: OK」か「判定: 要修正」のどちらかにしてください。`
  },

  // ----- プロジェクトの種類ごとの成果物（フォルダの中の場所） -----
  outputs: {
    // 成果物のフォルダ名は、今あるプロジェクトのために「AI Team の成果物」のまま
    security: 'AI Team の成果物/セキュリティ報告書.md',
    research: 'AI Team の成果物/調査まとめ.md',
    writing: 'AI Team の成果物/文章.txt',
    data: 'AI Team の成果物/分析結果.html',
  },

  // ----- プロジェクトの種類ごとの指示文 -----
  // make = 作る担当 / check = 1人目の確認 / look = 2人目の確認 / fix = 作る担当が直す
  // 確認の2人は、最後の行を必ず「判定: OK」か「判定: 要修正」にする
  kinds: {
    dev: {
      make: (request) => module.exports.claudePrompt(request),
      check: (request, report, maker) => module.exports.codexPrompt(request, report, maker),
      look: (request, report, maker, shot, agent) => module.exports.geminiPrompt(request, report, shot, maker, agent),
      fix: (...a) => module.exports.fixPrompt(...a),
    },

    security: {
      make: (request) => `${ETA}あなたはセキュリティ調査の担当です。このフォルダは依頼した人自身のプロジェクトです。
ファイルは絶対に編集しないでください（読むだけ）。コードを読んで、守りのために弱いところを探してください。

見るところの例: 入力のチェック漏れ、XSS、SQLやコマンドの組み立て、パスの扱い、認証・権限、秘密の情報（キーやパスワード）の書きっぱなし、危ない設定
【依頼】
${request}

結果は「セキュリティ報告書」として、Markdownで全文を書いてください（この返事がそのまま報告書としてファイルに保存されます）。
1. まとめ（危険度ごとの件数）
2. 見つかった問題（1件ずつ: 危険度[高/中/低]・場所（ファイルと行）・何が危ないか・直し方）
3. 問題なかったところ
攻撃の具体的なやり方は書かず、「何が危ないか」と「どう直すか」に集中してください。`,
      check: (request, report, maker) => `${ETA}あなたはセキュリティ報告書の確認担当です。ファイルは編集しないでください。
${maker} の報告書を読み、指摘された場所のコードを実際に見て、1件ずつ「本当に問題か」を確かめてください。
まちがい（問題ではないもの）や、危険度の付けまちがい、見落としがあれば教えてください。

【依頼】
${request}

【${maker} の報告書】
${report}

日本語で箇条書きで答えてください。一番最後の行は必ず「判定: OK」か「判定: 要修正」のどちらかにしてください。`,
      look: (request, report, maker) => `${ETA}あなたは、ライブラリと設定ファイルの確認担当です。ファイルは編集しないでください。
package.json・requirements.txt などの使っているライブラリ、設定ファイル（.env の扱い、公開される設定、.gitignore など）を見て、
古いものや危ない設定がないかを確かめてください。${maker} の報告書にない問題があれば教えてください。

【依頼】
${request}

【${maker} の報告書】
${report}

日本語で箇条書きで答えてください。一番最後の行は必ず「判定: OK」か「判定: 要修正」のどちらかにしてください。`,
      fix: (request, checkText, lookText, checkName, lookName, previous) => `${ETA}確認担当から指摘が来ました。ファイルは編集しないでください。
指摘を取り入れて、セキュリティ報告書を書き直してください。まちがいだった指摘は消し、見落としは足してください。
返事は「書き直した報告書の全文」だけにしてください（そのままファイルに保存されます）。

【依頼】
${request}

【前の報告書】
${previous}

【${checkName} の確認】
${checkText}

【${lookName} の確認（ライブラリと設定）】
${lookText}`,
    },

    research: {
      make: (request) => `${ETA}あなたは調べもの担当です。ネット検索を使って、次のことを調べてまとめてください。ファイルは編集しないでください。
いくつかの方向から調べ、信頼できる情報源（公式サイト、論文、大手メディアなど）を優先してください。

【調べること】
${request}

結果は「調査まとめ」として、Markdownで全文を書いてください（この返事がそのままファイルに保存されます）。
1. 結論（3〜5行）
2. くわしい内容（見出しごと）
3. 意見が分かれていること・わからないこと
4. 出典（タイトルとURL）。本文の文には [1] のように出典の番号をつけてください`,
      check: (request, report, maker) => `${ETA}あなたは事実の確認担当です。ネット検索を使ってください。ファイルは編集しないでください。
${maker} のまとめにある大事な数字・名前・日付・主張を、出典や別の情報源で確かめてください。
まちがい、古い情報、出典が合っていない所があれば教えてください。

【調べること】
${request}

【${maker} のまとめ】
${report}

日本語で箇条書きで答えてください。一番最後の行は必ず「判定: OK」か「判定: 要修正」のどちらかにしてください。`,
      look: (request, report, maker) => `${ETA}あなたは、足りない情報を探す担当です。ネット検索を使ってください。ファイルは編集しないでください。
${maker} のまとめとは別の方向から調べて、抜けている大事な観点・反対意見・最新の情報があれば、出典つきで教えてください。

【調べること】
${request}

【${maker} のまとめ】
${report}

日本語で箇条書きで答えてください。一番最後の行は必ず「判定: OK」か「判定: 要修正」のどちらかにしてください。`,
      fix: (request, checkText, lookText, checkName, lookName, previous) => `${ETA}確認担当から指摘が来ました。ファイルは編集しないでください。
指摘を取り入れて、調査まとめを書き直してください。必要ならもう一度ネットで確かめてください。
返事は「書き直したまとめの全文（出典つき）」だけにしてください（そのままファイルに保存されます）。

【調べること】
${request}

【前のまとめ】
${previous}

【${checkName} の確認（事実）】
${checkText}

【${lookName} の確認（足りない情報）】
${lookText}`,
    },

    writing: {
      make: (request, out) => `${ETA}あなたは文章を書く担当です。次の依頼の文章を書いて、「${out}」にテキストファイル（.txt）として保存してください（フォルダがなければ作ってください）。
Markdown の記号（# や ** や - の箇条書き）は使わず、そのまま読める普通の文章にしてください。見出しが必要なら【】で囲んでください。
このフォルダに資料があれば読んで使ってください。

【依頼】
${request}

保存したら、どんな文章にしたか（長さ・構成）を日本語で短く報告してください。`,
      check: (request, report, maker, out) => `${ETA}あなたは文章の中身の確認担当です。ファイルは編集しないでください。
「${out}」を読んで、依頼に合っているか、内容のまちがい、話の流れや構成、説得力を確かめてください。

【依頼】
${request}

【${maker} の報告】
${report}

日本語で箇条書きで答えてください。一番最後の行は必ず「判定: OK」か「判定: 要修正」のどちらかにしてください。`,
      look: (request, report, maker, shot, agent, out) => `${ETA}あなたは文章の読みやすさの確認担当です。ファイルは編集しないでください。
「${out}」を読んで、誤字脱字、言葉づかいのゆれ、長すぎる文、読みにくい所を探してください。

【依頼】
${request}

日本語で箇条書きで答えてください（直す場所は文を引用して）。一番最後の行は必ず「判定: OK」か「判定: 要修正」のどちらかにしてください。`,
      fix: (request, checkText, lookText, checkName, lookName, previous, out) => `${ETA}確認担当から指摘が来ました。「${out}」を書き直してください（Markdown の記号は使わない、普通のテキストのまま）。
的外れな指摘は直さなくてOKですが、その理由を書いてください。

【依頼】
${request}

【${checkName} の確認（中身と流れ）】
${checkText}

【${lookName} の確認（読みやすさ）】
${lookText}

終わったら、何を直したかを日本語で短くまとめてください。`,
    },

    data: {
      make: (request, out) => `${ETA}あなたはデータ分析の担当です。このフォルダにあるデータ（CSV・Excel・JSONなど）を使って、次の分析をしてください。
計算は必ずコード（Python や Node.js）で行い、数字を頭の中で作らないでください。

【依頼】
${request}

結果を「${out}」に、1つのHTMLファイルとして保存してください（フォルダがなければ作ってください）。
・結論を一番上に、そのあとグラフと表、最後に「使ったデータと計算のしかた」
・グラフはHTMLの中に直接描く（SVG など。外部のファイルやネットに頼らない）
保存したら、わかったことを日本語で短く報告してください。`,
      check: (request, report, maker, out) => `${ETA}あなたは計算の確認担当です。ファイルは編集しないでください。
元のデータと「${out}」を見て、大事な数字をコードで計算し直し、合っているか確かめてください。
データの読みまちがい、集計のまちがい、結論の言いすぎがあれば教えてください。

【依頼】
${request}

【${maker} の報告】
${report}

日本語で箇条書きで答えてください。一番最後の行は必ず「判定: OK」か「判定: 要修正」のどちらかにしてください。`,
      look: (request, report, maker, shot, agent, out) => {
        const see = shot
          ? `結果のページのスクリーンショットはこれです: ${agent === 'gemini' ? '@' : ''}${shot}\n実際の見た目を確認してください。`
          : `「${out}」のHTMLを読んで、見た目を想像して確認してください。`
        return `${ETA}あなたはグラフと結果の見せ方の確認担当です。ファイルは編集しないでください。
${see}
グラフの種類は合っているか、軸や単位や凡例はわかりやすいか、結論がすぐ伝わるかを確かめてください。

【依頼】
${request}

日本語で箇条書きで答えてください。一番最後の行は必ず「判定: OK」か「判定: 要修正」のどちらかにしてください。`
      },
      fix: (request, checkText, lookText, checkName, lookName, previous, out) => `${ETA}確認担当から指摘が来ました。分析と「${out}」を直してください。
計算は必ずコードで行ってください。的外れな指摘は直さなくてOKですが、その理由を書いてください。

【依頼】
${request}

【${checkName} の確認（計算）】
${checkText}

【${lookName} の確認（見せ方）】
${lookText}

終わったら、何を直したかを日本語で短くまとめてください。`,
    },
  },
}
