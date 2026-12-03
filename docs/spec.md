# Graph World — Product Specification

> **Status:** Accepted (authoritative; subsequent changes follow Change Control in `docs/constitution.md`).
>
> **Owns:** Problem statement, users, product goals, functional requirements, high-level user journeys and outcomes, feature-specific non-goals, edge cases, success criteria, and acceptance criteria.
>
> **Related owning docs:** Governance rules in [constitution.md](./constitution.md); UI layout & flows in [ux-design.md](./ux-design.md); visual standards in [design-system.md](./design-system.md); data contracts in [data-model.md](./data-model.md).

---

## 1. Problem & Product Vision

Learning graph data structures and algorithms often feels disconnected and abstract when presented solely as static diagrams, dry matrices, or textbook pseudocode. Conversely, pure visualization toys frequently hide real data structures and programming implementations.

**Graph World** solves this by presenting an interactive graph simulator as a warm, voxel-inspired miniature town sandbox:

1. **Graph-building sandbox:** Users start with a mostly empty plot of land, place varied voxel buildings (vertices), and connect them with physical roads (edges).
2. **Algorithm visualizer:** Users run core graph algorithms on the graph they built and watch a small voxel NPC traverse or demonstrate execution truthfully.
3. **Programming companion:** Synchronized **C** algorithm implementations and generated graph-construction code (`Your Graph as C`) are available on demand.
4. **Data structure inspector:** Adjacency matrix, adjacency list, queues, stacks, distances, candidate edges, and connected components update live on demand.

**Priority order:**
1. World-building and graph construction.
2. Intuitive interaction with buildings and roads.
3. Accurate graph algorithms and understandable NPC simulations.
4. On-demand C code and graph representations.
5. A clean, spacious workspace that keeps the world as the primary focus.

---

## 2. Target Users

- **Computer Science students (primary):** Learners studying an introductory or intermediate Data Structures & Algorithms Graphs module who benefit from building custom test cases and watching C code, data structures, and spatial behavior move in lockstep.
- **Instructors & teaching assistants:** Educators demonstrating BFS, DFS, Dijkstra, Prim, and Kruskal live in lectures or labs without writing boilerplate visualization code.
- **Self-learners:** Programmers refreshing graph theory and C implementations interactively.

---

## 3. Product Scope & Learning Coverage

| Topic | Required Capability |
|---|---|
| Graph fundamentals | Vertices, edges, paths, adjacency, cycles, connectedness, isolated vertices |
| Graph types | Directed, undirected, weighted, unweighted, connected, disconnected |
| Graph representations | Live Adjacency Matrix and Adjacency List |
| Breadth-First Search (BFS) | Queue-based layer-by-layer traversal |
| Depth-First Search (DFS) | Iterative stack-based traversal and recursive call-stack traversal |
| Shortest paths | Dijkstra's single-source shortest path algorithm |
| Spanning trees | Spanning tree, minimum spanning tree (MST), and minimum spanning forest concepts |
| Prim's algorithm | MST construction expanding from a chosen starting vertex |
| Kruskal's algorithm | Edge-ordered MST/forest construction with cycle rejection |

---

## 4. Functional Requirements

### 4.1 Graph Construction & World Mapping

| Graph Concept | World Mapping |
|---|---|
| Vertex / node | Voxel building |
| Edge | Automatically routed physical road connecting two buildings |
| Directed edge | One-way road with visible directional arrow |
| Undirected edge | Two-way road without one-way arrows |
| Edge weight | Positive integer value (`1`–`99`) displayed on or beside the road in weighted mode |
| Path / Cycle | Sequence of connected buildings and roads (cycle returns to start) |
| Connected / Disconnected graph | All vertices mutually reachable under direction rules vs. unreachable vertices/components |
| Isolated vertex | Building with zero incident roads |

**Core graph rules (exact schemas and invariants live in [data-model.md](./data-model.md)):**

- **Simple graphs only (v1):** Reject self-loops and parallel edges in the same direction between the same vertex pair. In directed mode, reciprocal edges (`A → B` and `B → A`) are distinct and allowed.
- **Graph-wide direction mode:** A graph is either **Undirected** or **Directed** globally; individual edges do not toggle mode independently.
  - Switching direction mode when edges already exist **must never happen silently**—require explicit confirmation and a documented conversion rule (e.g., Undirected → Directed lets the user choose reciprocal edges or single direction with preview; Directed → Undirected merges edges and explicitly resolves conflicting reciprocal weights).
