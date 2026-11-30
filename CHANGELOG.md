# 変更の記録

新しいものが上。担当は Claude / GPT のどちらかを書く。

## 2026-11-30 v0.16.0-beta（Claude）
- **左メニューに「プロジェクト一覧」と「設定」**
  - プロジェクト一覧：プロジェクトの画面から一覧へもどる（今、一覧を見ているときは濃い色の印）
  - 設定：下の段。前の上のバーの ⚙️ と同じ設定の小窓が開く（app.js の `openSettings`）
- 上のバーの ⚙️（`setBtn`）はなくした。設定は左メニューから
- 左メニューの中身のはばを、開いたはばと同じにした（はみ出た所をクリックしても反応しないように）

## 2026-11-30 v0.15.1-beta（Claude）
- バージョン確認の「もう一度確認」のアイコンを、くるっと回る矢印に（前は確認中じゃなくても、くるくるの絵に見えていた）。回るのは確認中だけ
- 左メニューのゆれを軽く
  - 先っぽだけがびよんびよんはねるのをやめて、紙全体がいっしょに軽く1回ゆれて止まる（0.6秒くらい）
  - はなしたときの指の勢いは、紙全体に少しだけ伝わる。ボタンで開け閉めしたときのふくらみも小さく

## 2026-11-30 v0.15.0-beta（Claude）
- **バージョン確認の小窓を作り直し**
  - 上に大きく今のバージョン。新しいのがあるときは「今 → 新しい」を並べて、新しい方を黄色に
  - 状態のバッジ：確認中（くるくる）／新しいバージョンがあるよ／最新版だよ／エラー
  - 「もう一度確認」ボタンと、最後に確認した時間
  - **アップデート内容は CHANGELOG.md から**（`readChangelog` / `pickChangelog`）。これから入るバージョンを全部と、今のバージョン、その前を少し。時間の線にそって、日付・担当（Claude / GPT）つき
    - GitHub の CHANGELOG がとれないときは、手元の CHANGELOG.md。新しいのがあるのに記録がないときは、最新のコミットの説明
    - CHANGELOG の見出しは今まで通り「## 日付 vバージョン（担当）」の形で書くこと
  - 更新中は、くるくると今やっていること。終わったら緑で「再起動する」

## 2026-11-30 v0.14.2-beta（Claude）
- **左メニューの動きを作り直し**（app/side-menu.js を書き直し。中身はまだ「準備中」のまま）
  - 紙を指でつまんで引っぱるイメージ。ふくらみの先っぽは指にぴったりついてきて、紙の本体は少しおくれて追いかける（ばね）。そのぶん、ふちが大きくふくらむ
  - ふちは2つのなめらかな曲線（ベジェ）でできたふくらみ。大きく引っぱるほど、すそが広がる
  - はなすと、ばねで「ぷるん」と落ち着く。速く弾いても開け閉めできる。引っぱりすぎるとゴムみたいに重くなる
  - 左はしにマウスを乗せると少しめくれる（引っぱれる合図）。左はしを軽くクリックしても開く
  - 上のバーの左に「☰」ボタン。外をクリック・Esc でも閉じる
  - メニューは上のバーの下から出す（信号ボタンやバーとぶつからないように）。紙の色はアプリの「紙」と同じ
  - 「動きを減らす」設定のときは、ふくらまずに開く

## 2026-11-30 v0.14.1-beta（GPT）
- 左端のどこからでもドラッグして左メニューを開閉。引いた高さを中心に境界が大きくしなる
- メニューの中身も同じ曲線で切り抜き、引いている途中から表示。つまみボタンを廃止

## 2026-11-30 v0.14.0-beta（GPT）
- レビューで修正が必要なら、自動で修正するか、お知らせで確認してから修正するか選べる
- 確認モードでは「修正する」で続行し、「修正しない」で停止。Resendの設定があると確認をメールでも通知
- 一覧のプロジェクトカードに、編成で使うAIのミニアイコンを表示
- 左端に、つまみをドラッグすると曲線で開閉するメニューを追加

## 2026-11-30 v0.13.0-beta（Claude）
- **プロジェクトの「⋯」メニュー**（プロジェクト一覧のカードの右上）
  - 名前を変更：Finder のフォルダの名前ごと変わる（`rename-project`）。中のファイルはそのまま。作業中は変えられない
    - 一覧（projects.json）・プロジェクトの設定（project-settings.json）・進み具合（localStorage）・お知らせの場所も新しいフォルダにつけかえる（app.js の `moveProject`）
  - Finderで開く（`show-folder`）
  - 削除：前の 🗑 ボタンはここに移した（中身は前と同じ `askDelete`）

