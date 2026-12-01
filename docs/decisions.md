# Graph World — Architecture Decision Records (ADRs)

> **Status:** Accepted (authoritative; subsequent changes follow Change Control in `docs/constitution.md`).
>
> **Owns:** Architectural decisions, trade-offs, rationale, and tracked open technical/visual spikes.
>
> **Governance:** Per [constitution.md](./constitution.md#6-conflict-resolution-ownership-aware), when an ADR transitions to `Accepted` and changes architecture, update [system-design.md](./system-design.md) to match and cite the ADR. Superseded ADRs remain as history.

---

## ADR-001: Strictly Decouple Pure Graph Model from Three.js Renderer
- **Status:** Accepted (Confirmed project direction)
- **Context:** Mixing graph logic with Three.js meshes causes fragile algorithms, hard-to-test invariants, and coupling between 3D coordinates and topology.
- **Decision:** Implement the Shared Graph Model, validators, algorithms, road router, and execution timeline in `src/core/` with zero Three.js or React imports. The Three.js renderer strictly observes immutable state and step snapshots.
- **Consequences:** Enables fast headless Vitest testing for all graph/algorithm invariants, deterministic JSON serialization, and clean WebGL context-loss recovery.

---

## ADR-002: Fixed Camera Projection & Viewing Angle
- **Status:** Proposed (**Open Visual Spike** — do not lock numerical angles prematurely)
- **Context:** Camera rotation is permanently disabled (pan + zoom only). The view must simultaneously expose rooftops (so roads and crossings are unambiguous) and facades (so the miniature-town identity stays warm and tangible).
- **Options Under Evaluation:**
  1. **Orthographic camera** (true isometric / dimetric): eliminates perspective distortion and keeps building/label apparent sizes uniform across the board.
  2. **High-angle narrow-FOV perspective camera**: mild depth cues closer to diorama photography, slightly larger foreground buildings.
- **Decision Process:** Build a Phase 1 visual prototype spike using real starter voxel buildings and compare orthographic dimetric vs. high-angle perspective side-by-side against `docs/references/warm-town-reference.webp` before locking final projection and zoom bounds.
- **Provisional Default & Lock-In Deadline (2026-12-02):** Using **high-angle perspective** (`azimuth = 14.4°`, `elevation = 48.8°`, `fov = 30°`, `zoom = 0.65`, `offset = (5.11, 23.43, 19.87)`, `target = (1.36, 0.28)`) as the provisional default while keeping temporary calibration orbit/readout enabled so the angle can be judged once HUD, roads, overlays, and the NPC are live. **Recommended review:** after `T2.4` (NPC + overlays); **hard deadline to roll back temporary orbit & lock ADR-002:** before `T4.2` (Polish & E2E). Low rollback cost because camera math is isolated in `src/renderer/camera.ts`.

---

## ADR-003: Frontend Application Stack & Vanilla Three.js Scene Manager
- **Status:** Accepted (Baseline stack)
- **Context:** Graph World needs reactive lightweight HUD overlays alongside a high-performance, demand-rendered Three.js scene.
- **Options:**
  1. **Vite + TypeScript + React + Vanilla Three.js (`WorldSceneManager`) + Zustand:** Clean separation of imperative Three.js lifecycle/demand-rendering from React HUD; zero R3F version coupling.
  2. **Vite + TypeScript + React + React Three Fiber (R3F):** Declarative Three.js scene graph inside React, at the cost of coupling React reconciler updates to 3D rendering.
- **Proposed Choice:** Option 1 (Vanilla Three.js `WorldSceneManager` mounted inside a minimal React canvas host). Revisit only if declarative 3D scene ergonomics outweigh demand-rendering control.

---

## ADR-004: C Algorithm Execution via WebAssembly with Event-Compatible Prototype Adapter
- **Status:** Accepted (Confirmed direction)
- **Context:** C is the initial target language. Displaying C code while silently running unrelated JS logic violates execution honesty, yet compiling Emscripten WASM on day one can slow initial UI/NPC iteration.
- **Decision:**
  1. Define a language-agnostic `AlgorithmEngine` contract (`schemas/execution-event.schema.json`).
  2. Compile genuine C11 implementations (`src/c-algorithms/*.c`) to WebAssembly via Emscripten as the production engine.
  3. Permit a transparent TypeScript prototype adapter during early Phase 2 bring-up **only** behind the exact same event contract, clearly surfaced in dev/status metadata, and verified against C/WASM parity tests in Phase 3.

---

## ADR-005: Automatic Road Routing & Non-Connecting Crossing Resolution
- **Status:** Proposed (**Open Technical Spike**)
- **Context:** Users click two buildings to create an edge; roads must connect cleanly to building entrances, avoid buildings, update on drag, and never draw misleading flat 4-way intersections when edges cross without a vertex.
- **Options:**
  1. **2D orthogonal/octilinear grid A* router with edge-crossing penalty + automatic raised overpass generation** when a crossing is unavoidable.
  2. **Visibility-graph / spline detour router** with bridge elevation lift on intersecting segments.
- **Proposed Direction:** Prototype Option 1 first (grid-aligned orthogonal/45° segments naturally match the blocky voxel-town aesthetic in `warm-town-reference.webp` and simplify deterministic routing + bridge placement). Validate against dense 8–12 building layouts in Phase 1/4.

---

## ADR-006: Unweighted Graph Behavior for Prim's and Kruskal's Algorithms
- **Status:** Proposed (**Open Product Choice**)
- **Context:** Prim and Kruskal strictly require undirected graphs, but users may attempt to run them on an **unweighted** undirected graph.
- **Options:**
  1. **Allow on unweighted undirected graphs (Recommended):** Treat every edge as weight `1`, execute normally, and display an educational note explaining that all spanning trees have equal weight and ties break deterministically.
  2. **Disable on unweighted graphs:** Require switching to Weighted mode first with an explanatory tooltip.
- **Proposed Default:** Option 1 (supported by Brief Section 8.4/8.5/8.6), subject to final confirmation during baseline acceptance.

---

## ADR-007: Starter Voxel Collection, Terrain Scale, Palette & NPC Proportions
- **Status:** Accepted (**Open Visual Spike**)
- **Context:** Prototype values (40×40 plot, 6 starter buildings, 6 world units/sec NPC base speed, daylight hex palette, 60–90px inspector rail / 360px drawer) are initial targets, not frozen pixel specifications.
- **Decision Process:** Implement with clean tokenized parameters (`src/styles/tokens.css` and `src/renderer/config.ts`) and tune empirically in Phase 1 and Phase 4 visual verification against `docs/references/warm-town-reference.webp`.

---

## ADR-008: Procedural Three.js Voxel Asset Builders with Swappable `AssetRegistry`
- **Status:** Accepted
- **Context:** The project needs 6+ cohesive miniature-town voxel buildings, perimeter foliage, road/bridge kits, and a blocky NPC with exact logical footprints and road-entrance anchors—without requiring manual 3D modeling from the user.
- **Options Considered:**
  1. **Procedural Three.js Voxel Builders (Selected):** TypeScript builders (`src/renderer/assets/`) construct chunky voxel geometry from shared palette tokens and exact footprint/anchor constants, registered behind an `AssetRegistry`.
  2. **Blender MCP → `.glb` export:** Strong for optional sculpted hero assets later, but slower to iterate as the primary v1 pipeline and harder to keep mathematically locked to grid anchors.
  3. **Free asset packs (CC0):** Rarely match the exact 6 reference silhouettes and warm-town palette cleanly.
  4. **Manual Blockbench modeling:** Rejected by user preference.
- **Decision:** Implement all v1 voxel buildings, perimeter decorations, and the voxel NPC via **Procedural Three.js Voxel Builders** behind a swappable `AssetRegistry` keyed by `buildingStyleId` so individual `.glb` overrides (e.g., generated via Blender MCP) can be dropped in later without touching the graph model, router, or renderer.

---

## ADR-009: Procedural Web Audio API Sound Effects Engine
- **Status:** Accepted
- **Context:** Graph World should provide subtle, tactile sound effects for building/road edits and algorithm simulation steps without bloating the bundle or relying on external audio files.
- **Decision:** Implement a lightweight `SoundEngine` (`src/audio/SoundEngine.ts`) using the browser **Web Audio API** to synthesize warm, restrained diorama cues (wood *thock*, stone click, marimba ticks, soft chimes, muted thud) unlocked on first user gesture and controlled by a persistent Mute/Unmute toggle. Audio is strictly supplemental to visual cues.

---

## ADR-010: GitHub Actions CI + Vercel Static Hosting (Committed WASM Artifact Verified in CI)
- **Status:** Accepted
- **Context:** Graph World is a pure client-side Vite SPA deployed to Vercel. Vercel's default Node.js build image does not ship Emscripten for compiling `src/c-algorithms/*.c` to WebAssembly (`T3.4`).
- **Decision:**
  1. Run GitHub Actions CI on pushes and PRs (`typecheck`, `lint`, `test`, `build`, plus Emscripten `build:wasm` freshness & parity verification starting at `T3.4`).
  2. Deploy via standard Vercel Git integration (`npm run build` → `dist/`) with `vercel.json` configuring `application/wasm` headers.
  3. Commit the small compiled `.wasm` + glue artifact (~20–50 KB) in `T3.4` so Vercel builds remain fast and zero-Emscripten for UI/3D contributors, while CI prevents stale binaries.
