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

## ADR-005: Automatic Road Routing, Multi-Port Access, Bounded Forecourts & Non-Connecting Crossings
- **Status:** Accepted (Amended 2026-12-04 for `T1.3d` Production Octilinear Adoption; supersedes `T1.3b` baseline)
- **Context:** Users click two buildings to create an edge; roads must connect cleanly to buildings, avoid obstacles, support high-degree nodes ($K_5$, $K_6$, star hubs) without capping graph degree, update on move/rotation, preserve individual edge legibility, and never draw misleading flat intersections between unrelated edges. Inspection of the initial `T1.3` baseline (`src/core/routing/roadRouter.ts` and `src/renderer/roads.ts`) also revealed three structural limits: (1) a single hardcoded `+Z` front port, (2) an indiscriminate `SHARED_AXIS_STEP_COST = 8` discount that encourages vertex-disjoint edges to merge into flat T-junctions, and (3) `renderTile()` checking `crossing` only inside `four_way` (allowing `t_junction` crossings to bypass overpass rendering) plus `buildCrossingMap()` storing only one crossing per cell.
- **Decision:**
  1. **Unlimited logical degree + 3-level physical access hierarchy:** Explicitly distinguish:
     - **Four local building access sides / zones** (`local Front +Z, Right +X, Back -Z, Left -X`) around the `3.0×3.0` foundation plinth (subtle stone thresholds; do not add doors to all four walls). Because these sides belong to the building's local frame, they rotate with `vertex.orientation`—aligning with cardinal world directions (`N, E, S, W`) at `0°/90°/180°/270°` and **diagonal world-space directions (`NE, SE, SW, NW`)** at `45°/135°/225°/315°`.
     - **Individual frontage slots / road approaches within an access zone:** one or more distinct road approaches hosted along an access side (for example, up to 3 adjacent `1.0`-unit frontage slots across a `3.0`-wide cardinal facade, yielding up to 12 local frontage slots around a building when open terrain permits). Any such multi-slot figure (e.g., 12 slots) is strictly a **possible local physical arrangement**, never a maximum graph degree or global connection capacity; multiple logical edges may share any slot or zone.
     - **Bounded shared forecourt:** the unified paved access area organizing multiple frontage slots/approaches within an access zone.
  2. **Holistic deterministic access-side & slot assignment:** Assign incident edges by considering the full set of connections at a building (neighbor direction, local side/world-direction alignment, building orientation, side/slot congestion, access-zone occupancy, available space, road overlap, route length, and turn count), independent of `graph.edges` array order. Reciprocal directed pairs (`A → B`, `B → A`) bind to the same access pair with dual offset lanes (`±0.28`).
  3. **Bounded, geometry-derived shared-node forecourts:** Multiple approaches converging on the same access zone may be organized by a bounded paved forecourt informed by the `3.0`-wide (`3`-cell) building plinth:
     - **Cardinal orientations:** candidate tiers `1×1` (single frontage slot) → `2×1` or `3×1` unified frontage forecourt (flush with plinth, outer curbs only, organizing 2–3 distinct frontage slots/parallel street branches) → optional `3×2` collector apron when open space permits. Constrained by nearby buildings; excess edges multiplex cleanly and spill across other access sides and nearby secondary corridors without restricting graph degree.
     - **Diagonal orientations (if `ADR-011` passes):** compact beveled access aprons aligned to the rotated diagonal access sides (`NE, SE, SW, NW`) rather than rectangular multi-cell plazas, distributing additional approaches across available diagonal access sides and nearby organized corridors without gratuitous T-junctions.
  4. **Relationship-aware road sharing:** Incident edges may share pavement near their common endpoint, with sharing becoming progressively less attractive farther away. Non-incident (vertex-disjoint) edges receive **no** sharing discount and incur a tunable parallel-sharing penalty (candidate starting point `+28`, to be calibrated on representative graphs) so unrelated routes prefer separate corridors when space permits.
  5. **Strict non-incident crossing & overpass integrity:** Unrelated crossing edges detour first (tunable crossing penalty starting near `+45`) or render as a raised overpass (`Y_OVERPASS_DECK`), storing full per-cell crossing ownership (`upperEdgeIds`, `lowerEdgeIds`), disallowing unintended turns between unrelated routes on overpass cells, and checking crossing state independently of `four_way` tile classification.
