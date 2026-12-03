# Graph World — System Design & Architecture

> **Status:** Accepted (authoritative; subsequent changes follow Change Control in `docs/constitution.md`).
>
> **Owns:** System architecture, component boundaries and responsibilities, communication patterns, trust boundaries, failure modes, integrations, and performance/fallback architecture.
>
> **Related owning docs:** Concrete stack & repo layout in [plan.md](./plan.md); exact schemas & invariants in [data-model.md](./data-model.md); architectural decision records in [decisions.md](./decisions.md).

---

## 1. Architectural Principles

1. **Strict Graph-vs-Renderer Decoupling (ADR-001):** The logical **Shared Graph Model** is pure TypeScript/data with zero imports from Three.js or DOM/React. Moving a building updates its 2D ground coordinates and triggers road re-routing, never mutating graph topology.
2. **Deterministic Event-Driven Simulation:** The **Algorithm Engine** consumes an immutable snapshot of the graph and emits a finite, ordered **Execution Timeline** of events + deterministic step snapshots. All visualizers (World Renderer, NPC Controller, Code Viewer, Runtime Inspector) subscribe purely to the active step index—making `Previous Step`, timeline scrubbing, and history clicks O(1) exact reconstructions.
3. **Language-Agnostic Event Boundary (ADR-004):** Visualizers never inspect C memory or JS algorithm internals directly. Both the preferred compiled **C/WebAssembly** runtime and any interim TypeScript prototype engine implement the exact same `AlgorithmEngine` event contract (`schemas/execution-event.schema.json`).
4. **2D Logical World Projected into 3D:** Vertices live on a 2D logical ground plane `(x, y)` (mapped to Three.js `(x, 0, z)`). Camera elevation and yaw are locked; users pan and zoom only (ADR-002).

---

## 2. High-Level Component Architecture

```mermaid
flowchart LR
    UI["UI Shell & Graph Editor (Top Bar, Toolbox, Contextual Menus)"]
    Store["Application State & Undo/Redo Store"]
    Graph["Shared Graph Model (Pure Data + Invariants)"]
    Persist["Project Persistence (JSON Save/Load + Validation)"]
    Router["Deterministic Road Routing System"]
    Engine["Algorithm Engine (C/WASM Target or Prototype Adapter)"]
    Events["Execution Event & Timeline Controller"]
    Renderer["Three.js World Renderer (Terrain, Buildings, Roads, Labels, FX)"]
    NPC["NPC Controller (Walk + Reposition)"]
    Rep["Graph Representation Viewer (Matrix & List)"]
    Code["C Code Viewer & Graph-as-C Generator"]
    State["Runtime State & History Inspector"]
    Audio["Sound Engine (Web Audio API)"]

    UI --> Store
    Store --> Graph
    Store --> Persist
    Persist --> Graph
    Graph --> Router
    Graph --> Rep
    Graph --> Code
    Graph --> Engine
    Router --> Renderer
    Graph --> Renderer
    Engine --> Events
    Events --> Renderer
    Events --> NPC
    Events --> Code
    Events --> State
    Events --> Audio
    Store --> Audio
    NPC --> Renderer
    Rep -. "Bidirectional Highlight" .-> Renderer
```

### Component Responsibilities (12 Core Components)

