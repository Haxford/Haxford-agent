#!/usr/bin/env bash
# Publishes haxo to npm: one platform package per release tarball, then the
# meta package that pulls them in via optionalDependencies.
#
# Auth: npm trusted publishing. In CI the workflow's OIDC token does the
# login (each package's Trusted Publisher on npmjs.com must point at this
# repo and workflow). Locally, a logged-in `npm` works for the one-time
# bootstrap. Requires npm >= 11.5.1 (trusted publishing + provenance).
# Env: DRY_RUN=1 prints what it would publish without publishing.
#      TAG=v0.1.0 release tag to pull binaries from (default: v<version>).
set -euo pipefail
cd "$(dirname "$0")/.."

npm_major=$(npm --version | cut -d. -f1)
npm_minor=$(npm --version | cut -d. -f2)
if [ "$npm_major" -lt 11 ] || { [ "$npm_major" = "11" ] && [ "$npm_minor" -lt 5 ]; }; then
  echo "npm >= 11.5.1 is required for trusted publishing (found $(npm --version))" >&2
  exit 1
fi

VERSION=$(node -p "require('./package.json').version")
TAG="${TAG:-v$VERSION}"
REPO="Haxford/Haxo-Agent"
REGISTRY="https://registry.npmjs.org/"
BASE_URL="https://github.com/$REPO/releases/download/$TAG"

# target:os:cpu[:libc]
TARGETS=(
  "darwin-arm64:darwin:arm64"
  "darwin-x64:darwin:x64"
  "darwin-x64-baseline:darwin:x64"
  "linux-x64:linux:x64"
  "linux-x64-baseline:linux:x64"
  "linux-arm64:linux:arm64"
  "linux-arm64-musl:linux:arm64:musl"
  "linux-x64-musl:linux:x64:musl"
  "linux-x64-musl-baseline:linux:x64:musl"
)

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

published=0
for entry in "${TARGETS[@]}"; do
  IFS=':' read -r target os cpu libc <<< "$entry"
  name="@haxo/$target"
  dir="$work/$target"
  mkdir -p "$dir/bin"

  # Already on npm? Leave it alone; re-releases overwrite tags only.
  if npm view "$name@$VERSION" version >/dev/null 2>&1; then
    echo "skip $name@$VERSION (already published)"
    continue
  fi

  url="$BASE_URL/haxo-$target.tar.gz"
  echo "fetching $url"
  curl -fsSL "$url" -o "$work/$target.tar.gz"
  tar -xzf "$work/$target.tar.gz" -C "$dir"
  mv "$dir/haxo" "$dir/bin/haxo"
  chmod +x "$dir/bin/haxo"
  cp "$(dirname "$0")/install.js" "$dir/install.js"

  os_field="[\"$os\"]"
  cpu_field="[\"$cpu\"]"
  libc_field=""
  [ -n "${libc:-}" ] && libc_field=",\"libc\": [\"$libc\"]"

  cat > "$dir/package.json" <<EOF
{
  "name": "$name",
  "version": "$VERSION",
  "description": "haxo binary for $target",
  "os": $os_field,
  "cpu": $cpu_field$libc_field,
  "bin": { "haxo": "bin/haxo" },
  "scripts": { "install": "node install.js" },
  "license": "MIT",
  "repository": { "type": "git", "url": "git+https://github.com/$REPO.git" }
}
EOF

  if [ "${DRY_RUN:-0}" = "1" ]; then
    echo "[dry-run] would publish $name@$VERSION from $url"
  else
    (cd "$dir" && npm publish --provenance --access public --registry "$REGISTRY")
  fi
  published=$((published + 1))
done

# Meta package: installing `haxo` pulls the platform package for this machine.
metadir="$work/meta"
mkdir -p "$metadir/bin"
cp "$(dirname "$0")/launcher.js" "$metadir/bin/haxo.js"
cat > "$metadir/package.json" <<EOF
{
  "name": "haxo",
  "version": "$VERSION",
  "description": "A terminal AI agent harness with TUI",
  "bin": { "haxo": "bin/haxo.js" },
  "optionalDependencies": {
$(for entry in "${TARGETS[@]}"; do
  IFS=':' read -r target _ <<< "$entry"
  echo "    \"@haxo/$target\": \"$VERSION\","
done | sed '$ s/,$//')
  },
  "license": "MIT",
  "repository": { "type": "git", "url": "git+https://github.com/$REPO.git" }
}
EOF

if [ "${DRY_RUN:-0}" = "1" ]; then
  echo "[dry-run] would publish haxo@$VERSION (optionalDeps for ${#TARGETS[@]} targets)"
elif ! npm view "haxo@$VERSION" version >/dev/null 2>&1; then
  # Gated on the meta package's own state, not on whether any platform
  # package was new: a re-run after a failed meta publish must still fix
  # the release instead of skipping it forever.
  (cd "$metadir" && npm publish --provenance --access public --registry "$REGISTRY")
else
  echo "skip haxo@$VERSION (already published)"
fi

echo "done: $published platform packages + meta package for $TAG"
