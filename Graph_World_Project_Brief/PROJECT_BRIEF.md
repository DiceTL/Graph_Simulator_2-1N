# Graph World — Complete Project Brief

> **Project type:** Interactive graph data structure simulator  
> **Presentation:** Voxel-inspired building sandbox / miniature town  
> **Initial algorithm language:** C  
> **3D technology direction:** Three.js (React Three Fiber may be considered if the application uses React)  
> **Document status:** Consolidated product, interaction, visual, and technical direction. Decisions that are still open are explicitly marked.

---

## 1. Project vision

Graph World is an interactive graph data structure simulator presented as a small, voxel-inspired world.

Users begin with a mostly empty plot of land. They create a graph by placing buildings and connecting those buildings with roads. Each building represents a vertex (node), and each road represents an edge. Once the user has constructed a graph, they can run graph algorithms on it and watch a small voxel NPC travel through the road network according to the algorithm's actual execution.

The application combines four experiences:

1. **A graph-building sandbox:** users construct and edit their own graph in a miniature world.
2. **An algorithm visualizer:** users run BFS, DFS, Dijkstra, Prim, and Kruskal on the graph they built.
3. **A programming companion:** the corresponding C implementation is available on demand and can be synchronized with execution.
4. **A data structure inspector:** users can inspect the adjacency matrix, adjacency list, queues, stacks, distances, and other relevant internal state.

The application should not feel like a conventional educational website, an administrative dashboard, or a full city-building game.

### Core design principle

**Let users build the graph first. Let the algorithms bring their world to life.**

The world is the application. The tools and educational panels support interaction with the world instead of competing with it.

### Primary priorities

1. World-building and graph construction.
2. Intuitive interaction with buildings and roads.
3. Accurate graph algorithms and understandable NPC simulations.
4. On-demand C code and graph representations.
5. A clean, spacious interface that keeps the world as the visual focus.

---

## 2. Reference image and visual starting point

The image below is the currently selected warm-town design reference. It is the primary visual baseline for future design exploration. It is concept art, not a final implementation specification.

![Selected warm-town Graph World reference image](reference-image.webp)

### What to preserve from the reference

- Warm miniature-town atmosphere.
- A flat, mostly open buildable plot.
- A voxel-inspired architectural style.
- Varied building silhouettes, roofs, facades, and heights.
- Roads that look like physical roads rather than abstract graph lines.
- A small NPC wearing a contrasting orange vest.
- A fixed elevated three-quarter view that shows both rooftops and building facades.
- A minimal top bar, a floating Toolbox button, a narrow right-side inspector rail, and a compact bottom simulation controller.
- The world occupying most of the available screen.

### What to improve from the reference

- Make every road endpoint visibly connect to its intended buildings.
- Make road crossings unambiguous; a visual crossing must not accidentally imply a graph connection.
- Standardize vertex label placement and ensure each building has exactly one graph label.
- Correct and standardize the algorithm-state color legend.
- Make the right-side inspector tabs immediately understandable through icon-plus-label navigation.
- Make simulation controls discoverable through tooltips or restrained labels.
- Refine road-weight sign placement.
- Reduce unnecessary decorative detail and visual noise without losing the warm-town character.

### Reference image status

Use the attached reference image as the starting point, but do not reproduce its mistakes literally. In particular, its road layout, some labels, and some state-legend colors need correction.

---

## 3. Product scope and learning coverage

The simulator is based on a Graphs lesson covering the following concepts:

| Topic | Required application capability |
|---|---|
| Graph fundamentals | Vertices, edges, paths, adjacency, cycles, connectedness |
| Graph types | Directed, undirected, weighted, unweighted, connected, disconnected |
| Graph representations | Adjacency matrix and adjacency list |
| Breadth-First Search | Queue-based graph traversal |
| Depth-First Search | Iterative stack-based and recursive traversal |
| Shortest paths | Dijkstra's single-source shortest path algorithm |
| Spanning trees | Spanning tree and minimum spanning tree concepts |
| Prim's algorithm | Builds an MST by expanding from a starting vertex |
| Kruskal's algorithm | Builds an MST by considering edges in ascending weight order |

The initial algorithm set is:

- Breadth-First Search (BFS)
- Depth-First Search (DFS), iterative and recursive
- Dijkstra's algorithm
- Prim's algorithm
- Kruskal's algorithm

Additional algorithms such as Bellman-Ford, Floyd-Warshall, A*, topological sorting, matching, network flow, or travelling-salesperson algorithms are outside the initial scope.

---

## 4. Visual direction and art style

### 4.1 Voxel-inspired miniature town

The selected visual direction is a polished voxel-inspired miniature town or architectural diorama. It may take general inspiration from block-based building games, but it must have an original visual identity and must not copy recognizable game assets or interfaces.

Preferred characteristics:

- Chunky, readable geometry.
- Clean, slightly simplified building forms.
- Consistent proportions and scale.
- A cohesive collection of architectural styles.
- Soft shadows and restrained lighting.
- A small, harmonious material and color palette.
- Minimal textures; avoid noisy surface detail.
- Enough visible terrain to make roads and connections easy to understand.

The intended result should feel like a carefully designed miniature architectural model, not a survival game or a busy cartoon city.

### 4.2 Building variety is a core visual requirement

**Do not represent every vertex using the same tower or identical building model.**

The application should contain a curated collection of voxel buildings and houses. When a user creates a new vertex, the application assigns a building design from this collection. The world should gradually look like a varied miniature town.

Potential building collection:

- Traditional residential houses.
- Small modern houses.
- Cottages with different roof shapes.
- Townhouses, including stepped-gable designs.
- Timber-framed houses.
- Small commercial buildings.
- Shops and storefronts, such as a bakery.
- Apartment buildings.
- Office buildings.
- Public buildings, such as a town hall, library, or station.
- Small industrial or utility buildings.

