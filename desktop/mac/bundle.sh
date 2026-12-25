#!/bin/bash
# Shikhans 3D.app out of the two built programs: bash desktop/mac/bundle.sh <arm64 program> <x86_64 program> <out folder>
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; app="$3/Shikhans 3D.app"; v=$(sed -n 's/^version = "\(.*\)"/\1/p' "$here/../Cargo.toml" | head -1)
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
lipo -create "$1" "$2" -output "$app/Contents/MacOS/shikhans"
cp "$here/icon.icns" "$app/Contents/Resources/icon.icns"
cat > "$app/Contents/Info.plist" <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>org.rustman.shikhans</string>
<key>CFBundleName</key><string>Shikhans 3D</string>
<key>CFBundleExecutable</key><string>shikhans</string>
<key>CFBundleIconFile</key><string>icon</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>$v</string>
<key>CFBundleVersion</key><string>$v</string>
<key>LSMinimumSystemVersion</key><string>12.0</string>
<key>LSUIElement</key><true/>
</dict></plist>
P
plutil -lint "$app/Contents/Info.plist"
codesign --force --sign - "$app"
ditto -c -k --keepParent "$app" "$3/Shikhans-3D-macOS.zip"
