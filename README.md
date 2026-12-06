# FutureHouse3D — Interactive 3D Architectural Visualization

An interactive, browser-based 3D architectural visualization of **Mr. Seshaiah's G + 5 Residence** in **Bengaluru, India**, built with **Three.js** and **Vite**. Designed for client and architect walkthroughs with real-world architectural proportions, multi-floor cutaway exploration, warm day-to-night architectural lighting, physically grounded sky & reflections, and a collision-aware guided tour led by **Rohan**.

**Live Demo (GitHub Pages):** `https://hacktivist211.github.io/FutureHouse3D/`

---

## Key Features

### 1. Multi-Floor Architecture (`G + 5`)
- **Surveyed Plot & True Orientation:** Preserves irregular plot geometry (`36'-0"` West, `33'-0"` East street front, `39'-11½"` South boundary, `40'-0"` North boundary) with true compass axes (`+X` North, `-X` South, `-Z` West, `+Z` East street front).
- **Ground Floor (Parking & Entry Lobby):** Covered stilt parking bays, two-wheeler bay, granite driveway ramp, drainage trench, structural column grid, EV charger, main dog-leg staircase start, passenger lift lobby, and North entry foyer (`MD`).
- **Floors 1–3 (Rental Apartments):** Six independent apartments across three levels — each floor houses a **1BHK** and **2BHK** separated by party walls, served by a North-opening passenger lift and shared corridor.
- **Floors 4–5 (Private Family Duplex):** Connected internally via an open **U-shaped timber-tread staircase**, a **double-height dining atrium void**, marble flooring, modular kitchens, bedrooms, bathrooms, and landscaped balconies, with South/West private lift access.

### 2. Multi-Floor Selection, Cutaway & Context-Aware Occlusion
- **Flexible Floor Sets (`FloorManager`):** Inspect **All Floors**, isolate any single floor, or combine arbitrary subsets simultaneously (such as **4F + 5F Duplex** or **G + 4F + 5F**) at exact architectural elevations.
- **Floor-Aware Cutaway (`CutawayMode`):** Selectively hides only obstructing outer walls and overhead slabs for active floors while preserving load-bearing partitions, cabinetry, staircases, lift shafts, doors, windows, and furniture.
- **Auto Focus, House Focus & Neighborhood (`OcclusionManager`):** Automatically fades or hides neighboring buildings that block the line of sight to selected floors without moving or deleting architectural geometry.
- **Adaptive Camera Framing (`CameraPresets`):** Computes FOV-aware bounding framing for any active floor combination and keeps orbit/zoom smooth across Exterior, Interior, Dollhouse, Cutaway, and Exploded views.

### 3. Architectural Lighting, Sky & Materials
- **AgX Tone-Mapped PBR Rendering (`Renderer`, `MaterialManager`):** Warm ivory/cream limestone walls, veined marble slabs, brushed champagne-brass accents, natural teak timber, ceramic sanitaryware, glass balustrades, and procedural albedo/roughness/bump maps.
- **Unified Day / Evening / Night Illumination (`Lighting`, `EnvironmentManager`):** Powered by `suncalc` astronomical solar/lunar positioning for Bengaluru (`12.9716° N, 77.5946° E`, `Asia/Kolkata`):
  - **Day:** Crisp natural sunlight, sky dome, procedural cumulus/cirrus clouds, and live `CubeCamera` PMREM glass/metal reflections.
  - **Evening:** Golden-hour sky transition as recessed warm downlights, stairwell illumination, soffit uplights, facade wall-washers, and streetlamps fade in smoothly.
  - **Night:** Warm interior room lighting across all `G + 5` levels, balcony sconces, gate/entrance highlights, starfield, and Sun-terminator lunar phase rendering.
- **Smooth Anti-Aliased Output (`Renderer`):** Desktop profiles (`High` and `Balanced`) run an HDR `HalfFloatType` `EffectComposer` with **4× hardware MSAA**, selective `UnrealBloomPass`, `AgXToneMapping` `OutputPass`, **SMAA** post-pass anti-aliasing, `2048×2048` soft shadows, `8×` anisotropic texture filtering, and clamped hi-DPI pixel scaling.

### 4. Collision-Aware Guided Tour (`Guided Tour`)
- **Rigged Architectural Guide (`GuideCharacter`, `scripts/character/`):** Lazily loads an anatomical 1.76 m meshopt-compressed glTF character (`rohan_guide.glb`) on a 65-joint skeleton with idle, walking, stair-climbing, pointing, greeting, and explaining clips.
- **0.15 m A\* Navigation Graph (`NavigationGraph`, `TourPlanner`):** Plans collision-free routes around walls, columns, furniture, kitchen counters, and railings across `Complete G+5`, `4F+5F Duplex`, and single-floor itineraries.
- **Interactive Door & Vertical Transport (`DoorBuilder`, `TransportManager`):** Automatically pauses and swings open hinged doors and the pedestrian gate before walking through, and lets viewers choose **Take Lift** (synchronized animated lift car + sliding doors) or **Take Stairs** (step-by-step dog-leg & Duplex U-staircase climbing).
- **Anti-Clip Follow Camera (`TourCamera`) & Narration (`GuidedTourPanel`, `DialogueManager`):** Raycast/cone collision avoids wall clipping during movement and supports toggleable browser Web Speech narration.

