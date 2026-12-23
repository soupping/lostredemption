#!/usr/bin/env bash
# Deploy web/ and server/ to the production host over SSH.
# Required: SERVER_HOST, SSH_KEY. Optional: SERVER_USER, SERVER_PORT, SERVER_DIR,
# BACKUP_DIR, PM2_APP, APP_PORT.
set -euo pipefail

: "${SERVER_HOST:?Set SERVER_HOST}"
SERVER_USER="${SERVER_USER:-root}"
SERVER_PORT="${SERVER_PORT:-22}"
SSH_KEY="${SSH_KEY:-$HOME/.ssh/deploy_key}"
SERVER_DIR="${SERVER_DIR:-/var/www/lost_redemption}"
BACKUP_DIR="${BACKUP_DIR:-/var/www/lost_redemption-backups}"
PM2_APP="${PM2_APP:-lost-redemption}"
APP_PORT="${APP_PORT:-4000}"

if [ ! -f "$SSH_KEY" ]; then
  echo "SSH key not found: $SSH_KEY" >&2
  exit 1
fi
if [ ! -d web ] || [ ! -d server ]; then
  echo "Run this script from the repository root." >&2
  exit 1
fi

INDEX_MARKER="$(grep -oE 'game\.js\?v=[0-9]+' web/index.html | head -n 1)"
if [ -z "$INDEX_MARKER" ]; then
  echo "Could not find game.js version marker in web/index.html" >&2
  exit 1
fi

REMOTE="$SERVER_USER@$SERVER_HOST"
SSH_OPTS=(-i "$SSH_KEY" -p "$SERVER_PORT" -o BatchMode=yes -o StrictHostKeyChecking=yes)
RSYNC_SSH="ssh -i $SSH_KEY -p $SERVER_PORT -o BatchMode=yes -o StrictHostKeyChecking=yes"
TS="$(date -u +%Y%m%dT%H%M%SZ)"

echo "==> Backing up current release and database on $SERVER_HOST"
ssh "${SSH_OPTS[@]}" "$REMOTE" bash -s -- "$SERVER_DIR" "$BACKUP_DIR" "$TS" <<'REMOTE_BACKUP'
set -euo pipefail
DIR=$1
BACKUPS=$2
TS=$3
mkdir -p "$BACKUPS"
if [ -d "$DIR/web" ]; then
  tar -czf "$BACKUPS/code-$TS.tar.gz" \
    --exclude='server/data' --exclude='server/node_modules' \
    -C "$DIR" web server
  echo "code backup: $BACKUPS/code-$TS.tar.gz"
fi
if [ -f "$DIR/server/data/game.db" ]; then
  (
    cd "$DIR/server"
    node - "$DIR/server/data/game.db" "$BACKUPS/game-$TS.db" <<'NODE'
const { DatabaseSync, backup } = require('node:sqlite');
(async () => {
  const source = new DatabaseSync(process.argv[2], { readOnly: true });
  try { await backup(source, process.argv[3]); }
  finally { source.close(); }
})().catch((err) => { console.error(err); process.exit(1); });
NODE
  )
  echo "database backup: $BACKUPS/game-$TS.db"
fi
REMOTE_BACKUP

echo "==> Syncing web/"
rsync -az --delete -e "$RSYNC_SSH" web/ "$REMOTE:$SERVER_DIR/web/"

echo "==> Syncing server files (preserving data/ and node_modules/)"
rsync -az --delete --exclude '/data/' --exclude '/node_modules/' --exclude '.env' \
  -e "$RSYNC_SSH" server/ "$REMOTE:$SERVER_DIR/server/"

echo "==> Installing production dependencies and restarting $PM2_APP"
ssh "${SSH_OPTS[@]}" "$REMOTE" bash -s -- "$SERVER_DIR" "$PM2_APP" "$APP_PORT" "$INDEX_MARKER" <<'REMOTE_APPLY'
set -euo pipefail
DIR=$1
APP=$2
PORT=$3
MARKER=$4
cd "$DIR/server"
npm ci --omit=dev --no-audit --no-fund

PM2_BIN="${PM2_BIN:-$(command -v pm2 2>/dev/null || true)}"
if [ -z "$PM2_BIN" ]; then
  PM2_BIN="$(ls -1 /root/.nvm/versions/node/*/bin/pm2 2>/dev/null | sort -V | tail -n 1 || true)"
fi
if [ -z "$PM2_BIN" ] || [ ! -x "$PM2_BIN" ]; then
  echo "pm2 not found on server" >&2
  exit 1
fi

"$PM2_BIN" restart "$APP" >/dev/null
"$PM2_BIN" save >/dev/null

for _ in $(seq 1 20); do
  if curl -fsS --max-time 2 "http://127.0.0.1:${PORT}/api/health" >/dev/null 2>&1; then
    break
  fi
  sleep 1
done
curl -fsS --max-time 5 "http://127.0.0.1:${PORT}/api/health"
echo
if ! curl -fsS --max-time 5 "http://127.0.0.1:${PORT}/" | grep -Fq "$MARKER"; then
  echo "Deployed index does not contain expected marker: $MARKER" >&2
  exit 1
fi
echo "OK: $MARKER"
REMOTE_APPLY

echo "==> Deployed $SERVER_HOST ($TS)"
