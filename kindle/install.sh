#!/bin/sh
# Installs Kindle Chess & Tactics (Mesquite WAF) on a jailbroken Kindle Scribe / Paperwhite.
# Run on the Kindle over SSH or via a terminal/scriptlet.

set -e

APP_ID="org.homebrew.chess"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
SRC_APP_DIR="$ROOT_DIR/app"

if [ ! -f "$SRC_APP_DIR/index.html" ] || [ ! -f "$SRC_APP_DIR/config.xml" ]; then
    echo "Error: Could not find app/index.html and app/config.xml under $ROOT_DIR"
    exit 1
fi

DEST_APP_DIR="/var/local/mesquite/chess"
APPREG_DB="/var/local/appreg.db"
if [ ! -f "$APPREG_DB" ] && [ -f "/opt/var/local/appreg.db" ]; then
    APPREG_DB="/opt/var/local/appreg.db"
    DEST_APP_DIR="/var/local/mesquite/chess"
fi

echo "Installing WAF files to $DEST_APP_DIR..."
mkdir -p "$DEST_APP_DIR"
rm -rf "${DEST_APP_DIR:?}"/*
cp -R "$SRC_APP_DIR"/* "$DEST_APP_DIR"/

echo "Registering $APP_ID in $APPREG_DB..."
if command -v sqlite3 >/dev/null 2>&1; then
    sqlite3 "$APPREG_DB" <<EOF
INSERT OR IGNORE INTO interfaces(interface) VALUES('application');
INSERT OR IGNORE INTO handlerIds(handlerId) VALUES('$APP_ID');
INSERT OR REPLACE INTO properties(handlerId,name,value) VALUES('$APP_ID','lipcId','$APP_ID');
INSERT OR REPLACE INTO properties(handlerId,name,value) VALUES('$APP_ID','command','/usr/bin/mesquite -l $APP_ID -c file://$DEST_APP_DIR/');
INSERT OR REPLACE INTO properties(handlerId,name,value) VALUES('$APP_ID','supportedOrientation','U');
EOF
else
    echo "Warning: sqlite3 not found; skipping appreg.db registration."
fi

DOCS_DIR="/mnt/us/documents"
if [ -d "$DOCS_DIR" ]; then
    echo "Installing launch scriptlet to $DOCS_DIR/Chess.sh..."
    cp "$SCRIPT_DIR/Chess.sh" "$DOCS_DIR/Chess.sh"
    chmod +x "$DOCS_DIR/Chess.sh"
fi

EXT_DIR="/mnt/us/extensions"
if [ -d "$EXT_DIR" ]; then
    echo "Installing optional KUAL menu entry to $EXT_DIR/chess..."
    mkdir -p "$EXT_DIR/chess/bin"
    cp "$SCRIPT_DIR/Chess.sh" "$EXT_DIR/chess/bin/launch.sh"
    chmod +x "$EXT_DIR/chess/bin/launch.sh"
    cat > "$EXT_DIR/chess/config.xml" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<extension>
    <information>
        <name>Chess</name>
        <version>1.0.0</version>
        <author>Homebrew</author>
        <id>chess</id>
    </information>
    <menus>
        <menu type="json" dynamic="true">menu.json</menu>
    </menus>
</extension>
EOF
    cat > "$EXT_DIR/chess/menu.json" <<EOF
{
    "items": [
        {
            "name": "Chess",
            "priority": 1,
            "action": "bin/launch.sh"
        }
    ]
}
EOF
fi

echo "Done! Launch 'Chess' from your Kindle Library (or KUAL)."
