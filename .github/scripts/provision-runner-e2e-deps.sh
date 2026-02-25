#!/usr/bin/env bash
set -euo pipefail

run_as_root() {
  if command -v sudo >/dev/null 2>&1; then
    sudo "$@"
  else
    "$@"
  fi
}

install_packages() {
  if command -v apt-get >/dev/null 2>&1; then
    run_as_root apt-get update
    run_as_root apt-get install -y sqlite3 libnspr4 libnss3
    return
  fi

  if command -v dnf >/dev/null 2>&1; then
    run_as_root dnf install -y sqlite nspr nss
    return
  fi

  if command -v yum >/dev/null 2>&1; then
    run_as_root yum install -y sqlite nspr nss
    return
  fi

  if command -v apk >/dev/null 2>&1; then
    run_as_root apk add --no-cache sqlite sqlite-libs nss
    return
  fi

  if command -v zypper >/dev/null 2>&1; then
    run_as_root zypper --non-interactive install sqlite3 mozilla-nspr mozilla-nss
    return
  fi

  echo "No supported package manager found for installing e2e dependencies" >&2
  exit 1
}

install_packages

if ! command -v sqlite3 >/dev/null 2>&1; then
  echo "sqlite3 installation failed" >&2
  exit 1
fi

echo "Runner e2e dependencies installed successfully"