| Component | Responsibility | Strict Boundary |
|---|---|---|
| **1. Shared Graph Model** | Holds vertices, edges, stable IDs, labels, weights, graph-wide settings, simple-graph invariants, and deterministic neighbor ordering. | Pure logic; zero Three.js, DOM, or React dependencies. |
| **2. World Renderer** | Projects logical 2D positions and discrete orientations (`ADR-011`) into the Three.js voxel scene via a swappable `AssetRegistry` (procedural voxel builders by default, optional `.glb` overrides per ADR-008). Organizes road rendering into three decoupled layers (`ADR-012`): (a) `road_pavement` (shared deduplicated tiles, bounded forecourts, thresholds/driveways, raised overpasses), (b) `road_edge_markers` (per-edge arrows, ambiguity-aware signposts, and per-edge invisible picking strips), and (c) `road_highlights` (lightweight per-edge route highlight ribbons reused across hover/selection and Phase 2–3 algorithms). Maintains a read-only derived `RoadNetworkIndex` for persistent edge identity and layered raycasting, manages transient natural-material placement/movement `previewGroup` rendering (`T1.4b`), and uses keyed scene reconciliation (Phase 4 `T4.2`) for non-blocking construction animations. *`ADR-005` / `ADR-007` / `ADR-011` / `ADR-012` Accepted:* Under `T1.3d` (`W3/B3/L2`), applies uniform `2.6/3.0` wrapper scaling to buildings (`roofTopY * 2.6/3.0` for labels and highlight rings), renders independent octilinear segments, active-only lot connectors, octagonal Crossing Zone pads (`<= 3` routes), 2-tier 3D-clear overpasses (`0.66u`/`1.44u`), non-overlapping under-bridge shadows strictly below markings/curbs, and `L2` signposts while preserving `T1.4a` picking and `road_highlights`. | Read-only consumer of Graph, Road routes, Selection, Preview state, and active Execution Step. Never owns or duplicates graph truth. |
| **3. Graph Editor** | Translates canvas pointer/keyboard actions into validated commands (place, select, move, rotate, connect, rename, change style, erase, mode-switch confirmation), manages transient placement/movement preview state (including live `Q`/`E` rotation and snapped-cell Move route previews without touching `GraphData` on invalid/cancelled edits), implements deterministic shared-tile edge disambiguation, and enforces editing lock during simulation. *`ADR-007` / `ADR-011` Accepted:* Under `T1.3d`, preserves `T1.4b`'s `5×5` grid-cell visual placement indicator while validating against actual `B3` collision/clearance geometry (`2.6u` runtime footprint, `1.9u` lot inner clearance / `2.0u` attachment boundary, non-incident octilinear segments), keeps `Q`/`E` rotation purely aesthetic (zero re-routing), and handles failed final route computation without corrupting `GraphData` or Undo/Redo history. | Mutates graph strictly through Store commands (ensuring Undo/Redo integrity). |
| **4. Road Routing System** | Deterministically computes obstacle-free road routes across buildings' four local access sides/zones (rotating to cardinal or diagonal world-space directions, with multiple frontage slots/approaches organized by bounded forecourts; unlimited logical degree per ADR-005), holistically distributing incident edges per vertex, sizing bounded shared-node frontage forecourts (cardinal `1×1`–`3×1`/`3×2`; diagonal beveled aprons), enforcing relationship-aware sharing costs (concentrating sharing near shared endpoints while penalizing unrelated sharing), tracking full crossing ownership (`upperEdgeIds` / `lowerEdgeIds`) for detour/overpass resolution, and validating exact rotated-footprint occupancy via OBB/SAT (`ADR-011`). *`ADR-005` Accepted:* Replaced in `T1.3d` by 8-direction octilinear routing on a `0.50u` lattice (`W3 = 0.60u` envelope, metric clearance), strict 1:1 non-merging routes (separate opposing lanes for reciprocal pairs), geometry-only canonical ordering (edge+vertex order independent), rotation-invariant adaptive perimeters, Crossing Zones (`<= 3` bundles) + bounded detours + 2-tier 3D-clear overpasses, and honest `unresolved_capacity` diagnostics. | Pure geometric computation over 2D footprints + graph topology; repeatable and independent of edge-array and vertex-creation order. |
| **5. Algorithm Engine** | Executes BFS, Iterative DFS, Recursive DFS, Dijkstra, Prim, and Kruskal on a frozen graph snapshot and emits canonical execution events + C source line references. | Runs identically via C/WASM or interim adapter; isolated from UI/Three.js. |
| **6. Execution Event System** | Stores the complete ordered step sequence and precomputed deterministic step snapshots; drives playback clock (`Play`, `Pause`, `Step`, `Restart`, speed multiplier, history jump). | Single timeline clock; guarantees deterministic step-back without reversing animations. |
| **7. NPC Controller** | Computes NPC position, facing, walking animation along routed road polylines on valid edge traversals, and distinct fade/reappear repositioning on non-edge jumps or illegal reverse backtracks. | Strictly obeys execution events and road direction; never invents paths; restrained/idle on Kruskal. |
| **8. Code Viewer** | Renders Generic C algorithm code, highlights the active line from the current event with line explanations, and generates `Your Graph as C` matching live graph settings. | Read-only consumer of Graph Model + Execution Event System. |
| **9. Graph Representation Viewer** | Derives live Adjacency Matrix and Adjacency List in deterministic vertex order; relays hover/click highlights to the World Renderer. | Pure derived projection of Shared Graph Model. |
| **10. Runtime Inspector** | Displays live algorithm-specific structures (queue, stack/call stack, distances/predecessors/PQ, Prim cut candidates, Kruskal sorted edges & components) and clickable Execution History. | Pure derived view of active Execution Step snapshot. |
| **11. Project Persistence** | Serializes/deserializes projects to/from validated JSON (`schemas/project.schema.json`), preserving stable IDs, labels, building styles, positions, and settings; manages local autosave/export/import. | Validates external JSON against schema before touching active state. |
| **12. Sound Engine** | Synthesizes subtle tactile Web Audio API cues for graph-editing actions and simulation events (ADR-009) while honoring Mute state and browser autoplay unlock. | Pure side-effect subscriber; failure or muted state never blocks editing or simulation. |