## 2026-11-30 v0.12.0-beta（Claude）
- **「作ったサイトを開く」ボタン**（3Dオフィスの左下、状態のとなり）
  - 「確認するページ」に書いたURLかファイル。空なら index.html を探す（フォルダ直下 → dist / build / out / public / docs / site の順。`SITE_PLACES`）
  - 見つかったときだけ出る。依頼が終わった直後は黄色で目立つ（押すと元の色）。いつものブラウザで開く
  - main.js の `findSite` / `find-site` / `open-site`。開く場所は main 側でもう一度探すので、画面から好きなURLは開けない
  - スクショ（`takeShot`）も同じ `findSite` を使うので、dist/index.html なども撮れるようになった

## 2026-11-30 v0.11.1-beta（Claude）
- アプリのアイコンを新しくした（光るガラスのキューブ。オレンジ・緑・青の3色で3つのAI）
  - `icon.png` を 1024px・まわり透明・本体 824px（Macのアイコンの大きさ）にした
  - 起動中のDockはすぐ変わる。Finderや起動前のDockのアイコンは `npm run make-app` をもう一度やると変わる

## 2026-11-30 v0.11.0-beta（Claude）
- **バックグラウンドで動くように**
  - 窓の×で閉じても、アプリは終了しないで裏で作業を続ける（窓を隠すだけ。`win.on('close')`）。Dockのアイコンを押すと、そのままの画面で戻れる（`app.on('activate')`）
  - 作業中に ⌘Q などで終了しようとしたら「裏で続ける / 止めて終了」を聞く（`before-quit`）。作業していないときはそのまま終了
  - 作業中は `powerSaveBlocker('prevent-app-suspension')` で、Macがアプリを眠らせないようにする（画面が消えるのは止めない）
  - Macの通知を押すと、隠れている窓も出てくる（`show-window`）

## 2026-11-30 v0.10.1-beta（Claude）
- **修正：起動して数秒でアプリが落ちる**（macOS 27.3 / Electron 45.5.0、EXC_BREAKPOINT、ThreadPoolForegroundWorker の中で NSImage / UniformTypeIdentifiers）
  - 原因は v0.9.0-beta で入れた `app.getFileIcon`（アカウントのアイコン）。**`app.getFileIcon` は使わないこと**
  - かわりに、アプリの `Contents/Info.plist` の `CFBundleIconFile` から .icns を見つけて、Mac の `sips` で PNG（64px）にして読む（`iconOf`）。アプリの外のコマンドなので、失敗しても落ちない。.icns がないアプリは文字の丸のまま

## 2026-11-30 v0.10.0-beta（Claude）
- **デザインを作り直し**（機能とHTMLのクラス名・IDはそのまま）
  - テーマ「夜のオフィスと、机の上の書類」：まわりと3Dは夜の紺、読む・書くところは明るい紙、一番大事なボタンだけ付せんの黄色
  - `app/style.css` を全部書き直し。色・文字は先頭の変数にまとめた（ルールは AGENTS.md の「デザインのルール」）
  - `app/project-progress.css`（GPT が作った一覧の進捗）の色を、紙の上で読みやすい色に変更。中身の作りはそのまま
  - 3Dオフィスの背景色を `#0f1626` に（office.js）
  - 見出し・名前・ボタンはヒラギノ丸ゴ。ロゴの横にアプリのアイコン
  - プロジェクト一覧は「書類フォルダ」（上につまみ）。右のカードは「社員証」（AIの色の帯、状態はハンコ風）
  - 実行ボタンは押せないとき灰色に。カードの中身が多いときはカードごとスクロール（作業ログは最低 180px）

## 2026-11-30 v0.9.1-beta（Claude）
- サブ社員が働いているのが分かるように
  - 3D：サブ社員の名札の下に「● 作業中…」（点が動く）／「✓ できた」（office.js の `.tag-state`）
  - カードの上に、そのAIのサブ社員の一覧と状態・作業内容（`office.helpersOf(who)` を 0.5 秒ごとに見て `renderHelpers`）
- 助っ人（サブエージェント）の作業は、空いているサブ社員を優先して割り当てる

## 2026-11-30 v0.9.0-beta（Claude）
- 「使用量（考える深さ）」を **思考量** に名前を変えて、各アプリと同じ言い方で表示（app.js の `EFFORT_NAMES`）
  - Claude：low / medium / high / xhigh / max（Claude Code の /effort と同じ）
  - Codex：Low / Medium / High / Extra High（ChatGPT・Codex の画面と同じ。None / Minimal / Max / Ultra も）
  - Codex の思考量の一覧がとれないときの予備を low〜xhigh に
