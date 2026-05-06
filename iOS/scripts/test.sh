#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
PROJECT_PATH="$ROOT_DIR/iOS/Blab.xcodeproj"
SCHEME="BlabApp"
DESTINATION="${IOS_TEST_DESTINATION:-platform=iOS Simulator,name=iPhone 17,OS=latest}"
XCODEBUILD_ARGS=(
  -project "$PROJECT_PATH"
  -scheme "$SCHEME"
  -hideShellScriptEnvironment
  -destination "$DESTINATION"
)

if [[ -n "${IOS_DERIVED_DATA_PATH:-}" ]]; then
  XCODEBUILD_ARGS+=(-derivedDataPath "$IOS_DERIVED_DATA_PATH")
fi

if [[ -n "${IOS_ONLY_TESTING:-}" ]]; then
  IFS=',' read -ra ONLY_TESTS <<< "$IOS_ONLY_TESTING"
  for TEST_IDENTIFIER in "${ONLY_TESTS[@]}"; do
    [[ -z "$TEST_IDENTIFIER" ]] && continue
    XCODEBUILD_ARGS+=("-only-testing:$TEST_IDENTIFIER")
  done
fi

if [[ -n "${IOS_SKIP_TESTING:-}" ]]; then
  IFS=',' read -ra SKIPPED_TESTS <<< "$IOS_SKIP_TESTING"
  for TEST_IDENTIFIER in "${SKIPPED_TESTS[@]}"; do
    [[ -z "$TEST_IDENTIFIER" ]] && continue
    XCODEBUILD_ARGS+=("-skip-testing:$TEST_IDENTIFIER")
  done
fi

xcodebuild "${XCODEBUILD_ARGS[@]}" test
