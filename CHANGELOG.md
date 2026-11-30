# 変更の記録

新しいものが上。担当は Claude / GPT のどちらかを書く。

## 2026-11-30 v1.2.0（Claude）
- 各 AI の残り使用量とリセット時刻をカードに表示
  - Claude: stream-json の `rate_limit_event`（％はないことが多い）
  - Codex: `~/.codex/sessions` の作業記録の `rate_limits`
  - Gemini: 上限エラーの「reset after ○h○m○s」から
- 「詳しく」ボタンでターミナルを開き、公式の `/usage` を見られる

## 2026-11-30 v1.1.5（Claude）
- `~/.openclaw/tools/node/bin` を CLI の探す場所に追加（OpenClaw が入れた node を使っていると Codex が見つからなかった）

## 2026-11-30 v1.1.4（Claude）
- 「インストールしてない」と「ファイルはあるけど node がない」を見分ける
- ⚙️ 動き方 に claude / codex / agy の場所を手で指定する欄

## 2026-11-30 v1.1.3（Claude）
- アップデート時、部品が変わったときだけ npm install。失敗しても止まらない

## 2026-11-30 v1.1.2（Claude）
- nvm / volta / fnm / Homebrew などの node の場所も探す

## 2026-11-30 v1.1.1（Claude）
- アップデートを GitHub Release ではなく main の package.json から確認する方式に変更

## 2026-11-30 v1.1.0（Claude）
- ⚙️ 設定画面（アカウント / 動き方）
- 各 AI のインストール・ログイン・ログアウト・動作テスト
- AI が失敗したら赤いメッセージを出して止まるように（前は何も起きないように見えていた）
- アイコンから起動（`npm run make-app`）、Electron の自動ダウンロード、アプリ内アップデート
