# Graph World — Data Model & Contracts

> **Status:** Accepted (authoritative; subsequent changes follow Change Control in `docs/constitution.md`).
>
> **Owns:** Exact data structures, entity fields, graph invariants, validation rules, deterministic ordering/tie-breaking contracts, and schema lifecycle status.
>
> **Machine-readable schemas:** [`schemas/project.schema.json`](../schemas/project.schema.json) and [`schemas/execution-event.schema.json`](../schemas/execution-event.schema.json).

---

## 1. Schema Status Registry

Per [constitution.md](./constitution.md#93-schema-freeze-lifecycle), schemas progress through `Drafted` → `Reviewed` → `Frozen`:

| Contract | File | Version | Status | Notes |
|---|---|---|---|---|
| **Graph & Project Persistence** | `schemas/project.schema.json` | `1.0.0-draft` | **Drafted** | **Do not modify or freeze** until `T1.7`; review and freeze at `T1.7` with finalized `Vertex.orientation` (`0 \| 45 \| 90 \| 135 \| 180 \| 225 \| 270 \| 315` confirmed in `T1.3a`), `GraphSettings.alwaysShowFullEdgeLabels`, and calibrated `34×24` world default. *(`T1.3d` Accepted Note: Production octilinear routing, adaptive perimeters, Crossing Zones, overpasses, and `L2` labels are 100% derived from `GraphData` and require **zero** new persisted schema fields.)* |
| **Execution Event & Step Snapshot** | `schemas/execution-event.schema.json` | `1.0.0-draft` | **Drafted** | Review and freeze before implementing Phase 2 algorithms & C/WASM bridge. |

---

## 2. Core Graph & Project Entities

### 2.1 `ProjectDocument`
Root persistence object representing a saved or exported Graph World town:

| Field | Type | Constraints / Rules |
|---|---|---|
| `schemaVersion` | `string` | Semver contract version (e.g., `"1.0.0"`). |
| `name` | `string` | Non-empty trimmed string, `1..80` chars. Default: `"My Graph"`. |
| `createdAt` | `string` | ISO-8601 timestamp. |
| `updatedAt` | `string` | ISO-8601 timestamp. |
| `world` | `WorldBounds` | Logical 2D buildable bounds (`width`, `height`; calibrated buildable default `34×24` matching `DEFAULT_BUILDABLE_AREA`), `showGrid: boolean`. |
| `camera` | `CameraState` | Fixed-angle camera pan target (`panX`, `panY`) and `zoom` scalar. Must **not** store arbitrary pitch/yaw overrides. |
| `graph` | `GraphData` | Canonical graph settings, counters, vertices, and edges. |

### 2.2 `GraphSettings`
| Field | Type | Constraints / Rules |
|---|---|---|
| `directed` | `boolean` | Graph-wide direction mode (`false` = undirected, `true` = directed). |
| `weighted` | `boolean` | Graph-wide weight mode (`false` = unweighted, `true` = weighted). |
| `neighborOrder` | `"creation"` \| `"label"` | Default `"creation"` (ascending `Vertex.createdAtSeq`). Controls neighbor traversal order across simulation, Matrix/List, and C code explanations. |
| `alwaysShowFullEdgeLabels` | `boolean` *(optional / pending `T1.7`)* | `[Pending T1.7 Schema Update]` Default `false`. When `true`, displays full canonical endpoint-and-weight labels (`A – B \| 5`, `A → B \| 5`) on all weighted roads instead of ambiguity-aware compact resting labels. |

### 2.3 `Vertex`
| Field | Type | Constraints / Rules |
|---|---|---|
| `id` | `string` | Stable opaque internal ID (e.g., `"v_1"`). Immutable across moves, rotations, renames, and saves. |
| `label` | `string` | Unique, non-empty trimmed display label (`1..16` chars, default auto-assigned `"A"`, `"B"`, ..., `"Z"`, `"AA"`, ...). Case-insensitive uniqueness enforced `[Assumption]`. |
| `createdAtSeq` | `integer` | Strictly increasing monotonic integer (`>= 1`). Never reused after deletion. |
| `position` | `{ x: number, y: number }` | Logical 2D ground-plane coordinate within `world` bounds. |
| `buildingStyleId` | `string` | Curated asset key (e.g., `"cottage_terracotta"`, `"timber_house"`, `"stepped_townhouse"`, `"bakery_shop"`, `"brick_apartment"`, `"clock_hall"`). Stable across saves/reloads. |
| `orientation` | `0 \| 45 \| 90 \| 135 \| 180 \| 225 \| 270 \| 315` *(pending `T1.7` schema freeze)* | Eight discrete building orientations in degrees (`T1.3a` accepted; default `0`). Arbitrary continuous angles are forbidden. **Schema restriction:** Do **not** add to or freeze in `schemas/project.schema.json` until `T1.7`. *(`ADR-011` Accepted Amendment: Aesthetic-only rotation does not alter road attachment geometry or lot validity.)* |

### 2.4 `Edge`
| Field | Type | Constraints / Rules |
|---|---|---|
| `id` | `string` | Stable opaque internal ID (e.g., `"e_1"`). |
| `sourceId` | `string` | Must reference an existing `Vertex.id`. |
| `targetId` | `string` | Must reference an existing `Vertex.id`. Must not equal `sourceId`. |
| `weight` | `integer` | Integer `1..99`. When `graph.settings.weighted === false`, treated internally as `1` (stored weight may be preserved as `1` or retained metadata `[Assumption]`; UI hides signs in unweighted mode). |
| `createdAtSeq` | `integer` | Strictly increasing monotonic integer (`>= 1`) used for deterministic edge tie-breaking. |

### 2.5 Label & ID Allocation Counters (`GraphCounters`)
- `nextVertexSeq: integer` — increments on every vertex creation; **never decrements** on deletion (guarantees deleted labels like `C` are never recycled automatically).
- `nextEdgeSeq: integer` — increments on every edge creation; never decrements.

---

## 3. Graph Validation Rules & Invariants

All graph mutations and JSON imports must satisfy these invariants atomically:

1. **Referential integrity:** Every `Edge.sourceId` and `Edge.targetId` must point to an existing `Vertex.id`. Deleting a vertex atomically removes all incident edges.
2. **No self-loops:** `edge.sourceId !== edge.targetId`.
3. **No parallel edges in the same direction:**
   - If `directed === false`: at most one edge may exist for any unordered pair `{sourceId, targetId}`.
   - If `directed === true`: at most one edge may exist for any ordered pair `(sourceId, targetId)`. Reciprocal edges `(u, v)` and `(v, u)` are distinct and permitted.
4. **Weight domain:** `Number.isInteger(edge.weight) && edge.weight >= 1 && edge.weight <= 99`. Effective algorithm weight is `settings.weighted ? edge.weight : 1`.
5. **Unique vertex labels:** No two vertices may share the same trimmed label (case-insensitive check `[Assumption]`).
6. **Unrestricted logical vertex degree:** Physical building access sides/zones (four local sides rotating into cardinal or diagonal world-space directions), individual frontage slots within a zone (e.g., an illustrative 12-slot local arrangement across four 3-slot cardinal sides), and bounded forecourts are purely spatial arrangements and **never** impose a maximum vertex degree or global connection capacity. Simple-graph limits alone govern valid edge sets. *(`T1.3d` Accepted: Rotation-invariant adaptive access perimeters across 8 world zones likewise never cap logical vertex degree.)*
7. **Non-overlapping footprints & exact rotated occupancy:** Two buildings' 2D footprints must not overlap on the logical ground plane, and placement validation must evaluate exact rotated geometry (e.g., 2D OBB/SAT) rather than treating a rotated building's entire AABB as occupied. Specifications and validators must explicitly distinguish five spatial concepts:
   1. **Actual rotated building footprint** (the exact `3.0×3.0` plinth polygon rotated by `orientation`).
   2. **Axis-aligned bounding box (AABB)** (circumscribed `4.24×4.24` span at `45°`—for coarse culling only, not final collision).
   3. **Grid cells whose centers lie inside the footprint** (e.g., `9` cells at cardinal angles; `13`-cell diamond at `45°`—not a complete collision boundary by itself).
   4. **Grid cells whose physical `1.0×1.0` areas intersect the footprint** (used when checking building-to-road overlap).
   5. **Additional clearance reserved for roads, curbs, and forecourts** (obstacle inflation / minimum separation for clean routing).
   - *(`ADR-007` / `ADR-011` Accepted):* Under `T1.3d` `B3`, five spatial concepts are kept strictly distinct (distinguishing **world units** from **grid cells**):
     1. *Actual building mesh & scaled physical bounds:* `3.0×3.0` authored voxel geometry scaled uniformly by `2.6 / 3.0` (`2.6×2.6` world-unit nominal plinth; `45°` max half-extent `1.8483` world units including `timber_house` overhang).
     2. *Actual occupied building footprint:* `2.6×2.6` world-unit runtime building footprint.
     3. *Expanded `5×5` user-facing placement indicator (`grid cells`):* Accepted `T1.4b` visual overlay (`5×5` `1.0`-unit grid cells around `snappedPosition`)—preserved as a visual UX aid and **never** treated as `25` occupied/blocked cells or shrunk to `4×4`.
     4. *Actual collision & placement validation geometry (`world units`):* Building-to-building and building-to-road clearance checks (`B3` lot clearance + non-incident octilinear route clearance) ensuring aesthetic `Q`/`E` rotation never invalidates placement.
     5. *Adaptive road-access perimeter & attachment boundary (`world units`):* Rotation-invariant `B3` lot boundary (`lotHalfExtent = 1.9` world units inner clearance, `attachmentOffset = 2.0` world units / `4.0×4.0` world-unit outer lot envelope).)