These are examples of possible assets, not a requirement to implement every category immediately.

#### Building variety rules

- Buildings may differ in silhouette, roof, height, facade, windows, and architectural details.
- All buildings must still belong to one cohesive visual collection.
- Building types must not imply graph properties or algorithmic roles. A bakery is not inherently more important than a house; every building is simply a vertex.
- Different buildings should have reasonably compatible footprints so road connections remain manageable.
- Avoid immediately repeating the same design when other suitable designs are available.
- A building's assigned visual asset should remain stable when the project is saved and reloaded; it should not randomly change on every render.
- Users should eventually be able to change a building's cosmetic appearance through the Edit tool.
- Algorithm states must be indicated separately from the building's architectural materials.

### 4.3 Building labels

Each building represents exactly one vertex and must have one unique, readable label, such as A, B, C, D, and so on.

Preferred label treatment:

- Small floating, camera-facing label above or near the roof.
- Consistent font, size, shape, and placement rules.
- Labels must remain readable at normal zoom.
- Labels must not obscure architectural details.
- Labels must be visually separate from decorative signs and business names.

A storefront sign reading `BAKERY` is decorative text. The graph label `D` is the building's vertex identity. They must never be confused or duplicated.

### 4.4 Terrain and environmental decoration

The world begins mostly empty. The open central area is reserved for user-created buildings and roads.

Preferred terrain:

- Flat, muted, finite buildable area for the initial version.
- Warm beige, muted sand, soft grey-green, or similarly restrained ground colors.
- Slightly darker terrain border and a thin edge around the plot.
- Optional faint, toggleable grid.
- Sparse trees, flowers, hedges, and rocks concentrated around the perimeter.
- Decorations must not obstruct buildings, roads, labels, or NPC movement.

A 40×40 buildable area can be used as an early prototype size, but it is not a permanent product limit. The world should be able to expand or use a larger area if needed.

### 4.5 Camera and perspective

**Confirmed:** the camera uses a fixed viewing angle. Users must not freely rotate the camera.

**Not finalized:** the exact perspective, projection type, elevation, and horizontal rotation.

The selected warm-town image is a strong high-angle, elevated three-quarter, isometric-inspired reference. Preserve its general visual balance while testing the actual camera in Three.js.

Candidates worth comparing:

- Traditional isometric.
- Modified isometric or dimetric.
- More elevated, map-like orthographic view.

An orthographic camera is a strong candidate because it keeps apparent object sizes consistent and reduces perspective distortion, but it has not been locked as the final choice.

Regardless of the final angle:

- Camera rotation is disabled.
- Panning is enabled.
- Zooming is enabled.
- Users cannot alter the camera elevation or horizontal angle.
- Buildings, road connections, NPCs, and labels must remain readable.
- The view must show enough rooftops to read the road layout and enough building facades to preserve the miniature-town feel.
- Do not flatten the world into a completely top-down map.
- Do not lower the camera so much that buildings hide the road network.

The camera should be selected by comparing the same actual scene at several angles, not by choosing a numerical angle in isolation.

---

## 5. Graph model and rules

The visible world is a visual representation of one underlying graph model. The graph model is the source of truth; 3D objects must never independently determine graph behavior.

### 5.1 Core mapping

| Graph concept | World representation |
|---|---|
| Vertex / node | Building or station |
| Edge | Road connecting two buildings |
| Directed edge | One-way road with directional arrow |
| Undirected edge | Two-way road |
| Edge weight | Numerical value displayed on or beside the road |
| Path | Sequence of connected vertices and edges |
| Cycle | A path that returns to its starting vertex |
| Connected graph | Every vertex is reachable from every other vertex, under the graph's direction rules |
| Disconnected graph | At least one vertex or group cannot be reached from another |
| Isolated vertex | Building with no connecting roads |

### 5.2 Directed and undirected mode

The graph has one graph-wide direction setting:

- **Undirected mode:** every road is two-way and has no one-way arrow.
- **Directed mode:** every road is one-way and has a visible direction arrow.

The setting is graph-wide. Individual roads do not independently switch between directed and undirected behavior.

In directed mode, reciprocal edges are allowed. For example, A → B and B → A are two distinct directed edges. They may be displayed as two adjacent directional lanes or another visually clear two-way pair.

Changing the graph-wide setting after roads exist must require an explicit conversion and confirmation. Never silently change graph meaning.

Suggested conversion behavior:

- Undirected → Directed: let the user choose whether each existing undirected road becomes two reciprocal directed edges or receives one chosen direction. Preview the effect before applying.
- Directed → Undirected: convert directed connections into undirected roads. If reciprocal edges have different weights, ask the user how to resolve the difference or clearly explain the conversion rule.

The exact conversion dialog can be designed later, but silent conversion is not acceptable.

### 5.3 Weighted and unweighted mode

The graph can be weighted or unweighted.

- **Weighted:** every road has a positive integer weight from 1 to 99.
- **Unweighted:** every road is treated internally as having a weight of 1. Users do not need to assign individual weights.

The 1–99 restriction is a deliberate initial interface rule, not a mathematical requirement of Dijkstra's algorithm. It keeps the first version easy to operate and avoids negative or fractional values.

The general model must clearly distinguish a road's visual length from its weight. A visually longer road is not automatically more expensive.

### 5.4 Simple graph restrictions

The initial version supports simple graphs only:

- No self-loops (a road cannot connect a building to itself).
- No parallel edges in the same direction between the same pair of vertices.
- In directed mode, A → B and B → A are allowed because they are different directed edges.

