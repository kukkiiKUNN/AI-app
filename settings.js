// ===== 設定ファイル =====
// コマンドや指示文を変えたいときは、ここだけ直せばOK
// ※ 自分だけの設定は my-settings.js に書くと、アップデートしても消えない

// 作業の前に、完了予定を言ってもらう（アプリが時刻にして表示する）
const ETA = 'まず最初に、作業を始める前に1行だけ「完了予定: 約○分」と書いてください（だいたいの見積もりでOK）。\n\n'

module.exports = {

  // アップデートを確認するGitHubのリポジトリ（「ユーザー名/リポジトリ名」）
  github: 'kukkiiKUNN/AI-app',

  // ↓ ここから下の「動き方」は、アプリの設定画面（⚙️）からも変えられる

  buildAgent: 'claude',
  reviewAgent: 'codex',
  visualAgent: 'gemini',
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

  // 連携するAI（on / off）。off のAIは、どのプロジェクトでも使わない
  claudeLink: 'on',
  codexLink: 'on',
  geminiLink: 'on',

  // 許可の範囲（AIごと）: ask = すべて許可が必要 / important = 重要なものだけ / full = フルアクセス
  claudeLevel: 'important',
  codexLevel: 'important',
  geminiLevel: 'important',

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
}
