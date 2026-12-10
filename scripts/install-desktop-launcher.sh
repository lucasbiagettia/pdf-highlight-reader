#!/usr/bin/env bash
# Installs a "Marginalia" launcher in the applications menu and on the
# desktop (Linux, freedesktop.org). Usage: npm run install:desktop
set -euo pipefail

PROJECT="$(cd "$(dirname "$(readlink -f "$0")")/.." && pwd)"
LAUNCHER="$PROJECT/scripts/marginalia.sh"
DATA="${XDG_DATA_HOME:-$HOME/.local/share}"
ICON="$DATA/icons/marginalia.png"
ENTRY="$DATA/applications/marginalia.desktop"
DESKTOP_DIR="$(xdg-user-dir DESKTOP 2>/dev/null || echo "$HOME/Desktop")"

chmod +x "$LAUNCHER"
# Launchers installed before the project was renamed (Active Reader)
rm -f "$DATA/applications/active-reader.desktop" "$DATA/icons/active-reader.png" "$DESKTOP_DIR/active-reader.desktop"
mkdir -p "$DATA/icons" "$DATA/applications"
cp "$PROJECT/public/icons/icon-512.png" "$ICON"

cat >"$ENTRY" <<EOF
[Desktop Entry]
Type=Application
Version=1.0
Name=Marginalia
GenericName=Lector de PDF
Comment=Lee y subraya libros PDF con el teclado
Exec="$LAUNCHER"
Icon=$ICON
Terminal=false
Categories=Office;Viewer;
Keywords=pdf;lector;subrayar;libro;
StartupNotify=true
StartupWMClass=localhost
Actions=stop;

[Desktop Action stop]
Name=Detener el servidor local
Exec="$LAUNCHER" --stop
EOF
chmod +x "$ENTRY"
command -v update-desktop-database >/dev/null && update-desktop-database "$DATA/applications" >/dev/null 2>&1 || true

if [[ -d "$DESKTOP_DIR" ]]; then
  target="$DESKTOP_DIR/marginalia.desktop"
  cp "$ENTRY" "$target"
  chmod +x "$target"
  # XFCE and GNOME/Nemo only run desktop launchers marked as trusted.
  if command -v gio >/dev/null; then
    gio set -t string "$target" metadata::xfce-exe-checksum "$(sha256sum "$target" | cut -d' ' -f1)" 2>/dev/null || true
    gio set "$target" metadata::trusted true 2>/dev/null || true
  fi
  echo "Icono creado en: $target"
fi
echo "Entrada de menú: $ENTRY"