These restrictions keep the graph editor, adjacency matrix, adjacency list, and C implementation straightforward.

### 5.5 Vertex identity, labels, and ordering

Each vertex must have:

1. A stable internal ID used by the program.
2. A unique display label shown to the user.
3. A saved building asset/style assignment.
4. A world position.

Internal IDs must not change when a vertex is moved or renamed.

Deleting a vertex must not cause remaining vertices to be renamed or re-numbered. For example, if A, B, C, D, and E exist and C is deleted, the remaining labels stay A, B, D, and E. The next newly created label may be F rather than recycling C.

The adjacency matrix and adjacency list should use a consistent, documented ordering, preferably vertex creation/internal-ID order. The C implementation must map the stable IDs to array indices consistently.

### 5.6 Neighbor processing order

BFS and DFS traversal order can change depending on the order in which neighboring vertices are examined.

Use a deterministic default, preferably vertex creation/internal-ID order. If an optional neighbor-order setting is provided, show the selected order and use it consistently in the simulation and code explanation.

Tied choices in Dijkstra, Prim, and Kruskal should also be handled consistently and deterministically, so the same graph and settings produce the same result.

### 5.7 Graph intersections are not graph vertices

Two roads visually crossing do not automatically create a graph connection.

A connection exists only when the graph model contains the appropriate vertex and edges.

Where two roads cross without connecting, use a clear overpass/underpass or route one road around the other. Do not draw a cross-shaped junction that falsely suggests all roads connect.

---

## 6. Road design and automatic routing

Roads should look like physical miniature roads, not ordinary lines.

Preferred visual details:

- Warm mid-grey or charcoal asphalt, depending on the final palette.
- Dashed center markings where appropriate.
- Light stone curbs or sidewalks.
- Consistent road width.
- Small directional arrows in directed mode.
- Small roadside weight signs or labels in weighted mode.
- Clear endpoints that meet the intended buildings.

### 6.1 Automatic road construction

The user should only need to select two buildings to create an edge. The application generates the road geometry.

The initial version should use automatic road routing rather than requiring users to manually assemble modular road tiles.

The routing system should:

- Connect the intended building entrances or defined connection points.
- Prefer a straight road when clear.
- Add bends when buildings obstruct the route.
- Allow multiple bends if necessary.
- Avoid passing through buildings.
- Avoid awkward, unnecessary detours.
- Avoid road endpoints that stop randomly in the terrain.
- Use a repeatable/deterministic route for the same graph and building positions, unless the user deliberately changes the route.
- Update the road geometry when a connected building moves.

### 6.2 Road crossings

A road crossing without a graph connection must be visually distinct. Preferred options are:

- A raised bridge or overpass for one road.
- A route adjustment that avoids the crossing.

A true graph junction requires an explicit vertex and the corresponding edges. Do not infer a connection from a visual road intersection.

### 6.3 Road weight labels

In weighted mode, show each weight on a small sign or floating label near the road's midpoint or another clear location.

Weight labels should:

- Be readable at normal zoom.
- Avoid intersections and road markings.
- Avoid overlapping buildings or other signs.
- Use consistent size and placement.
- Never imply that visual road length equals weight.

In unweighted mode, hide weight signs by default to reduce clutter. They may appear when a road is selected or when the user opens its properties.

---

## 7. NPC and algorithm visualization

A small voxel NPC is used to make algorithm execution tangible.

### 7.1 NPC appearance

Initial design direction:

- Simple blocky character with head, body, arms, and legs.
- Bright orange safety vest or another clearly contrasting outfit.
- Small enough not to obscure roads or buildings.
- Readable from the fixed camera angle.
- Basic walking animation.
- Smooth turning at road bends.

The exact character design, proportions, and animation style remain open for visual exploration.

The NPC should not wander aimlessly when no simulation is running. It appears when an algorithm starts or when the user deliberately previews an execution.

### 7.2 Two kinds of NPC movement

The simulator must clearly distinguish actual graph traversal from repositioning.

**Actual traversal:**

- The NPC physically moves along a road that the algorithm is genuinely following.
- In directed mode, the NPC must respect the road arrow.
- The road may receive a brief or persistent highlight according to the operation.
- This movement represents actual traversal of a graph edge.

**Repositioning:**

- Some algorithms change their current working vertex without there being a direct edge from the NPC's previous position to the next current vertex.
- DFS recursion may return to a parent even when a directed road does not permit travel backward.
- The NPC must not walk backward against a one-way arrow or invent a graph connection.
- In these cases, use a distinct fade-out / reappear or similarly obvious repositioning effect.
- Repositioning is a visual change of the algorithm's working location. It is not edge traversal and must not illuminate or count a road as traversed.

Do not make the NPC independently choose a visually attractive route. The algorithm's execution determines the active vertex and edge.

### 7.3 When the NPC moves

The NPC should move when the algorithm's current working vertex changes and the transition represents a valid road traversal.

When the algorithm merely examines an edge (for example, checking a BFS neighbor or relaxing a Dijkstra edge), use a small light pulse along the road. Do not make the NPC travel back and forth for every edge examination.

For Kruskal, the algorithm is edge-focused. Do not force the NPC to visit every vertex as though Kruskal were BFS or DFS. Emphasize road evaluation, acceptance, and rejection. The NPC may remain near the active area or use a restrained construction/inspection cue, but it must not misrepresent Kruskal as a vertex traversal.

### 7.4 NPC movement speed

Provide an adjustable simulation speed. A default near 1× should feel responsive without making traversal tedious. A range such as 0.5× to 5× can be tested.

A proposed world speed of approximately 6 world units per second is only a prototype value. Final movement speed must be tuned after building scale and road length are established.

### 7.5 NPC visual status

