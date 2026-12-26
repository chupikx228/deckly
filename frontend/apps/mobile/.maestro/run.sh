#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

is_supported_jdk() {
  local home="$1"
  [ -x "$home/bin/java" ] || return 1
  local major
  major="$("$home/bin/java" -version 2>&1 | head -1 | sed -E 's/.*version "([0-9]+).*/\1/')"
  [ -n "$major" ] && [ "$major" -ge 17 ] 2>/dev/null
}

find_jdk() {
  local candidate
  if [ -n "${JAVA_HOME:-}" ] && is_supported_jdk "$JAVA_HOME"; then
    echo "$JAVA_HOME"
    return 0
  fi
  for candidate in \
    /opt/homebrew/opt/openjdk/libexec/openjdk.jdk/Contents/Home \
    /usr/local/opt/openjdk/libexec/openjdk.jdk/Contents/Home; do
    if is_supported_jdk "$candidate"; then
      echo "$candidate"
      return 0
    fi
  done
  candidate="$(/usr/libexec/java_home -v 17+ 2>/dev/null || true)"
  if [ -n "$candidate" ] && is_supported_jdk "$candidate"; then
    echo "$candidate"
    return 0
  fi
  return 1
}

if JDK="$(find_jdk)"; then
  export JAVA_HOME="$JDK"
  export PATH="$JAVA_HOME/bin:$PATH"
else
  echo "Maestro needs a JDK 17 or newer. Install one with: brew install openjdk" >&2
  exit 1
fi

cd "$APP_DIR"
exec maestro test "${@:-.maestro/flows}"
