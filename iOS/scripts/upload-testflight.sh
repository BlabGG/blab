#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
PROJECT_PATH="$ROOT_DIR/iOS/Blab.xcodeproj"
VERSION_CONFIG="$ROOT_DIR/iOS/Config/App.Version.xcconfig"
APP_RELEASE_CONFIG="$ROOT_DIR/iOS/Config/App.Release.xcconfig"
EXPORT_OPTIONS="${IOS_EXPORT_OPTIONS_PLIST:-$ROOT_DIR/iOS/Config/ExportOptions.TestFlight.plist}"
SCHEME="BlabApp"
CONFIGURATION="Release"

read_xcconfig_setting() {
  local file="$1"
  local key="$2"
  awk -F= -v key="$key" '
    $1 ~ "^[[:space:]]*" key "[[:space:]]*$" {
      value = $2
      gsub(/^[[:space:]]+|[[:space:]]+$/, "", value)
      print value
      exit
    }
  ' "$file"
}

read_setting() {
  read_xcconfig_setting "$VERSION_CONFIG" "$1"
}

read_release_setting() {
  read_xcconfig_setting "$APP_RELEASE_CONFIG" "$1"
}

PROVISIONING_ARGS=()
SIGNING_BUILD_ARGS=()
RUNTIME_BUILD_ARGS=()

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

build_signing_args() {
  if [[ -z "${IOS_APPSTORE_PROFILE_SPECIFIER:-}" && -z "${IOS_APPSTORE_PROFILE_UUID:-}" ]]; then
    return
  fi

  if [[ -z "${IOS_APPSTORE_PROFILE_SPECIFIER:-}" ]]; then
    echo "IOS_APPSTORE_PROFILE_SPECIFIER is required for App Store manual signing." >&2
    exit 1
  fi

  SIGNING_BUILD_ARGS+=("BLAB_CODE_SIGN_STYLE=Manual")
  SIGNING_BUILD_ARGS+=("DEVELOPMENT_TEAM=${IOS_DEVELOPMENT_TEAM:-5SS3G9L53T}")
  SIGNING_BUILD_ARGS+=("BLAB_CODE_SIGN_IDENTITY=${IOS_CODE_SIGN_IDENTITY:-Apple Distribution}")
  SIGNING_BUILD_ARGS+=("BLAB_PROVISIONING_PROFILE_SPECIFIER=$IOS_APPSTORE_PROFILE_SPECIFIER")

  if [[ -n "${IOS_CODE_SIGN_KEYCHAIN:-}" ]]; then
    SIGNING_BUILD_ARGS+=("OTHER_CODE_SIGN_FLAGS=--keychain $IOS_CODE_SIGN_KEYCHAIN")
  fi
}

build_runtime_args() {
  if [[ -n "${BLAB_SENTRY_DSN:-}" ]]; then
    RUNTIME_BUILD_ARGS+=("BLAB_SENTRY_DSN=$BLAB_SENTRY_DSN")
  fi
}

set_plist_string() {
  local plist="$1"
  local key="$2"
  local value="$3"

  /usr/libexec/PlistBuddy -c "Set :$key $value" "$plist" 2>/dev/null \
    || /usr/libexec/PlistBuddy -c "Add :$key string $value" "$plist"
}

prepare_export_options() {
  if [[ -z "${IOS_APPSTORE_PROFILE_SPECIFIER:-}" ]]; then
    printf "%s\n" "$EXPORT_OPTIONS"
    return
  fi

  local bundle_identifier
  local generated_export_options

  bundle_identifier="$(read_release_setting PRODUCT_BUNDLE_IDENTIFIER)"
  if [[ -z "$bundle_identifier" ]]; then
    echo "PRODUCT_BUNDLE_IDENTIFIER was not found in $APP_RELEASE_CONFIG" >&2
    exit 1
  fi

  generated_export_options="$EXPORT_PATH/ExportOptions.TestFlight.generated.plist"
  cp "$EXPORT_OPTIONS" "$generated_export_options"

  set_plist_string "$generated_export_options" signingStyle manual
  set_plist_string "$generated_export_options" signingCertificate "${IOS_CODE_SIGN_IDENTITY:-Apple Distribution}"
  /usr/libexec/PlistBuddy -c "Delete :provisioningProfiles" "$generated_export_options" 2>/dev/null || true
  /usr/libexec/PlistBuddy -c "Add :provisioningProfiles dict" "$generated_export_options"
  /usr/libexec/PlistBuddy -c "Add :provisioningProfiles:$bundle_identifier string $IOS_APPSTORE_PROFILE_SPECIFIER" "$generated_export_options"

  printf "%s\n" "$generated_export_options"
}

if [[ ! -f "$VERSION_CONFIG" ]]; then
  echo "Version config was not found at $VERSION_CONFIG" >&2
  exit 1
fi

if [[ ! -f "$APP_RELEASE_CONFIG" ]]; then
  echo "App release config was not found at $APP_RELEASE_CONFIG" >&2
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
build_signing_args
build_runtime_args

mkdir -p "$(dirname "$ARCHIVE_PATH")" "$EXPORT_PATH"
ACTIVE_EXPORT_OPTIONS="$(prepare_export_options)"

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
  "${SIGNING_BUILD_ARGS[@]}" \
  "${RUNTIME_BUILD_ARGS[@]}" \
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
  -exportOptionsPlist "$ACTIVE_EXPORT_OPTIONS" \
  "${PROVISIONING_ARGS[@]}"

echo "Upload submitted. Check App Store Connect for TestFlight processing status."
