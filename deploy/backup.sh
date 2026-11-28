#!/usr/bin/env bash
# Backup diário: banco (pg_dump) + imagens (volume media-data), guardando os últimos 7 dias.
# Roda na VPS pelo timer gameplanner-backup.timer (ver deploy/README.md). À mão:
#
#   /opt/game-planner/deploy/backup.sh
#
# Fica no próprio servidor: protege contra apagar dados por engano ou estrago no banco, não
# contra perder a VPS. Para isso, baixe de vez em quando uma cópia de /var/backups/gameplanner.
set -euo pipefail

DEST=/var/backups/gameplanner
KEEP_DAYS=7
STAMP=$(date +%Y-%m-%d_%H%M)

cd "$(dirname "$0")/../backend"
COMPOSE="docker compose -f docker-compose.prod.yml"
set -a; . ./.env; set +a

umask 077
mkdir -p "$DEST"

# Banco: formato custom (pg_restore), escrito primeiro em .partial para nunca deixar um
# arquivo pela metade com nome de backup bom.
$COMPOSE exec -T db pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc > "$DEST/db-$STAMP.dump.partial"
mv "$DEST/db-$STAMP.dump.partial" "$DEST/db-$STAMP.dump"

# Imagens: direto da pasta do volume no host.
MEDIA=$(docker volume inspect -f '{{ .Mountpoint }}' "$($COMPOSE config --format json | python3 -c 'import json,sys; print(json.load(sys.stdin)["volumes"]["media-data"]["name"])')")
tar -czf "$DEST/media-$STAMP.tgz.partial" -C "$MEDIA" .
mv "$DEST/media-$STAMP.tgz.partial" "$DEST/media-$STAMP.tgz"

find "$DEST" -maxdepth 1 -type f \( -name 'db-*.dump' -o -name 'media-*.tgz' -o -name '*.partial' \) \
  -mtime +"$KEEP_DAYS" -delete

echo "Backup ok: $(ls -1 "$DEST" | wc -l) arquivos, $(du -sh "$DEST" | cut -f1) em $DEST"
