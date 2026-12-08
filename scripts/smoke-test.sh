#!/usr/bin/env bash
# Exercises every page and the API of a running app, and fails on the first problem.
# Usage: ./scripts/smoke-test.sh http://localhost:8050
set -euo pipefail
BASE="${1:-http://localhost:8050}"
ok() { echo "ok   $*"; }
fail() { echo "FAIL $*"; exit 1; }

echo "--- pages and static files"
for path in / /tasks.html /app.js /tasks.js /app.css /fx.css /splash.css /splash.js; do
  code=$(curl -s -o /dev/null -w '%{http_code}' "$BASE$path")
  [ "$code" = 200 ] || { echo "FAIL $path returned $code"; exit 1; }
  ok "$path"
done

echo "--- health and info"
curl -sf "$BASE/actuator/health" | grep -q '"status":"UP"' && ok "health UP" || fail "health UP"
INFO=$(curl -sf "$BASE/api/info"); echo "$INFO"

echo "--- notes: create, list, delete"
NOTE=$(curl -sf -X POST "$BASE/api/notes" -H 'Content-Type: application/json' \
  -d '{"title":"Hello AWS","content":"Created by smoke-test.sh"}')
ID=$(echo "$NOTE" | sed -E 's/.*"id":([0-9]+).*/\1/')
curl -sf "$BASE/api/notes" >/dev/null && ok "list notes" || fail "list notes"

echo "--- upload (only when S3_BUCKET is set)"
if echo "$INFO" | grep -q '"uploadsEnabled":true'; then
  TMP=$(mktemp); echo "hello from $(hostname)" > "$TMP"
  curl -sf -X POST "$BASE/api/notes/$ID/attachment" -F file=@"$TMP" >/dev/null && ok "upload" || fail "upload"
  curl -sf "$BASE/api/notes/$ID/attachment" | grep -q '"url"' && ok "download link" || fail "download link"
  rm -f "$TMP"
else
  echo "skip uploads are disabled"
fi
curl -sf -X DELETE "$BASE/api/notes/$ID" && ok "delete note" || fail "delete note"

echo "--- tasks: create, move to DONE, filter, delete"
TASK=$(curl -sf -X POST "$BASE/api/tasks" -H 'Content-Type: application/json' \
  -d '{"title":"Smoke task","priority":"HIGH"}')
TID=$(echo "$TASK" | sed -E 's/.*"id":([0-9]+).*/\1/')
curl -sf -X PATCH "$BASE/api/tasks/$TID/status" -H 'Content-Type: application/json' \
  -d '{"status":"DONE"}' | grep -q '"status":"DONE"' && ok "status DONE" || fail "status DONE"
curl -sf "$BASE/api/tasks?status=DONE" | grep -q "\"id\":$TID" && ok "filter by status" || fail "filter by status"
curl -sf -X DELETE "$BASE/api/tasks/$TID" && ok "delete task" || fail "delete task"
[ "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/tasks/$TID")" = 404 ] && ok "deleted task is 404" || fail "deleted task is 404"

echo "All smoke checks passed."
