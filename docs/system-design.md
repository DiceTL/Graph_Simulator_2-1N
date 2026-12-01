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
| **2. World Renderer** | Projects logical 2D positions into the Three.js voxel scene via a swappable `AssetRegistry` (procedural Three.js voxel builders by default, optional `.glb` overrides per ADR-008): terrain, perimeter decorations, curated building models, roads, curbs, directional arrows, weight signs, vertex labels, and algorithm-state overlays. | Read-only consumer of Graph, Road routes, Selection, and active Execution Step. Never owns graph truth. |
| **3. Graph Editor** | Translates canvas pointer/keyboard actions into validated commands (place, select, move, connect, rename, change style, erase, mode-switch confirmation) and enforces editing lock during simulation. | Mutates graph strictly through Store commands (ensuring Undo/Redo integrity). |
| **4. Road Routing System** | Deterministically computes obstacle-free road polylines from source building anchor to target building anchor, resolves non-connecting crossings via detours or raised overpasses, and updates on building movement. | Pure geometric computation over 2D footprints + graph edges; repeatable for identical inputs. |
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
| **Road router cannot find crossing-free flat path** | Grid/obstacle pathfinder detects unavoidable segment intersection. | Promote one crossing segment to a raised **miniature overpass** with vertical clearance and subtle shadow (ADR-005); never emit a flat 4-way fake vertex. |
| **WebGL context lost (`webglcontextlost`)** | Canvas event listener fires. | Pause simulation, display non-destructive recovery banner, rebuild scene from pure Graph Model on `webglcontextrestored` (zero graph data loss). |
| **Low FPS on integrated GPU** | Frame-time monitoring or user preference. | Support **Reduced Effects** mode (disables soft shadows, pulse bloom/glow, and ambient foliage sway); render on-demand during idle editing rather than spinning a 60fps loop continuously. |
| **WASM module fails to instantiate** | Promise rejection during engine bootstrap. | Surface a transparent badge noting fallback to the event-compatible TypeScript prototype engine (ADR-004) so learning remains uninterrupted. |
| **Incompatible algorithm or invalid edit** | Pre-execution compatibility check / graph invariant validator. | Reject operation without mutating state and show clear contextual explanation (never silent failure). |

---

## 7. Performance Architecture (Desktop Integrated GPUs)

- **Shared geometries & materials:** Cache voxel building meshes, curb segments, road tiles, signposts, and perimeter trees (`InstancedMesh` for repeated perimeter foliage, curbs, and ground grid).
- **Restrained shadows:** Single directional sunlight shadow map with tight frustum around the diorama board; disable dynamic shadow casting on small decals, labels, and pulses.
- **Demand-driven rendering:** In idle editing mode, re-render the Three.js frame only on camera pan/zoom, pointer hover/selection, or graph mutation; run continuous `requestAnimationFrame` only while an algorithm animation or smooth camera/building transition is active.
- **Bounded scene complexity:** Keep building triangle counts low-poly/chunky voxel style so towns of 30–50 buildings remain fluid at 60fps on integrated graphics.
