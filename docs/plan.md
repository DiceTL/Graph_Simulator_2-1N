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
User Action (Canvas Click / Menu / Shortcut)
  └─> AppStore.dispatch(Command)
        ├─> Guard: reject if simulation.active === true (emit lock hint)
        ├─> Validate against pure GraphModel invariants (reject with reason if invalid)
        ├─> Apply pure transition -> new immutable GraphState
        ├─> Push inverse/snapshot onto Undo stack (clear Redo stack)
        └─> Notify subscribers:
              ├─> RoadRouter.recompute(graph) -> WorldSceneManager.syncWorld()
              ├─> Representations (Matrix / List) recompute via memoized selectors
              └─> CodeGen ("Your Graph as C") recomputes via memoized selector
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
| **Domain Unit Tests** | `npm test` (Vitest) | Simple-graph invariants, stable IDs & non-recycled labels, directed/undirected conversion, deterministic tie-breaking, all 6 algorithm outputs (including disconnected graphs & edge cases), exact step-back snapshot equivalence, `Your Graph as C` output, and deterministic road routing. |
| **Schema Contract Tests** | `npm test` (Ajv vs. `schemas/`) | Serialized projects and emitted execution event streams strictly validate against `schemas/project.schema.json` and `schemas/execution-event.schema.json`. |
| **C/WASM Parity Tests** | `npm test` (Vitest) | Identical input graphs produce identical event streams from C/WASM and reference expectations. |
| **Desktop E2E Tests** | `npm run test:e2e` (Playwright) | Empty-world onboarding, place/connect/move/delete, Matrix/List bidirectional highlight, algorithm setup + editing lock + Play/Pause/Prev/Next + history click, shortcut suppression while typing, JSON save/reload roundtrip. |
| **Visual & Performance Checklist** | Manual desktop inspection (integrated GPU target) | Camera angle spike (ADR-002), clean road-to-building connections, unambiguous crossings/overpasses, single consistent vertex label per building, exact state-legend color/shape parity, ~85–90% open viewport, smooth pan/zoom & reduced-effects mode. |

---

## 5. Phased Implementation Roadmap

Aligned directly with the product priorities (details and checkable items live in [tasks.md](./tasks.md)):

- **Slice 0 — Thin Vertical Slice (Scaffolding & Proof of Architecture):** Vite/TS/React/Three.js setup, pure graph model, minimal flat diorama with 2 varied voxel buildings + 1 auto-routed road + live Matrix/List output + Vitest harness, plus GitHub Actions CI and Vercel static deployment config (`T0.3`).
- **Phase 1 — World & Graph Foundations:** Fixed-camera pan/zoom spike (ADR-002), 6 curated voxel buildings, full Build toolbox (Place, Build Road, Select, Move with live road update, Edit, Erase), simple-graph guards, Directed/Undirected conversion modal, Weighted `1`–`99` / Unweighted modes, Undo/Redo, and Matrix/List tabs with bidirectional highlighting.
- **Phase 2 — First Algorithm Simulations (BFS & DFS):** Execution event & deterministic step-snapshot engine, BFS + Iterative DFS + Recursive DFS (with C line sync & `Your Graph as C`), bottom Simulation Controller + collapsible corrected State Legend, Editing Lock, NPC walking + distinct repositioning, state rings/beacons/road pulses, and Runtime State + clickable Execution History.
- **Phase 3 — Weighted Algorithms & C/WASM Parity:** Dijkstra (with contextual distance badges & `∞`), Prim (cut candidates & component warning), Kruskal (sorted edges, cycle rejection with `×`, connected components/forest, edge-focused visual treatment), C11-to-WASM compilation & parity verification.
- **Phase 4 — Visual/Interaction Polish & Persistence:** Overpass/crossing refinement, camera & speed calibration, tooltips/contextual menus/shortcuts, progressive onboarding, JSON Save/Load/Export/Import, World utilities (Random Graph, Auto Arrange, Grid, Clear), and Reduced Effects performance mode.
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
