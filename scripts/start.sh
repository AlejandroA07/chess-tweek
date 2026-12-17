#!/bin/sh

set -eu

PROJECT_ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
APP_JAR="$PROJECT_ROOT/target/chess-tweek-0.1.0-SNAPSHOT.jar"
CHESS_TWEEK_JAVA_HOME=${JAVA_HOME:-/opt/homebrew/opt/openjdk@25/libexec/openjdk.jdk/Contents/Home}
JAVA_BINARY="$CHESS_TWEEK_JAVA_HOME/bin/java"
if [ ! -x "$JAVA_BINARY" ]; then
  echo "Java 25 was not found at $CHESS_TWEEK_JAVA_HOME" >&2
  echo "Install it with: brew install openjdk@25" >&2
  exit 1
fi

node "$PROJECT_ROOT/scripts/build.mjs"

echo "Starting Chess Tweek at http://127.0.0.1:8080"
echo "Press Ctrl+C to stop."
cd "$PROJECT_ROOT"
exec "$JAVA_BINARY" -jar "$APP_JAR"