- NPC should remain easy to distinguish from buildings and road-state colors.
- Do not make it so large that it blocks weight labels or road markings.
- Optional small distance indicators may appear during Dijkstra, but they should be contextual rather than permanent.

---

## 8. Algorithm requirements and behavior

All algorithms must operate on the shared graph model and produce a sequence of meaningful execution events. The visuals are a presentation of those events, not a separate or approximate simulation.

### 8.1 Breadth-First Search (BFS)

**Purpose:** Visit reachable vertices layer by layer from a selected starting vertex.

**Required input:** Starting vertex.

**Internal structures:** Queue and visited array/set.

**Simulation should show:**

- Starting vertex initialization.
- Enqueue operations.
- Dequeue operations.
- Neighbor examinations.
- Newly discovered vertices.
- Visited status.
- Final traversal order.

**NPC behavior:** The NPC moves when the current vertex changes and there is a valid road transition. If the next processed vertex is not directly reachable from the current physical location, use the distinct repositioning behavior.

In directed mode, BFS follows outgoing edges only.

For disconnected graphs, BFS visits only vertices reachable from the selected starting vertex. Unvisited components should remain clearly unvisited; this is not an error.

### 8.2 Depth-First Search (DFS)

Support two implementations:

1. Iterative DFS using a stack.
2. Recursive DFS using function calls / a recursive call stack.

**Required input:** Starting vertex.

**Internal structures:** Visited array/set, stack for iterative DFS, and call stack for recursive DFS.

**Simulation should show:**

- Current vertex.
- Neighbor examination order.
- Stack push/pop or recursive function entry/return.
- Newly visited vertices.
- Backtracking.
- Final traversal order.

In directed mode, DFS follows outgoing edges only. Backtracking in the algorithm does not permit the NPC to walk backward along a one-way road; use repositioning when there is no legal reverse movement.

For disconnected graphs, DFS visits only vertices reachable from the selected starting vertex.

### 8.3 Dijkstra's algorithm

**Purpose:** Find single-source shortest paths from one starting vertex to all other reachable vertices.

**Required input:** Starting vertex.

**Supported graph direction:** Directed or undirected.

**Weight rule:** All edge weights must be nonnegative. Under the initial UI rule, weights are positive integers from 1–99. Unweighted edges are treated as weight 1.

**Internal structures:** Distance array, predecessor/previous array, visited/finalized state, and priority queue or another clearly documented selection structure.

**Simulation should show:**

- Source distance initialized to 0.
- Other distances initialized to infinity.
- Current vertex selection.
- Edge examination / relaxation.
- Tentative distance calculation.
- Distance updates and previous-vertex updates.
- Finalized vertices.
- Resulting shortest paths and total distances.

A distance badge may appear above each building during execution. Keep it readable and avoid covering the building label.

For unreachable vertices, display infinity (∞) and explain that no path exists from the source.

The NPC moves only when the current vertex changes. Edge relaxation is shown with a road pulse, not unnecessary character movement.

### 8.4 Prim's algorithm

**Purpose:** Construct a minimum spanning tree by expanding from a starting vertex, repeatedly selecting the least-weight edge connecting the current tree to a vertex outside it.

**Required input:** Starting vertex.

**Graph requirement:** Undirected graph.

**Weights:** Weighted graphs use their assigned weights. If unweighted graphs are allowed, treat each edge as weight 1 and explain that several different minimum spanning trees may be equally valid.

**Simulation should show:**

- Starting vertex.
- Vertices already included in the tree.
- Candidate edges.
- The edge selected at each step.
- Updates to each outside vertex's best known connecting edge/weight.
- Current MST edge set and total weight.

Selected MST roads should remain highlighted. Candidate roads should look different from selected and rejected roads.

For a disconnected graph, Prim starting from one vertex only spans that vertex's connected component. The application must explain that a complete spanning tree cannot be created from that starting component alone.

### 8.5 Kruskal's algorithm

**Purpose:** Construct a minimum spanning tree by considering edges in ascending weight order and accepting an edge only when it joins two different connected components.

**Graph requirement:** Undirected graph.

**Weights:** Weighted graphs use their assigned weights. If unweighted graphs are allowed, treat every edge as weight 1 and explain that multiple equally minimal trees may exist.

**Simulation should show:**

- All candidate edges sorted by weight.
- Current edge being considered.
- Whether the edge is accepted or rejected.
- The reason for rejection when it would create a cycle.
- Current connected components.
- Accepted MST edges and total weight.

For equal-weight edges, use a deterministic tie rule, such as stable edge creation order, and explain that another tie choice may produce a different but equally valid MST.

For a disconnected graph, Kruskal should continue processing valid edges and produce a minimum spanning forest. Clearly explain that a complete MST does not exist because the original graph is disconnected.

Do not force the NPC to perform a vertex-by-vertex traversal for Kruskal. This is an edge-selection algorithm.

### 8.6 Algorithm compatibility summary

| Algorithm | Directed graph | Undirected graph | Starting vertex | Main internal structure |
|---|---:|---:|---:|---|
| BFS | Yes | Yes | Required | Queue + visited |
| DFS iterative | Yes | Yes | Required | Stack + visited |
| DFS recursive | Yes | Yes | Required | Call stack + visited |
| Dijkstra | Yes | Yes | Required | Distances + priority queue |
| Prim | No | Yes | Required | Candidate edges / best connection |
| Kruskal | No | Yes | Not required | Sorted edges + components |

Prim and Kruskal must be unavailable in directed mode, with a short explanation. If unweighted mode is supported for MST algorithms, every edge is treated as weight 1 and ties are explained.

---

## 9. Simulation execution, history, and controls

### 9.1 Simulation controls