8. **Crossings and shared pavement are non-topological:** Geometric intersection of two rendered road polylines—whether at a raised overpass, shared corridor, or shared-node forecourt—never creates a vertex or edge in `GraphData`. Every edge maintains its logical identity solely from `GraphData.edges`. *(`T1.3d` Accepted: Crossing Zones (`<= 3` at-grade bundles), 2-tier overpasses, and adaptive lot pads are purely physical/derived representations; an `'unresolved_capacity'` routing diagnostic never removes or hides a logical edge in `GraphData`.)*

---

## 4. Deterministic Ordering & Tie-Breaking Contract

To guarantee identical behavior across runs, Matrix/List displays, C/WASM, and prototype engines:

1. **Canonical Vertex Array Index (`0..N-1`):** Vertices sorted ascending by `Vertex.createdAtSeq` (default) or lexicographically by `Vertex.label` if `neighborOrder === "label"`. Adjacency Matrix rows/columns, Adjacency List rows, and C array indices follow this exact order.
2. **Neighbor Examination Order (BFS & DFS):** Outgoing/adjacent neighbors are iterated in ascending canonical vertex index order.
   - *Iterative DFS note:* To visit neighbors in canonical ascending order when using a LIFO stack, push neighbors in reverse canonical order (documented explicitly in C code comments `[Assumption]`).
