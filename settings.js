// ===== 設定ファイル =====
// コマンドや指示文を変えたいときは、ここだけ直せばOK
// ※ 自分だけの設定は my-settings.js に書くと、アップデートしても消えない

module.exports = {

  // アップデートを確認するGitHubのリポジトリ（「ユーザー名/リポジトリ名」）
  github: 'kukkiiKUNN/AI-app',

  // ↓ ここから下の「動き方」は、アプリの設定画面（⚙️）からも変えられる

  // Claude Code（実装担当）
  // acceptEdits = ファイル編集はOK、コマンド実行は止まる（安全寄り）
  // bypassPermissions = 何でも勝手にやる（npm install なども）
  claudeMode: 'acceptEdits',
  claudeModel: '',          // 空ならいつものモデル（例: opus, sonnet）

  // Codex（レビュー担当）: read-only = ファイルは書き換えない
  codexSandbox: 'read-only',
  codexModel: '',

  // Antigravity CLI（Gemini担当）: plan = 編集しないで考えるだけ
  geminiMode: 'plan',
  geminiModel: '',

  // コマンドの場所（空なら自動で探す）。例: /Users/あなた/.nvm/versions/node/v26.12.1/bin/codex
  claudePath: '',
  codexPath: '',
  agyPath: '',

  // 1人あたりの制限時間（分）
  timeLimit: 15,

  // レビューで直す回数の上限（初期値）
  maxFix: 2,

  // ----- 各AIに渡す指示文 -----

  singlePrompt(request, shot) {
    const screenshot = shot ? `\n\n参考のスクリーンショット: @${shot}` : ''
    return `このフォルダで次の個別依頼に対応してください。設定されている権限の範囲で作業し、結果を日本語で伝えてください。

【個別依頼】
${request}${screenshot}`
  },

  claudePrompt(request) {
    return `あなたはこのチームの実装担当です。次の依頼を、このフォルダのコードに実装してください。
日本語の細かいニュアンスもくみ取ってください。

【依頼】
${request}

終わったら「変更したファイル」と「何をどう変えたか」を日本語で短くまとめてください。`
  },

  fixPrompt(request, codex, gemini) {
    return `レビューで指摘が来ました。元の依頼を守ったまま、必要な修正をしてください。
的外れな指摘は直さなくてOKですが、その理由を書いてください。

【元の依頼】
${request}

【Codex（コードレビュー）の指摘】
${codex}

【Gemini（画面チェック）の指摘】
${gemini}

終わったら、何を直したかを日本語で短くまとめてください。`
  },

  codexPrompt(request, claude) {
    return `あなたはコードレビューと動作確認の担当です。ファイルは編集しないでください。
gitがあれば git diff で変更を見てください。テストやビルドのコマンドがあれば実行して確認してください。

チェックすること:
1. 依頼どおりに実装されているか
2. 既存の機能が壊れていないか
3. バグや見落としがないか

【依頼】
${request}

【実装担当（Claude）の報告】
${claude}

日本語で、直すべき点を箇条書きで答えてください。
一番最後の行は必ず「判定: OK」か「判定: 要修正」のどちらかにしてください。`
  },

  geminiPrompt(request, claude, shot) {
    const look = shot
      ? `画面のスクリーンショットはこれです: @${shot}\nこのファイルを開いて、実際の見た目を確認してください。`
      : `スクリーンショットは撮れませんでした。HTML/CSSなどのコードから見た目を想像して確認してください。`
    return `あなたは画面デザインと使いやすさの確認担当です。ファイルは編集しないでください。
${look}

チェックすること:
1. 見た目のくずれ、読みにくさ、色やサイズのバランス
2. 操作が分かりにくいところ、押しにくいボタン
3. 依頼のイメージに合っているか

【依頼】
${request}

【実装担当（Claude）の報告】
${claude}

日本語で、気になる点を箇条書きで答えてください。
一番最後の行は必ず「判定: OK」か「判定: 要修正」のどちらかにしてください。`
  },
}
