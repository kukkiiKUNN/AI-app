# CLAUDE.md

このリポジトリのルールは `AGENTS.md` にまとめてある（GPT/Codex と共通）。作業の前に必ず読むこと。

特に：
- 作業前に `git pull` して、`CHANGELOG.md` と `git log` で GPT が変えた部分を把握してから続ける
- ユーザーに届ける変更は `package.json` の version を上げて main に push（GitHub Actions が自動でアプリを作って Release に置き、アプリはそれを見て更新する。タグは自動でできるので打たなくてOK）
- 終わったら `CHANGELOG.md` に追記