3. **Dijkstra Priority Queue Tie-Breaking:** Smallest tentative distance first; ties break by lowest canonical vertex index.
4. **Prim Candidate Edge Tie-Breaking:** Smallest effective edge weight first; ties break by lowest target canonical vertex index, then lowest `Edge.createdAtSeq`.
5. **Kruskal Edge Sort Tie-Breaking:** Ascending effective edge weight; ties break by ascending `Edge.createdAtSeq`.

---

## 5. Execution Event & Step Snapshot Contract

Exact schema in [`schemas/execution-event.schema.json`](../schemas/execution-event.schema.json).

### 5.1 Supported Event Types

| Event Type | Primary Algorithms | Semantic Meaning |
|---|---|---|
| `algorithm_initialized` | All | Sets initial source/structures before first transition |
| `vertex_discovered` | BFS, DFS | Vertex first seen and marked discovered |
| `vertex_processed` | BFS, DFS, Dijkstra, Prim | Active working vertex becomes current (`Cyan` beacon) |
| `vertex_completed` | BFS, DFS, Dijkstra, Prim | Vertex finished/finalized (`Teal` completion state) |
| `edge_examined` | BFS, DFS, Dijkstra, Prim, Kruskal | Road inspected (triggers temporary road light pulse) |
| `edge_relaxed` | Dijkstra | Tentative path improves distance & predecessor |
| `queue_enqueue` / `queue_dequeue` | BFS | Queue mutation |
| `stack_push` / `stack_pop` | DFS (Iterative) | Explicit stack mutation |
| `recursive_call` / `recursive_return` | DFS (Recursive) | Call stack frame entry / return (backtracking) |
| `distance_updated` | Dijkstra | Distance array / predecessor updated for vertex |
| `edge_accepted` | Prim, Kruskal | Edge added to MST / forest (`Teal` persistent road glow) |
| `edge_rejected` | Kruskal | Edge rejected due to cycle (`Muted Red` dim + `×`) |
| `component_merged` | Kruskal | Two Union-Find components merged |
| `algorithm_finished` | All | Terminal event with summary & disconnected/forest notes |

### 5.2 Deterministic Step Snapshot (`ExecutionStepSnapshot`)
Each step `k` (`0 .. M-1`) pairs its triggering `ExecutionEvent` with a complete, self-contained visual & algorithmic snapshot so stepping backward or jumping to history item `k` never depends on reversing animations:

- `stepIndex`: `integer` (`0`-based)
- `event`: `ExecutionEvent` (includes `type`, `vertexIds`, `edgeIds`, `codeLine`, `stepTag`, human-readable `message` stating *what* and *why*)
- `vertexStates`: map of `vertexId -> "unvisited" | "start" | "queued" | "current" | "completed"` (plus secondary `isStart: boolean` flag so the start ring can remain identifiable alongside completion)
- `edgeStates`: map of `edgeId -> "default" | "examining" | "traversed" | "candidate" | "selected" | "rejected"`
- `npcState`: `{ visible: boolean, mode: "hidden" | "idle" | "walk_edge" | "reposition", vertexId: string | null, fromVertexId?: string | null, edgeId?: string | null }`
  - `walk_edge` is permitted **only** when `edgeId` is a valid graph edge matching direction rules.
  - `reposition` is used for non-adjacent jumps or reverse directed backtracks and must never mark any edge as traversed.
  - `idle` / restrained cue is used for Kruskal so Kruskal is never presented as vertex-by-vertex walking.
- `structures`: typed algorithm-specific runtime state (`queue`, `stack`, `callStack`, `visited`, `distances`, `predecessors`, `priorityQueue`, `mstEdges`, `mstTotalWeight`, `candidateEdges`, `sortedEdges`, `components`).
