#!/usr/bin/env bash
# Runs all tests, or only the suites named: engine, play, library, offline. Needs Node; the browser tests need Playwright with WebKit, found through PLAYWRIGHT_DIR.
set -euo pipefail
cd "$(dirname "$0")/.."
python3 scripts/stamp.py --check
[ $# -gt 0 ] || set -- engine play library offline
for suite in "$@"; do
  shift
  set -- "$@" "tests/$suite.test.mjs"
done
node --test --test-timeout=90000 --test-reporter=spec "$@"
