#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
PROJECT_PATH="$ROOT_DIR/iOS/Blab.xcodeproj"
PACKAGE_PATH="$ROOT_DIR/iOS/Packages"
SCHEME="BlabApp"
DERIVED_DATA="${IOS_DERIVED_DATA_PATH:-$ROOT_DIR/iOS/.build/DerivedData-preflight}"
TEST_DESTINATION="${IOS_TEST_DESTINATION:-platform=iOS Simulator,name=iPhone 17,OS=latest}"
RELEASE_BUILD_DESTINATION="${IOS_RELEASE_BUILD_DESTINATION:-generic/platform=iOS Simulator}"

run_step() {
  echo
  echo "==> $*"
  "$@"
}

run_step swift test --package-path "$PACKAGE_PATH"

echo
echo "==> App unit tests"
IOS_DERIVED_DATA_PATH="$DERIVED_DATA" \
IOS_TEST_DESTINATION="$TEST_DESTINATION" \
IOS_ONLY_TESTING="${IOS_ONLY_TESTING:-BlabAppTests}" \
"$ROOT_DIR/iOS/scripts/test.sh"

if [[ "${IOS_SKIP_UI_SMOKE:-0}" != "1" ]]; then
  echo
  echo "==> UI smoke test"
  IOS_DERIVED_DATA_PATH="$DERIVED_DATA" \
  IOS_TEST_DESTINATION="$TEST_DESTINATION" \
  IOS_ONLY_TESTING="BlabAppUITests/BlabAppUITests/testLaunchShowsInitialServerAndRoomSlice" \
  "$ROOT_DIR/iOS/scripts/test.sh"
fi

if [[ "${IOS_RUN_LAUNCH_SCREENSHOTS:-0}" == "1" ]]; then
  echo
  echo "==> Launch screenshot matrix"
  IOS_DERIVED_DATA_PATH="$DERIVED_DATA" \
  IOS_TEST_DESTINATION="$TEST_DESTINATION" \
  IOS_ONLY_TESTING="BlabAppUITests/BlabAppUITestsLaunchTests" \
  "$ROOT_DIR/iOS/scripts/test.sh"
fi

run_step xcodebuild \
  -project "$PROJECT_PATH" \
  -scheme "$SCHEME" \
  -hideShellScriptEnvironment \
  -configuration Release \
  -sdk iphonesimulator \
  -destination "$RELEASE_BUILD_DESTINATION" \
  -derivedDataPath "$DERIVED_DATA" \
  build

echo
echo "Release preflight passed."