The simulation controller appears only when an algorithm is being configured or executed. It should not remain permanently on the world.

Suggested controls:

- Restart / First step.
- Previous step.
- Play / Pause.
- Next step.
- Last step (optional).
- Reset / Exit simulation.
- Animation speed.
- Progress indicator.
- Current algorithm name.
- Current step count, e.g. `BFS — Step 5 of 12`.

The current state must be reflected accurately. A running simulation displays Pause, not Play.

Use familiar icons, with tooltips or small contextual labels so first-time users can understand them. Do not make the controller unnecessarily large by permanently showing long labels under every button.

A small, collapsible state legend may appear near the controller.

### 9.2 Editing lock during simulation

Once the algorithm begins, lock graph editing because changing the graph would invalidate the execution sequence.

While a simulation is active:

- Users may pause, resume, step forward, and step backward.
- Users may inspect code, matrix, list, and runtime state.
- Users may pan and zoom if this does not interfere with the running simulation.
- Users may not add, delete, move, or modify graph objects.
- Users must stop/reset the simulation before editing again.

Show a small `Simulation running` indicator and a clear Reset/Stop action.

### 9.3 Step-back and timeline correctness

Previous Step must restore the exact earlier state:

- NPC position and animation state.
- Building state indicators.
- Road highlights and pulses.
- Queue/stack contents.
- Visited values.
- Distance and predecessor values.
- Candidate and accepted edges.
- Connected components.
- Current code line.

The NPC position and visual state should be computed from the selected execution step or reconstructed deterministically. Do not rely only on reversing the last animation, because that can become inconsistent when users scrub through the timeline.

### 9.4 Execution history

Provide a chronological log of meaningful operations. Users may click a history item to inspect the corresponding graph and algorithm state.

Examples:

- `A was added to the queue.`
- `B was discovered from A.`
- `The edge B–C was examined.`
- `The tentative distance to D changed from 9 to 7.`
- `The edge C–D was rejected because it would create a cycle.`

Explanations should state both what happened and why, using accessible language.

---

## 10. User interface and interaction design

### 10.1 Overall layout

The world is the dominant workspace. When secondary panels are closed, aim for approximately 85–90% of the available viewport to remain world space. This is a design target, not a strict measurement.

The application should be designed desktop-first.

Primary areas:

1. Main voxel world.
2. Minimal top bar.
3. Toggleable floating tool dock on the left.
4. Collapsed inspector rail on the right.
5. Temporary simulation controller at the bottom-center.

Avoid a conventional dashboard layout with large permanent cards and panels.

### 10.2 Top bar

Keep the top bar approximately 40px tall as an initial desktop target.

Contents:

- Project name, initially `My Graph` or `Untitled Graph`.
- Undo.
- Redo.
- Settings.
- Help / keyboard shortcuts.

Optional small graph counts may be displayed unobtrusively. Do not overload the top bar with graph statistics or algorithm controls.

### 10.3 Toggleable left-side Toolbox

The Toolbox is collapsed by default. When closed, show one compact floating button with a recognizable toolbox icon and the label `Toolbox`.

When opened, it displays three categories:

**Build**

- Place Building.
- Build Road.
- Select.
- Erase.
- Edit.

**Algorithms**

- BFS.
- DFS.
- Dijkstra.
- Prim.
- Kruskal.

**World**

- Generate Random Graph.
- Auto Arrange.
- Toggle Grid.
- Reset Camera Position.
- Graph Settings.
- Clear World.

The dock may be a compact vertical floating pill or a small categorized panel. The final appearance should be tested in the actual world layout.

The dock should close or minimize when appropriate, but closing it must not unexpectedly cancel an active tool. The selected tool should remain clearly indicated.

When a tool is active, show a small contextual instruction, such as:

- `Place Building — Click an empty location.`
- `Build Road — Select a starting building, then a destination.`
- `Select — Click a building or road to inspect it.`

### 10.4 Right-side Inspector rail

The inspector is collapsed by default and appears as a narrow vertical rail on the right.

Tabs must have both recognizable icons and short text labels. Icon-only navigation was found to be ambiguous in the initial reference.

Required tabs:

1. **Code** — generic C algorithm implementation and graph-specific C construction snippet.
2. **Matrix** — current adjacency matrix.
3. **List** — current adjacency list.
4. **State** — internal algorithm data structures and execution state.

The current refined reference uses a compact icon-plus-label rail. Preserve that idea. A starting rail width around 60–90px may be tested; it should remain as narrow as practical while labels are readable.

When opened, the inspector should expand to approximately 360px as an initial desktop target. It should support:

- **Overlay mode (default):** the sidebar covers a small part of the world without resizing it.
- **Pinned mode:** the sidebar remains open and the world shifts/resizes to make room.

The user should be able to switch tabs without navigating to a separate page. The sidebar should not automatically open over the world whenever an algorithm starts.

### 10.5 Inspector content

**Code tab**

- Show the C function corresponding to the current operation or selected algorithm.
- Highlight the currently executing line during simulation.
- Provide brief explanations for the highlighted line.
- Allow users to inspect the complete implementation.
- Include a `Your Graph as C` or equivalent view that displays the user's actual vertices and edges using graph-construction calls.

**Matrix tab**

- Display the current adjacency matrix.
- Update automatically when vertices or roads change.
- Allow selecting a cell to highlight the corresponding buildings and road.
- For unweighted graphs, show 0/1 values.
- For weighted graphs, show the edge weight where an edge exists and a clear empty/no-edge marker where it does not.
- Directed graphs should produce a matrix that reflects edge direction; it need not be symmetric.

**List tab**

- Display each vertex and its adjacent/outgoing vertices.
- For directed graphs, show outgoing neighbors.
- For undirected graphs, show all neighbors.
- For weighted graphs, show neighbor and weight together.
- Allow selecting an entry to highlight the related graph objects.

