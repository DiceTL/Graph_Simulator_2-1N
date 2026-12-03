# Graph World — UX & Interaction Design

> **Status:** Accepted (authoritative; subsequent changes follow Change Control in `docs/constitution.md`).
>
> **Owns:** Layout regions, screen and panel inventory, information architecture, screen-level interaction flows, UI states, desktop responsive behavior, accessibility requirements, keyboard shortcuts, and UI/UX requirements extracted from reference imagery.
>
> **Related owning docs:** Product requirements & acceptance criteria in [spec.md](./spec.md); visual palette, typography, state colors, and voxel asset tokens in [design-system.md](./design-system.md); reference provenance in [references/README.md](./references/README.md).

---

## 1. Visual Reference Extraction & Corrections

- **Reference asset:** [`docs/references/warm-town-reference.webp`](./references/warm-town-reference.webp)
- **Classification:** Type = `UI/UX + Visual identity` | Intent = **`Strong inspiration`** (concept baseline; written requirements below supersede defects in the image).

### Preserved UI/UX Patterns from Reference
- Warm miniature diorama occupying ~85–90% of the desktop viewport when secondary panels are closed.
- Minimal light top bar with menu/title on the left and Undo, Redo, Settings, Help icon controls on the right.
- Single compact floating `Toolbox` button anchored at mid-left when collapsed.
- Narrow vertical right-side Inspector rail featuring **icon + short text label** tabs (`Code`, `Matrix`, `List`, `State`).
- Compact bottom-center simulation controller with progress bar, algorithm/step caption (`BFS — Step 5 of 12`), speed control, and a compact state legend tucked directly above it.
- Fixed elevated three-quarter camera view exposing both rooftops (for road topology) and facades (for miniature-town readability).

### Explicit UI/UX Corrections Over Reference Image
1. **Unambiguous road endpoints & crossings:** Every road must terminate cleanly at its target building entrances (fixing dangling road stubs visible near `C`, `F`, and the upper-right building). Visual road crossings must never form a false 4-way junction without a vertex (fixing the central X-crossing).
2. **One consistent label per building:** Every building must display exactly one floating vertex label (fixing the unlabeled upper-right brick building and the duplicated `D` label on the bakery).
3. **Corrected state legend:** Match the canonical color + shape mapping defined in [design-system.md](./design-system.md), correcting the mismatched Current/Queue colors in the concept image.
4. **Discoverable simulation controls:** Separate Restart vs. Previous Step, include Reset/Exit simulation, and provide tooltips/accessible names for all icon buttons.
5. **Readable weight signs:** Place weight signs consistently so none are obscured or tilted unreadably (fixing the tiny label near `C`).

---

## 2. Layout Architecture & Screen Inventory

Graph World is a **single-canvas desktop-first workspace** without page navigation. All views open as lightweight overlays, drawers, or contextual popovers over the 3D voxel world.

### Primary Layout Regions

| Region | Default State | Target Dimensions `[Open Visual Tuning — ADR-007]` | Purpose |
|---|---|---|---|
| **1. Main Voxel World Canvas** | Always visible | ~85–90% viewport area when panels are closed | Interactive 3D graph-building and simulation canvas |
| **2. Minimal Top Bar** | Always visible | Full width × ~40px height | Project menu/name (`My Graph` / `Untitled Graph`), Undo, Redo, Sound Mute/Unmute, Settings, Help/Shortcuts, optional unobtrusive vertex/edge counts |
| **3. Floating Left Toolbox** | Collapsed to `Toolbox` pill | Compact floating button → categorized floating vertical dock | Houses **Build**, **Algorithms**, and **World** tools |
| **4. Right Inspector Rail & Panel** | Collapsed to narrow rail | Rail ~60–90px wide → Expanded panel ~360px wide | Tabbed inspection of `Code`, `Matrix`, `List`, and `State` in **Overlay** (default) or **Pinned** mode |
| **5. Bottom-Center Simulation Controller** | Hidden during editing | Compact floating bar + collapsible state legend | Appears only during algorithm setup or execution |

### Information Architecture

