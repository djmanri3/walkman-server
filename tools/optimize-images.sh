#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

# Keep source PNGs and full-resolution pixels. Smaller variants are only for
# category cards and list placeholders; high-density cards use the full image.
for source in images/default-album-cover.png images/z1/*-variant.png images/music-previews/*.png; do
  magick "$source" -define webp:lossless=true "${source%.png}.webp"
  if [[ "$source" != images/default-album-cover.png ]]; then
    magick "$source" -resize '640x640>' -define webp:lossless=true "${source%.png}-small.webp"
  fi
done
magick images/default-album-cover.png -resize '256x256>' -define webp:lossless=true images/default-album-cover-small.webp