**State tab**

Display the internal structures relevant to the active algorithm:

- BFS queue and visited array.
- DFS stack or recursive call stack and visited array.
- Dijkstra distance array, predecessor array, and priority queue.
- Prim's selected vertices, candidate edges, and best known connection.
- Kruskal's sorted edge list, accepted/rejected edges, and connected components.

### 10.6 Contextual object menus

Most editing should happen directly in the world.

When a building is selected, show a compact contextual menu with:

- Rename.
- Connect / Build Road.
- Properties.
- Change Appearance.
- Delete.

When a road is selected, show:

- Edit Weight.
- Change Direction (where applicable).
- Edit Road Appearance (optional).
- Delete Connection.

The menus must be small and must not obstruct nearby objects. Right-click menus may be supported, but must not be the only way to access actions.

### 10.7 First-time onboarding

Start users in an empty or mostly empty world.

Use short, contextual prompts instead of a long forced tutorial.

Initial prompt:

`A blank world. Every building represents a vertex. Every road represents an edge. Start constructing your graph.`

After the first building:

`Your first vertex has been created. Place another building and connect them with a road.`

After the first road, explain that the user has created their first graph connection and introduce the optional Matrix, List, and Algorithms tools.

### 10.8 Suggested keyboard shortcuts

| Shortcut | Action |
|---|---|
| B | Toggle Toolbox |
| N | Place Building |
| R | Build Road |
| V | Select Tool |
| X | Eraser |
| A | Open Algorithms |
| I | Toggle Inspector |
| Esc | Close panel / exit active tool |
| Ctrl + Z | Undo |
| Ctrl + Y | Redo |
| Space | Play / Pause simulation |
| Right Arrow | Next execution step |
| Left Arrow | Previous execution step |
| Delete | Delete selected object |

Shortcuts must not trigger while the user is typing in a text field. A shortcut guide should be available through Help.

---

## 11. Algorithm-state visuals and color language

Use visual state indicators that are separate from the architectural appearance of each building. Do not recolor entire buildings to communicate algorithm state.

### Corrected state color mapping

| State | Color | Suggested visual treatment |
|---|---|---|
| Starting vertex | Purple | Ground ring |
| Waiting in queue / stack | Amber / yellow | Ground ring |
| Currently processing | Cyan | Roof beacon and subtle pulse |
| Completed / visited | Teal | Ground indicator or small flag |
| Edge being examined | Temporary light pulse | Light travels along the road |
| Edge selected into MST / final path | Teal | Persistent road illumination |
| Edge rejected by Kruskal | Muted red / neutral | Road dims and a small X appears |

The currently processed vertex must be more visually prominent than a vertex merely waiting in the queue or stack.

Use shape and placement in addition to color so that meaning does not rely on color alone.

### State legend

During simulation, show an optional, compact, collapsible legend near the simulation controller. The legend must match the actual visual indicators exactly.

The selected reference image's revised legend should be corrected to this mapping: purple = Start, amber = Queue/Stack, cyan = Current, teal = Completed.

---

## 12. Graph analysis and optional learning features

These features are useful but should not displace the core world-building experience.

### 12.1 Graph analysis panel

An optional panel can report:

- Number of vertices.
- Number of edges.
- Directed or undirected.
- Weighted or unweighted.
- Connected or disconnected.
- Number of connected components (where applicable).
- Presence of cycles.
- Isolated vertices.
- Graph density (optional).

The panel should be available on demand rather than permanently displayed.

### 12.2 Scenario templates

Optional templates can help users start quickly:

- Social network.
- Navigation network.
- Computer network.
- Connection planning / utility network.

Templates must remain editable. They should populate the same world editor rather than opening a separate visualizer.

### 12.3 Algorithm comparison mode

A later enhancement could let users compare two algorithms on the same graph, such as:

- BFS vs. DFS.
- Iterative DFS vs. recursive DFS.
- Prim vs. Kruskal.

Show differences in traversal order, candidate choices, number of edges examined, or MST results. This should be implemented only after individual algorithm simulations are reliable.

### 12.4 Challenge mode

A later learning feature could ask the user to predict:

- BFS traversal order.
- DFS traversal order.
- A shortest path.
- The next edge chosen by Prim.
- Whether Kruskal accepts or rejects an edge.

The user submits a prediction, then runs the simulation to check it. This should remain optional and should not turn the whole application into a quiz interface.

---

## 13. Explicit user capabilities and restrictions

### Users can

- Create and edit a graph by placing buildings and connecting them with roads.
- Move buildings and have connected road geometry update.
- Rename vertices without changing their internal identities.
- Choose building appearances from a cohesive building collection.
- Add and remove roads.
- Set the graph to directed or undirected mode.
- Set the graph to weighted or unweighted mode.
- Assign valid edge weights from 1 to 99 in weighted mode.
- Create isolated vertices, cycles, and disconnected components.
- Inspect the adjacency matrix and adjacency list.
- Run BFS, iterative DFS, recursive DFS, Dijkstra, Prim, and Kruskal on compatible graphs.
- Play, pause, step forward, step backward, reset, and adjust simulation speed.
- Inspect the corresponding C code and internal algorithm state.
- Save or export a graph/project (recommended feature for implementation).

### Users cannot in the initial version