- **完了予定**：どの指示文にも「最初に『完了予定: 約○分』と1行書いて」を追加（settings.js の `ETA`）
  - main.js の `findEta` が Claude のテキスト・Codex の agent_message・Gemini の出力行から読んで、`eta` メッセージ（minutes, at）を送る。1回の作業で1回だけ
  - カードに「⏱ 完了予定 16:20ごろ（あと12分）」。30秒ごとに更新、作業が終わったら消える
- 設定のアカウントの丸いアイコンを、Mac に入っている各アプリ（Claude.app / Codex.app・ChatGPT.app / Antigravity.app）のアイコンに（`app.getFileIcon`、`agent-icons`）。入ってなければ今までの文字の丸

## 2026-11-30 v0.8.1-beta（Claude）
- 修正：Gemini（agy）が許可なしで止められても、正常終了（exit 0）・返事なしで終わるため「完了・レビューも通った」と表示されていた
  - `run()` の結果に `errText`（stderr）を入れて、agy の「cannot prompt / auto-denied」を見分けて失敗にする
  - 止められたら 🔔 に通知（「安全なコマンドを許可」＋「⚙️ 許可の範囲を変える」ボタン）
  - Claude / Codex / Gemini とも、返事が空っぽなら失敗にする（空のレビューが OK 判定になっていた）

## 2026-11-30 v0.8.0-beta（Claude）
- ⚙️ 動き方 に AI ごとの「許可の範囲」（`claudeLevel` / `codexLevel` / `geminiLevel` = `ask` / `important` / `full`）。前の「ファイル操作（個別指示）」の代わり
  - Claude：ask = `default`、important = `acceptEdits`、full = `bypassPermissions`。full 以外は `--permission-prompt-tool mcp__aiteam__approve` で途中でアプリに聞く
  - Codex：途中で聞けないので ask = read-only、important = workspace-write、full = danger-full-access。止められたコマンドは通知
  - Gemini（agy）：途中で聞けないので ask = plan、important = accept-edits、full = `--dangerously-skip-permissions`。止められたら通知
  - レビュー担当のときは、どの範囲でも書き換え禁止（Claude は `--disallowedTools`、Codex は read-only、Gemini は plan）
- Claude の途中確認のしくみ
  - `approve-mcp.js`：Claude が起動する小さな MCP サーバー（stdio）。`approve` ツールで、アプリの受付（127.0.0.1 のランダムなポート＋トークン）に聞いて、返事を `{"behavior":"allow"|"deny"}` で返す
  - Electron を node として使う（`process.execPath` ＋ `ELECTRON_RUN_AS_NODE=1`）ので、node がなくても動く
  - 停止・作業終了のときは、待っている確認を全部「拒否」にする（`denyAllWaiting`）
  - `MCP_TOOL_TIMEOUT` を制限時間にして、返事を長めに待つ
- 🔔 お知らせ（ヘッダー）
  - 赤い丸と数字（答えてない確認＋未読）。Dock のアイコンにも数字（`set-badge`）。アプリを見てないときは Mac の通知も出す
  - 種類：✋ 許可の確認（その場で許可/拒否）、⛔ 止められた（Gemini は「読むだけの安全なコマンドを許可する」ボタン → `~/.gemini/antigravity-cli/settings.json` の `permissions.allow` に追記。元は `.before-ai-team` に保存）、✅ 完了、⚠️ 上限、❌ エラー
  - 押すとそのプロジェクトのその AI のカードへ飛ぶ。カードの上にも「✋ やっていい？」が出る
  - お知らせは localStorage `ai-team-notes` に保存（許可の確認はアプリを閉じると使えないので保存しない）

## 2026-11-30 v0.7.0-beta（Claude）
- AI が1人だけのプロジェクトは、その AI が実装・コードレビュー・画面チェックを全部やる（solo）
  - `teamPlan` / `planRoles` が `solo` を返す。`roles` メッセージにも `solo` が付く
  - 同じ AI が同時に2つやらないように、レビュー → 画面チェックの順番で動かす
  - 権限は今までどおり担当ごと（実装・修正は書き込みOK、レビュー中は読むだけ）
- Claude の修正は、実装したときの会話の続きでやる（stream-json の `session_id` を覚えて `--resume`）。前は `--continue`（フォルダの最新の会話）で、レビューの会話につながることがあった
- プロジェクトの削除（一覧の 🗑 ボタン、確認の小窓あり）
  - `~/AI Team Projects` の中に作ったもの → フォルダごとゴミ箱へ（`shell.trashItem`。完全には消さない）
  - 既存のフォルダ → 一覧から外すだけ。ファイルは消さない
  - 判定は `madeByApp`（realpath が `~/AI Team Projects` の中。フォルダそのものは対象外）。作業中のプロジェクトは消せない

