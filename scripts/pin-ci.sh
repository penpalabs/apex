#!/bin/sh
# Pin everything CI runs, so nobody can swap the code behind a version tag
# (that is how the March 2026 trivy-action attack worked):
#   1. every `uses: owner/action@vX` -> the release's full commit SHA (+ "# vX.Y.Z" comment), via pinact
#   2. every `*_IMAGE: ghcr.io/...:tag` env value (any indentation) -> `:tag@sha256:<digest>`
# Run after adding or bumping an action or image. Needs: pinact, curl (brew install pinact).
#   scripts/pin-ci.sh           pin in place
#   scripts/pin-ci.sh --check   change nothing; exit 1 if any action or image is not pinned
set -eu
cd "$(dirname "$0")/.."
command -v pinact >/dev/null || { echo "pinact missing: brew install pinact" >&2; exit 1; }

if [ "${1:-}" = "--check" ]; then
  status=0
  pinact run --check || status=1
  if grep -nE '^[[:space:]]+[A-Z_]+_IMAGE: ghcr\.io/' .github/workflows/*.yml | grep -v '@sha256:'; then
    echo "unpinned image(s) above: run scripts/pin-ci.sh" >&2; status=1
  fi
  exit "$status"
fi

pinact run   # pins all workflows under .github/workflows

for f in .github/workflows/*.yml; do
  grep -E '^[[:space:]]+[A-Z_]+_IMAGE: ghcr\.io/' "$f" | while IFS= read -r line; do
    indent=$(echo "$line" | sed -E 's/^([[:space:]]+).*/\1/')
    var=$(echo "$line" | sed -E 's/^[[:space:]]+([A-Z_]+_IMAGE):.*/\1/')
    ref=$(echo "$line" | sed -E 's/^[[:space:]]+[A-Z_]+_IMAGE: ([^ #]+).*/\1/')
    ref=${ref%@*}                              # drop an old digest
    repo=${ref#ghcr.io/}; repo=${repo%:*}; tag=${ref##*:}
    token=$(curl -fsS "https://ghcr.io/token?scope=repository:${repo}:pull" | sed -E 's/.*"token":"([^"]+)".*/\1/')
    digest=$(curl -fsSI -H "Authorization: Bearer ${token}" \
      -H "Accept: application/vnd.oci.image.index.v1+json" \
      -H "Accept: application/vnd.docker.distribution.manifest.list.v2+json" \
      "https://ghcr.io/v2/${repo}/manifests/${tag}" | tr -d '\r' | grep -i '^docker-content-digest:' | awk '{print $2}')
    case "$digest" in sha256:*) ;; *) echo "no digest for ${ref}" >&2; exit 1;; esac
    sed -i.bak -E "s|^${indent}${var}: .*|${indent}${var}: ghcr.io/${repo}:${tag}@${digest} # pinned by scripts/pin-ci.sh|" "$f" && rm -f "$f.bak"
    echo "pinned ${var} -> ${tag}@${digest}"
  done
done
echo "done; check with: scripts/pin-ci.sh --check && actionlint"