- **Consequences:** Preserves orthogonal voxel-town clarity and unlimited graph expressiveness while fixing the `T1.3` unrelated-merge and `t_junction`-overpass defects. Calibrated `ROUTING_COSTS` (`src/core/routing/roadRouter.ts`, verified in `T1.3b` across sparse, $K_6$, 9-node star, and crossing fixtures): `baseStepCost: 10`, `minAdmissibleStepCost: 8`, `turn90Penalty: 4`, `incidentNearDiscount: 2` within `incidentNearRadius: 3` (`incidentFarSurchargePerTile: 2`, capped at `+12`), `unrelatedParallelPenalty: 28`, `unrelatedMergePenalty: 34`, and `perpendicularCrossingPenalty: 45`.

### Accepted Amendment (`T1.3d` Production Octilinear Adoption — Approved 2026-12-04)
- **Previous Decision:** Orthogonal 4-neighbor `1.0u` grid A* (`src/core/routing/roadRouter.ts`), 4 local building access sides rotating with `vertex.orientation`, bounded shared-node forecourts (`1×1`–`3×2`), relationship-aware corridor sharing near endpoints, and raised single-tier overpasses (`Y_OVERPASS_DECK = 0.420`) for non-incident crossings.
- **Why It Is Changing:** Dense educational graphs ($K_5$, $K_6$, $K_{3,3}$, 6-vertex/11-edge) suffer from shared-trunk/Y/T visual ambiguity in default unselected views when distinct logical edges share forecourts or corridors; orthogonal-only routing restricts diagonal clarity; and 4-directional access sides coupled to `vertex.orientation` cause road layouts to shift when a building rotates aesthetically.
- **Experimental Evidence:** `T1.3c` (`docs/experiments/octilinear-routing-prototype.md`, merged at `34b50ef`) validated octilinear one-edge-one-route routing, rotation-invariant adaptive perimeters, and Crossing Zones + 2-tier 3D-clear overpasses across 17 deterministic fixtures (`125/125` tests passing on `main`, 0 console/WebGL errors in Chrome Stable `158.0.8127.107`), culminating in user visual acceptance of `W3 / B3 / L2`.
- **Adopted Decision:**
  1. **Octilinear 1:1 non-merging routes:** Every logical edge owns an independent, continuous, traceable route on a `0.50u` internal lattice (`1.00u` visible macro grid) supporting all 8 octilinear movement directions. Distinct non-reciprocal edges must never share trunks, stubs, branches, or ordinary road corridors (`no degraded_shared_corridor`). Reciprocal directed pairs (`A → B`, `B → A`) retain independent identities, picking, labels, and highlights on separate opposing lanes (`0.86u` dual carriageway under `W3`).
  2. **Order-independent determinism:** Routing uses geometry-only canonical ordering so layouts are byte-identical across edge-insertion orders and vertex-creation orders.
  3. **Unrestricted degree & rotation-invariant adaptive access perimeter:** Physical access perimeters never cap logical vertex degree. Each building exposes an adaptive, rotation-invariant perimeter (`B3`: `lotHalfExtent = 1.9u`, `attachmentOffset = 2.0u`) with individually allocated attachment points; unused perimeter sides emit zero ring roads or dead stubs.
  4. **Crossing Zones & multi-level 3D-clear overpasses:** At-grade intersections are physical Crossing Zones (never graph vertices or edges) capped at **at most 3** concurrent route bundles with straight-through continuity and zero turn/junction cues. Congestion beyond ground capacity escalates via bounded ground detours (`<= 1.15×` length) and explicit multi-level 3D-clear overpasses (Levels 1–2 at `0.66u` / `1.44u`, `>= 0.30u` vertical air gap, full structural ramp/pier/ground-road clearance).
  5. **Honest capacity diagnostics:** If no physically acceptable 3D-clear route exists, keep the logical edge intact in `GraphData` and report `'unresolved_capacity'` with diagnostics—never silently merge unrelated routes or hide logical edges.
