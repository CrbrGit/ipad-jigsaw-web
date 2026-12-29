#!/usr/bin/env bash
# Runs all tests. Needs Node; the browser tests need Playwright with WebKit, found through PLAYWRIGHT_DIR.
set -euo pipefail
cd "$(dirname "$0")/.."
python3 scripts/stamp.py --check
node --test --test-timeout=90000 --test-reporter=spec tests/*.test.mjs
