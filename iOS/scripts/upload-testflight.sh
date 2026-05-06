#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
PROJECT_PATH="$ROOT_DIR/iOS/Blab.xcodeproj"
VERSION_CONFIG="$ROOT_DIR/iOS/Config/App.Version.xcconfig"
EXPORT_OPTIONS="${IOS_EXPORT_OPTIONS_PLIST:-$ROOT_DIR/iOS/Config/ExportOptions.TestFlight.plist}"
SCHEME="BlabApp"
CONFIGURATION="Release"

read_setting() {
  local key="$1"
  awk -F= -v key="$key" '
    $1 ~ "^[[:space:]]*" key "[[:space:]]*$" {
      value = $2
      gsub(/^[[:space:]]+|[[:space:]]+$/, "", value)
      print value
      exit
    }
  ' "$VERSION_CONFIG"
}

PROVISIONING_ARGS=()

build_provisioning_args() {
  local has_any_auth=0
  local has_all_auth=0

  if [[ -n "${IOS_ASC_KEY_PATH:-}" || -n "${IOS_ASC_KEY_ID:-}" || -n "${IOS_ASC_ISSUER_ID:-}" ]]; then
    has_any_auth=1
  fi

  if [[ -n "${IOS_ASC_KEY_PATH:-}" && -n "${IOS_ASC_KEY_ID:-}" && -n "${IOS_ASC_ISSUER_ID:-}" ]]; then
    has_all_auth=1
  fi

  if [[ "$has_any_auth" == "1" && "$has_all_auth" != "1" ]]; then
    echo "Set IOS_ASC_KEY_PATH, IOS_ASC_KEY_ID, and IOS_ASC_ISSUER_ID together." >&2
    exit 1
  fi

  if [[ "${IOS_ALLOW_PROVISIONING_UPDATES:-1}" == "1" ]]; then
    PROVISIONING_ARGS+=("-allowProvisioningUpdates")
  fi

  if [[ "$has_all_auth" == "1" ]]; then
    PROVISIONING_ARGS+=("-authenticationKeyPath" "$IOS_ASC_KEY_PATH")
    PROVISIONING_ARGS+=("-authenticationKeyID" "$IOS_ASC_KEY_ID")
    PROVISIONING_ARGS+=("-authenticationKeyIssuerID" "$IOS_ASC_ISSUER_ID")
  fi
}

if [[ ! -f "$VERSION_CONFIG" ]]; then
  echo "Version config was not found at $VERSION_CONFIG" >&2
  exit 1
fi

if [[ ! -f "$EXPORT_OPTIONS" ]]; then
  echo "Export options plist was not found at $EXPORT_OPTIONS" >&2
  exit 1
fi

MARKETING_VERSION="$(read_setting MARKETING_VERSION)"
BUILD_NUMBER="$(read_setting CURRENT_PROJECT_VERSION)"
ARCHIVE_PATH="${IOS_ARCHIVE_PATH:-$ROOT_DIR/iOS/.build/archives/BlabApp-$MARKETING_VERSION-$BUILD_NUMBER.xcarchive}"
EXPORT_PATH="${IOS_EXPORT_PATH:-$ROOT_DIR/iOS/.build/exports/testflight-$MARKETING_VERSION-$BUILD_NUMBER}"
build_provisioning_args

mkdir -p "$(dirname "$ARCHIVE_PATH")" "$EXPORT_PATH"

echo "Archiving BlabApp $MARKETING_VERSION ($BUILD_NUMBER)"
xcodebuild \
  -project "$PROJECT_PATH" \
  -scheme "$SCHEME" \
  -hideShellScriptEnvironment \
  -configuration "$CONFIGURATION" \
  -sdk iphoneos \
  -destination "generic/platform=iOS" \
  -archivePath "$ARCHIVE_PATH" \
  "${PROVISIONING_ARGS[@]}" \
  archive

echo "Archive written to $ARCHIVE_PATH"

if [[ "${IOS_ARCHIVE_ONLY:-0}" == "1" ]]; then
  echo "IOS_ARCHIVE_ONLY=1 set; skipping App Store Connect upload."
  exit 0
fi

echo "Uploading archive to App Store Connect for TestFlight processing"
xcodebuild \
  -exportArchive \
  -hideShellScriptEnvironment \
  -archivePath "$ARCHIVE_PATH" \
  -exportPath "$EXPORT_PATH" \
  -exportOptionsPlist "$EXPORT_OPTIONS" \
  "${PROVISIONING_ARGS[@]}"

echo "Upload submitted. Check App Store Connect for TestFlight processing status."