- **Weighted vs. unweighted mode:**
  - **Weighted:** Each edge has a positive integer weight `1`–`99`. Visual road length is strictly independent of edge weight.
  - **Unweighted:** Each edge is treated internally as weight `1`; weight signs are hidden by default.
- **Unrestricted logical graph degree:** Physical building entrances never impose a vertex-degree limit. Complete graphs (e.g., $K_5$, $K_6$), star hubs, dense shortest-path/MST teaching graphs, and directed nodes with multiple reciprocal neighbors must all remain constructible, bounded only by simple-graph rules.
- **Four local building access sides, frontage slots & intelligent distribution:** Every building exposes **four local physical access sides/zones** (local Front, Right, Back, Left) that rotate with the building—aligning to cardinal world directions (`N, E, S, W`) at cardinal orientations and **diagonal world-space directions (`NE, SE, SW, NW`)** at diagonal orientations. Within an access zone, a bounded **shared forecourt** may organize multiple individual **frontage slots / road approaches** (for example, up to 3 frontage slots across a `3.0`-wide cardinal facade, or up to 12 around a building when open terrain permits). Any such multi-slot figure is strictly a possible local physical arrangement—never a maximum graph degree or global connection capacity. Multiple logical edges may share any access zone or slot, and the routing system distributes all incident edges deterministically (see [decisions.md](./decisions.md) ADR-005).
  - *`ADR-005` / `ADR-011` Accepted:* Under the accepted production octilinear architecture (`T1.3d`), each building exposes a **rotation-invariant adaptive access perimeter** (`B3`: `lotHalfExtent = 1.9u`, `attachmentOffset = 2.0u`, `4.0×4.0` outer lot) with individually allocated attachment points across 8 world zones (`N, NE, E, SE, S, SW, W, NW`), emitting active connectors only (zero unused ring roads or dead stubs). Building rotation (`0°..315°`) is purely aesthetic and does not rotate or redistribute road attachments.
- **Predefined discrete building orientations (prototype-gated):** Buildings target eight discrete orientations (`0°`, `45°`, `90°`, `135°`, `180°`, `225°`, `270°`, `315°`); arbitrary continuous rotation is not permitted. Diagonal orientations (`45°`, `135°`, `225°`, `315°`) are subject to a mandatory Phase 1 visual prototype gate (`ADR-011`) before finalizing persistence in `schemas/project.schema.json`. Rotating a building preserves its stable ID, label, incident edges, and edge weights while recalculating connected roads. *(Accepted `ADR-011` amendment: aesthetic-only rotation preserves identical road geometry and lot validity with zero road re-routing.)*
- **Stable vertex identity & labels:**
  - Every building maps to one vertex with a stable internal ID, unique display label (e.g., `A`, `B`, `C`), saved building appearance asset, 2D ground position, and discrete orientation (pending `T1.7` schema freeze).
  - Moving, rotating, or renaming a vertex must never change its internal ID or graph connectivity.
  - Deleting a vertex removes all incident edges and must not re-letter or recycle labels of remaining vertices (e.g., deleting `C` from `A,B,C,D,E` leaves `A,B,D,E`, and the next created vertex receives `F`).
- **Automatic road routing, shared-node forecourts & non-incident crossings:**
  - Selecting two buildings automatically generates road geometry connecting their physical entrances while avoiding obstacles and updating when buildings move or rotate.
  - **Legitimate shared-node intersections:** Multiple edges incident to the same graph vertex may converge into a bounded, geometry-derived shared-node access forecourt near that building (see [decisions.md](./decisions.md) ADR-005). Unbounded plaza expansion is prohibited, and physical forecourt space constraints must never restrict logical graph degree.
  - **Relationship-aware road sharing:** Incident edges may share pavement near their common endpoint, while unrelated (non-incident) edges must not receive an artificial sharing discount and should use separate corridors whenever space permits.
  - **Non-incident crossings are never graph vertices:** Crossing roads without a shared endpoint must route around via detour when practical or use a raised overpass when unavoidable—never a misleading flat 4-way or flat T-junction.
  - *`ADR-005` / `ADR-007` Accepted:* Under `T1.3d`, routing uses **8-direction octilinear 1:1 non-merging routes** (`W3 = 0.60u` envelope on a `0.50u` internal lattice, deterministic across both edge-insertion and vertex-creation orders). Distinct non-reciprocal edges must never share trunks, stubs, branches, or ordinary road corridors; reciprocal directed pairs (`A → B`, `B → A`) use separate opposing lanes (`0.86u` dual carriageway) with independent identities. Physical intersections are **Crossing Zones** (never graph vertices/edges, capped at `<= 3` at-grade bundles with straight-through continuity and zero turn cues), escalating to bounded detours and **multi-level 3D-clear overpasses** (Levels 1–2), and reporting `'unresolved_capacity'` honestly if physical space is exhausted without silently merging or hiding logical edges.
