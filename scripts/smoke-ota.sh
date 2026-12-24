#!/usr/bin/env bash
set -euo pipefail
mkdir -p ui-dump-helper
bash scripts/smoke-android.sh scripts/smoke-ota.py
