#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
PROJECT_PATH="$ROOT_DIR/iOS/Blab.xcodeproj"
SCHEME="BlabApp"
BUNDLE_ID="gg.blab.app"
DERIVED_DATA="${IOS_DERIVED_DATA_PATH:-$ROOT_DIR/iOS/.build/DerivedData-device}"

DEVICE_LIST_JSON="$(mktemp)"
DEVICE_LIST_LOG="$(mktemp)"

cleanup() {
  rm -f "$DEVICE_LIST_JSON" "$DEVICE_LIST_LOG"
}
trap cleanup EXIT

DEVICE_FILTER="hardwareProperties.platform == 'iOS' AND hardwareProperties.reality == 'physical'"

if ! xcrun devicectl list devices \
  --filter "$DEVICE_FILTER" \
  --json-output "$DEVICE_LIST_JSON" \
  >/dev/null 2>"$DEVICE_LIST_LOG"; then
  cat "$DEVICE_LIST_LOG" >&2
  exit 1
fi

if [[ -n "${IOS_DEVICE_UDID:-}" ]]; then
  DEVICE_SELECTOR="$IOS_DEVICE_UDID"
  DESTINATION="platform=iOS,id=$IOS_DEVICE_UDID"
elif [[ -n "${IOS_DEVICE_NAME:-}" ]]; then
  DEVICE_SELECTOR="$IOS_DEVICE_NAME"
  DESTINATION="platform=iOS,name=$IOS_DEVICE_NAME"
else
  DEVICE_SELECTOR="$(plutil -extract result.devices.0.hardwareProperties.udid raw "$DEVICE_LIST_JSON" 2>/dev/null || true)"
  DEVICE_NAME="$(plutil -extract result.devices.0.deviceProperties.name raw "$DEVICE_LIST_JSON" 2>/dev/null || true)"
  SECOND_DEVICE="$(plutil -extract result.devices.1.hardwareProperties.udid raw "$DEVICE_LIST_JSON" 2>/dev/null || true)"

  if [[ -z "$DEVICE_SELECTOR" ]]; then
    echo "No physical iOS device was found. Connect your iPhone, unlock it, and make sure Developer Mode is enabled." >&2
    exit 1
  fi

  if [[ -n "$SECOND_DEVICE" ]]; then
    echo "More than one physical iOS device was found. Pick one with IOS_DEVICE_UDID or IOS_DEVICE_NAME:" >&2
    xcrun devicectl list devices --filter "$DEVICE_FILTER" >&2
    exit 1
  fi

  echo "Using $DEVICE_NAME ($DEVICE_SELECTOR)"
  DESTINATION="platform=iOS,id=$DEVICE_SELECTOR"
fi

xcodebuild \
  -project "$PROJECT_PATH" \
  -scheme "$SCHEME" \
  -hideShellScriptEnvironment \
  -sdk iphoneos \
  -destination "$DESTINATION" \
  -derivedDataPath "$DERIVED_DATA" \
  -allowProvisioningUpdates \
  -allowProvisioningDeviceRegistration \
  build

APP_PATH="$DERIVED_DATA/Build/Products/Debug-iphoneos/BlabApp.app"
if [[ ! -d "$APP_PATH" ]]; then
  echo "Expected app bundle was not found at $APP_PATH" >&2
  exit 1
fi

xcrun devicectl device install app --device "$DEVICE_SELECTOR" "$APP_PATH"
xcrun devicectl device process launch --device "$DEVICE_SELECTOR" --terminate-existing "$BUNDLE_ID"
