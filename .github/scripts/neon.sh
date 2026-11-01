#!/usr/bin/env bash
# Restaura una rama raíz de Neon a un momento de su propio historial (point-in-time).
# Uso: neon.sh restore TIMESTAMP   (ISO 8601 en UTC, ej. 2026-11-01T15:30:00Z)
#      neon.sh cleanup             (borra respaldos viejos de restores anteriores)
# Requiere NEON_API_KEY, NEON_PROJECT_ID y NEON_BRANCH_ID (la rama objetivo).
set -euo pipefail

: "${NEON_API_KEY:?Falta NEON_API_KEY}"
: "${NEON_PROJECT_ID:?Falta NEON_PROJECT_ID}"
: "${NEON_BRANCH_ID:?Falta NEON_BRANCH_ID}"

API="https://console.neon.tech/api/v2/projects/$NEON_PROJECT_ID"
# Ventana de historial del plan gratis de Neon.
WINDOW_SECONDS=$((6 * 3600))

# 423 significa que Neon tiene otra operación en curso sobre el proyecto.
neon() {
  local method=$1 path=$2 body=${3:-} out status
  out=$(mktemp)
  for attempt in $(seq 1 10); do
    status=$(curl -sS -o "$out" -w '%{http_code}' -X "$method" "$API$path" \
      -H "Authorization: Bearer $NEON_API_KEY" \
      -H 'Accept: application/json' -H 'Content-Type: application/json' \
      ${body:+-d "$body"})
    if [ "$status" != "423" ]; then break; fi
    echo "Neon ocupado (423), reintento $attempt/10..." >&2
    sleep 5
  done
  if [ "${status:0:1}" != "2" ]; then
    echo "::error::Neon respondió $status en $method $path: $(cat "$out")" >&2
    rm -f "$out"
    exit 1
  fi
  cat "$out"
  rm -f "$out"
}

wait_operations() {
  local id status
  for id in $(jq -r '.operations[]?.id'); do
    for _ in $(seq 1 60); do
      status=$(neon GET "/operations/$id" | jq -r .operation.status)
      case "$status" in
        finished) break ;;
        failed | error | cancelled) echo "::error::La operación $id de Neon terminó en $status" >&2; exit 1 ;;
        *) sleep 2 ;;
      esac
    done
    if [ "$status" != "finished" ]; then
      echo "::error::La operación $id de Neon no terminó a tiempo" >&2
      exit 1
    fi
  done
}

# Deja el respaldo <rama>_old_* más reciente y borra los anteriores.
# Se ordena por nombre (lleva la fecha del restore); created_at no sirve en los respaldos.
# Se saltan los que tienen ramas hijas, porque Neon no permite borrarlos.
cleanup() {
  local target id name
  target=$(neon GET "/branches/$NEON_BRANCH_ID" | jq -r .branch.name)
  neon GET /branches \
    | jq -r --arg old "${target}_old_" '
        [.branches[].parent_id] as $parents
        | [.branches[] | select((.name | startswith($old)) and (.id as $id | $parents | index([$id]) | not))]
        | sort_by(.name) | reverse | .[1:][] | "\(.id) \(.name)"' \
    | while read -r id name; do
      neon DELETE "/branches/$id" | wait_operations
      echo "Respaldo borrado: $name"
    done
}

restore() {
  local timestamp=$1 epoch age target backup
  if ! epoch=$(date -u -d "$timestamp" +%s 2>/dev/null); then
    echo "::error::Timestamp inválido: $timestamp" >&2
    exit 1
  fi
  age=$(($(date -u +%s) - epoch))
  if [ "$age" -lt 0 ] || [ "$age" -gt "$WINDOW_SECONDS" ]; then
    echo "::error::$timestamp está fuera de la ventana de 6 horas de Neon; la base hay que recuperarla a mano." >&2
    exit 1
  fi
  timestamp=$(date -u -d "@$epoch" +%Y-%m-%dT%H:%M:%SZ)
  target=$(neon GET "/branches/$NEON_BRANCH_ID" | jq -r .branch.name)
  backup="${target}_old_$(date -u +%Y%m%d-%H%M%S)"
  neon POST "/branches/$NEON_BRANCH_ID/restore" "$(jq -nc \
    --arg source "$NEON_BRANCH_ID" --arg ts "$timestamp" --arg backup "$backup" \
    '{source_branch_id: $source, source_timestamp: $ts, preserve_under_name: $backup}')" | wait_operations
  echo "Rama $target restaurada a $timestamp. El estado anterior quedó en $backup."
}

case "${1:-}" in
  restore) restore "${2:?Falta el timestamp}" ;;
  cleanup) cleanup ;;
  *) echo "Uso: $0 restore TIMESTAMP | cleanup" >&2; exit 1 ;;
esac
