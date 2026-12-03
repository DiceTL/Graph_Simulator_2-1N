# Graph World — Technical Implementation Plan

> **Status:** Accepted (authoritative; subsequent changes follow Change Control in `docs/constitution.md`).
>
> **Owns:** Concrete technology stack, frontend framework/routing/state design, repository layout, core module interfaces, data flow, C/WASM code-sync approach, verification/testing strategy, and phased rollout plan.
>
> **Related owning docs:** Architecture & boundaries in [system-design.md](./system-design.md); data schemas & invariants in [data-model.md](./data-model.md); open architectural choices in [decisions.md](./decisions.md); ordered work items in [tasks.md](./tasks.md).

---

## 1. Proposed Technology Stack

> Choices marked `[Assumption]` are concrete recommendations chosen to optimize type safety, clean Three.js decoupling, fast builds, and easy testing; confirm or swap via [decisions.md](./decisions.md) when accepting the baseline.

| Layer | Selection | Status | Rationale / Trade-off |
|---|---|---|---|
| **Language** | TypeScript (strict mode) | `[Assumption]` | Enforces graph invariants and execution event contracts at compile time. |
| **Build Tool** | Vite | `[Assumption]` | Instant HMR, clean ES module bundling, first-class `.wasm` asset handling. |
| **UI Framework** | React 19 | `[Assumption]` | Declarative HUD overlays (Top Bar, Toolbox, Inspector tabs, Simulation Controller, dialogs) with minimal boilerplate. No multi-page router needed (single-workspace SPA). |
| **State Management** | Zustand (thin store wrapping pure domain reducers + command history) | `[Assumption]` | Fine-grained selector subscriptions prevent HUD updates from triggering unnecessary 3D scene rebuilds. |
| **3D Renderer** | **Three.js** (vanilla imperative `WorldSceneManager` + procedural voxel `AssetRegistry`) | Accepted (ADR-003, ADR-008) | Keeps 3D rendering cleanly isolated from React reconciliation, guarantees exact footprints/entrance anchors via procedural builders, and allows optional `.glb` overrides later. |
| **Sound Effects** | **Web Audio API** procedural synthesizer (`SoundEngine`) | Accepted (ADR-009) | Zero external audio asset files, zero latency, musical pitch variation, and instant Mute toggle. |
| **Styling** | CSS Modules + CSS custom properties (`design-system.md` tokens) | `[Assumption]` | Lightweight, zero runtime CSS overhead, clean alignment with design tokens. |
| **Algorithm Engine (Target)** | **C (C11)** compiled to WebAssembly via Emscripten | Confirmed direction (ADR-004) | Executes genuine C implementations in-browser with deterministic event emission. |
| **Algorithm Engine (Interim)** | Pure TypeScript reference implementation behind identical `AlgorithmEngine` interface | `[Assumption — ADR-004]` | Unblocks Phase 2–3 UI/NPC iteration early while maintaining 100% schema compatibility until C/WASM builds land. |
| **Schema Validation** | Ajv (JSON Schema Draft 2020-12) | `[Assumption]` | Validates exported/imported project JSON and contract tests directly against `schemas/*.json`. |
| **Unit & Contract Tests** | Vitest | `[Assumption]` | Fast native Vite integration for pure graph, routing, algorithm, and schema tests. |
| **E2E & Visual Smoke Tests** | Playwright | `[Assumption]` | Verifies interactive flows, keyboard shortcuts, editing lock, and desktop viewport framing in Chromium. |

---

## 2. Repository Layout

