#!/usr/bin/env bash
# Runs on the EC2 instance, called by .github/workflows/deploy.yml.
# The code is already at the new commit. Installs, builds, reloads PM2 and
# checks that the site answers. If anything fails, it goes back to the commit
# given as $1 and rebuilds it, so the site keeps running the last good version.
set -euo pipefail

PREVIOUS="${1:-}"
APP_NAME="micromissions"
HEALTH_URL="http://127.0.0.1:3000"
export NODE_OPTIONS="--max-old-space-size=1536"   # t3.micro: 1 GiB RAM + swap

cd "$(dirname "$0")/.."

build_and_reload() {
  npm ci --no-audit --no-fund
  npm run build
  pm2 reload "$APP_NAME" --update-env
}

healthy() {
  for _ in $(seq 1 20); do
    if [ "$(curl -s -o /dev/null -w '%{http_code}' "$HEALTH_URL")" = "200" ]; then
      return 0
    fi
    sleep 3
  done
  return 1
}

rollback() {
  echo "Deployment failed."
  if [ -n "$PREVIOUS" ]; then
    echo "Rolling back to $PREVIOUS"
    git reset --hard "$PREVIOUS"
    build_and_reload
    healthy && echo "Rollback OK: previous version is online."
  fi
  exit 1
}

echo "Deploying $(git rev-parse --short HEAD): $(git log -1 --pretty=%s)"
build_and_reload || rollback
healthy || rollback

pm2 save
echo "Deployment OK: $(git rev-parse --short HEAD) is online."
