#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
PROJECT_PATH="$ROOT_DIR/iOS/Blab.xcodeproj"
SCHEME="BlabApp"
DESTINATION="generic/platform=iOS Simulator"
DERIVED_DATA_ARGS=()

if [[ -n "${IOS_DERIVED_DATA_PATH:-}" ]]; then
  DERIVED_DATA_ARGS=(-derivedDataPath "$IOS_DERIVED_DATA_PATH")
fi

xcodebuild \
  -project "$PROJECT_PATH" \
  -scheme "$SCHEME" \
  -hideShellScriptEnvironment \
  -sdk iphonesimulator \
  -destination "$DESTINATION" \
  "${DERIVED_DATA_ARGS[@]}" \
  build