```text
Graph_Simulator_2-1N/
├── AGENTS.md                        # Short operational contract for coding agents
├── docs/                            # Canonical documentation hierarchy
│   ├── constitution.md
│   ├── spec.md
│   ├── ux-design.md
│   ├── design-system.md
│   ├── system-design.md
│   ├── plan.md
│   ├── data-model.md
│   ├── decisions.md
│   ├── tasks.md
│   └── references/
│       ├── README.md
│       └── warm-town-reference.webp
├── schemas/                         # Machine-readable JSON Schemas
│   ├── project.schema.json
│   └── execution-event.schema.json
├── src/
│   ├── core/                        # Zero Three.js / zero React dependencies
│   │   ├── graph/                   # Graph model, invariants, deterministic ordering, mode conversion
│   │   ├── routing/                 # Obstacle-avoiding road router & crossing/overpass detector
│   │   ├── algorithms/              # AlgorithmEngine interface, TS prototype adapter, WASM adapter
│   │   ├── timeline/                # ExecutionEvent timeline & deterministic StepSnapshot builder
│   │   ├── codegen/                 # "Your Graph as C" generator & C source metadata/line maps
│   │   └── persistence/             # JSON serializer/deserializer + Ajv schema validation
│   ├── c-algorithms/                # Real C11 implementations (bfs.c, dfs.c, dijkstra.c, prim.c, kruskal.c, bridge.c)
│   ├── audio/                       # Procedural Web Audio API SoundEngine & mute preference
│   ├── renderer/                    # Three.js WorldSceneManager, camera controller, procedural AssetRegistry (buildings/NPC/foliage), road meshes, overlays
│   ├── state/                       # Zustand store, undo/redo command stack, editing lock guard
│   ├── ui/                          # React HUD components
│   │   ├── top-bar/
│   │   ├── toolbox/
│   │   ├── inspector/               # Code, Matrix, List, State + Execution History tabs
│   │   ├── simulation/              # Bottom Simulation Controller + collapsible State Legend
│   │   ├── menus/                   # Contextual Building/Road popovers & Mode Conversion modal
│   │   └── onboarding/              # Contextual non-blocking prompts & toast feedback
│   ├── styles/                      # tokens.css (from design-system.md) & global base styles
│   └── main.tsx
├── tests/
│   ├── unit/                        # Graph, invariants, routing, algorithms, step-back, codegen
│   ├── contracts/                   # JSON Schema validation tests (project + execution events)
│   └── e2e/                         # Playwright desktop workflow tests
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## 3. Core Interfaces & Data Flow

Exact entity shapes and validation rules live in [data-model.md](./data-model.md) and `schemas/`. Core module boundaries:

### 3.1 Undoable Command & Editing-Lock Flow
```text
User Action (Canvas Click / Menu / Shortcut — Q/E Rotation, Drag, Connect, etc.)
  └─> AppStore.dispatch(Command)   // Transient preview state (Place/Move ghost) never mutates GraphData until valid confirm
        ├─> Guard: reject if simulation.active === true (emit lock hint)
        ├─> Validate against pure GraphModel invariants + OBB/SAT spatial bounds (reject with reason if invalid)
        ├─> Apply pure transition -> new immutable GraphState (Add/Move/Rotate/Rename/Style/Remove Vertex; Add/Edit/Remove Edge)
        ├─> Push inverse/snapshot onto Undo stack (clear Redo stack)
        └─> Notify subscribers:
              ├─> RoadRouter.recompute(graph) -> WorldSceneManager.syncWorld() (updates road_pavement, road_edge_markers, RoadNetworkIndex)
              ├─> Representations (Matrix / List) recompute via memoized selectors
              └─> CodeGen ("Your Graph as C") recomputes via memoized selector
```

### 3.1b Proposed Phase 1 Routing, Orientation, Edge-Identity & Preview Contracts

> `[Proposed Implementation Contracts — Pending T1.3a Visual Prototype Gate & T1.7 Schema Freeze]` Exact field names may be refined during implementation while preserving all invariants in [data-model.md](./data-model.md), ADR-005, ADR-011, and ADR-012.

```ts
// Pending ADR-011 prototype gate (T1.3a); do not freeze in schemas/project.schema.json until T1.7.
export type BuildingOrientation = 0 | 45 | 90 | 135 | 180 | 225 | 270 | 315;

