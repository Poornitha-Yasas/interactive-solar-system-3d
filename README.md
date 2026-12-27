# Interactive Solar System 3D

> A real-time procedural 3D solar system rendered purely on HTML5 Canvas 2D with custom textures, orbital camera controls, and planet inspection cards.

![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=flat-square&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=flat-square&logo=css3&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=flat-square&logo=javascript&logoColor=black)
![Canvas 2D](https://img.shields.io/badge/Canvas_2D-0A0A0A?style=flat-square&logo=html5&logoColor=f6be58)

---

## Overview

An interactive deep-space visualization featuring the Sun, all eight major planets, Earth's Moon, and a `560`-body asteroid belt — built with zero external 3D libraries or image assets. Every planet surface, ring system, starfield, and nebula veil is synthesized deterministically in JavaScript and projected in 3D onto a single Canvas 2D surface. Smoothly orbit, zoom, pause, adjust speed, or click any world to lock the camera onto it and read its stats.

## Features

- **Pure Canvas 2D 3D Engine** — Custom yaw/pitch rotation, perspective projection, depth sorting, and frame-rate-independent camera damping with no WebGL or Three.js dependency.
- **Procedural Planet & Ring Textures** — Generates seamless equirectangular textures with `mulberry32` and 2D value noise: granulated Sun, cratered Mercury, swirled Venus, Earth (continents, polar caps, drifting clouds, night-side city lights, ocean glint), Mars (polar caps and canyon scar), Jupiter (turbulent bands and Great Red Spot), Saturn (C/B/A/F rings, Cassini Division, Encke gap, and dynamic planet umbra shadow), Uranus (tilted rings), Neptune (cirrus streaks and storm), and Earth's Moon.
- **Rich Deep-Space Environment** — Renders `850` sky-sphere stars, `2,400` Milky Way band stars, soft radial nebula clouds, occasional shooting stars, and a depth-split `560`-rock asteroid belt with additive solar corona streamers.
- **Directional Lighting & Atmospheres** — Computes 3D Sun-to-planet vectors for accurate day/night terminators, Fresnel sunlit atmospheric rims, trailing orbital motion wakes, and non-overlapping screen-space labels.
- **Floating HUD & Inspection Card** — Includes a speed slider (`0×`–`5×`), pause/orbits/labels/reset toolbar, bottom selector capsule (`#planetBar`), and a translucent glass info card showing body type, description, 6 stats, and a fun fact.
- **Responsive & Accessible** — Supports touch pinch-zoom, keyboard navigation, compact mobile/side-by-side layouts (`<= 700px` and `<= 430px`), and `prefers-reduced-motion`.

## Controls & Interactions

| Input / Control | Action |
| :--- | :--- |
| Drag canvas | Orbit camera yaw and pitch around the current focus |
| Scroll wheel / two-finger pinch | Zoom camera distance (`65`–`3200`) |
| Click / tap a planet or Sun | Focus, track, and open its translucent info card |
| Bottom selector capsule (`#planetBar`) | Jump directly to the Sun or any of the 8 planets |
| Speed slider (`#speed`) | Adjust orbital simulation speed from `0.0×` to `5.0×` |
| Pause button (`#pauseBtn`) / `Space` | Pause or resume orbital and axial motion |
| Orbits button (`#orbitBtn`) | Toggle orbital path rings and trailing wakes |
| Labels button (`#labelBtn`) | Toggle non-overlapping body name labels |
| Reset button (`#resetBtn`) | Deselect body and restore the default overview camera |
| Prev / Next buttons or `ArrowLeft` / `ArrowRight` | Cycle through celestial bodies while one is selected |
| Close button (`#closeInfo`) / `Escape` | Close the info card and return to the Sun overview |

## Project Structure

```text
interactive-solar-system-3d/
├── index.html   # Full-viewport canvas, floating HUD toolbar, info card, and planet selector bar
├── style.css    # Obsidian glassmorphism HUD, responsive mobile/compare breakpoints, range styling
├── script.js    # Procedural textures, 3D projection engine, lighting/rings, starfield, and UI logic
└── README.md    # Project documentation
```

## Getting Started

No build step or package installation required.

1. **Open directly**: Open `index.html` in any modern browser.
2. **Via the [Playground](../../README.md) dashboard** (from the repository root): Run `node server.js` (or `start-playground.bat` on Windows) and open `http://localhost:8000/#interactive-solar-system-3d`.
3. **Standalone local server** (from this folder):
   ```bash
   python -m http.server 8000
   ```

## Tech Stack

- **HTML5** — Full-viewport `<canvas>`, semantic `<header>`, `<aside aria-live="polite">`, `<nav>`, `<dl>` stats grid, and inline SVG toolbar icons
- **CSS3** — Translucent `backdrop-filter` glass surfaces, custom range slider fill track, CSS custom property theming (`--body-accent`), and responsive media queries
- **JavaScript (ES6+)** — Canvas 2D API, deterministic PRNG (`mulberry32`) + value noise texture synthesis, custom 3D vector/projection math, Pointer Events with multi-touch pinch zoom, and `requestAnimationFrame`
