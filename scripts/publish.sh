#!/bin/sh
# Builds both images for an Intel/AMD Linux server and pushes them to one Docker Hub repository.
# Usage: scripts/publish.sh your-dockerhub-name/your-private-repo:kickfolio
set -eu
[ $# -eq 1 ] || { echo "Usage: $0 your-dockerhub-name/your-private-repo:kickfolio" >&2; exit 1; }
case "$1" in */*:?*) ;; *) echo "Add a tag, like name/repo:kickfolio" >&2; exit 1 ;; esac
cd "$(dirname "$0")/.."
for part in app proxy; do
  docker buildx build --platform linux/amd64 --target "$part" --tag "$1-$part" --push .
done