export interface TileEdgeRecord {
  readonly edgeId: string;
  readonly sourceId: string;
  readonly targetId: string;
  readonly entryDir: number | null;
  readonly exitDir: number | null;
  readonly laneOffset: number;
  readonly elevationLayer: 'ground' | 'overpass';
}

export interface CellCrossingInfo {
  readonly cellKey: string;
  readonly upperAxis: 'ew' | 'ns';
  readonly upperEdgeIds: readonly string[];
  readonly lowerEdgeIds: readonly string[];
}

/** Read-only derived renderer index preserving edge identity over shared pavement (ADR-012). */
export interface RoadNetworkIndex {
  readonly tileToEdges: ReadonlyMap<string, readonly TileEdgeRecord[]>;
  readonly crossings: ReadonlyMap<string, CellCrossingInfo>;
  readonly routesByEdgeId: ReadonlyMap<string, RoutedRoad>;
}

export interface PlacementValidationResult {
  readonly valid: boolean;
  readonly reasonCode:
    | 'OK'
    | 'OUT_OF_BOUNDS'
    | 'BUILDING_OVERLAP'
    | 'ROAD_OVERLAP'
    | 'FORECOURT_CONFLICT'
    | 'INSUFFICIENT_CLEARANCE';
  readonly message: string;
  readonly centerInsideCells: readonly GridCell[];
  readonly intersectingCells: readonly GridCell[];
}

export interface PlacementPreviewState {
  readonly mode: 'none' | 'place' | 'move';
  readonly movingVertexId: string | null;
  readonly buildingStyleId: string;
  readonly snappedPosition: Point2D;
  readonly orientation: BuildingOrientation;
  readonly validation: PlacementValidationResult;
  /** Lightweight incident route preview populated only in 'move' mode on snapped cell/orientation change. */
  readonly previewRoutes: readonly RoutedRoad[];
}

// Accepted Production Octilinear Contracts (T1.3d / ADR-005 / ADR-007)
// Derived-only contracts (zero persisted schema changes); replaces RoutedRoadNetwork/RoadRouter in T1.3d
// while preserving T1.4a picking/highlighting semantics (resolveRoadPickFromHits, formatEdgeLabel, disposeRoadGroup).
export type RouteStatus = 'nominal' | 'narrowed' | 'grade_separated' | 'unresolved_capacity';

export interface OctilinearRouteContract {
  readonly edgeId: string;
  readonly sourceId: string;
  readonly targetId: string;
  readonly status: RouteStatus;
  readonly waypoints: readonly Point2D[];
  readonly totalWidth: number;
  readonly minSegmentClearance: number;
}

export interface CrossingZoneContract {
  readonly id: string;
  readonly center: Point2D;
  readonly groundBundleKeys: readonly string[];    // max 3 at-grade bundles
  readonly elevatedBundleKeys: readonly string[];  // Level 1 (0.66u) / Level 2 (1.44u) 3D-clear overpasses
}
```

### 3.2 `AlgorithmEngine` Interface (C/WASM & Prototype Parity)
```ts
export interface AlgorithmRunRequest {
  algorithm: 'bfs' | 'dfs_iterative' | 'dfs_recursive' | 'dijkstra' | 'prim' | 'kruskal';
  graph: FrozenGraphSnapshot; // stable IDs mapped to deterministic 0..N-1 indices
  startVertexId?: string;     // required for all except Kruskal
}

export interface AlgorithmRunResult {
  engineSource: 'c-wasm' | 'ts-prototype';
  algorithm: AlgorithmRunRequest['algorithm'];
  events: ExecutionEvent[];   // conforms to schemas/execution-event.schema.json
  steps: ExecutionStepSnapshot[]; // deterministic O(1) state per step index
  summary: RunSummary;        // traversal order, distances, MST/forest total weight, notes
}

