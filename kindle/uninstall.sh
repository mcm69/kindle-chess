#!/bin/sh
# Uninstalls Kindle Chess & Tactics (Mesquite WAF) from the Kindle.

set -e

APP_ID="org.homebrew.chess"

echo "Removing WAF directories..."
rm -rf /var/local/mesquite/chess /opt/var/local/mesquite/chess

for DB in /var/local/appreg.db /opt/var/local/appreg.db; do
    if [ -f "$DB" ] && command -v sqlite3 >/dev/null 2>&1; then
        echo "Removing $APP_ID from $DB..."
        sqlite3 "$DB" <<EOF
DELETE FROM properties WHERE handlerId='$APP_ID';
DELETE FROM handlerIds WHERE handlerId='$APP_ID';
EOF
    fi
done

echo "Removing scriptlet and optional KUAL entry..."
rm -f /mnt/us/documents/Chess.sh
rm -rf /mnt/us/extensions/chess

echo "Uninstalled $APP_ID."
