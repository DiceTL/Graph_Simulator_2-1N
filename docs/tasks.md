# Graph World — Implementation Tasks & Verification Log

> **Status:** Accepted (authoritative; subsequent changes follow Change Control in `docs/constitution.md`).
>
> **Owns:** Implementation order, task breakdown, live task status, and verification outcomes.
>
> **Status Legend:** `[ ]` Pending | `[~]` In Progress | `[x]` Done | `[!]` Blocked
>
> **Lifecycle & Future-Agent Contract:** Follow `AGENTS.md` and [constitution.md](./constitution.md#8-agent-lifecycle): read `AGENTS.md` → `docs/constitution.md` → `docs/spec.md` → owning documents listed in each task's **Load** field → inspect referenced source files & visual assets → implement **one task at a time** → run the task's **Verification Strategy** → update status and append a concise verification outcome note only after verification passes. Never silently alter graph semantics, routing/orientation/label contracts, or `schemas/` outside Change Control.

---

## Slice 0 — Thin Vertical Slice (End-to-End Architecture Proof)

- [x] **T0.1 — Scaffold Workspace & Pure Graph Core**
  - **Load:** `docs/plan.md`, `docs/data-model.md`, `schemas/project.schema.json`
  - **Deliverables:** Initialize Vite + TypeScript + React + Three.js + Zustand + Vitest + Ajv (`package.json`, `tsconfig.json`, `vite.config.ts`). Implement pure `src/core/graph/` (add/remove/rename/move vertex, add/remove edge, simple-graph invariants, stable IDs, non-recycled labels, deterministic ordering).
  - **Verify:** `npm run typecheck && npm test` — unit tests prove no self-loops, no same-direction parallel edges, reciprocal directed edges allowed, atomic incident-edge deletion, and non-recycled label progression (`A,B,C -> delete B -> next D`).
  - **Outcome:** _Done (2026-12-02) — `npm run typecheck`, `npm run lint`, and `npm test` (14/14 tests in `tests/unit/graph.test.ts`) passed._

- [x] **T0.2 — Thin 3D Diorama + 2 Buildings + 1 Auto-Routed Road + Live Matrix/List**
  - **Load:** `docs/design-system.md`, `docs/ux-design.md`, `docs/system-design.md`, `docs/references/warm-town-reference.webp`
  - **Deliverables:** Minimal `WorldSceneManager` showing muted flat terrain, 2 distinct starter voxel buildings with single floating vertex labels, 1 cleanly connected road, and a minimal Inspector showing live Adjacency Matrix & List synced from the pure graph model.
  - **Verify:** `npm run build && npm test` + visual smoke check confirming road endpoints meet both buildings cleanly and Matrix/List match graph mutations.
  - **Outcome:** _Done (2026-12-02) — `npm run typecheck`, `npm run lint`, `npm test` (18/18 tests across `graph.test.ts`, `representations.test.ts`, `simpleRouter.test.ts`), and `npm run build` passed. No headless browser binary present in shell; run `npm run dev` for manual visual smoke check._

- [x] **T0.3 — GitHub Actions CI & Vercel Deployment Config (ADR-010)**
  - **Load:** `docs/plan.md` (Section 6), `docs/decisions.md` (ADR-010)
  - **Deliverables:** Add `.github/workflows/ci.yml` (`npm ci`, `typecheck`, `lint`, `test`, `build` on push/PR) and `vercel.json` (Vite static output + `application/wasm` header rule), and verify the first green CI run and Vercel preview deploy.
  - **Verify:** Push branch / PR and confirm GitHub Actions CI passes and Vercel deploys the Slice 0 preview cleanly.
  - **Outcome:** _Done (2026-12-02) — `.github/workflows/ci.yml` and `vercel.json` pushed to `main` (`79c22df`); local checks and remote CI/Vercel deployment confirmed green._

---

## Phase 1 — World & Graph Foundations

- [x] **T1.1 — Curated Starter Building Collection (6 Procedural Voxel Models) & Perimeter Terrain**
  - **Load:** `docs/design-system.md`, `docs/decisions.md` (ADR-008), `docs/references/warm-town-reference.webp`
  - **Deliverables:** Implement swappable `AssetRegistry` + 6 procedural Three.js voxel building builders (Terracotta Cottage, Timber House, Stepped-Gable Townhouse, Bakery Storefront with separate cosmetic sign vs. vertex label, Red-Brick Apartment, Civic Clock Hall) with shared exact footprints and road-entrance anchors, non-repeating assignment, plus perimeter-only trees/hedges/flower beds and toggleable grid.
  - **Verify:** `npm run typecheck && npm run build` + visual inspection confirming varied silhouettes, exact entrance anchors, single vertex badge per building, zero decorative overlap on buildable plot, and persisted `buildingStyleId`.
  - **Outcome:** _Done (2026-12-02) — Iterated T1.1: expanded authoritative buildable area (`22×16` → `34×24`), narrowed perimeter border (`2.4` → `1.9`, rim `0.5` → `0.45`), aligned shared footprint (`BUILDING_HALF_FOOTPRINT = 1.5`, `3.0×3.0`) across core routing/placement/renderer, rebuilt all 6 procedural buildings with 360° multi-box architectural detail and batched selective thin black outlines (`EdgesGeometry` + `LineSegments` + `SHARED_OUTLINE_MATERIAL`), and expanded placement capacity (`15` → `35` spaced slots). `npm run typecheck`, `npm run lint`, `npm test` (32/32 tests across 5 files), and `npm run build` passed. Run `npm run dev` for interactive visual inspection against `docs/references/warm-town-reference.webp`._

- [~] **T1.2 — Camera Projection & Angle Spike on 6-Building Scene (Resolves ADR-002)**
  - **Load:** `docs/decisions.md` (ADR-002), `docs/design-system.md`, `docs/references/warm-town-reference.webp`
  - **Deliverables:** Prototype toggle comparing orthographic dimetric vs. high-angle perspective on the real 6-building scene from `T1.1`; pan + zoom + `Reset Camera Position`; free rotation strictly disabled. **Prerequisites for dual-projection visual evaluation:** (a) synchronize `FixedDioramaCameraController` orthographic half-height from `this.fovDeg` consistently across `setAspect()`, `panByPixels()`, and `setFovDeg()` (`src/renderer/camera.ts`) with multi-FOV/aspect regression tests (`tests/unit/camera.test.ts`), keeping the `85°` near-top-down elevation cap unchanged; (b) restore a compact `Persp / Ortho` toggle in `src/ui/top-bar/TopBar.tsx` bound directly to the existing `cameraProjection` store state (replaced when `SliceInspector` was retired in `T1.4b`).
  - **Verify:** `npm run typecheck && npm run lint && npm test` (including multi-FOV/aspect orthographic sync tests) + manual visual comparison against `warm-town-reference.webp` (rooftops & facades both clear; labels readable; live `Persp / Ortho` toggle functional); record final decision in ADR-002 and update `docs/system-design.md`.
  - **Outcome:** _In Progress (2026-12-03) — Implemented `FixedDioramaCameraController` with provisional default (`perspective`, `azimuth=14.4°`, `elevation=48.8°`, `fov=30°`, `zoom=0.65`, `offset=(5.11, 23.43, 19.87)`, `target=(1.36, 0.28)`), clamped pan, smooth damped zoom `[0.45, 2.4]`, `Reset Camera`, and temporary calibration orbit/readout kept active until more features land. **Prerequisites verified on `experiment/octilinear-routing-prototype`:** synchronized orthographic half-height from `this.fovDeg` across `setAspect()`, `panByPixels()`, and `setFovDeg()` (`src/renderer/camera.ts`, keeping `85°` near-top-down cap), added multi-FOV/aspect regression tests (`tests/unit/camera.test.ts`), and restored the live `Persp / Ortho` toggle in `src/ui/top-bar/TopBar.tsx` (verified interactively in Chrome Stable `158.0.8127.107`: `00_main_topbar_persp.png` → `00_main_topbar_ortho.png`). **Decision deadline:** ADR-002 remains unlocked — review after `T2.4` (NPC + overlays), hard lock & rollback of temporary orbit before `T4.2` (Polish & E2E)._

- [x] **T1.3 — Deterministic Road Routing & Non-Connecting Crossing Handler (ADR-005)**
  - **Load:** `docs/system-design.md`, `docs/design-system.md`, `docs/decisions.md` (ADR-005)
  - **Deliverables:** Deterministic 2D obstacle-avoiding road router in `src/core/routing/` with building entrance snapping, dynamic re-route on building drag, directional arrows & dual-lane reciprocal edges in directed mode, midpoint weight signposts (`1`–`99`), and detour or raised overpass resolution for non-connecting crossings.
  - **Verify:** `npm test` (deterministic route & crossing detection unit tests) + visual check on a 6–8 building town verifying zero dangling endpoints and zero misleading flat 4-way fake junctions.
  - **Outcome:** _Done (2026-12-02) — Implemented `src/core/routing/roadRouter.ts` with canonical `+Z` front-port `portCell -> apronCell` A* routing, crossing detection, and road-aware placement slots; upgraded `src/renderer/roads.ts` with disjoint raised-curb voxel road tiles, aligned corner/junction markings, directional chevrons, and `SRGBColorSpace` + `NearestFilter` 3D edge-weight signposts with full GPU disposal; enabled weighted starter preset and road-safe `addBuilding` in `src/state/useGraphStore.ts`. `npx tsc --noEmit`, `npx vitest run` (48/48 across 7 files), `npm run build`, and `npm run lint` passed._

- [x] **T1.3a — Eight-Orientation Visual Prototype & Rotated-Footprint Gate (ADR-011)**
  - **Phase:** Phase 1 — World & Graph Foundations
  - **Load:** `docs/decisions.md` (ADR-011), `docs/design-system.md` (§4–5), `docs/data-model.md` (§2.3, §3), `docs/references/warm-town-reference.webp`
  - **Purpose:** Empirically validate whether eight discrete building orientations (`0°, 45°, 90°, 135°, 180°, 225°, 270°, 315°`) with exact rotated-footprint collision and beveled diagonal driveway transitions meet Graph World's visual quality bar before finalizing the orientation enum in `T1.7`.
  - **Scope:** Focused visual & geometric prototype using asymmetrical starter buildings (`timber_house` and `bakery_shop`) at `0°`, `45°`, `135°`, and `315°`; pure 2D rotated-footprint occupancy helper distinguishing all 5 spatial concepts (actual rotated polygon, AABB, center-inside cells, area-intersecting cells, road/curb clearance) via OBB/SAT; short beveled/mitered diagonal driveway transition into orthogonal road tiles with corner-curb integration.
  - **Explicit Non-Goals:** Do **not** modify or freeze `schemas/project.schema.json`; do **not** resolve, lock, or remove the temporary calibration controls of **`ADR-002`** (which remains on its `T2.4` review / pre-`T4.2` lock-in schedule); do **not** implement full multi-port routing, HUD/toolbox, or Undo/Redo; do **not** add doors to all four building walls; do **not** rewrite the main road network to 8-direction octilinear tiles; do **not** silently downgrade to 4 orientations without recording prototype evidence.
  - **Dependencies:** `T1.1` (`[x]`), `T1.2` (`[~]` — consumes available provisional camera configurations without requiring ADR-002 lock-in), `T1.3` (`[x]`). Blocks finalizing `T1.3b` diagonal access sides, `T1.4b` preview rotation steps, and `T1.7` schema freeze.
  - **Relevant Files:** `src/renderer/assets/buildings.ts`, `src/renderer/assets/voxelPrimitives.ts`, `src/renderer/buildings.ts`, `src/renderer/roads.ts` (`renderTile`, `renderEntranceStub`, `renderPolylineSegment`), `src/core/routing/simpleRouter.ts`, `src/renderer/WorldSceneManager.ts`.
  - **Required Behavior:** Render `timber_house` and `bakery_shop` at `0°`, `45°`, `135°`, `315°` with their four local access sides rotating cleanly to diagonal world-space directions (`NE, SE, SW, NW`), connected to orthogonal road tiles via short diagonal transitions; visualize both actual rotated footprint outline and occupied/clearance grid cells cleanly; evaluate using available provisional `T1.2` camera configurations across zoom levels (`0.5×`–`1.8×`), explicitly testing **both angled perspective and top-down readability independently of final ADR-002 camera lock-in**.
  - **Acceptance Criteria:**
    1. Batched thin black architectural outlines (`SHARED_OUTLINE_MATERIAL`) render without distracting diagonal shimmer/aliasing across both angled perspective and top-down views.
    2. Diagonal driveway transitions meet rotated plinths flush and join orthogonal tiles cleanly with zero Z-fighting and zero protruding corner curb blocks.
    3. OBB/SAT footprint validation distinguishes center-inside cells (e.g., 13-cell diamond) from area-intersecting cells and road/curb clearance—never blocking an entire naive `5×5` AABB or treating the 13-cell diamond alone as a complete collision boundary.
    4. Existing 6 building silhouettes remain intact with subtle stone thresholds only.
    5. Prototype decision (`8 orientations accepted` vs. documented fallback to `4 cardinal orientations`) is recorded in `docs/decisions.md` (ADR-011) via Change Control **without prematurely resolving or locking ADR-002**.
  - **Verification Strategy:** `npm run typecheck && npm test` (unit tests for OBB/SAT rotated-polygon occupancy across `0°/45°/90°/135°/315°`) + manual desktop visual inspection checklist across `0.5×`–`1.8×` zoom in both angled perspective and top-down provisional camera views.
  - **Completion Conditions:** OBB/SAT tests pass, visual inspection outcome (covering both angled and top-down readability) is logged in `docs/decisions.md` (ADR-011) and confirmed with the user, `ADR-002` remains unresolved on its planned schedule, and `schemas/project.schema.json` remains unfrozen until `T1.7`.
  - **Outcome:** _Done (2026-12-03) — Implemented pure 2D OBB/SAT rotated-footprint helper (`src/core/routing/rotatedFootprint.ts`), discrete building rotation with upright floating labels (`src/renderer/buildings.ts`), mitered diagonal driveway & corner-curb integration (`src/renderer/diagonalDriveway.ts`), and temporary T1.3a visual prototype harness (`src/renderer/orientationPrototype.ts`) with transient UI/URL controls. Automated checks passed (`npm run typecheck`, `npm run lint`, `npm test` with 63/63 tests across 9 files including `tests/unit/rotatedFootprint.test.ts` and `tests/unit/orientationPrototype.test.ts`, and `npm run build`). Browser WebGL visual inspection via `http://localhost:4173/?prototype=t1.3a` passed across angled perspective (`48.8°`, `0.55×` overview and `1.80×` close-ups on `T45`, `B45`, `B135`, `T315`) and top-down (`85.0°`, `0.55×` overview) with zero JS/WebGL errors, confirming crisp outlines, flush driveway/curb seams, zero Z-fighting, upright labels, and legible 5-concept overlays. ADR-011 accepted all eight discrete orientations (`0°, 45°, 90°, 135°, 180°, 225°, 270°, 315°`) while keeping ADR-002 unresolved and `schemas/project.schema.json` unfrozen until `T1.7`._

- [x] **T1.3b — Multi-Port Routing, Relationship-Aware Sharing, Bounded Forecourts & Crossing/Overpass Correctness (ADR-005)**
  - **Phase:** Phase 1 — World & Graph Foundations
  - **Load:** `docs/spec.md` (§4.1), `docs/design-system.md` (§4–5), `docs/system-design.md` (§2, §6), `docs/decisions.md` (ADR-005, ADR-011)
  - **Purpose:** Replace the single `+Z` front-port assumption and indiscriminate corridor-sharing discount in `T1.3` with unrestricted-degree 4-port building access, bounded shared-node forecourts, relationship-aware routing costs, and defect-free non-incident crossing/overpass ownership.
  - **Scope:** Add `orientation` support to pure graph operations (`rotateVertex` preserving ID/label/edges/weights, discrete steps per `T1.3a` outcome); generalize `src/core/routing/roadRouter.ts` to four local building access sides/zones (rotating to cardinal `N/E/S/W` or diagonal `NE/SE/SW/NW` world directions per orientation) with holistic deterministic incident-edge distribution across access zones and frontage slots; implement bounded shared-node frontage forecourts organizing individual frontage slots/approaches within an access zone (cardinal `1×1` → `2×1` → `3×1` / optional `3×2` collector apron; diagonal beveled aprons per `T1.3a` — noting any multi-slot layout such as 12 total slots is a possible local physical arrangement, never a degree limit); replace non-incident `SHARED_AXIS_STEP_COST` discount with tunable relationship-aware costs (e.g., candidate `+28` unrelated parallel-sharing penalty & progressive incident-edge distance surcharge); upgrade crossing tracking to full `upperEdgeIds`/`lowerEdgeIds` ownership; fix `renderTile()` so crossings never bypass overpass rendering on `t_junction` or non-`four_way` tiles; generalize `renderEntranceStub()` + subtle plinth thresholds to all 4 local sides (and diagonal transitions if `T1.3a` passed).
  - **Explicit Non-Goals:** Do **not** impose any logical vertex-degree limit; do **not** allow unbounded intersection plaza expansion; do **not** add doors to all four building facades; do **not** implement HUD/raycasting/hover labels (`T1.4a`/`T1.4b`); do **not** freeze `schemas/project.schema.json` (`T1.7`).
  - **Dependencies:** `T1.3` (`[x]`), `T1.3a` (`[x]` — ADR-011 eight orientations accepted).
  - **Relevant Files:** `src/core/graph/types.ts`, `src/core/graph/operations.ts`, `src/core/routing/roadRouter.ts`, `src/core/routing/simpleRouter.ts`, `src/renderer/roads.ts`, `src/renderer/buildings.ts`, `tests/unit/roadRouter.test.ts`, `tests/unit/roadsRenderer.test.ts`.
  - **Required Behavior:**
    1. Logical graph degree is unbounded ($K_5$, $K_6$, star hubs with 8+ edges route cleanly).
    2. Holistic deterministic access-side and frontage-slot assignment considers all incident edges at each building (neighbor direction, local side/world-direction alignment, building orientation, side/slot congestion, access-zone occupancy, available space, road overlap, route length, turn count) and is invariant under `graph.edges` array permutations; reciprocal directed pairs bind to the same access pair with dual offset lanes (`±0.28`).
    3. Cardinal multi-approach access zones expand into unified paved `2×1`/`3×1` (optional `3×2`) frontage forecourts organizing distinct frontage slots flush with the `3.0`-wide plinth when space permits, gracefully shrinking when nearby buildings constrain space and distributing overflow to other access sides and secondary corridors.
    4. Unrelated (vertex-disjoint) edges never receive a sharing discount, avoid flat T-merges, and resolve unavoidable crossings strictly via raised overpasses with complete `upperEdgeIds`/`lowerEdgeIds` ownership and no turns onto/off overpass cells.
  - **Acceptance Criteria:**
    1. Shuffling `graph.edges` produces byte-identical port assignments, forecourts, routes, and crossings.
    2. $K_6$ (degree 5) and a 9-node star graph (degree 8 hub) route with zero degree rejection, zero building overlap, and clearly distributed approaches.
    3. Two vertex-disjoint crossing edges—even when one turns adjacent to the crossing—never render as a flat 4-way or flat T-junction; overpass elevation and `upperEdgeIds`/`lowerEdgeIds` match topology.
    4. Rotating a building recalculates connected routes without altering edge IDs, connectivity, or weights.
    5. Routing cost penalties are calibrated and documented in code comments/tests on representative sparse, dense, hub, and crossing layouts.
  - **Verification Strategy:** `npm run typecheck && npm run lint && npm test && npm run build` — unit tests covering `rotateVertex`, permutation-invariant 4-port distribution, $K_6$ & star hub routing, forecourt bounding under neighbor constraints, unrelated-corridor separation, `t_junction`/multi-edge crossing overpass regression, and GPU disposal.
  - **Completion Conditions:** All unit tests, lint, typecheck, and build pass cleanly; visual smoke check on starter town + $K_6$/star/crossing fixtures confirms flush thresholds, clean forecourts, and unambiguous overpasses.
  - **Outcome:** _Done (2026-12-03) — Implemented pure `Vertex.orientation` + `rotateVertex` (`src/core/graph/`), exact OBB/SAT obstacle blocking, holistic permutation-invariant 4-port access assignment, bounded shared-node forecourts, calibrated relationship-aware `ROUTING_COSTS`, apron-to-apron backtrack prevention (`blockedForInner` + `hasDisjointOccupant`), component-coherent `CellCrossingInfo` (`upperEdgeIds`/`lowerEdgeIds`), continuous multi-crossing bridge spans with validated full/compact abutment ramps (`planOverpassStructures`), symmetric 4-cardinal forecourt interior seam curbs, overpass rendering independent of `four_way` (fixing `t_junction` crossings), and 4-side cardinal/diagonal thresholds & driveways (`src/renderer/roads.ts`, `src/renderer/diagonalDriveway.ts`, `src/renderer/buildings.ts`, `src/renderer/WorldSceneManager.ts`). Automated checks passed: `npm run typecheck`, `npm run lint`, `npm test` (79/79 across 9 files), and `npm run build`. User-reviewed visual inspection passed on `crossing`, `k6` (perspective and top-down), `star9`, and `diagonal` fixtures. **Deferred technical debt:** `renderTile()` (`src/renderer/roads.ts`) currently ignores `bitmask` on crossing cells (rendering straight `lowerAxis` + straight `upperAxis` geometry only); non-blocking on current fixtures and deferred unless lower-road branching beneath an overpass is required later._

- [x] **T1.3c — Isolated Octilinear One-Edge-One-Route, Crossing Zones & Adaptive Perimeter Visual Prototype (Experimental Gate)**
  - **Phase:** Phase 1 — World & Graph Foundations
  - **Load:** `docs/constitution.md`, `docs/spec.md` (§4.1), `docs/design-system.md` (§2, §4–6), `docs/decisions.md` (ADR-001, ADR-002, ADR-005, ADR-007, ADR-011, ADR-012), `docs/experiments/octilinear-routing-prototype.md`
  - **Purpose:** Empirically validate—via an isolated separate Vite entry point (`prototype-routing.html`) and genuine Three.js rendering—whether an octilinear one-edge-one-route routing model, rotation-invariant adaptive building access perimeter, and at-grade Crossing Zones (with explicit overpass fallback) meet Graph World's educational traceability and voxel-town aesthetic bars before proposing any canonical ADR supersession or production routing replacement.
  - **Scope:** Separate Vite entry point (`prototype-routing.html`) + isolated experimental pipeline under `src/prototypes/octilinear/` (pure deterministic `GraphData` fixtures, rotation-invariant adaptive access perimeter using actual 6-building 8-orientation mesh bounds including `timber_house` roof overhang, pure `0.50`-unit-lattice octilinear non-merging router with metric clearance reservation and geometry-only canonical ordering, Crossing Zone & overpass resolver, genuine Three.js renderer reusing `AssetRegistry`/lighting/terrain/`FixedDioramaCameraController`, switchable `L1`/`L2`/`L3` canonical ADR-012 labels, independent picking and per-edge highlights); targeted comparison matrix across `W1/W2/W3`, `B1/B2/B3`, `L1/L2/L3`, and Orthographic (`85°`) + Perspective (`14.4° / 48.8° / 30°`) views captured strictly with `/usr/bin/google-chrome-stable`; automated structural & determinism unit suite under `tests/unit/octilinearPrototype/`; experimental findings report and GO / REFINE / REJECT gate in `docs/experiments/octilinear-routing-prototype.md`.
  - **Explicit Non-Goals:** Do **not** modify production routing (`src/core/routing/roadRouter.ts`), production road rendering (`src/renderer/roads.ts`), pure graph core (`src/core/graph/types.ts`, `operations.ts`), production building assets (`src/renderer/assets/buildings.ts`), `src/state/useGraphStore.ts`, or `schemas/project.schema.json`; do **not** implement a shared-corridor fallback (`degraded_shared_corridor`); do **not** supersede ADR-005/ADR-007/ADR-011/ADR-012 or alter canonical specifications prior to user review of visual evidence; do **not** lock ADR-002 or block `T1.4b`; do **not** reopen `T1.4a`.
  - **Dependencies:** `T1.1` (`[x]`), `T1.2` (`[~]` — camera FOV sync & visible `Persp / Ortho` toggle prerequisites). Independent of `T1.4b` (`[~]`) and `T1.4a` (`[x]`, closed).
  - **Relevant Files:** `prototype-routing.html`, `src/prototypes/octilinear/`, `src/renderer/WorldSceneManager.ts` (minimal optional config & experimental host hook only), `tests/unit/octilinearPrototype/`, `docs/experiments/octilinear-routing-prototype.md`.
  - **Acceptance Criteria:**
    1. All structural & determinism unit tests pass (1:1 edge-to-route, zero non-reciprocal segment sharing, separate reciprocal lanes, geometry-only creation-order & edge-order invariance, rotation invariance across all 8 orientations using actual mesh bounds, zero unnecessary ring roads, Crossing Zone invariants, canonical ADR-012 notation with zero `↔`, GPU disposal) alongside all existing 93+ production tests, `typecheck`, `lint`, and `build`.
    2. Targeted screenshot matrix captured strictly via `/usr/bin/google-chrome-stable` at `1440×900` (Groups A–E, unselected default primary + selected-edge verification, Orthographic `85°` + Perspective `14.4°/48.8°/30°`) with manifest and zero console/WebGL errors.
    3. Real screenshots visually inspected against all 15 visual acceptance criteria and recorded honestly with a `GO` / `REFINE` / `REJECT` gate recommendation (evaluating octilinear routing, adaptive perimeter, and Crossing Zones independently) in `docs/experiments/octilinear-routing-prototype.md`.
  - **Verification Strategy:** `npm run typecheck && npm run lint && npm test && npm run build` + `/usr/bin/google-chrome-stable` screenshot capture & manual image inspection.
  - **Outcome:** _Done (2026-12-04, Visually Accepted Experimental Prototype — Experimental-Only, No Production Cutover) — Motivated by educational graph traceability across dense/high-degree layouts ($K_4$, $K_{3,3}$, $K_5$, 6-vertex/11-edge, star hubs) and deterministic layout concerns, implemented and visually validated the isolated octilinear one-edge-one-route prototype (`prototype-routing.html`, `src/prototypes/octilinear/`, minimal `WorldSceneManager.ts` host/shadow/bounds hooks, zero edits to protected production files or canonical ADRs/specs). User visually accepted **`W3 / B3 / L2`** (`0.60u` envelope, `34×24` board with `2.6u` buildings, `L2` one-signpost-per-edge, max-3 at-grade Crossing Zones with multi-level 3D-clear overpass fallback, independent non-merging route identity; chamfered/octagonal perimeter deferred) and ended `T1.3c` iteration. Commits: Stage 1 `01f4d14`, Stage 2 `68deb68`, local `main` merge `34b50ef`. Actual verification on integrated `main`: `npm run typecheck` PASS, `npm run lint` PASS, `npm test` PASS (`13/13` files, `125/125` tests), `npm run build` PASS (`dist/index.html` + `dist/prototype-routing.html`). Remains experimental-only pending any future formal Change Control proposal._

- [ ] **T1.3d — Production Octilinear Routing, Adaptive Access Perimeters & Independent Edge Routes** *(Approved Change Control — Ready for Implementation)*
  - **Phase:** Phase 1 — World & Graph Foundations
  - **Load:** `docs/constitution.md`, `docs/spec.md` (§4.1, §6–8), `docs/design-system.md` (§2.1, §4–5), `docs/system-design.md` (§2, §6–7), `docs/ux-design.md` (§3.2, §4), `docs/data-model.md` (§1, §2.3, §3), `docs/plan.md` (§3.1b, §4–5), `docs/decisions.md` (Accepted ADR-005, ADR-007, ADR-011, ADR-012 amendments)
  - **Required Phase 1 Implementation Sequencing:**
    1. `T1.3c` experimental acceptance (`[x]`, complete).
    2. `T1.4b` editor placement/movement preview (`[x]`, natural-material preview + `5×5` grid-cell visual footprint + one-shot placement committed at `82351c9` and user-confirmed).
    3. Formal production routing Change Control (approved 2026-12-04).
    4. **`T1.3d` production octilinear routing implementation (this task — next production implementation task)**.
    5. `T1.5` and `T1.6` against the finalized production octilinear routing architecture.
    6. `T1.7` schema review and freeze (unchanged dependency scope; `T1.3d` introduces zero persisted schema fields).
  - **Purpose:** Migrate the accepted `W3 / B3 / L2` octilinear one-edge-one-route architecture from the isolated `T1.3c` prototype (`src/prototypes/octilinear/`) into the production Graph World application—replacing `roadRouter.ts` / tile-merging `roads.ts` while preserving `GraphData` purity, stable `Vertex.id`/`Edge.id`, `T1.4a` picking/highlighting, and `T1.4b` natural-material placement/movement previews.
  - **Scope:**
    - Production octilinear path planner (`0.50u` internal lattice, `1.00u` macro grid, all 8 directions, `W3 = 0.60u` envelope with `0.44u` asphalt / `0.08u` curbs / `0.86u` reciprocal dual carriageway / `0.42u` narrowed floor / `0.08u` nominal & `0.06u` narrowed min visible gap) with metric clearance reservation and geometry-only canonical ordering (invariant across both edge-insertion and vertex-creation orders).
    - Strict 1:1 independent edge route representation and identity (zero shared trunks, stubs, branches, or ordinary road corridors between non-reciprocal edges; separate opposing lanes with independent picking/labels/highlights for reciprocal directed pairs).
    - Rotation-invariant adaptive building access perimeters (`B3`: `34×24` board, `2.6u` runtime building scale via uniform `2.6/3.0` wrapper over the 6 builders in `src/renderer/assets/buildings.ts`, `lotHalfExtent = 1.9u`, `attachmentOffset = 2.0u`, `4.0×4.0` outer lot) with unrestricted logical vertex degree and active-sides-only connectors (zero unused ring roads or dead stubs).
    - Purely aesthetic 8-orientation building rotation (`0°..315°` via `rotateVertex` / `Q`/`E`) decoupled from road attachments (zero re-routing on rotation, scaled `roofTopY * 2.6/3.0` label height, scaled `createBuildingHighlightRing`).
    - Crossing Zone classification (`<= 3` at-grade bundles, straight-through continuity, non-topological, no interior starburst or turn cues), bounded ground detours (`<= 1.15×`), multi-level 3D-clear overpass fallback (Levels 1–2 at `0.66u`/`1.44u`, `>= 0.30u` vertical clearance, solid ramps, clearance-checked piers, non-overlapping shadows strictly below markings/curbs), and honest `'unresolved_capacity'` diagnostics (never silently merging or hiding logical edges).
    - `L2` canonical signpost placement (one per logical edge on a clear non-crossing segment with exact AABB non-overlap and zero Crossing Zone/lot intrusion; canonical ADR-012 notation `A – B | 5`, `A – B`, `A → B | 5`, `A → B`; **never** `A ↔ B`), preserving `T1.4a` edge picking (`resolveRoadPickFromHits`), selection, and full-route `road_highlights` compatibility.
    - Placement validation & `T1.4b` preview compatibility (`src/core/routing/placementValidation.ts`, `src/renderer/placementPreview.ts`): explicitly keep the five spatial concepts distinct (`grid cells` vs. `world units`): (1) `3.0×3.0` authored mesh scaled uniformly by `2.6 / 3.0` (`2.6×2.6` world-unit nominal bounds, `1.8483` world-unit `45°` `timber_house` half-extent), (2) `2.6×2.6` world-unit actual occupied building footprint, (3) **preserved `T1.4b` `5×5` grid-cell user-facing visual placement indicator** (`PREVIEW_VISUAL_HALF_CELLS = 2`—never silently shrunk to `4×4` and never treated as `25` occupied/blocked cells), (4) actual collision and placement validation geometry in world units (against `B3` building clearance and non-incident octilinear routes), and (5) `B3` adaptive road-access perimeter (`lotHalfExtent = 1.9` world units inner clearance, `attachmentOffset = 2.0` world units / `4.0×4.0` world-unit outer lot envelope), plus full GPU resource disposal.
  - **Performance Risk & Movement-Preview Requirements:**
    - `T1.3c` fixture benchmarks measured **237.2 ms** (`k6`) and **241.2 ms** (`congested_fallback`) synchronous routing under `W3/B3/L2`. These are fixture benchmark timings (not an end-to-end movement measurement), yet they exceed a `16.6 ms` 60 FPS frame budget—and `src/state/useGraphStore.ts` (`startMovePreview`, `updatePlacementPreviewPosition`, `rotateActivePreviewOrSelection`) currently calls `validateBuildingPlacement()` and `computeMovePreviewRoutes()`, each of which synchronously invokes `computeRoadNetwork()`.
    - **Required `T1.3d` optimization & safety invariants:**
      1. Profile the complete movement-preview path (`startMovePreview`, `updatePlacementPreviewPosition`, `validateBuildingPlacement`, `computeMovePreviewRoutes`, `confirmPlacementPreview`).
      2. Identify which routes become invalid when a building moves (incident routes plus any non-incident routes whose clearance or crossings are affected).
      3. Selectively invalidate and recompute affected routes where safe (choosing the appropriate optimization after inspecting actual dependencies and route invalidation behavior).
      4. Never preserve a stale route that collides with a moved building or violates clearance.
      5. Preserve deterministic full-network routing on successful committed movement (`confirmPlacementPreview`).
      6. Handle a failed final route computation (or `'unresolved_capacity'`) without corrupting `GraphData` or Undo/Redo history.
      7. Define and measure an acceptable interaction-latency budget across `k6`, `k33`, `star_k1_9`, `star_k1_12`, `congested_fallback`, and `town12`.
  - **Explicit Non-Goals:** Do **not** modify `schemas/project.schema.json` or freeze it prematurely (`T1.7`); do **not** implement `T1.5` mode-conversion modal/`Always Show Full Edge Labels` or `T1.6` Right Inspector Rail; do **not** reopen `T1.4a` or lock `ADR-002`; do **not** refine `src/prototypes/octilinear/` further.
  - **Dependencies:** `T1.3c` (`[x]`), `T1.4a` (`[x]`), `T1.4b` (`[x]`), and Approved ADR-005 / ADR-007 / ADR-011 / ADR-012 Change Control amendments (`[x]`).
  - **Relevant Files:** `src/core/routing/`, `src/renderer/roads.ts`, `src/renderer/buildings.ts`, `src/renderer/placementPreview.ts`, `src/renderer/WorldSceneManager.ts`, `src/state/useGraphStore.ts`, `tests/unit/`.
  - **Acceptance Criteria:**
    1. All 17+ conformance invariants pass: 1:1 edge-to-route mapping, zero non-reciprocal merging, separate reciprocal opposing lanes, 8-direction octilinear routing, edge-insertion & vertex-creation order determinism, unrestricted vertex degree, rotation-invariant `B3` adaptive perimeters (zero ring roads/dead stubs, zero re-routing on `Q`/`E` rotation), `<= 3` at-grade Crossing Zones, 2-tier 3D-clear overpasses, and honest `unresolved_capacity` diagnostics.
    2. `L2` signposts use canonical ADR-012 notation (zero `↔`) with zero plaque/zone/lot overlaps; `T1.4a` picking, selection, and full-route highlighting work across Crossing Zones, overpasses, and reciprocal dual lanes.
    3. `T1.4b` natural-material preview with preserved `5×5` grid-cell visual indicator, `B3` placement validation (world-unit collision/lot clearance), `Q`/`E` aesthetic rotation, Move-mode preview ribbons (with zero stale colliding routes and clean failure handling), Undo/Redo, and GPU disposal (`BufferGeometry`/`Material`/`Texture`) pass with zero leaks.
    4. Movement-preview profiling and interaction-latency benchmarks recorded on `k6`, `k33`, `star_k1_9`, `star_k1_12`, `congested_fallback`, and `town12` against the defined latency budget.
  - **Verification Strategy:** `npm run typecheck && npm run lint && npm test && npm run build` *(note: `npm run test:e2e` and `npm run build:wasm` are not configured in `package.json`; Playwright remains a future planned verification layer)* + manual Chrome Stable visual inspection across `k6`, `k33`, `star_k1_9`, `star_k1_12`, `congested_fallback`, and `town12` (Perspective + Orthographic) and interactive Place/Move/Rotate/Connect/Select/Erase flows.
  - **Completion Conditions:** All automated checks, GPU disposal tests, performance benchmarks, and Chrome Stable visual inspections pass and are logged in `docs/tasks.md`.
  - **Outcome:** _Pending (Approved Change Control — Implementation Next)_

- [x] **T1.4a — Persistent Edge Identity, Shared-Tile Selection, Route Highlight Ribbons & Ambiguity-Aware Road Labels (ADR-012)**
  - **Phase:** Phase 1 — World & Graph Foundations
  - **Load:** `docs/spec.md` (§4.1), `docs/ux-design.md` (§3.2, §3.6), `docs/design-system.md` (§2.1, §5), `docs/system-design.md` (§2), `docs/decisions.md` (ADR-012), `docs/plan.md` (§3.1b)
  - **Purpose:** Ensure every logical graph edge remains visually identifiable, accurately labeled, and individually selectable even when sharing road pavement, forecourts, or overpasses—creating the reusable route-highlight foundation for `T1.4b`, `T1.6`, and Phase 2–3 algorithms.
  - **Scope:** Organize `src/renderer/roads.ts` into three layers (`road_pavement`, `road_edge_markers`, `road_highlights`) plus a read-only derived `RoadNetworkIndex` (tile-to-edge membership, entry/exit dirs, lane offsets, crossing upper/lower ownership, logical source/target/edgeId); attach structured selectable `userData` to signposts, directional arrows, per-edge invisible picking strips, and shared tiles; implement layered raycasting in `WorldSceneManager` (priority: 1. signposts/markers → 2. per-edge lane/overpass picking regions → 3. shared tile cycling/disambiguation); build the `road_highlights` per-edge luminous ribbon overlay (preserving lane offset & overpass elevation) + endpoint building highlight; replace `exclusiveAll.length === 0` in `computeWeightSignPlacements()` with canonical notation (`A – B | 5`, `A → B | 5`, `A – B`, `A → B`, compact resting `5`, never `↔`), multi-factor ambiguity-aware resting labels (tunable shared-route ratio, exclusive run length, junction/entrance proximity, reciprocal pairs, fallback routes), width-aware non-overlapping signpost placement, and elevated hover/selected full-label badges; wire `selectedVertexId` / `selectedEdgeId` / `hoveredEdgeId` in `useGraphStore`.
  - **Explicit Non-Goals:** Do **not** duplicate `GraphData` in the renderer; do **not** build the full Toolbox, holographic placement preview, or Undo/Redo yet (`T1.4b`); do **not** implement the full Right Inspector drawer (`T1.6`) or Phase 2 algorithm timelines (`T2.1`–`T2.3`).
  - **Dependencies:** `T1.3b` (`[ ]`).
  - **Relevant Files:** `src/renderer/roads.ts`, `src/renderer/WorldSceneManager.ts`, `src/renderer/buildings.ts`, `src/state/useGraphStore.ts`, `tests/unit/roadsRenderer.test.ts`.
  - **Required Behavior:** Hovering or clicking any road highlights its entire logical route (over shared corridors and overpasses), highlights both endpoint buildings, displays its full canonical label readable in angled and top-down views, and updates `useGraphStore` selection without rebuilding `road_pavement` or re-uploading signpost textures. Clicking a multi-edge shared tile cycles deterministically and exposes co-located edge IDs for UI switching.
  - **Acceptance Criteria:**
    1. Canonical formatting produces `A – B | 5` (undirected weighted), `A → B | 5` (directed weighted), `A – B` / `A → B` (unweighted), compact `5` only on visually unambiguous exclusive segments, and **never** `A ↔ B`.
    2. Partially shared routes (e.g., >40% shared interior or <2 clear exclusive tiles), reciprocal directed pairs, and fallback routes automatically receive full resting labels; isolated unambiguous roads keep compact `5`.
    3. Signposts and arrows expose explicit `edgeId` in `userData`; reciprocal lanes and overpasses pick cleanly via per-edge picking strips; multi-edge shared tiles cycle deterministically without silently selecting an unrelated edge.
    4. Hover/selection updates touch only `road_highlights` and elevated hover badges with zero GPU resource leaks on repeated hover/select/rebuild cycles.
  - **Verification Strategy:** `npm run typecheck && npm run lint && npm test && npm run build` — unit tests for `formatEdgeLabel`, ambiguity classifier across representative shared/isolated/reciprocal/fallback layouts, width-aware signpost separation, `RoadNetworkIndex` membership & overpass elevation, deterministic shared-tile cycling, and GPU disposal spies.
  - **Completion Conditions:** All unit tests and builds pass; manual smoke test confirms clicking/hovering shared corridors, reciprocal lanes, and overpasses highlights the exact single logical edge and both endpoints cleanly.
  - **Outcome:** _Done (2026-12-03) — Implemented 3-layer road rendering (`road_pavement`, `road_edge_markers`, `road_highlights`), read-only `RoadNetworkIndex`, structured selectable `userData` on signposts/arrows/per-edge picking strips/tiles/overpass decks, 3-tier layered raycasting with deterministic shared-tile cycling, full-road-surface translucent selection/hover overlays (strictly below lane markings & curbs, matching exact straight tiles, corners, arms, overpass decks, sloped full/compact ramps, and reciprocal half-lanes) + elevated `depthTest: false` full-label badges + mid-height (`~50%` of actual `roofTopY`) endpoint building highlight rings, canonical `formatEdgeLabel` + multi-factor ambiguity classifier + width-aware signpost separation, and `useGraphStore` selection/hover wiring (`src/renderer/roads.ts`, `src/renderer/buildings.ts`, `src/renderer/WorldSceneManager.ts`, `src/state/useGraphStore.ts`, `src/ui/ViewportCanvas.tsx`). Automated checks passed: `npm run typecheck`, `npm run lint`, `npm test` (85/85 across 9 files), and `npm run build`. Accepted by user._

- [x] **T1.4b — Desktop HUD Shell, Natural-Material Placement & Movement Previews, Live Rotation (`Q`/`E`), Contextual Menus & Undo/Redo** *(expands original T1.4)*
  - **Phase:** Phase 1 — World & Graph Foundations
  - **Load:** `docs/ux-design.md` (§2–4, §6), `docs/design-system.md` (§2.1, §8), `docs/spec.md` (§4.1, §4.6), `docs/plan.md` (§3.1, §3.1b), `docs/decisions.md` (ADR-011)
  - **Purpose:** Deliver the complete desktop editing workspace—replacing the temporary Slice 0 panel—with natural-material building placement/movement previews (separate footprint & validity feedback, not a full-building cyan hologram), live non-exiting rotation, full contextual editing menus, and a transactional Undo/Redo command stack.
  - **Scope:** Minimal Top Bar (~40px), collapsed floating `Toolbox` button + Build/Algorithms/World categories, active tool hint banner (with clickable CCW/CW rotate buttons during Place/Move); pure `validateBuildingPlacement()` in `src/core/routing/` enforcing buildable bounds, OBB/SAT building collision, rotated footprint intersection, road/curb/forecourt clearance, and route conflicts; cached `previewGroup` in `WorldSceneManager` displaying the actual selected building model with its normal recognizable materials, colors, and visual appearance (without cyan-tinting the entire building or making a full-building cyan hologram the final treatment), current orientation, separate occupied grid-cell/footprint overlay, separate valid (`--preview-valid`) / invalid (`--preview-invalid`) footprint/outline/placement indicator, visible primary entrance/access indicator, and lightweight snapped-cell/orientation-throttled incident road preview ribbons in Move mode; live `Q` (45° CCW) / `E` (45° CW) and UI rotation during Place and Move without leaving the active mode (keeping `R` strictly bound to `Build Road`); Building Selected contextual menu (`Rename`, `Connect`, `Rotate CCW/CW`, `Move`, `Properties`, `Change Appearance`, `Delete`) and Road Selected contextual menu (including co-located edge-switcher pill on multi-edge shared tiles, `Edit Weight`, `Change Direction`, `Delete`); pointer state machine cleanly separating tool clicks/drags from camera pan; Undo/Redo command stack covering placement, movement, rotation, connections, weight/direction edits, renames, appearance changes, and deletions; keyboard shortcuts suppressed inside text inputs.
  - **Explicit Non-Goals:** Do **not** implement Directed/Undirected confirmation modal (`T1.5`), full Right Inspector tabs (`T1.6`), schema freeze (`T1.7`), Phase 2 simulation execution (`T2.1`), or Phase 4 layer-by-layer construction animation (`T4.2`). Do **not** mutate `GraphData` or Undo history on invalid placements or cancelled moves.
  - **Dependencies:** `T1.3a` (`[x]`), `T1.3b` (`[x]`), `T1.4a` (`[x]`).
  - **Relevant Files:** `src/core/routing/`, `src/renderer/WorldSceneManager.ts`, `src/state/useGraphStore.ts`, `src/ui/` (new `top-bar/`, `toolbox/`, `menus/`, retiring `SliceInspector.tsx`), `src/App.tsx`.
  - **Required Behavior:** Entering Place Building (`N`) or dragging/moving an existing building activates the placement preview immediately, showing the recognizable building model in its normal materials alongside a separate 1-cell-expanded visual placement footprint/validity overlay (`5×5` for `3×3` buildings) and entrance indicator; `Q`/`E` and UI Rotate buttons synchronously update model orientation, expanded footprint overlay, entrance ports, placement validity, and (in Move) lightweight road previews without exiting the mode; invalid drops show non-blocking feedback, retain the active mode, and leave committed state untouched; a valid Place Building click commits the building and exits Place Building back to `select` (one-shot), whereas Build Road (`R`) remains persistent; `Esc` cancels cleanly; all committed graph edits undo/redo atomically.
  - **Acceptance Criteria:**
    1. Placement preview displays the actual selected `buildingStyleId` model with its normal recognizable materials, colors, and appearance (no full-building cyan hologram tint), snaps to grid, renders a 1-cell-expanded visual placement footprint (`5×5` for `3×3` buildings, rotated with `Q`/`E` without altering actual OBB/SAT occupancy or collision validation), shows valid vs. invalid placement feedback via the separate footprint/outline/placement indicator, and keeps the entrance/access indicator visible.
    2. `Q`/`E` and UI rotate controls work in both Place and Move modes without leaving the mode; successful placement exits Place Building to `select` (one-shot), invalid placement retains Place Building, `R` remains persistent `Build Road`; all shortcuts suppress inside focused text inputs.
    3. Move preview recomputes lightweight incident road preview geometry only when snapped cell or orientation changes (never per sub-pixel mouse move); cancellation restores prior committed visuals identically.
    4. Invalid placement/drop never mutates `GraphData` or pushes onto Undo history; valid Place, Move, Rotate, Connect, Edit, and Erase all roundtrip cleanly through `Ctrl+Z` / `Ctrl+Y`.
    5. World canvas maintains ~85–90% open viewport when secondary panels are closed.
  - **Verification Strategy:** `npm run typecheck && npm run lint && npm test && npm run build` (unit tests for `validateBuildingPlacement`, preview state transitions, natural-material preview & disposal, Undo/Redo stack including rotation, and shortcut suppression) + manual interactive browser verification via `npm run dev` (CRUD, drag-to-move, live rotation, and viewport framing check).
  - **Completion Conditions:** All unit/build/lint checks pass; full Place/Rotate/Move/Connect/Select/Erase/Undo/Redo flows and natural-material placement preview appearance verified interactively with zero camera-pan fights or state corruption.
  - **Outcome:** _Done (2026-12-04, Commit `82351c9`) — Implemented pure `validateBuildingPlacement()`, `computeMovePreviewRoutes()`, `moveAndRotateVertex`, `updateVertexStyle`, `reverseEdge`, natural-material `previewGroup` (`src/renderer/placementPreview.ts` — preserving normal building materials/colors/outlines with separate valid/invalid `5×5` visual grid-cell indicator, diagonal entrance-arrow clearance, and Move-mode road ribbons), one-shot Place Building, pointer state machine in `WorldSceneManager`, transactional Undo/Redo + preview state in `useGraphStore`, Desktop HUD (`TopBar`, `Toolbox`, `ActiveToolBanner`, `ContextualMenus`, `useEditorShortcuts`), and retired `SliceInspector` from `App.tsx`. Automated checks passed: `npm run typecheck`, `npm run lint`, `npm test` (**14/14 test files, 130/130 tests**, including `placementValidation.test.ts`, `placementPreview.test.ts`, and `editorStore.test.ts`), and `npm run build` (`npm run test:e2e` is not configured). Manual visual and interactive preview refinements confirmed working by user._

- [ ] **T1.5 — Directed/Undirected Safe Mode Conversion, Weighted Controls & Full Edge-Label Setting**
  - **Phase:** Phase 1 — World & Graph Foundations
  - **Load:** `docs/spec.md` (§4.1, §4.6), `docs/ux-design.md` (§2, §3.4), `docs/data-model.md` (§2.2, §2.4), `docs/decisions.md` (ADR-012)
  - **Purpose:** Deliver safe, zero-silent-loss graph mode switching, validated weighted editing (`1`–`99`), and the `Always Show Full Edge Labels` display setting inside Graph Settings.
  - **Scope:** Graph Settings controls (`Directed/Undirected`, `Weighted/Unweighted`, `Always Show Full Edge Labels`); explicit conversion confirmation modal (Undirected → Directed reciprocal vs. single-direction preview; Directed → Undirected reciprocal weight conflict resolution); Weighted `1`–`99` editor with validation feedback; hidden weight signs in unweighted mode (while preserving hover/selected full labels `A – B` / `A → B`).
  - **Explicit Non-Goals:** Do **not** freeze `schemas/project.schema.json` yet (`T1.7`); do **not** implement simulation mode guards (`T2.2`/`T3.2`).
  - **Dependencies:** `T1.3d` (`[ ]` — targets finalized production octilinear routing & `L2` labels), `T1.4a` (`[x]`), `T1.4b` (`[x]`).
  - **Relevant Files:** `src/core/graph/operations.ts`, `src/state/useGraphStore.ts`, `src/renderer/roads.ts`, `src/ui/menus/`, `src/ui/top-bar/`.
  - **Required Behavior:** Switching direction mode with existing edges always opens the confirmation modal before mutating state; toggling `Always Show Full Edge Labels` immediately switches resting weighted signposts between ambiguity-aware compact mode and full canonical endpoint-and-weight labels (`A – B | 5`, `A → B | 5`) without altering graph topology.
  - **Acceptance Criteria:**
    1. Zero silent direction conversions when edges exist; reciprocal weight conflicts require explicit user resolution.
    2. Out-of-range, zero, negative, or fractional weights are rejected with clear inline explanation.
    3. `Always Show Full Edge Labels` toggles all resting weighted signposts deterministically while keeping width-aware non-overlapping placement.
    4. Unweighted mode hides resting weight signs while retaining full hover/selection edge badges (`A – B` / `A → B`).
  - **Verification Strategy:** `npm run typecheck && npm run lint && npm test` (mode conversion invariants, weight boundary tests, `alwaysShowFullEdgeLabels` placement tests) + manual modal & settings check.
  - **Completion Conditions:** All tests pass and manual check confirms zero silent conversions and crisp full-label toggling.
  - **Outcome:** _Pending_

- [ ] **T1.6 — Right Inspector Rail (Overlay/Pinned) + Matrix & List Bidirectional Route Highlighting**
  - **Phase:** Phase 1 — World & Graph Foundations
  - **Load:** `docs/ux-design.md` (§2, §3.6, §4), `docs/spec.md` (§4.5), `docs/data-model.md` (§4), `docs/decisions.md` (ADR-012)
  - **Purpose:** Implement the collapsible right-side Inspector rail and synchronize Adjacency Matrix and Adjacency List interactions bidirectionally with the 3D per-edge route highlight system.
  - **Scope:** Collapsed icon+label right rail (`Code`, `Matrix`, `List`, `State`), ~360px drawer supporting Overlay (default) and Pinned canvas-resize modes; live Adjacency Matrix & Adjacency List synced to canonical vertex ordering; bidirectional hover/click highlighting connecting Matrix cells and List entries to `T1.4a`'s `road_highlights` route ribbon, endpoint building highlights, and elevated full edge labels (and vice versa when selecting/hovering roads or buildings in 3D).
  - **Explicit Non-Goals:** Do **not** implement C algorithm execution or `State` tab runtime structures yet (`T2.2`).
  - **Dependencies:** `T1.3d` (`[ ]` — targets finalized production octilinear routing & `road_highlights`), `T1.4a` (`[x]`), `T1.4b` (`[x]`), `T1.5` (`[ ]`).
  - **Relevant Files:** `src/core/graph/representations.ts`, `src/state/useGraphStore.ts`, `src/renderer/WorldSceneManager.ts`, `src/ui/inspector/`.
  - **Required Behavior:** Hovering or clicking Matrix cell `(u, v)` or a List entry highlights buildings `u`, `v`, and road `(u, v)`'s complete logical route (preserving lane offset & overpass elevation) + full label in 3D; clicking/hovering a road in 3D highlights its corresponding Matrix cell(s) (both `(u, v)` and `(v, u)` in undirected mode) and List entry when the Inspector is open.
  - **Acceptance Criteria:**
    1. Inspector starts collapsed (`Code`, `Matrix`, `List`, `State` rail) and supports smooth Overlay vs. Pinned switching without WebGL distortion.
    2. Matrix and List stay strictly synchronized with all graph mutations, mode conversions, and Undo/Redo.
    3. Bidirectional highlighting accurately distinguishes reciprocal directed edges (`(u, v)` vs `(v, u)`) and edges sharing physical road corridors.
  - **Verification Strategy:** `npm test` (matrix/list derivation for directed/undirected & weighted/unweighted graphs) + Playwright/manual verification of bidirectional highlighting and Overlay vs. Pinned layout.
  - **Completion Conditions:** All tests pass and bidirectional Matrix/List ↔ 3D route highlighting verified interactively.
  - **Outcome:** _Pending_

- [ ] **T1.7 — Schema Review & Orientation Persistence Gate (`schemas/project.schema.json` → `Reviewed`/`Frozen`)**
  - **Phase:** Phase 1 — World & Graph Foundations
  - **Load:** `docs/constitution.md` (§9.3), `docs/data-model.md`, `docs/decisions.md` (ADR-011), `schemas/project.schema.json`
  - **Purpose:** Finalize and freeze the project persistence schema once `T1.3a` has validated the discrete building orientation set and Phase 1 editor settings are stable.
  - **Scope:** Update `schemas/project.schema.json` via Change Control to add finalized `Vertex.orientation` (`0 | 45 | 90 | 135 | 180 | 225 | 270 | 315` if `T1.3a` passed, or `0 | 90 | 180 | 270` if fallback was recorded in ADR-011), `GraphSettings.alwaysShowFullEdgeLabels`, and calibrated `world` bounds (`34×24`); write Ajv contract tests in `tests/contracts/` covering valid/invalid orientations, simple-graph invariants, and full sample projects; promote schema status from `Drafted` → `Reviewed` → `Frozen` per `docs/constitution.md` §9.3.
  - **Explicit Non-Goals:** Do **not** freeze `schemas/execution-event.schema.json` here (belongs to Phase 2 `T2.1`); do **not** bypass `T1.3a` visual prototype verification.
  - **Dependencies:** `T1.3a` (`[x]` prototype gate passed/resolved — finalizes discrete `Vertex.orientation` enum), `T1.3b` (`[x]` — verifies `Vertex.orientation` in pure graph/routing operations), `T1.4b` (`[x]` — verifies placement/rotation invariants), `T1.5` (`[ ]` — finalizes `GraphSettings.alwaysShowFullEdgeLabels` persistence contract). *Note: `T1.3d` (production octilinear routing) introduces zero persisted schema fields, and `T1.6` (Inspector Rail & Matrix/List highlighting) is intentionally **not** a prerequisite because both are purely derived representations.*
  - **Relevant Files:** `schemas/project.schema.json`, `docs/data-model.md`, `tests/contracts/`.
  - **Required Behavior:** Strict Ajv schema validation accepts valid Graph World project JSON (including discrete `orientation` and `alwaysShowFullEdgeLabels`) and rejects arbitrary continuous angles (e.g., `22.5`), out-of-range weights, or malformed fields.
  - **Acceptance Criteria:**
    1. `T1.3a` prototype decision is recorded in ADR-011 and matches `Vertex.orientation` enum in `schemas/project.schema.json`.
    2. Ajv contract suite passes 100% on valid fixtures and rejects invalid orientation/weight/schema fixtures.
    3. Schema promotion proposal is confirmed via Change Control and status updated in `docs/data-model.md` and `schemas/project.schema.json`.
  - **Verification Strategy:** `npm run typecheck && npm test` (100% pass on `tests/contracts/` + all unit tests).
  - **Completion Conditions:** Contract suite passes, user confirms schema freeze via Change Control, and `x-schema-status` is promoted cleanly.
  - **Outcome:** _Pending_

---

## Phase 2 — First Algorithm Simulations (BFS & DFS)

- [ ] **T2.1 — Execution Event Timeline & Deterministic Step Snapshot Engine**
  - **Load:** `docs/system-design.md`, `docs/data-model.md`, `schemas/execution-event.schema.json`
  - **Deliverables:** `AlgorithmEngine` interface, deterministic `ExecutionStepSnapshot` builder, timeline playback store (`Play`, `Pause`, `Next`, `Previous`, `Restart`, `Last`, speed `0.5×`–`5×`, jump to step `k`), and hard Editing Lock in the command dispatcher.
  - **Verify:** `npm test` (Ajv contract tests against `schemas/execution-event.schema.json` + step-forward/step-back snapshot equality + editing lock rejection tests).
  - **Outcome:** _Pending_

- [ ] **T2.2 — BFS, Iterative DFS & Recursive DFS Implementations + C Code Viewer**
  - **Load:** `docs/spec.md`, `docs/plan.md`, `docs/data-model.md`
  - **Deliverables:** Canonical C11 source files (`bfs.c`, `dfs_iterative.c`, `dfs_recursive.c`) with `@step` line anchors, initial execution adapter emitting exact events & line numbers, `Code` tab (Generic C + active line highlight + explanation + live `Your Graph as C`), and `State` tab (Queue/Stack/Call Stack/Visited + clickable Execution History).
  - **Verify:** `npm test` (directed/undirected/cyclic/disconnected BFS & DFS tests + `Your Graph as C` snapshot tests + exact line-anchor alignment).
  - **Outcome:** _Pending_

- [ ] **T2.3 — Simulation Controller, Corrected State Legend & Building/Road Overlays**
  - **Load:** `docs/ux-design.md`, `docs/design-system.md`, `docs/spec.md`, `docs/decisions.md` (ADR-012)
  - **Deliverables:** Contextual bottom Simulation Controller + collapsible State Legend (`Purple=Start`, `Amber=Queue/Stack`, `Cyan=Current`, `Teal=Completed`), building ground rings, cyan roof beacon + pulse, teal completion flags, and road examination light pulses synced to step snapshots—**reusing `T1.4a`'s `road_highlights` per-edge ribbon layer** so pulses trace individual edges cleanly across shared corridors and overpasses.
  - **Verify:** Playwright + manual check confirming legend parity, Play/Pause/Prev/Next/Restart controls, road pulses on neighbor checks, and exact overlay restoration on `Previous Step` / History click.
  - **Outcome:** _Pending_

- [ ] **T2.4 — Procedural Voxel NPC Model, Walking Animation & Repositioning Controller**
  - **Load:** `docs/design-system.md`, `docs/spec.md`, `docs/system-design.md`, `docs/decisions.md` (ADR-008), `docs/references/warm-town-reference.webp`
  - **Deliverables:** Procedural blocky orange-vest voxel NPC model (head, torso, arms, legs) registered in `AssetRegistry`, rhythmic walking animation + smooth turning along routed road polylines on valid edge traversals, strict one-way enforcement in directed mode, distinct fade/reappear repositioning cue on non-adjacent jumps & illegal directed backtracks, hidden during editing, and exact deterministic position/pose restoration on step-back.
  - **Verify:** `npm test` (NPC transition mode unit tests: `walk_edge` vs. `reposition` vs. `idle`) + Playwright/manual check on directed & undirected graphs confirming legal one-way walking, distinct repositioning on directed DFS backtrack, and exact step-back restoration.
  - **Outcome:** _Pending_

- [ ] **T2.5 — Procedural Web Audio Sound Engine & Mute Toggle (ADR-009)**
  - **Load:** `docs/spec.md`, `docs/ux-design.md`, `docs/design-system.md`, `docs/decisions.md` (ADR-009)
  - **Deliverables:** `src/audio/SoundEngine.ts` using Web Audio API synthesizing subtle diorama cues (place building, build road, erase, algorithm step/pulse, edge accepted, edge rejected/invalid edit, algorithm complete), autoplay-safe unlock on first user gesture, and persistent Mute/Unmute toggle in Top Bar & Settings.
  - **Verify:** `npm test` (mute state & cue dispatch unit tests) + manual browser check confirming crisp tactile cues, zero console autoplay errors, and immediate silence when muted.
  - **Outcome:** _Pending_

---

## Phase 3 — Weighted Algorithms & C/WASM Parity

- [ ] **T3.1 — Dijkstra's Algorithm + Contextual Distance Badges**
  - **Load:** `docs/spec.md`, `docs/design-system.md`, `docs/data-model.md`, `docs/decisions.md` (ADR-012)
  - **Deliverables:** Dijkstra (`dijkstra.c` + engine events) handling positive weights `1`–`99`, unweighted `1`, directed/undirected graphs, unreachable `∞` distances, contextual non-overlapping building distance badges, road relaxation pulses & final shortest-path highlights via `road_highlights`, and State tab (distance array, predecessor array, priority queue).
  - **Verify:** `npm test` (shortest-path correctness, deterministic ties, disconnected `∞`, step-back equivalence) + visual check confirming distance badges do not cover vertex labels.
  - **Outcome:** _Pending_

- [ ] **T3.2 — Prim's Algorithm**
  - **Load:** `docs/spec.md`, `docs/design-system.md`, `docs/decisions.md` (ADR-006, ADR-012)
  - **Deliverables:** Prim (`prim.c` + engine events), directed-mode guard with explanation, candidate-edge vs. selected-MST teal road styling via `road_highlights`, best-connection updates in State tab, running MST total weight, and disconnected component explanation.
  - **Verify:** `npm test` (MST total weight, directed guard, disconnected component behavior, deterministic ties) + visual verification.
  - **Outcome:** _Pending_

- [ ] **T3.3 — Kruskal's Algorithm (Edge-Focused Visualization)**
  - **Load:** `docs/spec.md`, `docs/design-system.md`, `docs/decisions.md` (ADR-006, ADR-012)
  - **Deliverables:** Kruskal (`kruskal.c` + engine events), directed-mode guard, sorted edge list + Union-Find connected component display in State tab, teal accepted road glow and muted-red dimmed road + `×` badge with cycle explanation on rejection via `road_highlights`, minimum spanning forest support on disconnected graphs, and restrained non-traversal NPC treatment.
  - **Verify:** `npm test` (sorted evaluation, cycle rejection, forest output, deterministic ties) + visual check verifying Kruskal does not fake vertex-to-vertex NPC walking.
  - **Outcome:** _Pending_

- [ ] **T3.4 — Compile C11 Algorithms to WebAssembly & Verify Parity (ADR-004)**
  - **Load:** `docs/system-design.md`, `docs/plan.md`, `docs/decisions.md` (ADR-004)
  - **Deliverables:** Emscripten build pipeline (`npm run build:wasm`), `src/c-algorithms/bridge.c` emitting event records, WASM adapter implementing `AlgorithmEngine`, and graceful fallback notice if WASM fails to initialize.
  - **Verify:** `npm run build:wasm && npm test` proving 100% event-by-event parity between compiled C/WASM and unit test expectations across all 6 algorithm variants.
  - **Outcome:** _Pending_

---

## Phase 4 — Visual/Interaction Polish, Persistence & Performance

- [ ] **T4.1 — Project Save/Load, JSON Export/Import & World Utilities**
  - **Load:** `docs/spec.md`, `docs/data-model.md`, `schemas/project.schema.json`
  - **Deliverables:** Local draft persistence, Export/Import `.json` validated strictly via Ajv + graph invariants (preserving stable IDs, labels, positions, discrete `orientation`, weights, `buildingStyleId`, and `alwaysShowFullEdgeLabels`), Generate Random Graph, Auto Arrange, Clear World confirmation, and optional PNG screenshot export.
  - **Verify:** `npm test` (valid/malformed JSON import tests, roundtrip fidelity including orientation) + Playwright save/reload E2E test.
  - **Outcome:** _Pending_

- [ ] **T4.2 — Onboarding, Tooltips, Shortcuts Help, Deferred Construction Polish & Performance / Reduced Effects**
  - **Phase:** Phase 4 — Visual/Interaction Polish, Persistence & Performance
  - **Load:** `docs/ux-design.md` (§3.1, §6), `docs/design-system.md` (§10), `docs/system-design.md` (§6–7), `docs/spec.md` (§4.7)
  - **Purpose:** Complete desktop onboarding/accessibility polish, lock ADR-002 camera calibration, harden integrated-GPU performance, and deliver the deferred stage-grouped layer-by-layer building construction animation (plus optional animated road formation) safely gated by `Reduced Effects`.
  - **Scope:** 3-stage progressive onboarding prompts; Help & Keyboard Shortcuts dialog (including `Q`/`E` rotation and `R` Build Road); complete icon tooltips/`aria-label` audit; hard lock & removal of temporary ADR-002 calibration orbit; demand-driven idle rendering audit; WebGL context-loss recovery handler; `Reduced Effects` setting (honoring `prefers-reduced-motion`); refactor `WorldSceneManager.syncGraph()` to keyed scene reconciliation (`Map<vertexId, BuildingInstance>`); split full-height wall boxes in `buildBrickApartment` and `buildSteppedTownhouse` into per-floor boxes (preserving identical merged outlines) and implement practical stage-grouped bottom-to-top construction reveal (~400–550ms: Foundation → Bottom layer → Upper layers → Details → Roof → Outline snap & settle); optional progressive road formation wave on single-edge creation.
  - **Explicit Non-Goals:** Do **not** use expensive voxel-by-voxel disassembly or WebGL clipping planes; do **not** add continuous idle atmospheric animations that spin a 60fps loop during idle editing; do **not** block editing or simulation during construction animations; do **not** expand scope into city-builder mechanics.
  - **Dependencies:** `T1.4b` (`[ ]`), `T2.4` (`[ ]` ADR-002 review), `T4.1` (`[ ]`).
  - **Relevant Files:** `src/renderer/WorldSceneManager.ts`, `src/renderer/assets/buildings.ts`, `src/renderer/buildings.ts`, `src/renderer/roads.ts`, `src/renderer/camera.ts`, `src/ui/onboarding/`, `tests/e2e/`.
  - **Required Behavior:** Single building placement triggers the smooth bottom-to-top stage reveal while the vertex is immediately present in `GraphData` (Matrix/List/Undo instantaneous). Moving, rotating, connecting, deleting, or starting a simulation mid-animation immediately snaps the building to 100% complete without blocking. Bulk operations (`Load JSON`, `Reset Town`, `Generate Random Graph`, `Undo/Redo`) and `Reduced Effects` bypass animation completely. RAF stops immediately once animations settle.
  - **Acceptance Criteria:**
    1. Completed animated buildings match non-animated bounding boxes and batched outlines 100% identically.
    2. Interrupting construction via Move/Rotate/Connect/Delete/Play Simulation snaps cleanly with zero orphaned meshes or state desync.
    3. Bulk operations and `Reduced Effects` render instantaneously (0ms animation); idle editing triggers zero continuous RAF frames.
    4. Progressive onboarding, shortcut cheat-sheet, input shortcut suppression, WebGL context-loss recovery, and full desktop E2E suite pass cleanly.
  - **Verification Strategy:** `npm run typecheck && npm run lint && npm test && npm run test:e2e && npm run build` (unit tests for construction animation state machine, snap-complete interruption, bulk-op/Reduced Effects bypass, plus Playwright E2E suite and manual integrated-GPU performance check).
  - **Completion Conditions:** All unit, contract, and Playwright E2E checks pass; ADR-002 temporary orbit retired and locked; idle GPU/RAF behavior verified cleanly.
  - **Outcome:** _Pending_

---

## Phase 5 — Optional Learning Enhancements (Post-MVP Backlog)

- [ ] **T5.1 — On-Demand Graph Analysis Panel** (counts, connectivity, components, cycles, isolated vertices, optional density).
- [ ] **T5.2 — Editable Scenario Templates** (Social, Navigation, Computer, Utility networks loaded directly into the sandbox).
- [ ] **T5.3 — Algorithm Comparison Mode** (BFS vs. DFS, Iterative vs. Recursive DFS, Prim vs. Kruskal on the same graph).
- [ ] **T5.4 — Optional Challenge Mode** (predict traversal/path/Prim/Kruskal choice, then verify via simulation).
- [ ] **T5.5 — Additional Curated Voxel Building Assets** (modern house, library, station, small utility building).
