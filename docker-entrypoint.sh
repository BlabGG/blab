#!/bin/sh
set -e

# Copy latest frontend build into the shared Caddy volume.
# Docker named volumes only populate from image contents on first creation,
# so this ensures Caddy always serves the current build after redeploys.
cp -r /app/web/dist/* /srv/web/

exec ./banter-server