---

## 3. Communication Patterns & Execution Flow

```mermaid
sequenceDiagram
    participant User
    participant Editor as "Graph Editor / Controller"
    participant Graph as "Shared Graph Model"
    participant Engine as "Algorithm Engine (C/WASM)"
    participant Timeline as "Execution Event System"
    participant World as "Renderer + NPC + Inspector"

    User->>Editor: Select Algorithm & Start Vertex -> Play
    Editor->>Editor: Activate Editing Lock
    Editor->>Graph: Freeze Read-Only Graph Snapshot
    Graph->>Engine: Serialize Stable IDs -> Indexed Graph Input
    Engine-->>Timeline: Emit Ordered Execution Events + Step Snapshots
    loop Per Playback Tick or Manual Step
        Timeline->>World: Publish Step N Snapshot (Vertex/Edge States, C Line, Structures, NPC Target)
        World-->>User: Render Road Pulse / NPC Walk or Reposition / Highlight C Line & State
    end
    User->>Timeline: Click Previous Step or History Item K
    Timeline->>World: Publish Exact Snapshot K (Zero Animation Reversal)
    User->>Editor: Click Reset / Exit Simulation
    Editor->>Editor: Release Editing Lock & Clear Overlays
```

---

## 4. Integrations & External Boundaries

- **WebAssembly (C Algorithm Module — ADR-004):** Browser loads a compiled `.wasm` bundle built from `src/c-algorithms/`. Communication crosses a minimal typed boundary: serialized graph input (vertex count, directed/weighted flags, deterministic index map, edge list, start vertex index) in → structured event buffer out.
- **Browser Storage & File APIs:** Local persistence (`localStorage` / IndexedDB `[Assumption]`) for draft recovery plus standard File Download / FileReader APIs for `.json` project export/import and optional PNG canvas screenshot export.
- **Zero Backend Dependency (v1):** Entire application runs client-side in the browser with no external network API calls required after static asset load.

---

## 5. Trust & Safety Boundaries

| Boundary | Threat / Risk | Mitigation |
|---|---|---|
| **Imported Project JSON** | Malformed files, negative/fractional/out-of-range weights, duplicate labels, self-loops, parallel edges, unknown building styles, or XSS payloads in project/vertex names. | Validate strictly against `schemas/project.schema.json` + graph invariant validator before loading; render all labels as plain text (never `innerHTML`); fall back safely to default style if an asset ID is unknown. |
| **C / WASM Execution** | Memory safety errors, infinite loops on cyclic graphs, or WASM load failure in restricted environments. | Only curated, pre-compiled project C algorithms run (zero arbitrary user C execution in v1); bound maximum event count per run; catch WASM initialization failures and surface a clear status/fallback. |
| **Simulation vs. Graph Mutation** | User edits graph mid-run, corrupting step indices or invalidating references. | Enforce hard editing lock in the command dispatcher (not just disabled UI buttons) whenever simulation state is active. |

---

## 6. Failure Modes & Resilience

