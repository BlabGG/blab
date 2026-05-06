#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
PROJECT_PATH="$ROOT_DIR/iOS/Blab.xcodeproj"
SCHEME="BlabApp"
BUNDLE_ID="gg.blab.app"
DERIVED_DATA="$ROOT_DIR/iOS/.build/DerivedData"

SIM_ID=$(xcrun simctl list devices booted | awk -F '[()]' '/Booted/ {print $2; exit}')
if [ -z "$SIM_ID" ]; then
  echo "No iOS simulator is currently booted. Open one in Simulator.app first." >&2
  exit 1
fi

xcodebuild \
  -project "$PROJECT_PATH" \
  -scheme "$SCHEME" \
  -hideShellScriptEnvironment \
  -destination "platform=iOS Simulator,id=$SIM_ID" \
  -derivedDataPath "$DERIVED_DATA" \
  build

APP_PATH="$DERIVED_DATA/Build/Products/Debug-iphonesimulator/BlabApp.app"
xcrun simctl install "$SIM_ID" "$APP_PATH"
xcrun simctl launch "$SIM_ID" "$BUNDLE_ID"
