# HexNav — Indoor Navigation Prototype

A working, zero-dependency indoor wayfinding web app built with **HTML, CSS, SVG, and Vanilla ES Modules** so you can plug in your real 8-floor PDF plans next week with minimal effort.

## What's Inside (Demo Building)
- **3 Floors:** Ground (`G`), Floor `1`, and Floor `2`.
- **Hexagonal + Trapezium Architecture:** 3 interconnected hexagonal wings (**West Hex**, **East Hex**, **South Hex**) joined by 3 glass skybridges/corridors.
- **42+ spaces per floor (~128 total including entrances):**
  - 36 trapezium perimeter rooms per floor (**classrooms**, **faculty cabins**, **offices**, **restrooms**)
  - Core facilities on each hexagon (**2 lifts/elevators**, **3 stairwells**, reception/department offices)
  - Main Entrance & West Side Entrance on Ground Floor
- **Features ready for your real building:**
  - **A\* Pathfinding** with multi-floor routing (`Lift only` accessibility toggle avoids stairs)
  - **Step-by-step fallback (`← Prev` / `Next Step →`)** with automatic floor switching & pulsing "You are here" dot (supports `←` / `→` keyboard keys)
  - **QR Anchor Deep-Linking** (`?from=F0_ENT_MAIN&to=F2_B_R0_0`) + built-in **QR Anchor Simulator**
  - **2D / 2.5D Isometric View Toggle** (lightweight CSS perspective — no heavy Three.js bundle)
  - **Built-in Map Editor (`✎ Map Editor`)**: Upload a cleaned SVG/PNG exported from your real PDF, click to place nodes, connect edges, delete nodes, and **Export/Import `building.json`**

## Run Locally
ES modules require a local HTTP server (do not open `index.html` via `file://`):

```bash
# Python
python -m http.server 8080

# or Node
npx serve .
```
Then open `http://localhost:8080`.

## Swapping in Your Real 8-Floor PDF Next Week
1. Convert each PDF floor page to a clean SVG/PNG (same canvas size and corner alignment across all 8 floors).
2. Click **Map Editor** in the top bar and upload your floor plan under **Overlay Real Floor SVG / Image**.
3. Place **Hallway**, **Room**, **Stairs**, and **Elevator** nodes, connect them with edges, and click **Export JSON**.
4. Load that `building.json` via **Import JSON** (or replace `generateDemoBuilding()` in `js/app.js`).