## 2026-11-30 v0.6.0-beta（Claude）
- **ベータ版に変更**（1.5.0 → 0.6.0-beta）。正式版になったら 1.0.0 にする。番号のルールは AGENTS.md
  - `isNewer` を `-beta` 対応に（数字が同じなら正式版が新しい）
  - 画面に「BETA」の印、バージョンは「v0.6.0 β」と表示
  - 1.5.0 のアプリからは 0.6.0-beta が古く見えるので、今回だけ手動で `git pull` が必要
- 社員の人数に **0人（そのプロジェクトでは使わない）** を追加
  - 0人にできるのは作るときだけ。あとから 0人⇔1人以上 は変えられない（main.js の save-project-settings でも守る）
  - 全員0人はダメ（少なくとも1人）
  - 担当は `teamPlan`（main.js）/ `planRoles`（app.js）で決めなおす。優先は 実装 > コードレビュー > 画面チェック。足りない担当は飛ばす（2人なら画面チェックなし、1人なら実装だけで完了）
  - 0人の AI は 3D の席・名札・タブが消え、個別指示もできない
  - `roles` メッセージに `skip`（使わない担当）が付く

## 2026-11-30 v1.5.0（Claude）
- プロジェクトの追加を「✨ 新しく作る」「📁 既存のフォルダを選ぶ」から選べるように
  - 新しく作ると `~/AI Team Projects/名前` にフォルダを作って `git init` する（アプリ本体とは別の場所なので、アップデートしても消えない）
  - main.js の `create-project`
- データの保存場所を `~/Library/Application Support/ai-team` に固定
  - 前は `npm start` と AI Team.app で保存場所が違い、開き方を変えるとプロジェクトが消えたように見えた
  - 昔の `ai-team-launcher` にだけあるファイルは自動で引っ越す
- モデルと使用量（考える深さ）
  - ⚙️ 動き方 で標準のモデル・使用量を選べる。選択肢はアプリを開いたときに取得（Claude は別名の一覧、Codex は `codex debug models`、Gemini は `agy models`）
  - Claude は `--effort`、Codex は `-c model_reasoning_effort="…"` で渡す。Gemini は使用量の設定なし
  - プロジェクトごとに上書きできる（`project-settings.json`。`__default` は「標準を使う」）。実行中だけ `override` に入れて、`opt(key)` で読む
- 社員の編成（見た目だけ）
  - プロジェクトごとに AI ごとの人数（1〜3人）を選べる。増えた分は 3D オフィスの前の列に小さい席で座る（office.js の `setTeam` / `makeHelper`）
  - 中で動く AI は今までどおり1人ずつ。作業内容に合わせてサブ社員が動く（`helperWork`）：CSS/HTML など → デザイン担当、コマンド/テスト → テスト担当、Claude の助っ人（サブエージェント）→ 順番に割り当て
  - Claude のサブエージェントの作業は doing に「助っ人: 」が付く（stream-json の `parent_tool_use_id`）
- 詳細画面の上に「👥 編成・モデル」ボタン

## 2026-11-30 v1.4.1（Claude）
- v1.3.0 / v1.4.0（GPT）をレビュー。プロジェクト一覧・個別指示・ロボの見た目・担当切り替えは問題なく動くことを確認
- 修正：担当を入れ替えたときに、ファイルを書き換える権限が担当についてこなかった
  - 例：Codex を実装担当にしても `--sandbox read-only` のままでコードを書けなかった。Claude をレビュー担当にすると編集できる状態のままだった
  - チーム実行では担当に合わせて自動で切り替えるように（実装・修正 = 書き込みOK、コードレビュー・画面チェック = 読むだけ）
  - Claude のレビュー時は `--disallowedTools Edit,MultiEdit,Write,NotebookEdit` で書き込みを止める
  - 設定の「ファイル操作」は、個別指示のときの設定として使う（画面の説明も変更）

## 2026-11-30 v1.4.0（GPT）
- 設定の「見た目と担当」で、ミニ社員ロボ・レトロ端末ロボと3つの担当を選択できる
- AIごとの色を保ち、ヘルメット・端末・カメラなどを担当に合わせて表示。チーム実行も選んだ担当で進む
- 一覧で、依頼の進行・完了・要確認、今の工程、作業中のAIと内容を表示
- プロジェクト全体の完成を一覧で指定。完成マークと直近の依頼結果は再起動後も表示

## 2026-11-30 v1.3.0（GPT）
- プロジェクト一覧を追加。登録フォルダを保存し、最近の依頼と作業状況をプロジェクトごとに表示
- プロジェクト詳細に3Dオフィスを表示。席や名前を押すと担当AIの状態、ログ、使用量が見られる
- Claude・Codex・Geminiへの個別指示を追加。既存のチーム実行は詳細画面の下から使える
- 別のプロジェクトを開いている間も作業を継続し、状態とログを作業元のプロジェクトに表示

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
