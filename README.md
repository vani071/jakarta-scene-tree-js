# Jakarta Meridian Skyline

An interactive real-time 3D architectural cityscape built with **Three.js**, **React**, **TypeScript**, and **Tailwind CSS**. Centered on Jakarta's **Monas** monument and **Taman Medan Merdeka**, the scene pairs reflective curtain-wall skyscrapers, animated digital billboards, tropical polygon trees, wet-reactive pedestrian pathways, and a continuous 24-hour atmospheric day-night cycle with dynamic weather, screen-space lightning, spatial audio, and an on-demand 300-meter kaiju encounter.

![Jakarta Meridian Skyline Preview](public/assets/aistudio/preview_54f5aa67.png)

## Features

- **Architectural Skyline & Monas Landmark**: Detailed Monas monument and Taman Medan Merdeka gardens surrounded by road-free dense skyscrapers, mid-rise city blocks, articulated Royal/Coconut Palm, Mango, and Rambutan trees, animated 6-channel skyscraper LED billboards, and multi-type boulevard traffic (city cars, SUVs, metropolitan buses).
- **24-Hour Atmosphere & Weather System**: Dynamic skybox shader transitioning between clear, cloudy, and stormy states with matching atmospheric scattering, exponential distance & height fog, moisture-obscured skyscraper windows in dense fog, rain streaks, ground splash ripples, snow particles, high-wind blowing debris, and foliage wind sway shaders.
- **Merged Post-Processing & Screen-Space Lightning**: Uses `pmndrs/postprocessing` to combine reduced-mip HDR bloom, ACES Filmic tone mapping, and a custom screen-space lightning flash shader into a single merged pass, synchronized with procedural rolling thunder.
- **Meshopt-Compressed `.glb` Pipeline**: All major 3D assets (Monas, skyscrapers, tropical trees, traffic vehicles, pedestrian pathways, digital billboards, birds, and Godzilla) are quantized and compressed with `meshoptimizer` (`EXT_meshopt_compression` + `KHR_mesh_quantization`) and decoded at runtime via `MeshoptDecoder`.
- **BVH Raycasting & Flocking Boids**: Accelerated `three-mesh-bvh` spatial indexing powers double-click camera focus and obstacle-aware boids birds that react to weather conditions.
- **3D Spatial Web Audio Soundscape**: Procedural Web Audio API soundscape dynamically adapting wind, avenue traffic, park fountain ambiance, nocturnal crickets, weather, bird chirps, thunderclaps, seismic footsteps, and kaiju roars based on camera viewpoint, altitude, and time of day.
- **Optional 300m Godzilla Mode**: Hidden by default and toggled from the bottom Controls menu — features a 300-meter articulated iguana-scaled kaiju marching across the skyline with footstep dust shockwaves, drift-free camera earth-shake, and a skyward roar animation with 3D forked lightning bolts and synchronized atomic-cyan screen flashes.

## Tech Stack