- **Persistent visual edge identity & canonical road labels:**
  - Every logical graph edge must retain a distinct, selectable visual identity even when sharing road corridors or forecourts. Clicking a road selects its complete logical edge, highlights both endpoint buildings, emphasizes its full label, and synchronizes with the Adjacency Matrix and Adjacency List (and vice versa).
  - **Canonical road label notation:** Undirected weighted `A – B | 5`; Directed weighted `A → B | 5`; Undirected unweighted `A – B`; Directed unweighted `A → B`; unambiguous compact resting weight `5`. Never use `A ↔ B` for an undirected edge; reciprocal directed edges (`A → B` and `B → A`) must remain visually distinct.
  - **Ambiguity-aware resting labels & setting:** Compact numeric labels (`5`) appear at rest only when an edge is visually unambiguous; partially shared, reciprocal, junction-crowded, or fallback routes automatically display full endpoint-and-weight labels. Graph Settings must also provide an optional **`Always Show Full Edge Labels`** toggle.
  - *`ADR-012` Accepted:* Use **`L2`** (one canonical signpost per logical edge on a clear non-crossing segment) while preserving all canonical notation (`never A ↔ B`), `T1.4a` independent edge picking/selection/highlighting, and `T1.5` unweighted / `Always Show Full Edge Labels` behavior.
- **Deterministic ordering & tie-breaking:**
  - Neighbor processing order defaults deterministically to vertex creation / internal-ID order (if an optional ordering setting is added later, display it clearly and apply it identically to simulation and C explanations).
  - Ties in Dijkstra, Prim, and Kruskal must resolve deterministically per [data-model.md](./data-model.md).

### 4.2 Supported Algorithms & Execution Behavior

All algorithms operate purely on the shared graph model and emit deterministic execution events consumed by the world renderer, NPC, code viewer, and state inspector.

#### Compatibility Matrix

| Algorithm | Directed | Undirected | Starting Vertex | Primary Internal Structures |
|---|---:|---:|---:|---|
| BFS | Yes | Yes | Required | Queue + visited set/array |
| DFS (Iterative) | Yes | Yes | Required | Explicit stack + visited set/array |
| DFS (Recursive) | Yes | Yes | Required | Call stack + visited set/array |
| Dijkstra | Yes | Yes | Required | Distance array, predecessor array, finalized set, priority queue |
| Prim | **No** | Yes | Required | Included tree set, candidate edges, best connecting edge/weight, MST total |
| Kruskal | **No** | Yes | Not required | Weight-sorted edge list, accepted/rejected status, connected components (Union-Find), MST total |

> **Mode guards:** Prim and Kruskal must be unavailable in Directed mode with a brief explanation. `[Open Decision — ADR-006]` For unweighted graphs, whether Prim/Kruskal are enabled with weight `1` (explaining equally valid MST ties) or gated with an explanation is tracked in [decisions.md](./decisions.md).

#### Per-Algorithm Required Observable Operations

- **BFS:** Start initialization, enqueue, dequeue, neighbor examination, vertex discovery, visited/completed state, final traversal order. Respects outgoing edges in directed mode. On disconnected graphs, visits only the reachable component without raising an error.
- **DFS (Iterative & Recursive):** Current vertex, neighbor examination order, stack push/pop (iterative) or recursive call entry/return (recursive), newly visited state, backtracking, final traversal order. Respects outgoing edges in directed mode; visits only reachable component on disconnected graphs.
- **Dijkstra:** Source distance `0`, all other distances `∞`, current vertex selection, edge examination/relaxation, tentative distance calculation, distance & predecessor updates, vertex finalization, final shortest paths and total distances. Unreachable vertices display `∞` with an explanation that no path exists. Optional contextual distance badges appear above buildings during execution without covering vertex labels.
- **Prim:** Starting vertex, vertices currently in MST, candidate edges crossing the cut, selected minimum edge, updates to outside vertices' best-known connecting edge/weight, running MST edges and total weight. On disconnected graphs, spans only the starting vertex's connected component and explains why a full spanning tree cannot be formed.
- **Kruskal:** All edges sorted ascending by weight, active edge under evaluation, acceptance vs. rejection (explicitly explaining cycle formation on rejection), connected component merges, running MST edges and total weight. On equal-weight ties, apply deterministic order and note alternative valid MSTs exist. On disconnected graphs, continue processing valid edges to produce a **minimum spanning forest** and explain that no single spanning tree exists.