```text
Top Bar
├── Project Menu (New, Save/Export JSON, Import JSON, optional Screenshot, Clear World)
├── Editable Project Name ("My Graph")
└── Global Actions: Undo | Redo | Sound Toggle (Mute/Unmute) | Settings (Directed/Undirected, Weighted/Unweighted, Always Show Full Edge Labels, Sound Effects, Reduced Effects) | Help & Shortcuts

Left Toolbox (Collapsed by default; closing does NOT cancel active tool)
├── Build: Place Building | Build Road | Select | Erase | Edit
├── Algorithms: BFS | DFS (Iterative / Recursive) | Dijkstra | Prim | Kruskal
└── World: Generate Random Graph | Auto Arrange | Toggle Grid | Reset Camera | Graph Settings | Clear World

Right Inspector Rail (Collapsed by default; does NOT auto-open on simulation start)
├── Code (Generic C implementation + synchronized line highlight + line explanation + "Your Graph as C")
├── Matrix (Live Adjacency Matrix + cell-to-world highlight)
├── List (Live Adjacency List + entry-to-world highlight)
└── State (Live algorithm internal structures + clickable Execution History)

Bottom-Center Simulation Controller (Contextual — simulation only)
├── Collapsible State Legend (canonical vertex states per docs/design-system.md)
├── Status Banner ("Simulation running" + Reset/Exit Simulation button)
└── Controls: Restart | Previous Step | Play/Pause | Next Step | Last Step (opt) | Progress Bar | "<Alg> — Step X of Y" | Speed Selector (0.5×–5×)
```

---

## 3. Screen-Level Interaction Flows

### 3.1 First-Time Progressive Onboarding
Start on an empty plot with concise, dismissible contextual prompts—never a blocking modal wizard:
1. **Empty world:** `"A blank world. Every building represents a vertex. Every road represents an edge. Start constructing your graph."`
2. **After 1st building:** `"Your first vertex has been created. Place another building and connect them with a road."`
3. **After 1st road:** Brief prompt explaining the user created their first graph connection and pointing gently to the right-side **Matrix**, **List**, and **Algorithms** controls.

### 3.2 Active Tool Guidance & Core Build Interactions
Whenever a build tool is active, show a compact non-blocking contextual hint banner (e.g., top-center below the top bar) and keep the active tool badge visible even when the Toolbox closes:

- **Place Building (`N`):** Hint `"Place Building — Click a valid plot location. Press Q / E to rotate."` Displays a **natural-material placement preview** (the actual selected building model with its normal recognizable materials and colors—not a full-building cyan hologram) that follows the pointer, snaps to the grid, reflects the active orientation, shows occupied footprint cells separately from the building model, indicates the primary entrance/access side, and clearly distinguishes valid vs. invalid placement states through a separate footprint, outline, or placement indicator (with a concise reason cue when invalid). Users can rotate the preview via `Q` (45° CCW), `E` (45° CW), or clickable CW/CCW rotate controls in the active tool banner **without exiting Place Building mode**; every rotation immediately updates the preview model, footprint, highlighted cells, connection ports, and validity. Clicking an invalid location shows non-blocking feedback and never mutates graph data. Clicking a valid location places the building, assigns the next non-recycled label (`A`, `B`, ...), and records an undoable edit. *(One-shot Place Building returns to `select` on valid placement; `ADR-007` / `ADR-011` Accepted: under `T1.3d` `B3`, the preview preserves `T1.4b`'s `5×5` grid-cell visual placement indicator around the `2.6u` scaled model—distinct from `B3`'s `4.0×4.0` world-unit access perimeter and actual collision validation geometry—and `Q`/`E` rotation is purely aesthetic without altering road attachments or invalidating valid placement.)*
- **Build Road (`R`):** Hint `"Build Road — Select a starting building, then a destination."` Clicking building 1 highlights it; clicking building 2 validates simple-graph rules, auto-routes a road across available building ports (never capped at degree 4), prompts/defaults weight in weighted mode (`1`–`99`), and shows an inline explanation if rejected (self-loop or duplicate same-direction edge).
- **Select (`V`):** Hint `"Select — Click a building or road to inspect it. Drag a building to move."` Opens the compact contextual object menu near the selected object without obstructing adjacent objects.
  - **Moving an existing building:** Dragging a selected building (or choosing `Move` from its contextual menu) activates the same **natural-material placement preview** at the proposed destination, supporting live `Q`/`E` and UI rotation while moving, showing separate occupied footprint cells and placement validity indicators, keeping the entrance/access indicator visible, and displaying lightweight preview geometry for adjusted incident roads (recomputed only when the snapped grid position or orientation changes; `T1.3d` Accepted: rotation requires zero re-routing, and Move previews selectively invalidate/recompute affected routes without preserving stale colliding routes, then run deterministic full-network routing on commit). Confirming a valid drop commits an undoable move/rotate edit; pressing `Esc` or releasing on an invalid location cancels cleanly without altering committed graph state.
  - **Selecting a road & shared-tile disambiguation:** Clicking a road identifies its complete logical edge—highlighting the full route (preserving lane offset and overpass elevation), highlighting both endpoint buildings, displaying its complete endpoint-and-weight label, and syncing with Matrix/List. Hit testing prioritizes (1) selectable edge signposts/directional markers, (2) per-edge lane/overpass picking regions, and (3) shared pavement tiles. When clicking shared pavement traversed by a single edge, select it immediately; when multiple edges genuinely overlap the clicked tile, hover previews the primary edge with a multi-edge hint (`+N more`), repeated clicks cycle deterministically through co-located edges, and the Road Selected menu provides a compact edge-switcher control so users never guess or silently select an unrelated edge. *(`T1.3d` / `ADR-005` / `ADR-012` Accepted: Under non-merging octilinear routing, independent edge picking operates directly across Crossing Zones, multi-level overpasses, and separate reciprocal dual lanes.)*
