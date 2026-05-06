#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
VERSION_CONFIG="$ROOT_DIR/iOS/Config/App.Version.xcconfig"

usage() {
  cat <<'USAGE'
Usage: iOS/scripts/bump-build.sh [--next-build] [--build NUMBER] [--marketing VERSION]

Updates iOS/Config/App.Version.xcconfig for the next TestFlight build.

Examples:
  iOS/scripts/bump-build.sh
  iOS/scripts/bump-build.sh --build 12
  iOS/scripts/bump-build.sh --marketing 0.2.0 --build 1
USAGE
}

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

replace_setting() {
  local key="$1"
  local value="$2"
  perl -0pi -e "s/^${key}[[:space:]]*=[[:space:]]*.*\$/${key} = ${value}/m" "$VERSION_CONFIG"
}

if [[ ! -f "$VERSION_CONFIG" ]]; then
  echo "Version config was not found at $VERSION_CONFIG" >&2
  exit 1
fi

marketing_version=""
build_number=""
next_build=0

if [[ $# -eq 0 ]]; then
  next_build=1
fi

while [[ $# -gt 0 ]]; do
  case "$1" in
    --next-build)
      next_build=1
      shift
      ;;
    --build)
      if [[ $# -lt 2 ]]; then
        echo "--build requires a build number" >&2
        usage >&2
        exit 1
      fi
      build_number="${2:-}"
      shift 2
      ;;
    --marketing)
      if [[ $# -lt 2 ]]; then
        echo "--marketing requires a version" >&2
        usage >&2
        exit 1
      fi
      marketing_version="${2:-}"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown argument: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

current_build="$(read_setting CURRENT_PROJECT_VERSION)"

if [[ "$next_build" == "1" && -z "$build_number" ]]; then
  if [[ ! "$current_build" =~ ^[0-9]+$ ]]; then
    echo "CURRENT_PROJECT_VERSION must be numeric to auto-increment: $current_build" >&2
    exit 1
  fi
  build_number="$((current_build + 1))"
fi

if [[ -n "$build_number" && ! "$build_number" =~ ^[1-9][0-9]*$ ]]; then
  echo "--build must be a positive integer" >&2
  exit 1
fi

if [[ -n "$marketing_version" && ! "$marketing_version" =~ ^[0-9]+(\.[0-9]+){1,2}$ ]]; then
  echo "--marketing should look like 0.2 or 0.2.0" >&2
  exit 1
fi

if [[ -n "$marketing_version" ]]; then
  replace_setting MARKETING_VERSION "$marketing_version"
fi

if [[ -n "$build_number" ]]; then
  replace_setting CURRENT_PROJECT_VERSION "$build_number"
fi

echo "MARKETING_VERSION = $(read_setting MARKETING_VERSION)"
echo "CURRENT_PROJECT_VERSION = $(read_setting CURRENT_PROJECT_VERSION)"