### 4.3 NPC & Simulation Semantics

- The voxel NPC appears only during active simulation (or explicit preview), never wandering idly during editing.
- **Actual traversal:** When the algorithm transitions to a new current vertex via a valid graph edge (respecting one-way direction in directed mode), the NPC physically walks along that road.
- **Repositioning (non-traversal):** When the active working vertex changes without a legal direct edge from the NPC's prior position (e.g., BFS jumping across branches, Dijkstra selecting a non-adjacent frontier vertex, or directed DFS backtracking against a one-way road), the NPC **must not** walk backward against a one-way arrow or invent a road. Use a distinct repositioning cue (e.g., fade-out / reappear) that does not illuminate or count any road as traversed.
- **Edge examination:** Checking a neighbor or relaxing an edge triggers a brief light pulse along the road—never unnecessary back-and-forth NPC walking.
- **Kruskal exception:** Because Kruskal is edge-focused rather than vertex-traversal-focused, emphasize road evaluation, acceptance, and rejection; never misrepresent Kruskal as vertex-by-vertex walking.

### 4.4 Simulation Controls, Editing Lock & History

- **Playback & stepping:** Support Restart / First step, Previous step, Play / Pause (accurately reflecting current state), Next step, optional Last step, Reset / Exit simulation, adjustable speed (e.g., `0.5×`–`5×`, final speed tuned post-prototype), progress indicator, algorithm name, and step counter (e.g., `BFS — Step 5 of 12`).
- **Editing lock:** Once a simulation starts, lock all graph mutations (adding, deleting, moving, renaming, or changing graph settings) so execution cannot desynchronize. Keep panning, zooming, playback controls, and all inspector tabs available. Users must Reset/Stop simulation to resume editing.
- **Exact step-back:** Stepping backward or clicking any entry in the chronological **Execution History** must deterministically restore the exact prior state of the NPC, building indicators, road highlights/pulses, internal data structures, and highlighted C code line.
- **Execution history explanations:** Record human-readable entries explaining both *what* happened and *why* (e.g., `The edge C–D was rejected because it would create a cycle.`).

### 4.5 Representations & C Programming Companion

- **Adjacency Matrix:** Updates live on graph edits; `0`/`1` for unweighted graphs, integer weight + clear no-edge marker for weighted graphs; asymmetric when directed; stable vertex order matching [data-model.md](./data-model.md); selecting a cell highlights the corresponding buildings and road in the world.
- **Adjacency List:** Updates live; shows outgoing neighbors in directed mode and all neighbors in undirected mode; displays neighbor + weight when weighted; selecting an entry highlights the corresponding world objects.
- **Code View (C):**
  - **Generic Algorithm Code:** Displays the C implementation for the active algorithm/operation, highlights the currently executing line in sync with simulation events, and provides a brief explanation of the active line.
  - **`Your Graph as C`:** Generates a valid C construction snippet reflecting the user's live vertices, edges, weights, and direction setting (e.g., `addVertex("A"); addEdge("A", "B", 5);`).
  - **Execution honesty:** Long-term target is executing compiled C via WebAssembly; if an interim prototype engine runs in TypeScript/JavaScript during early phases, surface that transparently while preserving identical execution events (see [decisions.md](./decisions.md) ADR-004).
- **State View:** Displays live algorithm-specific structures (queue/visited, stack or call stack/visited, distances/predecessors/priority queue, Prim cut candidates, Kruskal sorted edges & components).

### 4.6 Project Persistence & World Utilities

