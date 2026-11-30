#!/usr/bin/env bash
# Build the private SDK packages from their pinned source; install only into scratch space.
set -eu -o pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
sdk=6e816c59d3a288b04362ae40cac7f98279768f7e
producer=a35c5964d8f48b9215d863c9cf57f006761c525f
compass=$(git -C "$root" rev-parse HEAD)
printf 'Synthetic projects.list | Cave fixture %s | SDK %s | Compass %s\n' "$producer" "$sdk" "$compass"
stage=prerequisites
trap 'printf "FAIL %s (exit %s)\n" "$stage" "$?" >&2' ERR
node -e 'const [major, minor] = process.versions.node.split(".").map(Number); if (major !== 24 || minor < 18) throw Error("Use Node 24.18 or newer in the 24.x series")'
if [[ -n $(git -C "$root" status --porcelain --untracked-files=normal) ]]; then
  echo 'Working tree has changes; this run does not qualify the named Compass revision.' >&2
fi
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
consumer="$scratch/consumer"
mkdir "$consumer"
stage='fetch pinned SDK'
git init -q "$scratch/sdk"
cd "$scratch/sdk"
git fetch -q --depth=1 https://github.com/OpenCoven/sdk.git "$sdk"
git checkout -q --detach FETCH_HEAD
test "$(git rev-parse HEAD)" = "$sdk"

pnpm() { corepack pnpm@10.34.0 "$@"; }
stage='install locked SDK build tools'
CI=true pnpm install --frozen-lockfile
stage='build SDK core and Cave client'
pnpm --filter @opencoven/cave-client... run build
stage='pack SDK core and Cave client'
pnpm --dir packages/core pack --pack-destination "$consumer"
pnpm --dir packages/cave pack --pack-destination "$consumer"

stage='install packed consumer'
cd "$consumer"
# Keep runtime dependencies at the SDK lock's versions, including its workspace override.
cat > package.json <<'JSON'
{
  "private": true,
  "type": "module",
  "dependencies": {
    "@opencoven/cave-client": "file:opencoven-cave-client-0.0.1.tgz",
    "@opencoven/sdk-core": "file:opencoven-sdk-core-0.0.1.tgz"
  },
  "overrides": {"@hpke/common": "1.10.0"}
}
JSON
npm install --ignore-scripts --no-audit --no-fund
stage='exercise synthetic Project reads'
cp "$root/scripts/project-read/check.mjs" .
node check.mjs "$root"