- **3D & Shaders**: [Three.js](https://threejs.org/), [postprocessing](https://github.com/pmndrs/postprocessing), [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh)
- **3D Compression**: [@gltf-transform](https://gltf-transform.dev/), [meshoptimizer](https://github.com/zeux/meshoptimizer)
- **Frontend**: [React 19](https://react.dev/), [TypeScript](https://www.typescriptlang.org/), [Vite](https://vite.dev/), [Tailwind CSS v4](https://tailwindcss.com/), [Lucide Icons](https://lucide.dev/)

## Getting Started

### Prerequisites

- **Node.js** `>= 20`
- **npm** `>= 10` (or `bun`)

### Installation

```bash
git clone <your-repo-url>
cd meridian-skyline
npm install
```

### Run Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite development server on port `3000` |
| `npm run build` | Build the production bundle into `dist/` |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Run TypeScript type-checking (`tsc --noEmit`) |
| `npm run compress-models` | Regenerate all Meshopt-compressed `.glb` assets in `public/models/` |
| `npm run clean` | Remove build artifacts |

## Controls & Shortcuts

### Mouse / Trackpad

- **Left-drag**: Orbit camera
- **Right-drag**: Pan camera
- **Scroll**: Zoom in / out
- **Double-click**: Focus camera on any building or surface (via BVH raycasting)

### Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `Space` | Play / Pause 24-hour cycle |
| `1` – `4` | Switch camera presets (`Monas`, `Garden`, `Canyon`, `Aerial`) |
| `W` | Cycle weather mode (`Auto`, `Clear`, `Rain`, `Snow`) |
| `M` | Mute / Unmute spatial audio |
| `H` | Collapse / Expand bottom control dock |

### Controls Menu Extras

- **Orbit**: Toggle smooth automatic camera orbit
- **Godzilla**: Summon or dismiss the 300m Godzilla kaiju (when active, a **Roar** button appears to trigger his roar and lightning effect on demand)

## Project Structure

```text
├── public/
│   └── models/                  # Meshopt-compressed .glb 3D assets
│       ├── digital-billboards.glb
│       ├── godzilla.glb
│       ├── monas-foliage.glb
│       ├── monas-monument.glb
│       ├── pedestrian-pathways.glb
│       ├── skyline-bird.glb
│       ├── skyscrapers.glb
│       └── traffic-vehicles.glb
├── scripts/
│   └── compress-models.ts       # glTF-Transform + Meshopt GLB generator
├── src/
│   ├── components/
│   │   ├── ControlDock.tsx      # Collapsible bottom HUD controls
│   │   └── LoadingOverlay.tsx   # Staged shader & asset loading overlay
│   ├── scene/
│   │   ├── SkylineEngine.ts     # Core WebGL2 renderer, composer & tick loop
│   │   ├── atmosphericFog.ts    # Distance & height fog shader injection
│   │   ├── birdFlock.ts         # Weather-reactive boids flocking birds
│   │   ├── blowingDebris.ts     # High-wind GPU debris particles
│   │   ├── bvhRaycaster.ts      # three-mesh-bvh acceleration & surface picking
│   │   ├── cityEnvironment.ts   # Grounds, roads, traffic & surrounding city
│   │   ├── cityLights.ts        # Streetlamps, plaza glow & aviation beacons
│   │   ├── cloudShadows.ts      # Moving cloud shadow projection
│   │   ├── digitalBillboards.ts # Animated 6-channel skyscraper LED billboards
│   │   ├── foliageWind.ts       # Weather-linked vertex wind sway shader
│   │   ├── godzillaKaiju.ts     # 300m iguana-scaled kaiju, roar & 3D bolts
│   │   ├── lightningEffect.ts   # Screen-space lightning Effect & controller
│   │   ├── materials.ts         # Procedural PBR maps & moist-fog window shader
│   │   ├── meshoptLoader.ts     # Async GLTFLoader + MeshoptDecoder loader
│   │   ├── monasMonument.ts     # Monas monument & Taman Medan Merdeka gardens
│   │   ├── pedestrianPathways.ts# Wet-reactive pedestrian walkways & crosswalks
│   │   ├── pedestrians.ts       # Instanced park pedestrians
│   │   ├── skySystem.ts         # Dynamic clear/cloudy/stormy skybox shader
│   │   ├── skyscrapers.ts       # High-rise & mid-rise urban district
│   │   ├── spatialAudio.ts      # Procedural 3D Web Audio soundscape manager
│   │   ├── trafficVehicles.ts   # City car, SUV & bus geometry kits
│   │   ├── tropicalTrees.ts     # Polygon Palm, Mango & Rambutan tree builders
│   │   ├── types.ts             # Shared uniforms, presets & telemetry types
│   │   ├── waterSurface.ts      # Reflective animated waterfront shader
│   │   └── weatherSystem.ts     # Rain, splashes, snow & debris orchestrator
│   ├── App.tsx
│   └── main.tsx
├── index.html
├── package.json
└── vite.config.ts
```

## Regenerating 3D Models

Whenever you modify procedural 3D geometry in `src/scene/`, run:

```bash
npm run compress-models
```

This exports and compresses every model into `public/models/*.glb` using `EXT_meshopt_compression` and `KHR_mesh_quantization`.

## License

MIT
