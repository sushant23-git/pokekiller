@echo off
title POKEKILLER — WebGPU First-Person Arena Shooter
cd /d "%~dp0"
echo Starting POKEKILLER local server...
echo Open http://localhost:8010 in Chrome or Edge (WebGPU enabled).
start "" "http://localhost:8010"
python -m http.server 8010
pause