- **Consequences & Trade-Offs:** Eliminates shared-corridor visual ambiguity and rotation-induced re-routing, at the cost of higher synchronous dense-graph routing latency (fixture benchmarks in `T1.3c` measured `237.2 ms` on `k6` and `241.2 ms` on `congested_fallback` under `W3/B3/L2`, which exceeds a `16.6 ms` frame budget). Because `useGraphStore.ts` currently triggers `computeRoadNetwork()` inside both `validateBuildingPlacement()` and `computeMovePreviewRoutes()` on snapped-cell changes, production migration must profile the full movement-preview path, selectively invalidate/recompute affected routes without preserving stale colliding routes, preserve deterministic full-network routing on commit, and define/measure an acceptable interaction-latency budget.
- **Compatibility Implications:** Zero `GraphData` or `schemas/project.schema.json` changes; `Vertex.id` and `Edge.id` remain stable; replaces `src/core/routing/roadRouter.ts` and tile/forecourt rendering in `src/renderer/roads.ts` while retaining `T1.4a` edge picking, selection, and full-route highlighting semantics (`resolveRoadPickFromHits`, `formatEdgeLabel`, `disposeRoadGroup`).
- **Required Production Verification:** `npm run typecheck`, `npm run lint`, `npm test` (1:1 route mapping, zero non-reciprocal merging, edge+vertex order determinism, rotation invariance, `<= 3` Crossing Zone cap, 3D overpass clearance, `unresolved_capacity` diagnostics, GPU disposal), `npm run build`, interactive Move-preview latency benchmark on `k6`/`k33`/`star_k1_9`/`star_k1_12`/`congested_fallback`/`town12`, and manual Chrome Stable visual inspection.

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
- **Status:** Accepted (Amended 2026-12-04 for `W3/B3/L2` Production Visual Baseline)
- **Context:** Prototype values (40×40 plot, 6 starter buildings, 6 world units/sec NPC base speed, daylight hex palette, 60–90px inspector rail / 360px drawer) are initial targets, not frozen pixel specifications.
- **Decision Process:** Implement with clean tokenized parameters (`src/styles/tokens.css` and `src/renderer/config.ts`) and tune empirically in Phase 1 and Phase 4 visual verification against `docs/references/warm-town-reference.webp`.

### Accepted Amendment (`W3/B3/L2` Production Visual Baseline — Approved 2026-12-04)
- **Previous Decision:** Open visual spike with `1.0u` tile width (`ROAD_WIDTH = 0.76`, `CURB_THICK = 0.12`), `3.0×3.0` unscaled buildings on a `34×24` board (`DEFAULT_TERRAIN_DIMENSIONS`), single-tier overpass (`Y_OVERPASS_DECK = 0.420`), and `5×5` visual placement preview grid (`src/renderer/placementPreview.ts`).
- **Why It Is Changing:** Adopting octilinear non-merging routing requires a calibrated road envelope, lot/building scale, crossing surface, multi-level overpass assembly, and shadow layering so parallel tracks, Crossing Zones, and labels remain legible on the `34×24` diorama without clipping or overlap.
- **Experimental Evidence:** `T1.3c` evaluated `W1/W2/W3`, `B1/B2/B3`, and `L1/L2/L3` across 17 fixtures in Chrome Stable. While the Stage 2 report historically noted `W2/B3/L2` as a balanced default, the user visually accepted **`W3 / B3 / L2`** as the final target configuration (preserving all `W1–W3`, `B1–B3`, `L1–L3` data in `docs/experiments/octilinear-routing-prototype.md`).
- **Adopted Decision:**
  1. **Road envelope (`W3`):** `0.60u` total (`0.44u` asphalt, `0.08u` curb per side), `0.86u` reciprocal dual carriageway (two `0.33u` lanes + `0.04u` divider + curbs), `0.42u` narrowed floor, `0.08u` nominal / `0.06u` narrowed minimum visible gap.
  2. **Board & building scale (`B3`):** `34×24` buildable board (retains `DEFAULT_BUILDABLE_AREA` and `DEFAULT_TERRAIN_DIMENSIONS`, preserving `FixedDioramaCameraController` framing), `2.6u` runtime building scale applied via a uniform `2.6 / 3.0` (`≈ 0.8667`) wrapper scale over the 6 existing `3.0×3.0` procedural builders (`src/renderer/assets/buildings.ts`), `lotHalfExtent = 1.9u`, `attachmentOffset = 2.0u` (`4.0×4.0` outer lot envelope).
  3. **Crossing Zones, overpasses & shadows:** Reuse `RENDERER_PALETTE` tokens (`roadAsphalt`, `roadCurb`, `roadMarking`, `--preview-valid`, `--preview-invalid`, `--road-highlight-select`); render octagonal Crossing Zone pads with continuous centerlines (no interior starburst); render 2-tier 3D-clear overpasses (Level 1 `0.66u`, Level 2 `1.44u`) with soffit, fascia, deck, stepped parapets, solid ramps, and clearance-checked piers; layer non-overlapping under-bridge shadow bands strictly below road markings and curbs (`EXP_Y_OVERPASS_SHADOW < EXP_Y_MARKING < EXP_Y_CURB` pattern).
