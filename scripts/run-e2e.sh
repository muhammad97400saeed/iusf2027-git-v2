#!/usr/bin/env bash
# Full end-to-end run on a fresh local database:
#   PostgreSQL (migrations + RLS) -> Supabase test API shim -> Next.js production
#   build -> headless Chrome (tests/e2e/e2e.py).
# Requires: PostgreSQL 15+ server binaries, Python 3 + Playwright, Google Chrome.
set -euo pipefail
cd "$(dirname "$0")/.."

scripts/local-postgres.sh start
node tests/e2e/local-env.mjs tests/e2e/.env.e2e
# Process environment overrides any .env.local, so your real settings stay untouched.
set -a; source tests/e2e/.env.e2e; set +a
pkill -f "tests/e2e/supabase-shim.mjs" 2>/dev/null || true
pkill -f "next-server" 2>/dev/null || true  # a stale server on :3000 would be tested instead
node tests/e2e/supabase-shim.mjs > /tmp/iusf-shim.log 2>&1 &
SHIM=$!
trap 'kill ${SHIM:-} ${NEXT:-} 2>/dev/null || true' EXIT
[ -d .next ] && [ "${SKIP_BUILD:-0}" = "1" ] || npx next build
npx next start -p 3000 > /tmp/iusf-next.log 2>&1 &
NEXT=$!
for i in $(seq 1 40); do curl -sf -o /dev/null http://localhost:3000/en && break; sleep 0.5; done
python3 tests/e2e/e2e.py "$@"
python3 tests/e2e/a11y.py