- **Undo / Redo** for graph-editing actions (including building placement, movement, rotation, renaming, appearance change, road creation/editing, and deletion).
- **Save & Reopen** projects preserving stable vertex IDs, display labels, edge IDs, direction, weights, building asset assignments, 2D positions, discrete orientations (once finalized in `T1.7`), and graph settings (including `Always Show Full Edge Labels`).
- **Export / Import JSON** in the documented project schema ([data-model.md](./data-model.md)).
- **World utilities:** Generate Random Graph, Auto Arrange, Toggle Grid, Reset Camera Position, Graph Settings (`Directed/Undirected`, `Weighted/Unweighted`, `Always Show Full Edge Labels`, `Sound Effects`, `Reduced Effects`), Clear World (with confirmation), and optional screenshot export.
- **Tactile sound effects:** Subtle, pleasant audio feedback for core graph-building and simulation actions (placing a building, connecting a road, erasing, algorithm step / edge examination pulse, edge accepted, edge rejected / validation error, algorithm completion) with a persistent **Mute / Sound Effects toggle**.

### 4.7 Deferred Presentation Polish (Phase 4) & Post-MVP Learning Enhancements (Phase 5)

Tracked for later phases only after core graph editing and all 6 algorithm variants are reliable:

- **Phase 4 Presentation Polish (`T4.2` — must not delay Phase 1–3):**
  - **Layer-by-layer building construction animation:** Practical stage-grouped bottom-to-top reveal upon confirming single building placement (Foundation → Bottom layer → Upper layers → Architectural details → Roof → Final settle). Must be skippable, instantly bypassed on bulk operations (load, random graph, reset, undo/redo) and `Reduced Effects`, and immediately snap-complete without blocking if the user edits or starts a simulation mid-animation.
  - **Optional animated road formation:** Subtle progressive reveal when creating a single road, subject to the same `Reduced Effects` and non-blocking guarantees.
- **Phase 5 Post-MVP Learning Enhancements:**
  - On-demand **Graph Analysis panel** (vertex/edge counts, directed/weighted flags, connectivity, connected component count, cycle detection, isolated vertices, optional density).
  - **Editable Scenario Templates** (Social network, Navigation network, Computer network, Utility/connection planning) that load into the main editor.
  - **Algorithm Comparison Mode** (BFS vs. DFS, Iterative vs. Recursive DFS, Prim vs. Kruskal on the same graph).
  - **Optional Challenge Mode** (predict traversal order, shortest path, next Prim edge, or Kruskal accept/reject, then verify by running).

---

## 5. High-Level User Journeys & Desired Outcomes

1. **Build a First Graph (Onboarding → Sandbox):** User lands on an empty plot → places two varied voxel buildings (`A`, `B`) → connects them with a road → observes a clean physical road connecting both entrances and sees live Matrix/List updates on demand. *Outcome:* User grasps vertex/edge mapping in under 60 seconds without a forced tutorial.
2. **Trace BFS / DFS with C Code:** User builds a 5–6 building town (including a cycle or branch), picks BFS or Iterative/Recursive DFS and a start building, opens `Code` or `State`, and steps through execution. *Outcome:* User sees the NPC walk valid edges (and cleanly reposition on jumps), watches queue/stack frames mutate, and sees the matching C line advance per step.
3. **Explore Weighted Shortest Paths & MSTs:** User enables Weighted mode, assigns weights `1`–`99`, runs Dijkstra to inspect distance relaxations and `∞` unreachable nodes, then runs Prim and Kruskal to compare tree expansion vs. cycle-rejecting edge selection. *Outcome:* User clearly distinguishes visual road length from numeric weight and understands Prim vs. Kruskal mechanics.
4. **Switch Graph Direction Safely:** User switches from Undirected to Directed (or reverse) on an existing town → reviews explicit conversion prompt → confirms conversion → sees one-way arrows appear and Matrix/List update accordingly. *Outcome:* Zero silent data loss or semantic surprises.
5. **Save & Resume Work:** User exports/saves their town project, reloads later, and sees identical labels, building styles, positions, roads, and graph settings.

---

## 6. Feature-Specific Non-Goals & Initial-Scope Restrictions

The following are **deliberate v1 restrictions** (not bugs). Whenever a user attempts a restricted action, the UI must clearly explain *why* rather than silently ignoring input:

