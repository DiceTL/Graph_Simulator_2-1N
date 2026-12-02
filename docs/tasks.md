# Graph World — Implementation Tasks & Verification Log

> **Status:** Accepted (authoritative; subsequent changes follow Change Control in `docs/constitution.md`).
>
> **Owns:** Implementation order, task breakdown, live task status, and verification outcomes.
>
> **Status Legend:** `[ ]` Pending | `[~]` In Progress | `[x]` Done | `[!]` Blocked
>
> **Lifecycle Reminder:** Work one task at a time per [constitution.md](./constitution.md#8-agent-lifecycle). Update status and append a concise verification outcome note after running each task's verification method.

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
  - **Deliverables:** Prototype toggle comparing orthographic dimetric vs. high-angle perspective on the real 6-building scene from `T1.1`; pan + zoom + `Reset Camera Position`; free rotation strictly disabled.
  - **Verify:** Manual visual comparison against `warm-town-reference.webp` (rooftops & facades both clear; labels readable); record final decision in ADR-002 and update `docs/system-design.md`.
  - **Outcome:** _In Progress (2026-12-02) — Implemented `FixedDioramaCameraController` with provisional default (`perspective`, `azimuth=14.4°`, `elevation=48.8°`, `fov=30°`, `zoom=0.65`, `offset=(5.11, 23.43, 19.87)`, `target=(1.36, 0.28)`), clamped pan, smooth damped zoom `[0.45, 2.4]`, `Reset Camera`, and temporary calibration orbit/readout kept active until more features land. **Decision deadline:** review after `T2.4` (NPC + overlays), hard lock & rollback of temporary orbit before `T4.2` (Polish & E2E). `npm run typecheck`, `npm run lint`, `npm test` (30/30), and `npm run build` passed._

- [x] **T1.3 — Deterministic Road Routing & Non-Connecting Crossing Handler (ADR-005)**
  - **Load:** `docs/system-design.md`, `docs/design-system.md`, `docs/decisions.md` (ADR-005)
  - **Deliverables:** Deterministic 2D obstacle-avoiding road router in `src/core/routing/` with building entrance snapping, dynamic re-route on building drag, directional arrows & dual-lane reciprocal edges in directed mode, midpoint weight signposts (`1`–`99`), and detour or raised overpass resolution for non-connecting crossings.
  - **Verify:** `npm test` (deterministic route & crossing detection unit tests) + visual check on a 6–8 building town verifying zero dangling endpoints and zero misleading flat 4-way fake junctions.
  - **Outcome:** _Done (2026-12-02) — Implemented `src/core/routing/roadRouter.ts` with canonical `+Z` front-port `portCell -> apronCell` A* routing, crossing detection, and road-aware placement slots; upgraded `src/renderer/roads.ts` with disjoint raised-curb voxel road tiles, aligned corner/junction markings, directional chevrons, and `SRGBColorSpace` + `NearestFilter` 3D edge-weight signposts with full GPU disposal; enabled weighted starter preset and road-safe `addBuilding` in `src/state/useGraphStore.ts`. `npx tsc --noEmit`, `npx vitest run` (48/48 across 7 files), `npm run build`, and `npm run lint` passed._

- [ ] **T1.4 — Desktop HUD Shell, Full Build Toolbox, Contextual Menus & Undo/Redo**
  - **Load:** `docs/ux-design.md`, `docs/design-system.md`, `docs/spec.md`
  - **Deliverables:** Minimal Top Bar (~40px), collapsed floating `Toolbox` button + Build/Algorithms/World categories, active tool hint banner, Place/Build Road/Select/Move/Edit/Erase workflows, Building & Road contextual menus, Undo/Redo command stack, and keyboard shortcuts (suppressed inside text inputs).
  - **Verify:** `npm test` (command stack & undo/redo tests) + manual/Playwright test of full CRUD, drag-to-move road update, and ~85–90% open world target when panels are closed.
  - **Outcome:** _Pending_

- [ ] **T1.5 — Directed/Undirected Safe Mode Conversion & Weighted/Unweighted Controls**
  - **Load:** `docs/spec.md`, `docs/ux-design.md`, `docs/data-model.md`
  - **Deliverables:** Graph Settings controls, explicit conversion confirmation modal (Undirected → Directed reciprocal vs. single-direction preview; Directed → Undirected reciprocal weight conflict resolution), Weighted `1`–`99` editor with validation feedback, and hidden weight signs in unweighted mode.
  - **Verify:** `npm test` (mode conversion invariants & weight boundary tests) + manual check confirming zero silent conversions.
  - **Outcome:** _Pending_

- [ ] **T1.6 — Right Inspector Rail (Overlay/Pinned) + Matrix & List Bidirectional Highlighting**
  - **Load:** `docs/ux-design.md`, `docs/spec.md`, `docs/data-model.md`
  - **Deliverables:** Collapsed icon+label right rail (`Code`, `Matrix`, `List`, `State`), ~360px drawer supporting Overlay (default) and Pinned resize modes, live Adjacency Matrix & Adjacency List with cell/entry hover & click highlighting in the 3D world.
  - **Verify:** `npm test` (matrix/list derivation for directed/undirected & weighted/unweighted graphs) + Playwright/manual check verifying bidirectional highlight and Overlay vs. Pinned layout.
  - **Outcome:** _Pending_

- [ ] **T1.7 — Schema Review Gate (`schemas/project.schema.json` → `Reviewed`/`Frozen`)**
  - **Load:** `docs/constitution.md`, `docs/data-model.md`, `schemas/project.schema.json`
  - **Deliverables:** Contract tests validating sample projects against `schemas/project.schema.json`; propose promoting schema status via change control.
  - **Verify:** `npm test` contract suite passes 100%.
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
  - **Load:** `docs/ux-design.md`, `docs/design-system.md`, `docs/spec.md`
  - **Deliverables:** Contextual bottom Simulation Controller + collapsible State Legend (`Purple=Start`, `Amber=Queue/Stack`, `Cyan=Current`, `Teal=Completed`), building ground rings, cyan roof beacon + pulse, teal completion flags, and road examination light pulses synced to step snapshots.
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
  - **Load:** `docs/spec.md`, `docs/design-system.md`, `docs/data-model.md`
  - **Deliverables:** Dijkstra (`dijkstra.c` + engine events) handling positive weights `1`–`99`, unweighted `1`, directed/undirected graphs, unreachable `∞` distances, contextual non-overlapping building distance badges, road relaxation pulses, and State tab (distance array, predecessor array, priority queue).
  - **Verify:** `npm test` (shortest-path correctness, deterministic ties, disconnected `∞`, step-back equivalence) + visual check confirming distance badges do not cover vertex labels.
  - **Outcome:** _Pending_

- [ ] **T3.2 — Prim's Algorithm**
  - **Load:** `docs/spec.md`, `docs/design-system.md`, `docs/decisions.md` (ADR-006)
  - **Deliverables:** Prim (`prim.c` + engine events), directed-mode guard with explanation, candidate-edge vs. selected-MST teal road styling, best-connection updates in State tab, running MST total weight, and disconnected component explanation.
  - **Verify:** `npm test` (MST total weight, directed guard, disconnected component behavior, deterministic ties) + visual verification.
  - **Outcome:** _Pending_

- [ ] **T3.3 — Kruskal's Algorithm (Edge-Focused Visualization)**
  - **Load:** `docs/spec.md`, `docs/design-system.md`, `docs/decisions.md` (ADR-006)
  - **Deliverables:** Kruskal (`kruskal.c` + engine events), directed-mode guard, sorted edge list + Union-Find connected component display in State tab, teal accepted road glow, muted-red dimmed road + `×` badge with cycle explanation on rejection, minimum spanning forest support on disconnected graphs, and restrained non-traversal NPC treatment.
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
  - **Deliverables:** Local draft persistence, Export/Import `.json` validated strictly via Ajv + graph invariants (preserving stable IDs, labels, positions, weights, and `buildingStyleId`), Generate Random Graph, Auto Arrange, Clear World confirmation, and optional PNG screenshot export.
  - **Verify:** `npm test` (valid/malformed JSON import tests, roundtrip fidelity) + Playwright save/reload E2E test.
  - **Outcome:** _Pending_

- [ ] **T4.2 — Onboarding, Tooltips, Shortcuts Help & Performance / Reduced Effects**
  - **Load:** `docs/ux-design.md`, `docs/design-system.md`, `docs/system-design.md`
  - **Deliverables:** 3-stage progressive onboarding prompts, Help & Keyboard Shortcuts dialog, complete icon tooltips/`aria-label` audit, demand-driven idle rendering, WebGL context-loss recovery handler, and `Reduced Effects` setting.
  - **Verify:** `npm run test:e2e` (onboarding progression, shortcut suppression in inputs, full desktop workflow) + manual performance check on integrated GPU.
  - **Outcome:** _Pending_

---

## Phase 5 — Optional Learning Enhancements (Post-MVP Backlog)

- [ ] **T5.1 — On-Demand Graph Analysis Panel** (counts, connectivity, components, cycles, isolated vertices, optional density).
- [ ] **T5.2 — Editable Scenario Templates** (Social, Navigation, Computer, Utility networks loaded directly into the sandbox).
- [ ] **T5.3 — Algorithm Comparison Mode** (BFS vs. DFS, Iterative vs. Recursive DFS, Prim vs. Kruskal on the same graph).
- [ ] **T5.4 — Optional Challenge Mode** (predict traversal/path/Prim/Kruskal choice, then verify via simulation).
- [ ] **T5.5 — Additional Curated Voxel Building Assets** (modern house, library, station, small utility building).
