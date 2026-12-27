#!/bin/bash
# Puts a commit live: ./deploy.sh [commit]   (default: latest on origin/main)
# Waits until GitHub Actions has tested it and built its images; the server only downloads them.
set -euo pipefail

SERVER=root@178.104.152.16

if [ $# -gt 0 ]; then
  sha=$(git rev-parse --verify "$1^{commit}")
else
  sha=$(git ls-remote origin refs/heads/main | cut -f1)
fi
echo "==> Deploying ${sha:0:7}"

run=""
for _ in $(seq 20); do
  run=$(gh run list --workflow ci.yml --commit "$sha" --event push -L 1 --json databaseId -q '.[0].databaseId // empty')
  [ -n "$run" ] && break
  sleep 3
done
[ -n "$run" ] || { echo "ERROR: GitHub has no build for this commit. Is it pushed to main?"; exit 1; }
echo "==> Waiting for GitHub build $run"
gh run watch "$run" --exit-status --interval 10 > /dev/null || { echo "ERROR: Tests or build failed: gh run view $run"; exit 1; }

ssh "$SERVER" bash -s -- "$sha" <<'REMOTE'
set -euo pipefail
cd /root/familyadmin
export IMAGE_TAG=$1
compose() { docker compose -f docker-compose.prod.yml "$@" < /dev/null; }

git pull -q --ff-only < /dev/null
apps=$(compose config --services | grep -E '^(backend|frontend)')
echo "==> Downloading images"
compose pull -q $apps

# Remembered for every later docker compose command on the server
previous=$(sed -n 's/^IMAGE_TAG=//p' .env)
if [ -n "$previous" ]; then sed -i "s/^IMAGE_TAG=.*/IMAGE_TAG=$IMAGE_TAG/" .env
else [ -z "$(tail -c1 .env)" ] || echo >> .env; echo "IMAGE_TAG=$IMAGE_TAG" >> .env; fi

compose up -d --no-deps $apps

echo "==> Waiting for the backend"
for i in $(seq 45); do
  compose exec -T backend wget -qO- http://localhost:8080/actuator/health 2>/dev/null | grep -q '"status":"UP"' && break
  if [ "$i" -eq 45 ]; then
    compose logs --tail=50 backend
    echo "ERROR: Backend did not become healthy. Back to the version before: ./deploy.sh ${previous:-<commit>}"
    exit 1
  fi
  sleep 2
done

# Keep this version and the one before, drop older app images
docker image ls ghcr.io/frank-baier/familyadmin --format '{{.Repository}}:{{.Tag}}' \
  | grep -v -e "-$IMAGE_TAG\$" ${previous:+-e "-$previous\$"} | xargs -r docker image rm > /dev/null || true
echo "==> Live: ${IMAGE_TAG:0:7} (before: ${previous:0:7})"
df -h / | tail -1
REMOTE
