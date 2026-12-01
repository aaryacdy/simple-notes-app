#!/usr/bin/env bash
# Exercises the API. Usage: ./scripts/smoke-test.sh http://localhost:8080
set -euo pipefail
BASE="${1:-http://localhost:8080}"

echo "--- info";   curl -sf "$BASE/api/info"; echo
echo "--- health"; curl -sf "$BASE/actuator/health"; echo
echo "--- create"
NOTE=$(curl -sf -X POST "$BASE/api/notes" -H 'Content-Type: application/json' \
  -d '{"title":"Hello AWS","content":"Created by smoke-test.sh"}')
echo "$NOTE"
ID=$(echo "$NOTE" | sed -E 's/.*"id":([0-9]+).*/\1/')
echo "--- list";   curl -sf "$BASE/api/notes"; echo
echo "--- upload (works only when S3_BUCKET is set)"
echo "hello from $(hostname)" > /tmp/notes-smoke.txt
curl -s -X POST "$BASE/api/notes/$ID/attachment" -F file=@/tmp/notes-smoke.txt; echo
echo "--- download link"; curl -s "$BASE/api/notes/$ID/attachment"; echo
