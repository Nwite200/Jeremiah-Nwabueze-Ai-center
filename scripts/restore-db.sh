#!/usr/bin/env bash
# Restore a backup produced by scripts/backup-db.sh into DATABASE_URL.
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL is required}"
FILE="${1:-}"
if [[ -z "$FILE" || ! -f "$FILE" ]]; then
  echo "Usage: $0 <backup-file.dump.gz[.enc]>" >&2
  exit 1
fi

WORK_FILE="$FILE"
if [[ "$FILE" == *.enc ]]; then
  : "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE is required for encrypted backups}"
  WORK_FILE="${FILE%.enc}.restore.gz"
  openssl enc -d -aes-256-cbc -pbkdf2 -in "$FILE" -out "$WORK_FILE" -pass env:BACKUP_PASSPHRASE
fi

gunzip -c "$WORK_FILE" | pg_restore --clean --if-exists --no-owner --no-acl -d "$DATABASE_URL"
[[ "$WORK_FILE" != "$FILE" ]] && rm -f "$WORK_FILE"

echo "Restore complete from $FILE"
