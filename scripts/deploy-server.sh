#!/bin/bash
# Installed by the administrator, never executed from the runner workspace.
set -euo pipefail
export HOME=/root PATH=/usr/local/bin:/usr/bin:/bin
umask 077
cd /root
exec 9>/run/lr-deploy.lock
flock -n 9 || exit 0
repo=soupping/lostredemption
dir=/var/www/lost_redemption
backups=/var/www/lost_redemption-backups
api=https://api.github.com/repos/$repo
runs=$(curl -fsS --max-time 30 "$api/actions/workflows/ci.yml/runs?branch=main&event=push&per_page=1")
sha=$(jq -er '.workflow_runs[0].head_sha | select(test("^[0-9a-f]{40}$"))' <<<"$runs")
if [[ $(jq -r '.workflow_runs[0].conclusion' <<<"$runs") != success ]]; then
  echo "Skipping $sha: main CI has not passed"
  exit 0
fi
if [[ -f $dir/.deployed && $(<"$dir/.deployed") == "$sha" ]]; then
  echo "Already deployed $sha"
  exit 0
fi
stage=$(mktemp -d /var/www/lr-build.XXXXXXXX)
trap 'rm -rf -- "$stage"' EXIT
git clone --quiet --depth 1 --branch main --single-branch https://github.com/$repo.git "$stage"
[[ $(git -C "$stage" rev-parse HEAD) == "$sha" ]] || { echo 'main changed; waiting for CI'; exit 0; }
cd "$stage/server"
npm ci --omit=dev --ignore-scripts --no-audit --no-fund
pm2=$(find /root/.nvm/versions/node -path '*/bin/pm2' | sort -V | tail -1)
test -x "$pm2"
[[ $(git ls-remote origin refs/heads/main | cut -f1) == "$sha" ]] || { echo 'main changed before deployment' >&2; exit 1; }
ts=$(date -u +%Y%m%dT%H%M%SZ)
mkdir -p "$backups"
tar -czf "$backups/code-$ts.tar.gz" --exclude=server/data --exclude=server/node_modules -C "$dir" web server
if [[ -f $dir/server/data/game.db ]]; then
  node - "$dir/server/data/game.db" "$backups/game-$ts.db" <<'NODE'
const { DatabaseSync, backup } = require('node:sqlite');
const db = new DatabaseSync(process.argv[2], { readOnly: true });
backup(db, process.argv[3]).finally(() => db.close());
NODE
fi
rsync -a --delete --exclude=/data/ --exclude=.env "$stage/server/" "$dir/server/"
rsync -a --delete "$stage/web/" "$dir/web/"
cd "$dir/server"
"$pm2" restart lost-redemption 9>&- >/dev/null
curl -fsS --retry 10 --retry-connrefused --retry-delay 1 --max-time 3 http://127.0.0.1:4000/api/health | jq -e '.ok == true'
curl -fsS --max-time 5 http://127.0.0.1:4000/ | cmp - "$stage/web/index.html"
printf '%s\n' "$sha" > "$dir/.deployed"
echo "Deployed $sha"
