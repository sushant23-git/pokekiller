# POKEKILLER

A fast, gritty, first-person **WebGPU** arena shooter featuring full-color 3D models of **Charizard**, **Lucario**, **Blastoise**, and **Venusaur** across five interconnected biomes — built on a custom WGSL PBR rendering engine with zero npm dependencies or build step required.

## Quick Start
1. **Windows:** Double-click `start_windows.bat` (requires Python 3).
2. **macOS / Linux:** Run `./start_mac_linux.sh` (or `python3 -m http.server 8010`).
3. Open **http://localhost:8010** in **Chrome 113+** or **Edge 113+** with hardware acceleration enabled.
4. Click **START HUNT**.

## Targets (Real 3D GLB Models)
Source: `Pokemon-3D-api/assets` (offline-decompressed locally into `assets/models/` with embedded WebP textures — no runtime Draco WASM or CDN required):
- **Charizard (`#006`)** — Fire / Flying Apex Boss (+ Shiny variant)
- **Lucario (`#448`)** — Fighting / Steel agile striker (+ Shiny variant)
- **Blastoise (`#009`)** — Water armored hydro tank (+ Shiny variant)
- **Venusaur (`#003`)** — Grass / Poison spore titan (+ Shiny variant)

## Controls
| Key | Action |
|-----|--------|
| `WASD` | Move |
| `Mouse` / `Arrows` | Aim / Look (`RMB` = ADS Zoom) |
| `Left Click` | Fire / Launch Orb (input-buffered, instant trigger) |
| `1–4` / `Scroll` | Switch weapon (`ORB`, `VOLT`, `CRYO`, `PYRO`) |
| `G` / `F` | Quick-throw Trap Orb |
| `B` / `Tab` | Cycle Orb Tier (Standard / Great / Ultra / Master) |
| `Q` | **Nova Blast** Ultimate (at 100%) |
| `R` | Reload |
| `Shift` | Sprint |
| `C` / `Ctrl` | Tactical Dash / Slide |
| `Space` | Jump |
| `E` | Use Ammo Crate |
| `P` | Toggle Target Dossier |
| `M` | Mute / Unmute Audio |
| `Esc` | Pause / Release Pointer |

## Weapons
1. **MK-IX Trap Cannon (`ORB`)** — Launches high-velocity Poké / Great / Ultra / Master orbs with soft lock-on assist and 3-shake capture sequence.
2. **Arc-Volt Disruptor (`VOLT`)** — Rapid electric hitscan beam with chain lightning.
3. **Cryo-Hydro Lance (`CRYO`)** — Pressurized ice/water bolts that chill and slow targets.
4. **Pyro-Flare Cannon (`PYRO`)** — Explosive incendiary plasma shells with burn splash damage.

## Five Interconnected Biomes
- **Central Lab** (crimson/amber dusk industrial arena)
- **Overgrown Biosphere Forest** (mossy ruins, swaying trees, animated waterfall & river)
- **Subterranean Crystal Cavern** (glowing crystal spires & underground pool)
- **Ruined Battle Arena** (tiered stadium ruins & painted battle floor)
- **Extremes Wing & Sanctum** (volcanic magma river, glacial ice spires, aurora sky & elevated dais)

## Tech Stack
- **Custom WebGPU + WGSL Engine** (`src/engine/`): 2048×2048 PCF directional shadows, sky dome scattering, 16-layer procedural PBR `texture_2d_array`, native GLB textured PBR pipeline (`EXT_texture_webp`), animated water/waterfall/magma, depth-cleared 3D viewmodel, 4096-particle additive HDR FX, separable Gaussian bloom, ACES filmic tone mapping.
- **Spatial Web Audio** (`src/audio/audioEngine.js`): Procedural HRTF 3D cries, weapon FX, dry-fire feedback, and adaptive synth music.
