#!/bin/bash
# Baut Farbschlacht-Ubuntu.tar.gz. Aufruf aus einem beliebigen Ordner: godot/bauen.sh
# Braucht nur das .NET 10 SDK (sudo apt install dotnet-sdk-10.0), curl und unzip. Godot und die Exportvorlagen lädt das
# Skript beim ersten Mal selbst (rund 1,3 GB). Wer Godot schon hat, gibt es mit GODOT=/pfad/zu/godot an.
set -euo pipefail
cd "$(dirname "$0")"
V=4.8; URL=https://github.com/godotengine/godot-builds/releases/download/$V-stable; WERKZEUG=${XDG_CACHE_HOME:-$HOME/.cache}/farbschlacht-bauen
VORLAGEN=${XDG_DATA_HOME:-$HOME/.local/share}/godot/export_templates/$V.stable.mono

dotnet --list-sdks 2>/dev/null | grep -q '^10\.' || { echo "Es fehlt das .NET 10 SDK: sudo apt install dotnet-sdk-10.0"; exit 1; }
for b in curl unzip; do command -v $b >/dev/null || { echo "Es fehlt $b: sudo apt install $b"; exit 1; }; done
mkdir -p "$WERKZEUG"
if [ -z "${GODOT:-}" ]; then
	GODOT=$WERKZEUG/Godot_v$V-stable_mono_linux_x86_64/Godot_v$V-stable_mono_linux.x86_64
	if [ ! -x "$GODOT" ]; then echo "Lade Godot $V …"; curl -fL --retry 3 -o "$WERKZEUG/godot.zip" "$URL/Godot_v$V-stable_mono_linux_x86_64.zip"; unzip -qo "$WERKZEUG/godot.zip" -d "$WERKZEUG"; rm "$WERKZEUG/godot.zip"; fi
fi
if [ ! -f "$VORLAGEN/linux_release.x86_64" ]; then
	echo "Lade die Exportvorlagen (rund 1,2 GB) …"; curl -fL --retry 3 -o "$WERKZEUG/vorlagen.zip" "$URL/Godot_v$V-stable_mono_export_templates.tpz"
	mkdir -p "$VORLAGEN"; unzip -qjo "$WERKZEUG/vorlagen.zip" 'templates/linux_*.x86_64' templates/version.txt 'templates/icudt*' -d "$VORLAGEN"; rm "$WERKZEUG/vorlagen.zip"
fi

ZIEL=export/Farbschlacht; rm -rf "$ZIEL"; mkdir -p "$ZIEL/Lizenzen"; touch export/.gdignore
echo "Baue …"
"$GODOT" --headless --path . --import >/dev/null 2>&1 || true # legt beim ersten Mal die umgewandelten Schriften und Bilder an
"$GODOT" --headless --path . --export-release Linux "$ZIEL/Farbschlacht.x86_64"
[ -s "$ZIEL/Farbschlacht.pck" ] && ls "$ZIEL"/data_*/Farbschlacht.dll >/dev/null || { echo "Der Export ist fehlgeschlagen, siehe Meldungen oben."; exit 1; }

cp paket/LIESMICH.txt "$ZIEL/"
"$GODOT" --headless --script "$PWD/paket/lizenzen.gd" -- "$PWD/$ZIEL/Lizenzen/Godot.txt" >/dev/null
{ echo "Schriften im Spiel"; echo; sed -n '/^=== @fontsource\/titan-one/,$p' ../vendor/LIZENZEN.txt; } > "$ZIEL/Lizenzen/Schriften.txt"
echo "Die Musikstücke sind eigens für Farbschlacht geschrieben und berechnet (Ordner musik/ im Quelltext). Sie enthalten keine fremden Aufnahmen oder Klänge." > "$ZIEL/Lizenzen/Musik.txt"
NET=$(ls -d "${NUGET_PACKAGES:-$HOME/.nuget/packages}"/microsoft.netcore.app.runtime.linux-x64/10.* | sort -V | tail -1); cat "$NET/LICENSE.TXT" "$NET/THIRD-PARTY-NOTICES.TXT" > "$ZIEL/Lizenzen/DotNet.txt"
tar -C export -czf export/Farbschlacht-Ubuntu.tar.gz Farbschlacht
echo "Fertig: $PWD/export/Farbschlacht-Ubuntu.tar.gz"
