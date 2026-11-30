# AI Team（開発オフィス）

Claude・Codex・Geminiの3人に、1つの画面からまとめて指示を出すMacアプリ。
3人とも **今契約しているプランのログインで動く**（APIキー不要）。

| 担当 | 使うもの | やること |
|---|---|---|
| Claude | Claude Code（`claude`） | 実装・修正 |
| Codex | Codex CLI（`codex`） | コードレビュー・動作確認（ファイルは書き換えない） |
| Gemini | Antigravity CLI（`agy`） | スクショを見て見た目・使いやすさチェック（書き換えない） |

※ 個人向けのGoogle AI Proでは、Gemini CLIは2026年6月18日で使えなくなったので、後継の **Antigravity CLI（agy）** を使ってるよ。

---

## 1. 準備（最初の1回だけ）

ターミナルで1つずつ実行。

```bash
# Node.js がなければ（Homebrewがある場合）
brew install node

# Claude Code
curl -fsSL https://claude.ai/install.sh | bash
claude            # 起動して /login でログイン → 終わったら /exit

# Codex
npm install -g @openai/codex
codex login       # 「Sign in with ChatGPT」を選ぶ

# Antigravity CLI（Gemini）
curl -fsSL https://antigravity.google/cli/install.sh | bash
agy               # Googleアカウントでログイン → 終わったら終了
```

**大事:** 開発フォルダの中で一度ずつ `claude` と `agy` を起動して、
「このフォルダを信頼する？」に Yes しておくと、アプリからスムーズに動くよ。

## 2. 起動

```bash
cd ~/Desktop/ai-team
npm install     # 最初の1回だけ
npm start
```

### アイコンから起動できるようにする（おすすめ・1回だけ）

```bash
cd ~/Desktop/ai-team
npm run make-app
```

「アプリケーション」フォルダ（ホームの中の Applications）に **AI Team.app** ができて、Finderが開く。
それを Dock にドラッグすれば、次からはアイコンをクリックするだけで起動できるよ。Spotlight（⌘+スペース →「AI Team」）でも開ける。

- `ai-team` フォルダは移動・削除しないでね（アプリはこのフォルダを読みに来てる）。フォルダを動かしたら、もう一回 `npm run make-app`
- アップデートしてもアプリを作り直す必要はなし。調子が悪いときだけ `npm run make-app` をやり直す

### ⚙️ 設定画面

右上の ⚙️ から開けるよ。

- **アカウント**：3つのAIそれぞれについて、インストールされてるか、ログインしてるかを確認できる。「インストール」「ログイン」「ログアウト」はターミナルが開いて進む。「テスト」を押すと、そのAIに「OK」と返事してもらって、ちゃんと動くか確かめられる
- **動き方**：ファイル操作の許可、モデル、制限時間、修正の上限、アップデート先のGitHubを変えられる（保存すればアップデートしても消えないよ）

AIがうまく動かないときは、カードに赤いメッセージが出るよ。まず ⚙️ → アカウント →「テスト」を試してね。

## 3. 使い方

1. 「📁 開発フォルダを選ぶ」で作業するフォルダを選ぶ
2. 下の入力欄に、日本語で作りたいもの・直したいものを書く
3. 「確認するページ」は、Geminiにスクショを見せるページ
   - 空欄 → フォルダの `index.html` を撮影
   - Vite などで動かしているなら `http://localhost:5173` みたいに入れる
4. 「スタート」（または ⌘+Enter）

流れ：**依頼 → Claudeが実装 → CodexとGeminiが同時にレビュー → 指摘があればClaudeが修正 → またレビュー**
（修正の回数は「修正の上限」で決められる）

- 3Dオフィスはドラッグで回せる、スクロールでズーム
- 右のカードの「ログ表示」で、細かい作業ログも見られる

## 4. 設定を変えたいとき

`settings.js` だけ見ればOK。

- `claudeMode` … `'acceptEdits'`（ファイル編集だけOK）が初期値。`npm install` なども任せたいなら `'bypassPermissions'`（何でも実行するので注意）
- 各AIへの指示文もここで書き換えられる

## 5. アップデート機能

右上の **バージョン表示（v1.0.0）** を押すと、GitHubに新しいリリースがないか確認できる。
起動したときにもこっそり確認して、新しいのがあれば「🎉 v1.1.0 が出たよ」と光る。
「更新する」→「再起動」で新しいバージョンになる。

- `git clone` で入れた場合 → `git pull` で更新
- zipで入れた場合 → GitHubからダウンロードして上書き
- どっちも最後に `npm install` を自動でやる

### 最初の準備（1回だけ）

1. GitHubで新しいリポジトリ（例: `ai-team`）を作る
2. `settings.js` の `github: 'kukkiiKUNN/AI-app'` を自分のものに書き換える
3. このフォルダをGitHubに上げる

```bash
cd ~/Desktop/ai-team
git init
git add .
git commit -m "v1.0.0"
git branch -M main
git remote add origin https://github.com/kukkiiKUNN/AI-app.git
git push -u origin main
```

4. 最初のリリースを作る（GitHubのページで Releases → 「Draft a new release」→ タグ `v1.0.0`）

### 新しいバージョンを出すとき

1. コードを直す
2. `package.json` の `"version"` を上げる（例: `1.0.0` → `1.1.0`）
3. コミットしてプッシュ
4. リリースを作る（タグは `v1.1.0` みたいに `v` + バージョン）
   - GitHubのページから作ってもいいし、`gh`（GitHub CLI）があれば `npm run release` だけでOK
   - リリースの説明文が、アプリの更新画面にそのまま出るよ

### 自分だけの設定

`settings.js` は更新で上書きされるので、自分用に変えたい設定は `my-settings.js` を作ってそこに書いてね（GitHubには上がらない）。

```js
// my-settings.js の例
module.exports = {
  claudeMode: 'bypassPermissions',
  maxFix: 3,
}
```

## 6. 注意

- 開発フォルダの中に `.ai-team/screen.png`（スクショ）ができる。気になるなら `.gitignore` に `.ai-team/` を足してね
- Claudeが直接ファイルを書き換えるので、**gitで管理しておく**と、気に入らないときに戻せて安心
- 3社それぞれのプランの使用量の上限は普通にかかる
- 「〜が見つからないよ」と出たら、その CLI がインストール・ログインできてるか確認