- No self-loops (connecting a building to itself).
- No parallel edges in the same direction between the same pair of vertices.
- No running Prim or Kruskal on directed graphs.
- No negative, zero, fractional, or `> 99` edge weights in the v1 weighted editor.
- No editing the graph while an algorithm simulation is active.
- No free camera rotation or changing viewing elevation/angle.
- No vertical/3D-depth placement of buildings (placement stays on the 2D logical ground plane).
- No executing arbitrary user-written C code or defining custom graph algorithms.
- No algorithms beyond the initial set (excludes Bellman-Ford, Floyd-Warshall, A*, topological sort, matching, network flow, TSP).
- No treating visual road crossings as implicit graph vertices or connections, and no flat 4-way or flat T-junctions between non-incident edges.
- No hard logical vertex-degree limit imposed by physical building entrances.
- No arbitrary continuous building rotation angles (only discrete predefined orientations per `ADR-011`).
- No unbounded geometric expansion of road intersections/plazas.
- No using `A ↔ B` notation for undirected edges.
- *`ADR-005` Accepted:* No silently merging distinct non-reciprocal logical edges into shared trunks/corridors or hiding logical edges when physical capacity is exhausted (`unresolved_capacity`).

---

## 7. Edge Cases

- **Disconnected graphs & isolated vertices:** BFS/DFS/Dijkstra/Prim process only the reachable component from the start vertex; Dijkstra shows `∞` for unreachable nodes; Kruskal produces a minimum spanning forest with an explanatory message.
- **Empty or single-vertex graph:** Algorithms requiring a starting vertex prompt the user to place/select a valid start vertex; Kruskal on zero edges completes immediately with an empty forest explanation.
- **Directed backtracking:** DFS returning to a parent without a reverse directed edge uses NPC repositioning instead of illegal reverse walking.
- **Reciprocal directed edges (`A → B` and `B → A`):** Both edges remain individually selectable, editable, and visible in matrix, list, and 3D world.
- **Equal-weight ties in Dijkstra / Prim / Kruskal:** Resolved via deterministic tie-breaking rules in [data-model.md](./data-model.md); MST explanations note multiple equally minimal trees may exist.
- **Duplicate or empty vertex labels:** Rejected or resolved cleanly with clear validation feedback; internal IDs remain unaffected.
- **Deleting a building with incident roads:** Atomically removes the vertex and all incident edges in one undoable action without re-labeling remaining vertices.
- **Mode switch with existing edges:** Triggers explicit confirmation and weight/direction conflict resolution before mutating the graph.
- **High-degree hub vertices (`> 4` incident edges):** Logical edge creation always succeeds under simple-graph rules; physical connections distribute across the building's four local access sides/zones, individual frontage slots, bounded shared forecourts, and nearby secondary corridors without degrading into an unusable visual blob. *(Accepted `ADR-005`/`ADR-011`: under `T1.3d`, connections distribute individually around a rotation-invariant adaptive perimeter across 8 world zones with zero ring roads or dead stubs, and aesthetic building rotation does not alter road attachments or invalidate placement.)*
- **Physical capacity exhaustion (`ADR-005` Accepted):** If no physically acceptable 3D-clear non-merging route exists, keep the logical edge intact in `GraphData` and surface an honest `'unresolved_capacity'` diagnostic rather than silently merging or dropping the edge.
- **Shared-corridor road selection:** Clicking a road segment shared by multiple edges provides predictable, deterministic edge selection or switching without silently selecting an unrelated edge.
- **Rotation during placement/movement into invalid space:** Rotating a preview (`Q`/`E` or UI button) into a collision with another building, road, or board edge immediately flips preview feedback to invalid and blocks confirmation without mutating graph state.
- **Interrupting Phase 4 construction animation:** Moving, rotating, connecting, deleting, or starting a simulation while a building is mid-construction snaps the visual to its completed state immediately with zero state corruption.
- **Keyboard shortcuts during text entry:** Suppressed whenever an input/textarea/editable title has focus (including `Q`/`E` rotation shortcuts).

---

## 8. Success Criteria & Acceptance Criteria

### Success Criteria

- A first-time user can construct a connected graph, inspect its adjacency matrix/list, and step through BFS or Dijkstra without external instructions.
- Every algorithm produces mathematically valid, repeatable outputs matching its displayed C implementation and internal structures.
- The 3D voxel world remains visually unobstructed and responsive on ordinary desktop machines with integrated graphics.

### Testable Acceptance Criteria

