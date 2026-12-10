#!/usr/bin/env bash
# Opens Marginalia in its own window, starting the local server if needed.
#   marginalia.sh          start the server (if not running) and open the window
#   marginalia.sh --stop   stop the local server
# Browser: set MARGINALIA_BROWSER (default: brave). Any Chromium-based
# browser works (brave, microsoft-edge-stable, google-chrome-stable).
set -u

PROJECT="$(cd "$(dirname "$(readlink -f "$0")")/.." && pwd)"
PORT=5173
URL="http://localhost:${PORT}/"
BROWSER="${MARGINALIA_BROWSER:-${ACTIVE_READER_BROWSER:-brave}}"
LOG_DIR="${XDG_CACHE_HOME:-$HOME/.cache}/marginalia"
LOG="$LOG_DIR/server.log"
VITE_PATTERN="$PROJECT/node_modules/.bin/vite --port $PORT"

notify_error() {
  if command -v zenity >/dev/null; then
    zenity --error --title="Marginalia" --width=420 --text="$1" 2>/dev/null
  elif command -v notify-send >/dev/null; then
    notify-send -u critical "Marginalia" "$1"
  fi
  echo "Marginalia: $1" >&2
}

is_up() { curl -s -o /dev/null --max-time 1 "$URL"; }

if [[ "${1:-}" == "--stop" ]]; then
  if pkill -f "$VITE_PATTERN"; then
    command -v notify-send >/dev/null && notify-send "Marginalia" "Servidor detenido"
  fi
  exit 0
fi

if ! is_up; then
  mkdir -p "$LOG_DIR"
  if [[ ! -d "$PROJECT/node_modules" ]]; then
    (cd "$PROJECT" && npm install >>"$LOG" 2>&1) || {
      notify_error "No se pudieron instalar las dependencias. Revisa $LOG"
      exit 1
    }
  fi
  # Detached from this launcher: keeps running after the window is closed.
  (cd "$PROJECT" && setsid -f npm run dev >>"$LOG" 2>&1 </dev/null)
  for _ in $(seq 1 60); do
    is_up && break
    sleep 0.5
  done
  if ! is_up; then
    notify_error "El servidor no arrancó en 30 s. Revisa $LOG"
    exit 1
  fi
fi

if [[ "$(basename "$BROWSER")" == brave* ]] && command -v "$BROWSER" >/dev/null; then
  # Brave ships the File System Access API disabled, so pages cannot save over
  # the original file. Feature flags only apply to a new browser process, so
  # Marginalia gets its own Brave profile (separate process) with the API
  # enabled. The user's regular Brave profile and flags are not touched.
  DATA_DIR="${XDG_DATA_HOME:-$HOME/.local/share}"
  PROFILE="$DATA_DIR/marginalia/brave-profile"
  LEGACY="$DATA_DIR/active-reader/brave-profile" # name used before the rename
  if [[ -d "$LEGACY" && ! -e "$PROFILE" ]] && ! pgrep -f -- "--user-data-dir=$LEGACY" >/dev/null; then
    mkdir -p "$(dirname "$PROFILE")" && mv "$LEGACY" "$PROFILE" && rmdir "$DATA_DIR/active-reader" 2>/dev/null
  fi
  [[ -d "$LEGACY" && ! -e "$PROFILE" ]] && PROFILE="$LEGACY" # still open: keep using it
  mkdir -p "$PROFILE"
  setsid -f "$BROWSER" --user-data-dir="$PROFILE" --enable-features=FileSystemAccessAPI \
    --no-first-run --no-default-browser-check --app="$URL" >/dev/null 2>&1 </dev/null
elif command -v "$BROWSER" >/dev/null; then
  # --app: dedicated window without tabs or address bar.
  setsid -f "$BROWSER" --app="$URL" >/dev/null 2>&1 </dev/null
else
  xdg-open "$URL" >/dev/null 2>&1 &
fi
