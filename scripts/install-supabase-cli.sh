#!/usr/bin/env bash
#
# Installs the Supabase CLI that applies migrations: one release file, at one
# version, checked against its SHA-256 before anything in it is used. No package
# manager and no install scripts, because this runs in the job that can reach
# the production database.
#
# To move to a newer version, change both lines below. The checksum is in
# supabase_VERSION_checksums.txt on the CLI's GitHub release page.
set -euo pipefail

VERSION="2.84.2"
SHA256="620a5f6ea7b60f9b4fe112a5d72464ea0e53d04022035641674a2e6d121e0eb5"

DEST="${RUNNER_TEMP:?Run this in GitHub Actions, or set RUNNER_TEMP to an empty folder.}/supabase-cli"
mkdir -p "$DEST"
curl --fail --silent --show-error --location --retry 3 --output "$DEST/cli.tar.gz" \
  "https://github.com/supabase/cli/releases/download/v$VERSION/supabase_linux_amd64.tar.gz"
echo "$SHA256  $DEST/cli.tar.gz" | sha256sum --check --strict
tar -xzf "$DEST/cli.tar.gz" -C "$DEST" supabase
rm "$DEST/cli.tar.gz"

test "$("$DEST/supabase" --version)" = "$VERSION"
[ -z "${GITHUB_PATH:-}" ] || echo "$DEST" >> "$GITHUB_PATH"
echo "Supabase CLI $VERSION is ready."