| Failure Mode | Detection | Recovery / Fallback |
|---|---|---|
| **Road router cannot find crossing-free flat path** | Grid/obstacle pathfinder detects unavoidable segment intersection between vertex-disjoint edges. | Promote upper crossing edge(s) to a raised **miniature overpass** with vertical clearance, shadow, and explicit `upperEdgeIds`/`lowerEdgeIds` ownership (ADR-005); disallow turning onto/off overpass cells and check crossing state independently of `four_way` tile classification so a `t_junction` never bypasses overpass rendering. *`T1.3d` Accepted:* Allow up to `3` routes in a flat Crossing Zone; beyond `3` or tight span, try bounded ground detour (`<= 1.15×`), then allocate Level 1/2 3D-clear overpass (`0.66u`/`1.44u`), or flag `'unresolved_capacity'` honestly without merging or hiding edges. |
| **Building forecourt constrained by nearby structures or high degree (`> 4` edges)** | Space check detects adjacent building footprint or board edge blocking `2×1`/`3×1` expansion. | Gracefully clamp forecourt size to available cells (`2×1` or `1×1`) and spill excess incident edges to other local access sides/zones, frontage slots, and nearby organized secondary corridors—**never** reject a valid logical graph edge. *`T1.3d` Accepted:* Adaptive rotation-invariant perimeter escalates to `0.50u` lattice spacing and expanded active sides without emitting ring roads or capping degree. |
| **Interactive Move-preview routing latency (`T1.3d` Risk)** | `T1.3c` fixture benchmarks measured `237.2 ms` (`k6`) and `241.2 ms` (`congested_fallback`) synchronous routing under `W3/B3/L2`; `useGraphStore.ts` currently calls `computeRoadNetwork` inside both `validateBuildingPlacement` and `computeMovePreviewRoutes` on snapped-cell changes. | Profile the full movement-preview path, selectively invalidate and recompute only routes affected by the moved building (never preserving a stale route that collides or violates clearance), preserve deterministic full-network routing on committed drop, handle failed final route computation without corrupting `GraphData`/Undo history, and measure against a defined interaction-latency budget. |
| **Diagonal orientation visual prototype fails quality bar (`ADR-011`)** | Phase 1 spike (`T1.3a`) finds unacceptable outline shimmer, driveway Z-fighting, or readability loss on `timber_house`/`bakery_shop` at `45°/135°/315°`. | Record spike findings in `docs/decisions.md` (ADR-011) and fall back cleanly to 4 cardinal orientations (`0°/90°/180°/270°`) prior to `T1.7` schema freeze without changing the discrete orientation architecture. |
| **WebGL context lost (`webglcontextlost`)** | Canvas event listener fires. | Pause simulation, display non-destructive recovery banner, rebuild scene from pure Graph Model on `webglcontextrestored` (zero graph data loss). |
| **Low FPS on integrated GPU** | Frame-time monitoring or user preference. | Support **Reduced Effects** mode (disables soft shadows, pulse bloom/glow, and ambient foliage sway); render on-demand during idle editing rather than spinning a 60fps loop continuously. |
| **WASM module fails to instantiate** | Promise rejection during engine bootstrap. | Surface a transparent badge noting fallback to the event-compatible TypeScript prototype engine (ADR-004) so learning remains uninterrupted. |
| **Incompatible algorithm or invalid edit** | Pre-execution compatibility check / graph invariant validator. | Reject operation without mutating state and show clear contextual explanation (never silent failure). |

---

## 7. Performance Architecture (Desktop Integrated GPUs)

- **Shared geometries & materials:** Cache voxel building meshes, curb segments, road tiles, signposts, and perimeter trees (`InstancedMesh` for repeated perimeter foliage, curbs, and ground grid).
- **Restrained shadows:** Single directional sunlight shadow map with tight frustum around the diorama board; disable dynamic shadow casting on small decals, labels, and pulses.
- **Decoupled overlay & preview updates:** Isolate hover/selection/algorithm edge highlights into `road_highlights` and placement/movement ghosts into `previewGroup` (caching one building preview per `buildingStyleId` and throttling Move route previews to snapped cell/orientation changes; `T1.3d` profiling the movement-preview path and selectively invalidating/recomputing affected routes during drag without preserving stale colliding routes, then running deterministic full-network routing on commit) so pointer movement never rebuilds shared road pavement or re-uploads signpost textures.
- **Demand-driven rendering:** In idle editing mode, re-render the Three.js frame only on camera pan/zoom, pointer hover/selection, preview movement/rotation, or graph mutation; run continuous `requestAnimationFrame` only while an algorithm animation, smooth camera damping, or a short Phase 4 building construction transition (`T4.2`) is active, stopping the loop immediately upon completion.
- **Bounded scene complexity:** Keep building triangle counts low-poly/chunky voxel style so towns of 30–50 buildings remain fluid at 60fps on integrated graphics.
