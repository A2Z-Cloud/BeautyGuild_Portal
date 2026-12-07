#!/usr/bin/env bash
# Copy the journey definitions the Staff Workspace widget shares with the portal into <widget-app-dir>/portal-defs/.
#   scripts/sync-widget-defs.sh <widget-app-dir>            copy the files (creates portal-defs/ if needed)
#   scripts/sync-widget-defs.sh --check <widget-app-dir>    change nothing; exit 1 if the snapshot differs from this checkout
# The file list is scripts/portal-defs.list. Run the check from a checkout of main to prove the widget snapshot matches main.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
src="$here/../src"
list="$here/portal-defs.list"
check=0
if [ "${1:-}" = "--check" ]; then check=1; shift; fi
dir="${1:-}"
if [ -z "$dir" ] || [ ! -d "$dir" ]; then
  echo "usage: $0 [--check] <widget-app-dir>   (the folder must exist)" >&2
  exit 2
fi
dest="$dir/portal-defs"
files=()
while IFS= read -r line; do
  case "$line" in ''|'#'*) continue ;; esac
  files+=("$line")
done < "$list"
bad=0
if [ "$check" -eq 0 ]; then
  mkdir -p "$dest"
  for f in "${files[@]}"; do cp "$src/$f" "$dest/$f"; done
  echo "Copied ${#files[@]} files to $dest"
  exit 0
fi
for f in "${files[@]}"; do
  if [ ! -f "$dest/$f" ]; then echo "MISSING  $f" >&2; bad=1
  elif ! cmp -s "$src/$f" "$dest/$f"; then echo "DIFFERS  $f" >&2; bad=1; fi
done
if [ -d "$dest" ]; then
  for f in "$dest"/*; do
    [ -e "$f" ] || continue
    name="$(basename "$f")"
    printf '%s\n' "${files[@]}" | grep -qx "$name" || { echo "EXTRA    $name (not in portal-defs.list)" >&2; bad=1; }
  done
fi
if [ "$bad" -ne 0 ]; then echo "Widget snapshot does not match main. Run: scripts/sync-widget-defs.sh $dir" >&2; exit 1; fi
echo "Widget snapshot matches (${#files[@]} files)."