- **Edit:** Opens quick inline editing for building appearance/orientation/label or road weight/direction.
- **Erase (`X`):** Clicking a building deletes the vertex + incident edges atomically; clicking a road deletes the edge (using the same unambiguous edge picking).

### 3.3 Contextual Object Menus
All contextual actions must be accessible via normal left-click selection (right-click context menu may be supported as a shortcut, never the sole entry point):

- **Building Selected Menu:** `Rename` | `Connect / Build Road` | `Rotate (CCW / CW)` | `Move` | `Properties` | `Change Appearance` | `Delete`
- **Road Selected Menu:** `[Co-located Edge Switcher (only when clicked on a multi-edge shared tile)]` | `Edit Weight` (in weighted mode, `1`–`99`) | `Change Direction` (in directed mode: reverse or add reciprocal edge if absent) | `Edit Road Appearance` (optional) | `Delete Connection`

### 3.4 Directed / Undirected Conversion Flow
When toggling between Undirected and Directed mode while edges already exist:
1. Open a focused confirmation dialog summarizing the pending change (never convert silently).
2. **Undirected → Directed:** Let the user choose whether existing roads become reciprocal two-way pairs (`A → B` and `B → A`) or single-direction edges, showing a preview summary before applying.
3. **Directed → Undirected:** Explain how directed edges merge into undirected roads; if reciprocal edges carry differing weights, ask the user which resolution rule to apply (e.g., keep lower weight, keep higher weight, or specify) before applying.

### 3.5 Algorithm Configuration, Execution Lock & Timeline Navigation
1. User opens Toolbox → **Algorithms** (`A`) and chooses an algorithm.
   - If incompatible with current graph mode (e.g., Prim/Kruskal in Directed mode), the item remains visible with a disabled/info cue and clear explanation rather than disappearing silently.
   - For DFS, allow choosing **Iterative (Stack)** or **Recursive (Call Stack)**.
   - For algorithms requiring a starting vertex (BFS, DFS, Dijkstra, Prim), prompt the user to click a building in the world (or pick from a compact dropdown) in the bottom controller setup bar.
2. Starting execution activates the **Editing Lock**:
   - Displays a subtle `Simulation running` badge and prominent `Reset / Exit` action.
   - Build tools and object mutations are disabled; clicking disabled edit actions briefly explains `"Stop or reset the simulation to edit the graph."`
   - Panning, zooming, and switching Inspector tabs (`Code`, `Matrix`, `List`, `State`) remain fully interactive.
3. Stepping & History:
   - `Play` toggles to `Pause` immediately while running.
   - `Previous Step` / `Next Step` / `Restart` / clicking any entry in **Execution History** (inside the `State` tab) immediately reconstructs the exact step snapshot across the 3D scene, NPC, active C line, and runtime structures.
4. Exiting simulation clears all algorithm overlays (rings, beacons, road pulses, distance badges, NPC) and restores normal editing mode.

### 3.6 Bidirectional Inspector Highlighting
- Clicking or hovering a cell `(u, v)` in the **Matrix** tab highlights buildings `u`, `v`, and road `(u, v)`'s complete logical route (preserving lane offset, overpass elevation, and full endpoint-and-weight label) in the 3D world.
- Clicking or hovering an entry in the **List** tab highlights the source building, target neighbor, and connecting road route + full label in the 3D world.
- Selecting or hovering a building or road in the 3D world highlights its corresponding row, cell, or entry when Matrix or List is open.

### 3.7 Camera Interaction
- **Allowed:** Pan (click-drag with spacebar/middle-mouse or pan gesture) and Zoom (mouse wheel / trackpad pinch / `+`/`-` zoom controls within comfortable readability limits), plus `Reset Camera Position`.
- **Disabled:** Free camera orbit/rotation and changing elevation or horizontal viewing angle.

---

## 4. UI States Matrix