- Create self-loops.
- Create parallel edges in the same direction between the same pair of vertices.
- Run Prim or Kruskal on directed graphs.
- Use negative, zero, fractional, or greater-than-99 edge weights in the initial weighted editor.
- Edit the graph while an algorithm simulation is active.
- Freely rotate the camera or change its viewing angle.
- Move buildings along a third/depth axis; building placement remains on the logical ground plane.
- Run arbitrary user-written C programs in the initial controlled code viewer.
- Create and execute custom graph algorithms.
- Run algorithms outside the initial supported list, such as Bellman-Ford, Floyd-Warshall, A*, matching, or network flow.
- Treat an ordinary visual road crossing as a graph connection unless a vertex and corresponding edges exist.

These are deliberate initial-scope restrictions, not errors. When an action is unavailable, explain why instead of silently ignoring the user's input.

---

## 14. Technical architecture

### 14.1 Separate graph data from 3D rendering

The underlying graph model must be independent of Three.js objects.

The algorithms should operate on graph data, not on rendered buildings or roads. The renderer should display the graph data. Moving a building changes its world position and road geometry but does not change graph connectivity.

Suggested components:

1. **Shared Graph Model:** Stores vertices, edges, labels, weights, direction, and graph settings.
2. **World Renderer:** Displays terrain, buildings, roads, signs, labels, lights, and decorations.
3. **Graph Editor:** Handles placement, selection, movement, connections, deletion, and contextual menus.
4. **Road Routing System:** Creates and updates road geometry between buildings while avoiding obstacles.
5. **Algorithm Engine:** Executes BFS, DFS, Dijkstra, Prim, and Kruskal.
6. **Execution Event System:** Emits meaningful algorithm steps and state changes.
7. **NPC Controller:** Animates the NPC using the algorithm's events and valid graph transitions.
8. **Code Viewer:** Displays generic C implementations and highlights the relevant lines.
9. **Graph Representation Viewer:** Generates adjacency matrices and adjacency lists from the shared graph model.
10. **Runtime Inspector:** Shows queues, stacks, distances, edge candidates, components, and other execution state.
11. **Project Persistence:** Saves graph structure, labels, building appearance assignments, object positions, and relevant settings.

### 14.2 Three.js direction

Three.js is the chosen direction for the 3D world. React Three Fiber may be considered if React is used, but it is not mandatory.

Use 3D rendering for:

- Voxel buildings.
- Roads and intersections.
- Terrain and environmental objects.
- NPC and animation.
- Lighting, materials, and shadows.

The logical graph remains two-dimensional in its placement model: each building has an X/Y ground position. The 3D renderer projects that position into the chosen fixed camera view. Users do not manipulate vertices along a depth axis.

The exact projection type and camera configuration remain open.

### 14.3 C execution and code synchronization

C is the initial target language.

Preferred long-term approach: compile the actual C algorithm implementation to WebAssembly so the browser can execute it and report meaningful execution events to the visualizer.

The code viewer should not merely show code that looks related while an unrelated JavaScript implementation performs the algorithm. If a separate simulation engine is used during an early prototype, be transparent about that distinction and keep the event interface compatible with a future C/WebAssembly engine.

The application should provide two code views:

**Generic Algorithm Code:** the C implementation of the selected algorithm or graph operation.

**Your Graph as C:** a C snippet that constructs the user's actual vertices and edges, for example:

```c
addVertex("A");
addVertex("B");
addVertex("C");

addEdge("A", "B", 5);
addEdge("B", "C", 3);
```

The actual generated code must match the selected graph type, weights, and direction setting.

### 14.4 Execution events

Use a clear event format between the algorithm engine and the visualizer. Example event types:

- `vertex_discovered`
- `vertex_processed`
- `edge_examined`
- `edge_relaxed`
- `queue_enqueue`
- `queue_dequeue`
- `stack_push`
- `stack_pop`
- `recursive_call`
- `recursive_return`
- `distance_updated`
- `edge_accepted`
- `edge_rejected`
- `component_merged`
- `algorithm_finished`

Each event should identify the relevant stable vertex IDs or edge IDs and contain the information needed to update the graph, NPC, code line, and data inspector.

The visualizer should not need to know whether the algorithm was written in C, C++, or Python. This keeps future language changes manageable.

### 14.5 Performance and fallback

The application should remain usable on ordinary desktop computers, including systems with integrated graphics.

Recommendations:

- Keep geometry reasonably simple.
- Use shared/reusable building and road assets.
- Avoid unnecessary real-time shadows on every object.
- Keep particles and glow effects limited.
- Avoid continuous rendering when nothing is changing, where practical.
- Provide a reduced-effects setting if needed.
- Consider a simpler fallback renderer if the 3D environment cannot run well.

---

## 15. Saving, undo, and project handling

Recommended initial project capabilities:

- Undo and redo graph edits.
- Save the current graph and world layout.
- Reopen a saved project with building appearances and positions intact.
- Export graph data in a documented format such as JSON.
- Export a screenshot or image of the world (optional).
- Clear the world after confirmation.

Saved data should include stable vertex IDs, display labels, edge IDs, direction, weights, building styles, positions, and graph settings.

Simulation history may be saved as a separate optional record rather than being required for every project save.

---

## 16. Development priorities

Do not attempt to build every feature at once. Establish a functioning graph model and a reliable world editor before adding elaborate visual effects.

### Phase 1 — World and graph foundations

- Set up the Three.js world and fixed-camera interaction.
- Create the terrain and initial building asset collection.
- Place, select, move, rename, and delete buildings.
- Automatically connect buildings with roads.
- Implement directed/undirected and weighted/unweighted settings.
- Enforce simple graph restrictions.
- Implement stable vertex and edge identities.
- Implement undo/redo.
- Build adjacency matrix and adjacency list views.

### Phase 2 — First algorithm simulations

- Implement BFS.
- Implement iterative and recursive DFS.
- Add execution events and step controls.
- Add NPC movement and repositioning behavior.
- Add algorithm-state rings, beacons, and road pulses.
- Add the C code viewer and runtime state inspector.