#### Graph Editor
- [ ] Placing a building displays a grid-snapped natural-material preview (`T1.4b`, with separate `5×5` grid-cell visual placement indicator & validity feedback; proposed `T1.3d` preserves the `5×5` visual indicator while scaling the preview model to `2.6u` and decoupling actual collision/validation geometry and `B3` `4.0×4.0` world-unit access perimeter) with live rotation (`Q`/`E` and UI controls) and creates exactly one vertex with a stable internal ID, unique label, persisted cosmetic building style, and discrete orientation upon valid confirmation.
- [ ] Invalid placements or cancelled moves never mutate graph data or pollute Undo/Redo history.
- [ ] Building a road creates exactly one edge in the graph model, supports unrestricted vertex degree (e.g., $K_6$, star hubs), and connects cleanly to the building's physical access perimeter (`T1.3d` Accepted: 8-direction octilinear 1:1 non-merging routes on `W3/B3/L2`, deterministic across edge and vertex creation orders, with rotation-invariant adaptive perimeters).
- [ ] Moving or rotating a building previews/updates connected road geometry without altering graph connectivity, edge weights, or internal IDs.
- [ ] Deleting a building atomically removes all incident edges and does not rename remaining vertices.
- [ ] Duplicate/empty labels, self-loops, and same-direction parallel edges are rejected with an explanation.
- [ ] Reciprocal directed edges (`A → B`, `B → A`) are supported and visually distinguishable in directed mode.
- [ ] Non-incident road crossings detour or render as raised overpasses (never flat 4-way or bypassed T-junctions) and never create graph connections.
- [ ] Every road retains persistent visual edge identity across shared corridors, uses canonical labels (`A – B | 5`, `A → B | 5`, compact resting `5` only when unambiguous; never `↔`), and supports `Always Show Full Edge Labels`.
- [ ] Clicking any road selects its complete logical route, highlights both endpoint buildings, displays its full label, and synchronizes bidirectionally with Matrix and List.
- [ ] Switching directed/undirected mode with existing edges requires explicit confirmation.

#### Representations & C Companion
- [ ] Adjacency Matrix and Adjacency List stay strictly synchronized with all graph mutations and undo/redo.
- [ ] Directed edges render asymmetrically where applicable; weighted edges display exact weights (`1`–`99`); unweighted edges use `1` internally.
- [ ] Vertex ordering is deterministic and matches the documented rule in [data-model.md](./data-model.md).
- [ ] Selecting a matrix cell or list entry highlights the corresponding buildings and road in the 3D world.
- [ ] `Your Graph as C` reflects the current graph's vertices, edges, weights, and direction setting.
- [ ] Generic C code highlights the line matching the active execution event.

#### Algorithms
- [ ] BFS and DFS respect edge direction in directed mode and visit each reachable vertex at most once.
- [ ] DFS supports both iterative (stack) and recursive (call stack) variants.
- [ ] Dijkstra computes exact shortest paths/distances for positive integer weights (`1`–`99`) and displays `∞` for unreachable vertices.
- [ ] Prim adds only minimum-weight edges connecting the current tree to an outside vertex.
- [ ] Kruskal evaluates edges in ascending weight order and rejects cycle-forming edges with an explanation.
- [ ] Prim and Kruskal are blocked in directed mode with an explanation.
- [ ] Disconnected graphs yield accurate partial traversals, component trees (Prim), or minimum spanning forests (Kruskal) with clear explanations.
- [ ] Repeated runs on the same graph and settings produce identical event sequences.

#### NPC & Simulation
- [ ] NPC walking follows valid routed roads and obeys one-way arrows in directed mode.
- [ ] Non-edge vertex jumps and illegal reverse backtracks use visually distinct repositioning without illuminating roads.
- [ ] Edge examinations/relaxations animate as road light pulses rather than unnecessary NPC movement.
- [ ] Kruskal renders as edge evaluation/acceptance/rejection rather than vertex traversal.
- [ ] Graph editing is locked during active simulation while panning, zooming, and inspection remain enabled.
- [ ] Previous Step and clicking any execution history entry restore the exact prior visual, NPC, data-structure, and C-line state.

#### Interface & Persistence
- [ ] When secondary panels are closed, the world remains the clear primary focus (target ~85–90% viewport).
- [ ] Toolbox is collapsed by default; Inspector is collapsed by default with icon-plus-label tabs (`Code`, `Matrix`, `List`, `State`).
- [ ] Simulation controller appears only during algorithm configuration/execution; compact controls provide tooltips/labels.
- [ ] The collapsible state legend matches the exact rendered indicator colors and shapes.
- [ ] Core build and simulation actions play subtle sound effects when unmuted, and toggling Mute silences all audio immediately.
- [ ] Saved/exported JSON projects reload with identical topology, labels, weights, positions, and building styles.
