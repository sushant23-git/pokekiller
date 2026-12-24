#!/usr/bin/env bash
cd "$(dirname "$0")"
echo "Starting POKEKILLER on http://localhost:8010"
(sleep 1 && (open "http://localhost:8010" || xdg-open "http://localhost:8010")) &
python3 -m http.server 8010
