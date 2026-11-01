#!/usr/bin/env bash
# Revisa que una URL del backend responda bien después de un deploy.
# Uso: smoke-test.sh URL [VERSION_ESPERADA]
# Requiere HEALTH_TOKEN para /api/health/db.
set -euo pipefail

URL="${1:?Falta la URL}"
URL="${URL%/}"
EXPECTED="${2:-}"
: "${HEALTH_TOKEN:?Falta HEALTH_TOKEN}"

ATTEMPTS=5
DELAY=5
FAILED=0
ROWS=""

# Reintenta porque la revisión nueva puede tardar en arrancar (cold start).
request() {
  local path=$1 header=${2:-} status
  for _ in $(seq 1 "$ATTEMPTS"); do
    status=$(curl -sS -o "$BODY" -w '%{http_code}' --max-time 10 ${header:+-H "$header"} "$URL$path" || true)
    if [ "$status" = "200" ]; then break; fi
    sleep "$DELAY"
  done
  echo "$status"
}

record() {
  local check=$1 result=$2 detail=$3
  ROWS+="| $check | $result | $detail |"$'\n'
  echo "$result $check: $detail"
  if [ "$result" = "❌" ]; then FAILED=1; fi
}

BODY=$(mktemp)
trap 'rm -f "$BODY"' EXIT

status=$(request /api/health)
if [ "$status" = "200" ]; then record "/api/health" "✅" "200"; else record "/api/health" "❌" "$status"; fi

status=$(request /api/health/db "X-Health-Token: $HEALTH_TOKEN")
if [ "$status" = "200" ]; then record "/api/health/db" "✅" "200"; else record "/api/health/db" "❌" "$status"; fi

if [ -n "$EXPECTED" ]; then
  status=$(request /api/hello)
  version=$(jq -r '.version // empty' "$BODY" 2>/dev/null || true)
  if [ "$status" = "200" ] && [ "$version" = "$EXPECTED" ]; then
    record "versión" "✅" "$version"
  else
    record "versión" "❌" "esperaba $EXPECTED, respondió ${version:-nada} ($status)"
  fi
fi

if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  {
    echo "## Smoke test"
    echo
    echo "URL: $URL"
    echo
    echo "| Chequeo | Resultado | Detalle |"
    echo "|---|---|---|"
    printf '%s' "$ROWS"
  } >> "$GITHUB_STEP_SUMMARY"
fi

exit "$FAILED"
