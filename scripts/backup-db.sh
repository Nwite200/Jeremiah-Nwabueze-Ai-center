#!/usr/bin/env bash
# Nightly PostgreSQL backup with optional AES-256 encryption and retention.
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL is required}"
BACKUP_DIR="${BACKUP_DIR:-$(pwd)/backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"

mkdir -p "$BACKUP_DIR"
FILE="$BACKUP_DIR/command-centre-$STAMP.dump.gz"

pg_dump --format=custom --no-owner --no-acl "$DATABASE_URL" | gzip -9 > "$FILE"

if [[ -n "${BACKUP_PASSPHRASE:-}" ]]; then
  openssl enc -aes-256-cbc -salt -pbkdf2 -in "$FILE" -out "$FILE.enc" -pass env:BACKUP_PASSPHRASE
  rm -f "$FILE"
  FILE="$FILE.enc"
fi

CHECKSUM="$(shasum -a 256 "$FILE" 2>/dev/null || sha256sum "$FILE")"
printf '%s\n' "$CHECKSUM" > "$FILE.sha256"

find "$BACKUP_DIR" -type f -name 'command-centre-*' -mtime +"$RETENTION_DAYS" -delete

echo "Backup written: $FILE"
echo "Checksum:       $FILE.sha256"