export interface AlgorithmEngine {
  readonly source: 'c-wasm' | 'ts-prototype';
  run(request: AlgorithmRunRequest): Promise<AlgorithmRunResult>;
}
```

### 3.3 C Code Synchronization & `Your Graph as C`
- **Generic Algorithm C Source:** Each algorithm stores a canonical, cleanly formatted C11 source file under `src/c-algorithms/` with named **line anchors** (e.g., `/* @step:bfs_enqueue */`) parsed at build time into a `{ stepTag -> lineNumber }` map. Both the C/WASM emitter and any prototype engine emit matching `codeLine` / `stepTag` references so the Code tab highlights the exact executing C statement and its concise explanation.
- **Stable ID → C Array Index Mapping:** Vertices are sorted deterministically by `createdAtSeq` (see [data-model.md](./data-model.md)) to produce dense indices `0..N-1`, with a `labels[i]` lookup table displayed clearly in `Your Graph as C`.
- **`Your Graph as C` Generator:** Emits clean, readable C construction calls matching active `directed` and `weighted` settings:
  - Unweighted: `addEdge("A", "B");` (or `addDirectedEdge("A", "B");`)
  - Weighted: `addEdge("A", "B", 5);` (or `addDirectedEdge("A", "B", 5);`)

---

## 4. Verification & Testing Strategy

Every feature must be verified at the appropriate layer before marking tasks complete in [tasks.md](./tasks.md):

| Verification Layer | Tool / Method | What It Proves |
|---|---|---|
| **Domain Unit Tests** | `npm test` (Vitest) | Simple-graph invariants (including unlimited degree & rotation), stable IDs & non-recycled labels, directed/undirected conversion, deterministic tie-breaking, holistic 4-port assignment & relationship-aware routing across shuffled edge orders, bounded forecourt sizing, non-incident crossing/overpass ownership (no `t_junction` bypass), OBB/SAT rotated-footprint validation, ambiguity-aware label formatting (`A – B \| 5`, `A → B \| 5`, no `↔`), shared-tile edge indexing, all 6 algorithm outputs, exact step-back snapshot equivalence, and `Your Graph as C` output. *(`T1.3d` Accepted: 1:1 octilinear route mapping, zero non-reciprocal merging, edge+vertex creation-order determinism, `B3` rotation-invariant perimeters, `<= 3` Crossing Zone cap, 2-tier 3D overpass clearance, `unresolved_capacity` diagnostics, `L2` zero-overlap/zero-intrusion placement, GPU disposal.)* |
| **Schema Contract Tests** | `npm test` (Ajv vs. `schemas/`) | Serialized projects (including finalized `Vertex.orientation` and `alwaysShowFullEdgeLabels` at `T1.7`) and emitted execution event streams strictly validate against `schemas/project.schema.json` and `schemas/execution-event.schema.json`. |
| **C/WASM Parity Tests** | `npm test` (Vitest — *planned `T3.4`*) | Identical input graphs produce identical event streams from C/WASM and reference expectations. *(Note: `npm run build:wasm` is not yet configured in `package.json`.)* |
| **Desktop E2E Tests** | Playwright (*planned `T4.2` — not yet configured in `package.json`*) | Empty-world onboarding, natural-material place/move preview with live `Q`/`E` rotation & invalid-placement rejection, road selection & shared-tile disambiguation, Matrix/List bidirectional highlight, algorithm setup + editing lock + Play/Pause/Prev/Next + history click, shortcut suppression while typing, JSON save/reload roundtrip. *(Current configured scripts in `package.json`: `dev`, `build`, `typecheck`, `lint`, `test`, `test:watch`.)* |
| **Visual & Performance Checklist** | Manual desktop inspection (Chrome Stable, integrated GPU target) | Camera angle spike (ADR-002), eight-orientation visual prototype gate on `timber_house` & `bakery_shop` (`T1.3a` / ADR-011), `T1.3d` `W3/B3/L2` inspection + movement-preview profiling and interaction-latency benchmark across `k6`, `k33`, `star_k1_9`, `star_k1_12`, `congested_fallback`, `town12` (addressing `T1.3c` `237.2–241.2 ms` dense-fixture synchronous routing times), single consistent vertex label per building, `L2` non-overlapping road labels, exact state-legend color/shape parity, ~85–90% open viewport, smooth pan/zoom, and Phase 4 stage-grouped construction + `Reduced Effects` mode. |

---

## 5. Phased Implementation Roadmap

Aligned directly with the product priorities (details and checkable items live in [tasks.md](./tasks.md)):

- **Slice 0 — Thin Vertical Slice (Scaffolding & Proof of Architecture):** Vite/TS/React/Three.js setup, pure graph model, minimal flat diorama with 2 varied voxel buildings + 1 auto-routed road + live Matrix/List output + Vitest harness, plus GitHub Actions CI and Vercel static deployment config (`T0.3`).
- **Phase 1 — World & Graph Foundations:** Fixed-camera pan/zoom spike (ADR-002), 6 curated voxel buildings (`T1.1`), initial orthogonal road routing (`T1.3`), eight-orientation visual prototype gate (`T1.3a` / ADR-011), multi-port intelligent routing (`T1.3b`), isolated octilinear experimental prototype (`T1.3c`, visually accepted at `W3/B3/L2`), persistent edge identity + 3-layer road renderer (`T1.4a` / ADR-012), full Desktop HUD + natural-material placement/movement previews with live `Q`/`E` rotation + contextual menus + Undo/Redo (`T1.4b`), Approved Change Control → Production Octilinear Routing Migration (`T1.3d`), safe Directed/Undirected conversion + Weighted `1`–`99` + `Always Show Full Edge Labels` setting (`T1.5`), Right Inspector Rail with bidirectional Matrix/List route highlighting (`T1.6`), and `project.schema.json` review/freeze (`T1.7`).
- **Phase 2 — First Algorithm Simulations (BFS & DFS):** Execution event & deterministic step-snapshot engine, BFS + Iterative DFS + Recursive DFS (with C line sync & `Your Graph as C`), bottom Simulation Controller + collapsible corrected State Legend, Editing Lock, NPC walking + distinct repositioning, state rings/beacons + algorithm road pulses reusing `road_highlights`, and Runtime State + clickable Execution History.
- **Phase 3 — Weighted Algorithms & C/WASM Parity:** Dijkstra (with contextual distance badges & `∞`), Prim (cut candidates & component warning), Kruskal (sorted edges, cycle rejection with `×`, connected components/forest, edge-focused visual treatment reusing `road_highlights`), C11-to-WASM compilation & parity verification.
- **Phase 4 — Visual/Interaction Polish & Persistence:** Overpass/crossing refinement, camera & speed calibration, tooltips/contextual menus/shortcuts, progressive onboarding, JSON Save/Load/Export/Import (preserving orientation), World utilities (Random Graph, Auto Arrange, Grid, Clear), keyed scene reconciliation + deferred stage-grouped layer-by-layer building construction animation (+ optional road formation), and Reduced Effects performance mode.
- **Phase 5 — Optional Learning Enhancements (Backlog):** On-demand Graph Analysis panel, editable Scenario Templates, Algorithm Comparison mode, optional Challenge mode, and extra building skins.

---

## 6. CI/CD & Vercel Deployment (ADR-010)

- **Continuous Integration (GitHub Actions — `.github/workflows/ci.yml`):**
  - Runs on every push to `main` and every pull request: `npm ci`, `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build`.
  - Starting at `T3.4`, adds an Emscripten (`emsdk`) parity job that compiles `src/c-algorithms/` via `npm run build:wasm` and fails CI if the committed `.wasm` artifact is out of sync or parity tests fail.
- **Continuous Deployment (Vercel Static SPA):**
  - Connected via standard Vercel Git integration (`npm run build` → `dist/`), providing automatic preview URLs per PR and production deploys on `main`.
  - Include `vercel.json` ensuring `.wasm` assets are served with `Content-Type: application/wasm` and clean static SPA fallback headers.
  - Compiled `.wasm` artifacts (~20–50 KB) are committed so Vercel builds stay fast (~20–30s) without requiring Emscripten on Vercel's build image.
