#!/bin/bash
# 「AI Team.app」を作るスクリプト（npm run make-app で動く）
# アプリの中身はこのフォルダを読みに来るので、アップデートしても作り直さなくてOK
set -e

here="$(cd "$(dirname "$0")" && pwd)"
app="$HOME/Applications/AI Team.app"
electron="$here/node_modules/electron/dist/Electron.app"

# Electron本体がなければダウンロード（新しいnpmは自動でやらないことがある）
if [ ! -d "$electron" ]; then
  echo "Electron本体をダウンロードしてるよ…"
  node "$here/node_modules/electron/install.js"
fi

echo "AI Team.app を作ってるよ…"
mkdir -p "$HOME/Applications"
rm -rf "$app"
cp -R "$electron" "$app"

# 名前とID
plist="$app/Contents/Info.plist"
plutil -replace CFBundleName -string "AI Team" "$plist"
plutil -replace CFBundleDisplayName -string "AI Team" "$plist"
plutil -replace CFBundleIdentifier -string "com.cookie.aiteam" "$plist"

# アイコン（icon.png → .icns）
set_icon() {
  tmp="$(mktemp -d)/icon.iconset"
  mkdir -p "$tmp"
  for size in 16 32 128 256 512; do
    sips -z $size $size "$here/icon.png" --out "$tmp/icon_${size}x${size}.png" >/dev/null
    sips -z $((size*2)) $((size*2)) "$here/icon.png" --out "$tmp/icon_${size}x${size}@2x.png" >/dev/null
  done
  iconutil -c icns "$tmp" -o "$app/Contents/Resources/electron.icns"
}
set_icon

# このフォルダの main.js を読みに行く「入口」
mkdir -p "$app/Contents/Resources/app"
cat > "$app/Contents/Resources/app/package.json" <<EOF
{ "name": "ai-team-launcher", "main": "index.js" }
EOF
cat > "$app/Contents/Resources/app/index.js" <<EOF
require("$here/main.js")
EOF

# 書きかえたので、自分用にサインし直す（Apple Silicon で必要）
codesign --force --deep --sign - "$app" 2>/dev/null || true
touch "$app"

echo ""
echo "✅ できた！ → $app"
echo "Finderが開くので、AI Team を Dock にドラッグしてね"
open "$HOME/Applications"
