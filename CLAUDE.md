# CLAUDE.md

このリポジトリのルールは `AGENTS.md` にまとめてある（GPT/Codex と共通）。作業の前に必ず読むこと。

特に：
- 作業前に `git pull` して、`CHANGELOG.md` と `git log` で GPT が変えた部分を把握してから続ける
- ユーザーに届ける変更は `package.json` の version を上げて main に push し、**同じ番号のタグ（例：`v0.25.0-beta`）も push**（GitHub Actions がアプリを作って Release に置き、アプリはそれを見て更新する）
- 終わったら `CHANGELOG.md` に追記