| State | Visual / Interactive Behavior |
|---|---|
| **Empty World** | Open muted terrain, perimeter trees/hedges, initial onboarding prompt, collapsed Toolbox & Inspector rail. |
| **Editing (Idle)** | Select cursor default; Top bar, Toolbox button, and Inspector rail available; Simulation controller hidden. |
| **Tool Active** | Active tool chip + one-line instruction banner (including clickable CCW/CW rotate controls during Place/Move); natural-material building preview + separate footprint cell highlight + valid/invalid placement indicator on canvas; `Esc` exits tool or cancels move cleanly. |
| **Object Selected** | Subtle selection outline on building, or continuous per-edge route highlight ribbon + endpoint building highlights + full edge label on road; compact contextual menu anchored without covering nearby labels (includes edge switcher on multi-edge shared tiles). |
| **Validation / Restriction Feedback** | Non-blocking toast or inline popover explaining *why* an action was rejected (e.g., self-loop, duplicate label, Prim in directed mode; `T1.3d`: or honest `unresolved_capacity` diagnostic when physical space is exhausted without hiding/merging the logical edge). |
| **Inspector Overlay vs. Pinned** | Overlay (default): 360px drawer floats over right edge without resizing canvas. Pinned: canvas container resizes smoothly so nothing is hidden behind the panel. |
| **Simulation Configuring** | Bottom controller visible requesting starting vertex / DFS variant before `Play` / `Next Step` activates. |
| **Simulation Running / Paused** | Editing lock active; `Play`/`Pause` button reflects live playback state; state legend collapsible above controller; NPC + state indicators active. |
| **Simulation Completed** | Progress bar at 100%, final result summary (traversal order, shortest distances, or MST/forest total weight) shown in controller/State tab; user can still step backward or click Reset to edit. |

---

## 5. Responsive Behavior (Desktop-First)

- **Primary target:** Desktop viewports `≥ 1280×720` (comfortable workspace down to `1024×640`).
- On narrower desktop windows (`1024px`–`1279px`), default the Inspector strictly to **Overlay** mode to preserve 3D canvas space and compact the bottom simulation controller padding.
- Mobile/touch-first layouts are out of scope for v1 (display a polite desktop-recommended notice below `900px` width `[Assumption]`).

---

## 6. Accessibility & Keyboard Shortcuts

### Accessibility Standards
- **Never color-only:** Every algorithm state combines color with a distinct shape/placement (ground ring vs. roof beacon vs. flag vs. road light pulse vs. X marker; see [design-system.md](./design-system.md)).
- **Tooltips & accessible names:** Every icon-only button (Top Bar actions, simulation transport controls) must include both a visible hover/focus tooltip and an `aria-label`.
- **Keyboard navigation:** All toolbar buttons, inspector tabs, dialogs, and simulation controls must be keyboard focusable with clear focus rings.
- **Reduced motion / effects:** Honor a `Reduced Effects` setting (and `prefers-reduced-motion` default hint `[Assumption]`) to minimize glow pulses and particle/ambient motion.
- **Supplemental audio & autoplay safety:** Initialize audio cleanly on the first user gesture, expose a one-click Mute/Unmute toggle with tooltip and `aria-label`, and ensure sound effects are strictly supplemental (never the sole conveyor of state or errors).

### Keyboard Shortcuts

> Shortcuts **must not fire** when focus is inside any text input, textarea, or editable project/vertex label field. A shortcut cheat-sheet is accessible from the Top Bar `?` Help button.

| Shortcut | Action |
|---|---|
| `B` | Toggle Toolbox |
| `N` | Place Building tool |
| `R` | Build Road tool *(reserved—never reassign to rotation)* |
| `Q` | Rotate building 45° counterclockwise (active during Place/Move preview or with a building selected; 90° fallback only if ADR-011 gate falls back) |
| `E` | Rotate building 45° clockwise (active during Place/Move preview or with a building selected; 90° fallback only if ADR-011 gate falls back) |
| `V` | Select tool |
| `X` | Eraser tool |
| `A` | Open Algorithms section in Toolbox |
| `I` | Toggle Inspector panel |
| `Esc` | Close open popover/panel or exit active tool |
| `Ctrl + Z` (or `Cmd + Z`) | Undo last graph edit (editing mode only) |
| `Ctrl + Y` (or `Cmd + Shift + Z`) | Redo graph edit (editing mode only) |
| `Space` | Play / Pause simulation (when simulation active) |
| `Right Arrow` | Next execution step |
| `Left Arrow` | Previous execution step |
| `Delete` / `Backspace` | Delete selected building or road (editing mode only) |