### 5. Synchronized Loading, Responsive Experience & Mobile Floor UX
- **Synchronized Initialization (`SceneManager`, `Renderer`, `MaterialManager`):** Real staged progress prepares residence geometry, furnishings, landscaping, decoded textures, world `CubeCamera` reflections, initial shadows, and shader compilation before revealing the scene—eliminating post-load freezing.
- **Mobile-Only Intelligent Floor Presentation (`isMobilePhoneViewport` in `Toolbar.js` & `SceneManager.js`):** On mobile phones, tapping any individual or multi-floor selection automatically activates Dollhouse + Cutaway framing so interior rooms and stair/lift connections appear unobstructed immediately, while tapping **All Floors** restores the exterior building view. Desktop, laptop, and tablet/iPad workflows keep full manual controls unchanged.
- **Desktop, Tablet & Phone Layouts (`src/styles.css`, `src/ui/`):** Adapts cleanly across widescreen desktops, laptops, tablets, and mobile phones with touch orbit, pinch-to-zoom, two-finger pan, and tap-to-identify hover tooltips (`HoverSystem`).

---

## Project Structure

```text
FutureHouse3D/
├── .github/workflows/deploy.yml   # GitHub Actions build & GitHub Pages deployment
├── index.html                     # App entry shell and UI mount containers
├── package.json                   # Dependencies and Vite / asset build scripts
├── package-lock.json              # Locked dependency tree for deterministic CI builds
├── vite.config.js                 # Vite bundling, relative base path & manual chunks
├── public/
│   ├── assets/textures/           # Wall artwork & dhurrie rug bitmap textures
│   └── models/rohan_guide.glb     # Meshopt-compressed rigged architectural guide glTF
├── scripts/character/             # Procedural SDF character & animation glTF builder
└── src/
    ├── main.js                    # Font loading, app bootstrap & telemetry hooks
    ├── styles.css                 # Responsive dark-glass HUD styling
    ├── data/                      # Architectural plot & floor 0–5 JSON specifications
    ├── architecture/              # Plot, slab, wall, door, window, stair, lift & roof builders
    ├── assets/                    # Shared geometry utils, vegetation, kitchen, bath & furniture
    ├── interiors/                 # Room furniture, kitchen, bath & PBR material generators
    ├── world/                     # Neighborhood context, roads, landscaping, vehicles & pedestrians
    ├── engine/                    # Renderer, SceneManager, Lighting, CameraManager & Controls
    ├── navigation/                # Multi-floor visibility, camera presets & free-roam mode
    ├── visualization/             # Cutaway, Dollhouse, Occlusion, Sky, Sun, Moon & Clouds
    ├── guidedtour/                # NavMesh A*, TourPlanner, TransportManager, TourCamera & Guide
    ├── interaction/               # Raycast hover labeling
    ├── ui/                        # Top toolbar, Floor selector, Nav bar & Guided Tour HUD
    └── validation/                # Character inspection studio (?charTest=1)
```

---

## Getting Started

### Prerequisites
- **Node.js 20+** and **npm**

### Local Development
```bash
npm install
npm run dev
```
Open `http://localhost:5173`.

Useful query parameters:
- `?quality=high|balanced|mobile_mid|mobile_low` — override auto-detected rendering tier and lock adaptive downgrades.
- `?charTest=1` — open the isolated character validation studio to preview lighting states, camera angles, and animation clips.

### Production Build & GitHub Pages Preview
```bash
npm run build
npm run preview
```
To test the exact sub-path asset resolution used by GitHub Pages (`/FutureHouse3D/`):
```bash
npm run preview:pages
```

### Regenerating the Guide Model (Optional)
If you edit files under `scripts/character/`, rebuild `public/models/rohan_guide.glb`:
```bash
npm run build:guide
```

---

## GitHub Pages Deployment

The repository includes [.github/workflows/deploy.yml](.github/workflows/deploy.yml) and uses a relative Vite base (`base: process.env.VITE_BASE || './'`) with self-hosted `@fontsource` fonts bundled into `dist/`.

1. In your GitHub repository, open **Settings -> Pages -> Build and deployment** and set **Source** to **GitHub Actions** (if deploying via Actions).
2. Pushing to `main` runs `npm ci`, `npm run build`, creates `dist/.nojekyll`, and publishes `dist/` directly to GitHub Pages.