- **Consequences & Trade-Offs (Explicit `B3` Production Impacts):**
  - **5 distinct spatial concepts (grid cells vs. world units):**
    1. *Actual building mesh & scaled bounds (world units):* Authored `3.0×3.0` voxel geometry in `src/renderer/assets/buildings.ts` scaled uniformly by `2.6 / 3.0` (`≈ 0.8667`) to `2.6×2.6` world units (worst-case `45°` `timber_house` overhang = `1.8483` world units half-extent).
    2. *Actual occupied building footprint (world units):* `2.6×2.6` world-unit runtime building footprint.
    3. *Expanded `5×5` user-facing placement indicator (grid cells):* Accepted `T1.4b` visual indicator (`PREVIEW_VISUAL_HALF_CELLS = 2`, `5×5` `1.0`-unit grid cells around `snappedPosition` in `src/renderer/placementPreview.ts`). **Preserved as-is**—never silently shrunk to `4×4`, and never treated as `25` occupied/blocked cells.
    4. *Actual collision & placement validation geometry (world units):* Building-to-building and building-to-road validation (`src/core/routing/placementValidation.ts`) using `B3` clearance bounds and non-incident octilinear route clearance so aesthetic `Q`/`E` rotation never invalidates placement.
    5. *Adaptive road-access perimeter & attachment boundary (world units):* Rotation-invariant `B3` lot boundary (`lotHalfExtent = 1.9` world units inner clearance, `attachmentOffset = 2.0` world units / `4.0×4.0` world-unit outer lot envelope).
  - `createBuildingGroup` (`src/renderer/buildings.ts`) and `buildPlacementPreviewGroup` (`src/renderer/placementPreview.ts`) apply uniform `2.6 / 3.0` wrapper scaling without rewriting ~1,180 lines of hand-tuned voxel coordinates in `src/renderer/assets/buildings.ts`.
  - Floating vertex labels (`roofTopY * 2.6/3.0 + 0.72`), `WorldSceneManager.buildingHeightsByVertexId`, and `createBuildingHighlightRing` (`half = 1.62 * 2.6/3.0 ≈ 1.404`) must use scaled bounds.
  - `tests/unit/assetsAndPerimeter.test.ts` must decouple raw unscaled builder plinth bounds (`3.0×3.0`) from runtime scaled `B3` footprint (`2.6×2.6`).
- **Compatibility Implications:** `DEFAULT_TERRAIN_DIMENSIONS` (`34×24`) and `FixedDioramaCameraController` bounds remain unchanged; `Vertex.buildingStyleId` and `GraphData` are unaffected.
- **Required Production Verification:** `npm run typecheck`, `npm run lint`, `npm test` (scaled bounds, `B3` lot placement validation, preview disposal), `npm run build`, and Chrome Stable visual inspection of `W3/B3/L2` across Perspective and Orthographic views.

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

