# AI Crew 開発ルール（Claude と GPT/Codex 共通）

このリポジトリは、Claude と GPT（Codex）の2つのAIが交代で開発している。
作業を始める人（AI）は、まずこのファイルを読んでね。

## アプリの概要

- Claude・Codex・Gemini（Antigravity CLI `agy`）に、1つの画面からまとめて指示を出す Mac アプリ（Electron）
- 流れ：依頼 → Claude が実装 → Codex（コードレビュー）と Gemini（画面チェック）が同時にレビュー → 必要なら Claude が修正
- 3D オフィス（Three.js）で、3人の AI 社員が何をしているかを見せる
- 持ち主とのやりとりは日本語


- main 側に新しい .js ファイルを足したら、package.json の build.files にも足す（足さないとアプリ版に入らず起動しない。build/check-app.js が見張る）

## ファイル

| ファイル | 中身 |
|---|---|
| `main.js` | Electron のメイン。CLI を動かす、設定、アカウント、使用量、アップデート |
| `preload.js` | 画面から main.js を呼ぶための窓口 |
| `settings.js` | 設定の初期値と、各 AI に渡す指示文 |
| `app/index.html` `app/style.css` | 画面 |
| `app/app.js` | 画面の動き（カード、設定画面、アップデート、使用量） |
| `app/office.js` | 3D オフィス |
| `document.js` `app/doc-view.js` | 文章のプレビュー（A4の紙）と書き出し（Word＝textutil、PDF＝printToPDF、Google ドキュメント＝`gas/docs.gs`） |
| `app/chat-view.js` | チャットの見た目（設定の viewMode が chat のとき。`body.chat-mode`） |
| `app/talk.js` | ふつうのAIチャット（左メニューの「チャット」。プロジェクトとは別。会話は localStorage の ai-crew-talks） |
| `platform.js` | Mac と Windows のちがい（コマンドの探し方・npm の .cmd の動かし方・まとめて止める・ターミナルを開く） |
| `talk.js` | ふつうのAIチャットで AI を動かす（読むだけ・からっぽの talk-room フォルダで。返事は 'talk' で少しずつ送る） |
| `license.js` | 製品コード（GAS に確認、実行の回数を数える、管理者のコード作り） |
| `gas/license.gs` `gas/README.md` | 製品コードのサーバー（スプレッドシートの GAS）と作り方 |
| `app/license-ui.js` | 製品コードの画面（ロック画面、設定 → ライセンス、管理者） |
| `app/characters.js` | キャラの形（`STYLES` に8種類） |
| `make-app.sh` | Dock から起動できる「AI Crew.app」を作る（前の名前は AI Team。フォルダ名・保存場所・localStorage のキーは `ai-team` / `AI Team` のまま変えない） |
| `approve-mcp.js` | Claude が途中で「やっていい？」とアプリに聞くための小さな MCP サーバー |

## 作業を始める前に（必ず）

1. `git pull` で最新を取る
2. `CHANGELOG.md` と `git log` を見て、もう1人の AI が前回なにを変えたか把握する
3. 変更されたファイルは `git diff <前に見たコミット>..HEAD` で中身まで読む
4. 相手の変更を消したり、勝手に元に戻したりしない。直したいときは理由を CHANGELOG に書く

## コードのルール（持ち主のお願い）

- コードはできるだけシンプルに
- 変数名・関数名は「中学生が考えそうな」わかりやすい英語（`folder`, `request`, `answer`, `show` など）
- コメントは日本語で、短く
- 画面の文字は日本語、くだけた口調（「〜だよ」「〜してね」）
- 新しい npm パッケージはなるべく増やさない

## デザインのルール（v0.10.0-beta から）

テーマは「夜のオフィス」と「机の上の書類」。色や文字は `app/style.css` の先頭の変数を使う（直接の色コードはなるべく書かない）。

- **夜（night）**：アプリのまわり、上のバー、3Dオフィス、下の依頼メモのまわり。`--night` `--night-2` `--night-3` `--night-line` `--night-text` `--night-sub`
- **紙（paper）**：人が読んだり書いたりするところ。右のパネル、小窓、🔔、プロジェクト一覧のカード。`--paper` `--paper-2` `--paper-3` `--paper-line` `--ink` `--ink-sub`
  - `.inspector, .modal-card, .bell-panel, .project-card, .status, .steps` の中では `--panel` `--text` `--sub` `--line` が自動で紙の色になる
- **付せんの黄色（`--signal`）**：一番大事なボタン（`.main`）と「今の工程」だけ。ほかで使わない
- AI社員の色（`--claude` `--codex` `--gemini`）は社員を見分けるためだけに使う。ボタンの色にしない
- 状態の色：`--ok` `--warn` `--bad`
- 文字：見出し・名前・ボタンは `var(--round)`（v0.24 から SF のゴシック）、本文は `var(--body)`、コードやログは `var(--code)`
- 隠すときは `.hidden`（`display: none !important`）
- 右のカードは「社員証」：上に AI の色の帯、状態はハンコ風の `.chip`



