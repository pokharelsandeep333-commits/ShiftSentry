#!/usr/bin/env bash
#
# Starts a built image the way the server runs it and asks it for a page, so an
# image that builds but does not run stops here instead of on the live site.
#
# Usage:  bash scripts/check-image.sh IMAGE COMMIT
#
# IMAGE needs no settings and no database: /api/health and the signed-out
# sign-in page work without them. COMMIT is the one the image must say it was
# built from (GIT_SHA in the Dockerfile).
set -euo pipefail

IMAGE="$1"
COMMIT="$2"
CONTAINER="shiftsentry-check-$$"

fail() {
  echo "FAIL  $1" >&2
  docker logs "$CONTAINER" 2>&1 | tail -30 >&2 || true
  exit 1
}
trap 'docker rm -f -v "$CONTAINER" >/dev/null 2>&1 || true' EXIT

# The memory, process and privilege limits are the live container's.
docker run -d --name "$CONTAINER" --memory 384m --pids-limit 200 \
  --security-opt no-new-privileges:true -p 127.0.0.1::3000 "$IMAGE" >/dev/null
ADDRESS="http://$(docker port "$CONTAINER" 3000/tcp | head -n 1)"

health=""
for _ in $(seq 1 30); do
  [ "$(docker inspect --format '{{.State.Running}}' "$CONTAINER")" = "true" ] || fail "The container stopped by itself."
  health=$(curl -fsS --noproxy '*' --max-time 5 "$ADDRESS/api/health" 2>/dev/null) && break
  sleep 1
done
[ -n "$health" ] || fail "/api/health did not answer within 30 seconds."
jq -e --arg commit "$COMMIT" '.status == "ok" and .commit == $commit' <<<"$health" >/dev/null \
  || fail "/api/health answered $health, expected status ok and commit $COMMIT."
echo "PASS  /api/health: $health"

page=$(curl -fsS --noproxy '*' --max-time 15 "$ADDRESS/login") || fail "/login did not load."
grep -q 'type="password"' <<<"$page" || fail "/login loaded without its password field."
echo "PASS  /login shows the sign-in form"

# The page's own script, which the Dockerfile copies in a step of its own.
script=$(grep -oE '/_next/static/[^"\\]+\.js' <<<"$page" | head -n 1) || true
[ -n "$script" ] || fail "/login names no script."
curl -fsS --noproxy '*' --max-time 15 -o /dev/null "$ADDRESS$script" || fail "$script is missing from the image."
echo "PASS  its scripts are in the image"