---

## ADR-011: Discrete Eight-Orientation Building Model & Diagonal Visual Prototype Gate
- **Status:** Accepted (Confirmed 2026-12-03 via `T1.3a` prototype; Amended 2026-12-04 for Decoupled Aesthetic Rotation)
- **Context:** Buildings should support predefined snapped rotations rather than arbitrary continuous angles, with an intended target of eight discrete orientations (`0°, 45°, 90°, 135°, 180°, 225°, 270°, 315°`). Cardinal angles (`0°/90°/180°/270°`) keep the `3.0×3.0` footprint invariant on the `1.0` orthogonal grid, whereas `45°` diagonals require exact rotated-footprint collision math (to avoid wasting `25` cells under naive `5×5` AABB blocking), beveled/mitered diagonal driveway transitions into orthogonal road tiles, and verification that thin black architectural outlines (`SHARED_OUTLINE_MATERIAL`) do not shimmer or clash with the voxel-town aesthetic.
- **Decision:**
  1. **Target discrete orientation state:** `0 | 45 | 90 | 135 | 180 | 225 | 270 | 315` (no arbitrary continuous angles), rotating building geometry, outlines, and the building's **four local access sides** together (mapping those four local sides to cardinal world directions at `0°/90°/180°/270°` and **diagonal world-space directions `NE, SE, SW, NW`** at `45°/135°/225°/315°`) while keeping floating vertex labels upright and preserving existing 6 building silhouettes (subtle stone entrance thresholds; no 4-door walls).
  2. **Orthogonal main network + diagonal driveway transitions:** Keep the main road grid orthogonal where practical; connect rotated diagonal access sides to nearby orthogonal tiles via short beveled/mitered driveway transitions with clean corner-curb integration.
  3. **Exact geometric occupancy (OBB/SAT):** Placement and obstacle validation must distinguish all five spatial concepts documented in [data-model.md §3](./data-model.md#3-graph-validation-rules--invariants) (rotated footprint polygon, AABB, center-inside cells, area-intersecting cells, and road/curb clearance) and use OBB/SAT rather than treating the 13-cell center-diamond alone as a complete collision boundary or blocking the entire `5×5` AABB.
  4. **Mandatory Phase 1 visual prototype gate (`T1.3a`) — strictly decoupled from ADR-002 lock-in:** Before modifying or freezing `schemas/project.schema.json` at `T1.7`, validate `timber_house` and `bakery_shop` at `0°`, `45°`, `135°`, and `315°` for outline anti-aliasing/shimmer, diagonal driveway seams, curb integration, Z-fighting, footprint preview display, building clearance, road integration, and readability. `T1.3a` **must use the available provisional camera configurations from `T1.2` without prematurely resolving or locking `ADR-002`**, and must independently evaluate **both angled perspective and top-down readability** regardless of the eventual final camera lock-in.
  5. **Acceptance Evidence (`T1.3a`):**
     - **Automated verification:** `npm run typecheck`, `npm run lint`, `npm test` (63/63 tests across 9 files, including `tests/unit/rotatedFootprint.test.ts` and `tests/unit/orientationPrototype.test.ts`), and `npm run build` all passed.
     - **Browser WebGL visual inspection (`http://localhost:4173/?prototype=t1.3a`):** Verified `timber_house` and `bakery_shop` at `0°`, `45°`, `135°`, and `315°` in angled perspective (`Azimuth: 14.4°`, `Elev: 48.8°`, `0.55×` overview and `1.80×` close-ups on `T45`, `B45`, `B135`, `T315`) and top-down (`Azimuth: 0.0°`, `Elev: 85.0°`, `0.55×` overview) with 0 JS/WebGL errors. Confirmed crisp outlines without diagonal shimmer, flush plinth/driveway seams, clean `22.5°` miter-trimmed receiving curbs, zero Z-fighting, upright vertex labels, and legible 5-concept occupancy overlays.
  6. **Trade-offs & Downstream Scope:** Accepting all eight orientations requires exact 2D OBB/SAT occupancy and area-intersection checks (`src/core/routing/rotatedFootprint.ts`) plus `22.5°` mitered diagonal driveway transitions (`src/renderer/diagonalDriveway.ts`), rather than simple cardinal grid snapping. `ADR-002` remains unresolved on its planned schedule, `schemas/project.schema.json` remains unfrozen until `T1.7`, and persistent `Vertex` orientation integration is deferred to `T1.3b`/`T1.7`.
- **Consequences:** Keeps schema persistence clean (`schemas/project.schema.json` remains untouched until `T1.7`) while establishing an evidence-backed eight-orientation model for `T1.3b` and downstream placement/routing work.

### Accepted Amendment (Decoupled Aesthetic Rotation — Approved 2026-12-04)
- **Previous Decision:** Rotating `vertex.orientation` (`0°..315°` in `45°` steps) rotates both building geometry and the four local road access sides (`front/right/back/left`), requiring rotated OBB/SAT occupancy checks (`rotatedFootprint.ts`) and `22.5°` mitered diagonal driveway transitions (`diagonalDriveway.ts`).
- **Why It Is Changing:** Coupling road attachment sides to `vertex.orientation` forces road re-routing and potential placement invalidation whenever a user rotates a building aesthetically (`Q`/`E`).
- **Experimental Evidence:** `T1.3c` verified that a rotation-invariant adaptive perimeter (`lotHalfExtent = 1.9u`, `attachmentOffset = 2.0u` at `B3` `2.6/3.0` scale) clears all 6 production building models across all 8 orientations—including `timber_house` rear roof overhang (`2.1326u` unrotated / `1.8483u` scaled at `45°`)—with pixel-identical roads between `0°` and `45°` (`D01_star_k1_9_B1_rot0_ortho` vs `rot45_ortho`).
- **Adopted Decision:** Preserve all eight discrete building orientations (`DISCRETE_ORIENTATIONS`) as an **aesthetic-only** operation: `vertex.orientation` rotates the 3D building mesh, outlines, and aesthetic front facade indicator (`placementPreview.ts`) while keeping vertex labels upright, and **does not** rotate or redistribute the road access perimeter.
- **Consequences & Trade-Offs:** Rotating a building triggers zero road re-routing and cannot invalidate a valid `B3` lot placement; `src/renderer/diagonalDriveway.ts` and `src/renderer/orientationPrototype.ts` become obsolete upon `T1.3d` migration.
- **Compatibility Implications:** `Vertex.orientation` (`0..315°`), `rotateVertex`, `stepDiscreteOrientation`, and the `T1.7` schema freeze plan remain unchanged.
- **Required Production Verification:** Unit tests confirming identical routes/attachments across all 8 orientations for all 6 building styles (`timber_house` included) and interactive `Q`/`E` rotation checks in Place/Move/Select modes.

---

## ADR-012: Persistent Edge Identity, Three-Layer Road Rendering & Ambiguity-Aware Labels
- **Status:** Accepted (`T1.4a` Baseline; Amended 2026-12-04 for `L2` Production Label Strategy)
- **Context:** In the initial `T1.3` road renderer (`src/renderer/roads.ts`), `buildTileConnections()` merges routes into deduplicated tiles with zero `edgeId` metadata, `renderSignpost()`/`addChevronAtPoint()` omit `edgeId` from `userData`, and `computeWeightSignPlacements()` falls back to endpoint labels only when `exclusiveAll.length === 0` (leaving 90%-shared roads with bare numeric weights and formatting directed fallbacks with an en-dash). Users need every logical edge to remain visually identifiable and selectable even on shared corridors and forecourts, without cluttering isolated roads.
- **Decision:**
  1. **Three-layer road scene organization:** Keep deduplicated base pavement for zero Z-fighting, organized into (a) `road_pavement` (shared tiles, forecourts, thresholds, overpasses), (b) `road_edge_markers` (per-edge directional arrows, signposts, and invisible per-edge picking strips carrying structured `userData`), and (c) `road_highlights` (lightweight per-edge route highlight ribbons rebuilt cheaply on hover/selection/algorithm step without tearing down pavement or signpost textures).
  2. **Derived `RoadNetworkIndex` (no duplicate graph model):** Build a read-only renderer index over `RoutedRoad[]` tracking tile-to-edge membership, entry/exit directions, lane offsets, crossing upper/lower edge ownership, and logical `edgeId`/`sourceId`/`targetId`.
  3. **Three-tier picking priority & shared-tile disambiguation:** Pick (1) selectable signposts and directional markers, (2) per-edge lane/overpass picking strips, (3) shared pavement tile fallback. Single-edge hits select immediately; multi-edge shared-tile hits show a hover multi-edge hint, cycle deterministically on repeated clicks, and expose a compact contextual edge-switcher pill.
  4. **Canonical labels & ambiguity-aware resting display:** Use `A – B | 5` (undirected weighted), `A → B | 5` (directed weighted), `A – B` / `A → B` (unweighted), and compact `5` at rest only when visually unambiguous—never `A ↔ B` for undirected edges. Trigger full resting labels automatically based on multi-factor ambiguity heuristics (tunable starting points: shared-route ratio around ~40%, short exclusive run, junction/entrance proximity, reciprocal directed pairs, fallback routes, surrounding clutter) plus an `Always Show Full Edge Labels` setting in Graph Settings.
  5. **Algorithm highlight reuse:** Phase 2–3 edge pulses, MST selections, and Kruskal rejections reuse `road_highlights` directly.
- **Consequences:** Solves shared-corridor edge ambiguity once for editing, bidirectional Matrix/List sync (`T1.6`), and all 6 algorithms (`T2.3`, `T3.1`–`T3.3`) while keeping hover/selection redraws lightweight.

### Accepted Amendment (`L2` Production Label Strategy — Approved 2026-12-04)
- **Previous Decision:** Ambiguity-aware resting labels (`5` on unambiguous exclusive segments; full canonical label on shared/crowded/reciprocal/fallback routes) over shared-corridor tiles (`src/renderer/roads.ts`).
- **Why It Is Changing:** Under non-merging octilinear routing, every logical edge already owns an independent route, making shared-corridor ambiguity heuristics unnecessary while requiring clean avoidance of Crossing Zones, overpasses, building lots, and neighboring plaques.
- **Experimental Evidence:** `T1.3c` compared `L1`, `L2`, and `L3` across 17 fixtures: `L1` collapsed on dense graphs (`51` plaques on `k6`), `L3` stencils were too small at overview zoom (`44` stencils on `k6`), and **`L2`** (one canonical signpost per edge on a clear non-crossing segment with exact AABB non-overlap and perspective-occlusion scoring) achieved `0` 2D collisions and `0` unplaced plaques across all benchmarked `W3/B3/L2` fixtures.
- **Adopted Decision:** Adopt **`L2`** (one canonical signpost per logical edge positioned on a clear non-crossing segment) as the production label strategy, preserving canonical ADR-012 notation (`A – B | 5`, `A – B`, `A → B | 5`, `A → B`; **never** `A ↔ B`), independent edge picking/selection/full-route highlighting (`T1.4a`), and `T1.5` unweighted / `Always Show Full Edge Labels` semantics.
- **Consequences & Trade-Offs:** Eliminates dense-graph plaque clutter (`k6`: 15 plaques instead of 51). Honest visual caveat from `T1.3c`: on `town12` (`B3`) in `48.8°` perspective, `D–H | 5` sat partially behind building `H`'s roof peak despite 0 2D collisions; production verification must inspect perspective occlusion on dense towns.
- **Compatibility Implications:** Retains `formatEdgeLabel`, `estimateSignPlaqueWidth`, `resolveRoadPickFromHits`, `SelectableRoadUserData`, and `T1.4a` three-layer highlight semantics.
- **Required Production Verification:** Unit tests for `L2` zero-overlap / zero-Zone-intrusion / zero-lot-intrusion + canonical notation (zero `↔`), independent picking on Crossing Zones/overpasses/reciprocal lanes, and Chrome Stable visual inspection.