- **v0.25.0-beta から、アプリは本物の「AI Crew.app」**（electron-builder で作る。中身は app.asar に入っている）
- Release には Mac 版（zip・dmg）と Windows 版（インストーラー .exe）を付ける（.github/workflows/release.yml。Windows は Mac が作った Release を待ってから付ける）。Mac でしか動かないもの（osascript・textutil・sips・シェルスクリプトなど）を足すときは、Windows ではどうするかも考える
- アプリは GitHub の **Release** を見て、新しければ「アップデートあり」と表示する（updater.js）
  - ふつうは変わったファイルだけ入れかえる（アプリの中身は asar ではなくフォルダ。update.json のファイル一覧とくらべて、raw.githubusercontent.com のそのタグから取る。raw は圧縮して届くので、大きさではなくハッシュで確かめる）。Electron や dependencies が変わったときはアプリまるごと（zip）。アップデートのしくみを変えたら updater.js の UPDATE_FORMAT を上げる
  - Release は GitHub Actions（.github/workflows/release.yml）が、**main に push して package.json の version が新しいと自動で作る**（タグ・dmg・zip・update.json・app-package.json）
  - 更新内容は、そのタグの CHANGELOG.md のそのバージョンのところ
  - フォルダ版（npm start・前の入口だけのアプリ）では「アプリ版にする」が出て、~/Applications に AI Crew.app を入れる
- **今はベータ版**。version は `0.x.y-beta` の形にする
  - バグ修正：`0.6.0-beta` → `0.6.1-beta`
  - 機能追加：`0.6.0-beta` → `0.7.0-beta`
  - 正式版になったら `1.0.0`（`-beta` を外す）。そのあとは `1.0.1`、`1.1.0` …
  - 比べ方（main.js の `isNewer`）：数字が大きい方が新しい。数字が同じなら正式版の方が新しい（`1.0.0` > `1.0.0-beta`）
- ドキュメントだけの変更なら version は上げなくてOK（Release も作られない）
- コミットメッセージは日本語で、ユーザーが読んでわかるように書く
- `package-lock.json` はコミットしない（前のフォルダ版のアプリの `git pull` が、手元の package-lock.json とぶつかって止まるため。Actions は `npm install`）
- アプリに入るファイルは package.json の `build.files`。**新しい .js を main 側に足したら、ここにも足す**

## 作業が終わったら（リリース）

1. 動作確認（できる範囲で。`node --check main.js` などの文法チェックは最低限）
2. `CHANGELOG.md` の一番上に、日付・バージョン・担当（Claude / GPT）・変更点を追記
3. `package.json` の version を上げて、日本語のコミットメッセージで main に push
4. 数分で GitHub Actions が Releases にアプリを作って、ユーザーのアプリに「アップデートあり」が出る（タグは自動。手で打たなくてOK）

## 注意

- `app.getFileIcon` は使わない（macOS で起動直後にアプリが落ちた。v0.10.1-beta）
- AIを足すとき（v0.21.0-beta から何人でも）：main.js の `agentNames`・`TOOLS`・`askAgent`（動かし方。`PLAIN` か専用の ask 関数）・`APP_PLACES`、app/office.js の `PEOPLE`（色）、style.css の `--名前` の色、index.html の設定（AIの連携の行と権限の行）、settings.js の `○○Model` `○○Path` `○○Level`
- プロジェクトの役割は project-settings.json の `roles`：`{ build: 'claude', review: ['codex'], visual: ['gemini'] }`（作るは1人、確認は配列で何人でも）。前の `team` だけのプロジェクトは main.js の `rolesOf` で読みかえる

- `node_modules/`, `my-settings.js`, `.ai-team/` はコミットしない（.gitignore 済み）
- 製品コードの管理者キー（GAS の ADMIN_KEY）は絶対にリポジトリに書かない。`settings.js` の `licenseUrl`（GAS の URL）は書いてOK
- キャラを足すとき：app/characters.js の `STYLES` と `NEW_STYLES`、main.js の `styles`、index.html の外観の選択肢。体の真ん中 y=1.17、頭 y=1.95、腕の付け根 y=1.34 に合わせる。色を変えない目は `keepColor`
- node や CLI がふつうと違う場所に入っている Mac もあるので、CLI の場所を探す処理（main.js の PATH 部分）を消さないこと
- 個人向けの Gemini CLI は 2026年6月に終了したので、Gemini 担当は `agy`（Antigravity CLI）を使う