### Phase 3 — Weighted algorithms

- Implement Dijkstra.
- Implement Prim.
- Implement Kruskal.
- Add distance badges, candidate-edge states, accepted/rejected road effects, and connected-component display.
- Handle disconnected graphs correctly.

### Phase 4 — Visual and interaction polish

- Refine camera perspective using the actual assets.
- Improve road routing and crossing handling.
- Refine NPC animations.
- Improve tooltips, contextual menus, and keyboard shortcuts.
- Add onboarding and graph templates.
- Add project saving/export.
- Add reduced-effects/performance options.

### Phase 5 — Optional enhancements

- Algorithm comparison mode.
- Challenge mode.
- More building skins and architectural assets.
- More graph analysis tools.
- Additional algorithms if the course scope expands.

---

## 17. Acceptance criteria and important test cases

The following checks should be used to confirm that the simulator is behaving correctly.

### Graph editor

- Creating a building creates exactly one vertex with a stable internal ID and unique label.
- Creating a road adds exactly one graph edge.
- Moving a building updates connected road geometry without changing graph connectivity.
- Deleting a building removes its incident edges.
- Duplicate labels are rejected or resolved clearly.
- Self-loops and parallel edges are rejected.
- Reciprocal directed edges are supported.
- Road crossings without vertices do not create graph connections.
- Every road endpoint visibly meets its intended building.

### Representations

- The matrix and list always match the current graph.
- Directed edges appear in the correct direction.
- Weighted edges show the correct values.
- Unweighted edges are represented as weight 1 internally.
- Vertex ordering is stable and documented.
- Selecting a matrix cell or list entry highlights the correct world objects.

### Algorithms

- BFS and DFS respect edge direction.
- BFS uses a queue and visits each reachable vertex at most once.
- DFS supports both iterative and recursive implementations.
- Dijkstra produces correct shortest distances for the supported weights.
- Dijkstra shows infinity for unreachable vertices.
- Prim selects only edges connecting the current tree to an outside vertex.
- Kruskal rejects edges that would create a cycle.
- Prim and Kruskal are unavailable for directed graphs.
- Disconnected graphs produce the correct partial traversal, component tree, or forest result.
- Tie-breaking is deterministic and documented.

### NPC and simulation

- NPC walking follows valid roads and respects one-way directions.
- Repositioning is visually distinct from actual traversal.
- Edge examination is shown with a road pulse rather than unnecessary NPC movement.
- Kruskal is shown as edge selection, not incorrectly as a vertex traversal.
- Editing is locked during execution but inspection remains available.
- Previous Step restores the exact prior visual and algorithm state.
- The displayed C code line corresponds to the current execution event.

### Interface

- The world remains the primary focus when panels are closed.
- Toolbox is hidden by default and can be opened through a button or shortcut.
- Inspector is collapsed by default and uses icon-plus-label tabs.
- Code, Matrix, List, and State are understandable at a glance.
- Simulation controls only appear when needed.
- Tooltips explain compact controls.
- The state legend matches the actual colors and indicators.
- The interface does not turn into a conventional dashboard.

---

## 18. Confirmed decisions vs. unresolved choices

### Confirmed project direction

- A voxel-inspired graph-building sandbox.
- Mostly empty world at the beginning.
- Buildings represent vertices.
- Roads represent edges.
- A curated collection of varied buildings and houses; not one identical tower for every vertex.
- Roads are generated automatically between selected buildings.
- A voxel NPC physically demonstrates algorithm execution.
- The world is the dominant part of the screen.
- Minimal, contextual, mostly hidden interface panels.
- Small top bar.
- Toggleable Toolbox on the left.
- Collapsed icon-plus-label inspector rail on the right.
- Inspector tabs: Code, Matrix, List, State.
- Compact bottom simulation controller that appears during execution.
- Fixed camera angle; panning and zooming are allowed; free camera rotation is not.
- C is the initial algorithm language.
- The underlying graph model is separate from Three.js rendering.
- Directed/undirected mode is graph-wide.
- Positive integer edge weights 1–99 in weighted mode; unweighted edges are treated as 1.
- Simple graphs only: no self-loops or parallel edges in the same direction.
- Disconnected graphs are supported and handled correctly.
- Graph editing is locked during an active simulation, while inspection remains available.
- NPC traversal and repositioning must be visually distinct.
- Execution history must support accurate step-back.

### Unresolved design choices

- Exact camera perspective and angle.
- Whether to use orthographic projection or another projection that best reproduces the reference.
- Exact building asset collection, including which building types are included in the first release.
- Exact road style, width, markings, signpost design, and bridge appearance.
- Exact terrain size, border, and decoration.
- Final daytime color palette and lighting balance.
- Exact NPC model and walking animation.
- Exact width and animation behavior of the tool dock and inspector.
- Exact road-routing method for complicated obstacles and crossings.
- Whether unweighted MST algorithms are exposed in the initial UI or reserved for weighted graphs with an explanatory note.
- Final default speed and camera zoom limits.

These items should be decided through visual mockups, small working prototypes, and usability tests. Do not treat candidate numerical camera values or prototype dimensions as finalized specifications.

---

## 19. Final product statement

Graph World is a miniature voxel town that users build into a graph. Buildings are vertices, roads are edges, and graph algorithms bring the world to life through a small NPC that explores or demonstrates the network's construction.

Users should be able to create a graph naturally without first confronting a dense programming interface. When they want to understand what is happening underneath, they can open the inspector to view the C implementation, adjacency matrix, adjacency list, and internal algorithm state.

The world remains visible throughout. The code and data structures support the experience rather than replacing it.

**Build the world. Connect the buildings. Run the algorithms. Understand the graph.**
