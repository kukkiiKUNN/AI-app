// ===== プロジェクトの種類 =====
// 画面に出す名前や、手順の呼び方、成果物ボタンの文字をまとめたもの
// （AIへの指示文は settings.js の kinds、権限は main.js の KIND_RULES）
export const KINDS = {
  dev: {
    name: 'コード開発',
    icon: '🛠',
    desc: 'アプリやサイトを作る・直す',
    steps: { build: '実装', review: 'レビュー', fix: '修正' },
    jobs: { build: '実装', review: 'コードレビュー', visual: '画面チェック' },
    open: '作ったサイトを開く',
    ask: '作りたいもの・直したいことを書いてね',
  },
  security: {
    name: '脆弱性チェック',
    icon: '🔒',
    desc: '自分のプロジェクトの危ない所を探す（AIは読むだけ）',
    steps: { build: '調査', review: '確認', fix: '報告書の修正' },
    jobs: { build: '脆弱性さがし', review: '本当に危ないか確認', visual: 'ライブラリと設定' },
    open: 'セキュリティ報告書を開く',
    ask: 'チェックしてほしいところを書いてね（例：ログインまわりを重点的に）',
  },
  research: {
    name: '調べもの',
    icon: '🔎',
    desc: 'ネットで調べて、出典つきでまとめる',
    steps: { build: '調査', review: '事実の確認', fix: 'まとめの修正' },
    jobs: { build: '調査とまとめ', review: '事実の確認', visual: '足りない情報さがし' },
    open: '調査まとめを開く',
    ask: '調べたいことを書いてね',
  },
  writing: {
    name: '文章を書く',
    icon: '✍️',
    desc: 'レポート・作文・説明文などを書く',
    steps: { build: '執筆', review: '読み直し', fix: '書き直し' },
    jobs: { build: '執筆', review: '中身と流れ', visual: '読みやすさ' },
    open: '文章を開く',
    ask: '書いてほしい文章を書いてね（テーマ、長さ、だれに向けてか）',
  },
  data: {
    name: 'データ分析',
    icon: '📊',
    desc: 'フォルダのデータを分析して、グラフつきの結果を作る',
    steps: { build: '分析', review: '確認', fix: '分析の修正' },
    jobs: { build: '分析', review: '計算の確認', visual: 'グラフの見せ方' },
    open: '分析結果を開く',
    ask: '知りたいことを書いてね（データはプロジェクトのフォルダに入れておいてね）',
  },
}

export const kindOf = (project) => KINDS[project?.kind] || KINDS.dev
