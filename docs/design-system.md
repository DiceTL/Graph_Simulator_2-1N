# Graph World — Design System & Visual Standards

> **Status:** Accepted (authoritative; subsequent changes follow Change Control in `docs/constitution.md`).
>
> **Owns:** Miniature voxel art direction, daylight color palette direction, canonical algorithm-state visual tokens (color + shape/placement), typography and label rules, curated voxel building variety standards, road/crossing/signpost visual grammar, terrain & perimeter foliage rules, NPC appearance tokens, and HUD component tokens.
>
> **Related owning docs:** Layout & interaction flows in [ux-design.md](./ux-design.md); functional rules in [spec.md](./spec.md); visual open spikes in [decisions.md](./decisions.md) (ADR-002, ADR-007); reference provenance in [references/README.md](./references/README.md).

---

## 1. Visual Identity & Art Direction

- **Reference asset:** [`docs/references/warm-town-reference.webp`](./references/warm-town-reference.webp) (Type: `Visual identity + UI/UX`; Intent: **`Strong inspiration`**).
- **Theme:** Polished **voxel-inspired miniature architectural diorama** bathed in warm, soft daylight.
- **Originality rule:** May draw general inspiration from block-based miniature aesthetics, but must maintain an original visual identity and never copy recognizable third-party game assets or UI chrome.
- **Core look & feel:**
  - Chunky, readable low-poly/voxel geometry with consistent proportions and scale.
  - Small, harmonious warm material palette; minimal textures (avoid busy pixel noise or high-frequency grime).
  - Soft directional sunlight with restrained shadows so road topology and labels remain effortlessly legible.
  - Architectural diorama presentation: flat finite buildable board with a subtle bevelled perimeter edge floating on a calm warm-sand backdrop.

---

## 2. Color Tokens

> `[Open Visual Tuning — ADR-007]` Exact daylight hex values below are **starting prototype tokens** extracted from `warm-town-reference.webp` and will be calibrated against live Three.js lighting. **Algorithm-state semantics (Section 2.2) are locked.**

### 2.1 Environment & HUD Surface Tokens (Prototype Baseline)

| Token | Role | Prototype Value `[Assumption]` | Notes |
|---|---|---|---|
| `--bg-canvas` | Outer viewport backdrop outside plot | `#E8DFC5` | Warm muted sand/cream |
| `--terrain-ground` | Buildable central plot surface | `#C7CC8A` | Muted warm sage-beige; low contrast so roads & rings pop |
| `--terrain-border` | Perimeter grass strip | `#8FA654` | Slightly darker muted olive border |
| `--terrain-rim` | Thin diorama board bevel edge | `#A87B4C` | Warm wood-toned diorama frame |
| `--road-asphalt` | Road surface | `#7E7B75` | Warm mid-grey asphalt |
| `--road-curb` | Road curbs / sidewalks | `#D6CFC2` | Light warm stone |
| `--road-marking` | Dashed centerline & directional arrows | `#F4F1EA` | Soft off-white |
| `--ui-surface` | Top bar, floating pills, inspector rail/panel | `rgba(248, 246, 242, 0.92)` | Warm frosted light surface with soft elevation shadow |
| `--ui-border` | Subtle HUD dividers & card outlines | `#D9D4C9` | Restrained neutral hairline |
| `--ui-text-primary` | Primary HUD labels & code chrome | `#2D2B28` | High-contrast warm charcoal |
| `--ui-text-muted` | Secondary captions & hints | `#6B665E` | Used for step counters and contextual tips |
| `--ui-accent-active` | Active tab/tool highlight | `#EFE2CC` / `#B67832` | Soft warm amber tint + accent stroke |
| `--preview-valid` | Separate placement-preview valid footprint & outline indicator | `#14B8A6` (opacity `~0.48`) | Soft translucent teal footprint/outline indicating unobstructed placement/move while keeping the building model in its normal materials |
| `--preview-invalid` | Separate placement-preview invalid footprint & outline indicator | `#D9534F` (opacity `~0.48`) | Muted coral-red footprint/outline indicating collision, out-of-bounds, or road conflict while keeping the building model recognizable |
| `--road-highlight-select` | Interactive per-edge selection/hover route ribbon | `#06B6D4` / `#F59E0B` | Crisp luminous center ribbon tracing one logical edge over shared pavement |
| `--crossing-zone-pad` *(`T1.3d`)* | Octagonal Crossing Zone ground pad | `#6E6A63` / `#D6CFC2` | Contrasting pad with continuous centerlines (no interior starburst) |
| `--overpass-structure` *(`T1.3d`)* | Multi-level overpass soffit / fascia / deck | `#3A3733` / `#9E9585` / `#6B6761` | 3D-clear bridge assembly (`0.66u` L1 / `1.44u` L2) with stepped parapets & piers |
| `--overpass-shadow` *(`T1.3d`)* | Non-overlapping under-bridge ground shadow | `#000000` (`0.15` L1 / `0.08` L2) | Layered strictly above asphalt (`0.056`) and strictly below markings (`0.064`) & curbs (`0.086`) |

### 2.2 Canonical Algorithm-State Visual Language (Corrected from Reference)

**Hard rules:**
- **Never recolor entire buildings** to represent algorithm state; state indicators must remain visually separate from building architecture.
- **Always pair color with shape and placement** so meaning does not depend on color alone.
- **Current vertex prominence:** The currently processing vertex must stand out more strongly than vertices waiting in the queue or stack.
- **Legend fidelity:** The collapsible state legend in the Simulation Controller must match these exact four vertex tokens (`Purple = Start`, `Amber = Queue/Stack`, `Cyan = Current`, `Teal = Completed`), overriding the mislabeled legend in `warm-town-reference.webp`.

| Algorithm State | Semantic Color | Prototype Hex `[Assumption]` | Shape & Placement Treatment |
|---|---|---|---|
| **Starting vertex** | Purple | `#7C3AED` | Ground ring encircling building footprint |
| **Waiting in queue / stack** | Amber / Yellow | `#E59A1A` | Ground ring encircling building footprint (subtler than Current) |
| **Currently processing** | Cyan | `#06B6D4` | Glowing roof beacon + subtle pulse (plus optional cyan ground accent) |
| **Completed / visited** | Teal | `#148F84` | Ground completion indicator or small teal roof flag |
| **Edge being examined / relaxed** | Bright light pulse | `#67E8F9` | Temporary travelling light pulse moving along road direction |
| **Edge selected (MST / final path)** | Teal | `#14B8A6` | Persistent glowing teal road illumination |
| **Edge rejected (Kruskal cycle)** | Muted red / neutral | `#B95B5B` | Road dims briefly + small `×` rejection badge at midpoint |

---

## 3. Typography & World Labels

### 3.1 HUD Typography `[Assumption]`
- **UI Sans:** Clean geometric/humanist sans-serif stack (`Inter`, `system-ui`, `-apple-system`, `sans-serif`) for top bar, toolbox, inspector tabs, and tooltips.
- **Code & Matrix Monospace:** `JetBrains Mono`, `Fira Code`, `ui-monospace`, `monospace` for C implementations, `Your Graph as C`, adjacency matrix cells, and runtime data structures.

### 3.2 Vertex Labels vs. Decorative Signage
- Every building displays **exactly one** unique vertex label (`A`, `B`, `C`, ...).
- **Standard treatment:** Small, high-contrast camera-facing floating pill/badge anchored consistently above or near the roofline (`#FFFFFF` / `#FAF8F4` badge with crisp dark bold text and subtle shadow).
- Must remain legible at normal zoom and never obscure key architectural silhouettes.
- **Strict separation:** Decorative architectural signs (such as `BAKERY` on a storefront awning) are cosmetic only and must use distinct placement/typography so they can never be confused with or duplicate the vertex identity badge (correcting the duplicated `D` on `warm-town-reference.webp`).

### 3.3 Contextual Distance Badges (Dijkstra)
- Displayed above buildings only during Dijkstra execution.
- Styled distinctly from vertex labels (smaller secondary pill tucked neatly beside/above the vertex label showing numeric distance or `∞`) without overlapping the vertex label.

---

## 4. Curated Voxel Building Collection

**Core rule:** Never represent every vertex with the same identical tower or model.

### Design & Assignment Rules
- Vary silhouettes, roofs (pitched, stepped-gable, flat, timber-framed, civic clock/tower), heights, windows, and warm facades while keeping one cohesive architectural style.
- **Non-semantic variety:** Building type never implies algorithmic weight, priority, or role—a bakery and a cottage are equal vertices.
- **Compatible footprints & 4-side stone thresholds:** All building models conform to a shared logical footprint (`3.0×3.0` ground units, `BUILDING_HALF_FOOTPRINT = 1.5`) and expose **four local physical access sides/zones** (local Front `+Z`, Right `+X`, Back `-Z`, Left `-X`) around the shared stone foundation plinth. These four local facade directions rotate with `vertex.orientation`, aligning with cardinal world directions (`N, E, S, W`) at `0°/90°/180°/270°` and diagonal world-space directions (`NE, SE, SW, NW`) at `45°/135°/225°/315°`.
  - *`ADR-007` / `ADR-011` Accepted (`B3` Scale):* Under `T1.3d`, the 6 procedural builders in `src/renderer/assets/buildings.ts` retain their `3.0×3.0` authored voxel geometry and are uniformly scaled by **`2.6 / 3.0` (`≈ 0.8667`)** at runtime (`B3`: `2.6×2.6` world-unit building scale on the `34×24` world-unit board). This places all 6 styles across all 8 orientations—including `timber_house`'s worst-case `45°` roof overhang (`1.8483` world units half-extent)—strictly inside a **rotation-invariant adaptive access perimeter** (`lotHalfExtent = 1.9` world units inner clearance, `attachmentOffset = 2.0` world units / `4.0×4.0` world-unit outer lot envelope). Unused perimeter sides emit zero ring roads or dead stubs. The `T1.4b` `5×5` grid-cell visual placement indicator (`src/renderer/placementPreview.ts`) remains a separate user-facing visual guide and is not shrunk to `4×4` or treated as `25` occupied cells. Vertex label height (`roofTopY * 2.6/3.0 + 0.72`) and `createBuildingHighlightRing` (`half ≈ 1.404`) scale proportionally.
  - **Preserve existing 6 facades:** Do **not** add doors to every side of a building just to accommodate graph edges. Keep existing primary front (`+Z`) doors, rear (`-Z`) doors, porches, awnings, windows, and silhouettes intact. Connect roads cleanly via subtle stone entrance thresholds or plinth aprons, applying only minimal local adjustments where decorative elements (such as a low window flower box) directly collide with a connected side entrance. Unused sides must never look like mandatory entrances.
- **Predefined discrete orientations (ADR-011 prototype-gated):** Target eight discrete orientations (`0°, 45°, 90°, 135°, 180°, 225°, 270°, 315°`) rotating the building and its batched thin black architectural outlines together while keeping the floating vertex label upright. Diagonal orientations must pass the Phase 1 visual prototype quality bar (outline anti-aliasing, curb/driveway seam cleanliness, zero Z-fighting, footprint readability) before schema lock-in.
- **No immediate repeats:** New vertex placement cycles/selects from available designs without repeating the immediately preceding style when other styles exist.
- **Stable persistence:** A building's `buildingStyleId` is stored in the project data and never randomizes across reloads; users can change it via `Edit → Change Appearance`.

### Recommended MVP Starter Collection `[Open Visual Spike — ADR-007]`
Drawn directly from the cohesive silhouettes in `warm-town-reference.webp` (at least 6 distinct styles for v1):
1. **Terracotta Cottage** — pitched terracotta roof, dormer, chimney.
2. **Timber-Framed House** — two-story dark-gable roof, timber beams, front porch.
3. **Stepped-Gable Townhouse** — cream facade, twin stepped gables.
4. **Corner Storefront / Bakery** — warm tan flat-roofed shop with striped awning.
5. **Red-Brick Apartment / Office** — three-story brick facade, rooftop water tank.
6. **Civic Clock Hall** — compact public building with central clock gable.

Future expansions (Phase 5): modern house, library, station, small utility/industrial shed.

---

## 5. Roads, Forecourts, Crossings, Arrows & Road Labels

- **Physical road geometry:** Consistent width across the town (`1.0` grid cell = `0.76` warm mid-grey asphalt + `0.12` pale stone curbs on unconnected sides), raised stone corner curb blocks, and dashed off-white centerlines on straight, corner, and junction segments. Strict vertical Y-layer separation prevents Z-fighting (`ground < asphalt < markings < arrows < crossing/highlight overlays < raised curbs < overpass deck`).
- **Clean connections & diagonal driveway transitions:** Road meshes must meet building foundation thresholds flush—never stopping short on bare terrain. For diagonal orientations (subject to `ADR-011` prototype validation), connect rotated plinth faces to the orthogonal road grid via short, clean beveled/mitered driveway transitions with matching corner-curb removal on the receiving tile so there is zero Z-fighting or protruding curb post.
- **Bounded shared-node forecourts (legitimate shared-vertex access):**
  - **Access terminology:** Distinguish (a) a building's **four local access sides/zones** (rotating into cardinal or diagonal world directions), (b) individual **frontage slots / road approaches** within an access zone (e.g., 1–3 adjacent branches along a `3.0`-wide cardinal facade), and (c) the **shared forecourt** organizing those approaches. Illustrative totals (such as up to 12 frontage slots across four 3-slot cardinal sides) represent a possible local physical layout only—never a logical degree limit or global cap.
  - **Cardinal orientations:** Multiple approaches converging on the same access zone may be organized by a bounded, unified paved frontage forecourt flush with the `3.0`-wide (`3`-cell) building plinth: candidate tiers are `1×1` (single frontage slot), `2×1` or `3×1` frontage forecourt (continuous asphalt with outer perimeter curbs only, organizing 2–3 distinct frontage slots / parallel street branches), and optional `3×2` collector apron only when open terrain permits. Nearby buildings constrain expansion cleanly; excess approaches multiplex and distribute across other access sides and nearby organized corridors.
  - **Diagonal orientations:** Use compact beveled access aprons on the rotated diagonal access sides (`NE, SE, SW, NW`) rather than forcing rectangular multi-cell forecourts onto diagonal facades, distributing additional approaches across available diagonal access sides and nearby organized corridors without creating awkward extra T-junctions.
- **Directional mode arrows:** Crisp, high-contrast directional chevron markings inlaid on the asphalt pointing from `source → target`. Reciprocal directed edges (`A → B` and `B → A`) render as clearly separated dual directional lanes (`±0.28` lateral offset) so both directions and weights remain distinct.
- **Non-incident crossings:** Whenever two edges without a shared vertex cross, prefer a detour; when unavoidable, render a **raised miniature overpass/bridge** (`Y_OVERPASS_DECK`) with vertical clearance, bridge rails, and shadow—never a flat 4-way intersection or a bypassed flat T-junction.
- **Canonical road labels & ambiguity-aware signposts:**
  - **Notation:** Undirected weighted `A – B | 5`; Directed weighted `A → B | 5`; Undirected unweighted `A – B`; Directed unweighted `A → B`; compact unambiguous resting weight `5`. **Never use `A ↔ B` for undirected edges.**
  - **Resting readability:** Compact numeric mileposts (`5`) are permitted only on visually unambiguous exclusive segments. Partially shared, junction-crowded, reciprocal directed, or fallback routes automatically display full endpoint-and-weight plaques (`A – B | 5` / `A → B | 5`), or all edges show full labels when `Always Show Full Edge Labels` is enabled. Maintain width-aware signpost spacing so wide plaques never overlap buildings, junctions, or neighboring signs. Hidden by default in unweighted mode except on hover/selection.
  - **Hover / Selected badge:** Hovering or selecting any edge (weighted or unweighted) elevates a high-contrast camera-facing pill (`depthTest: false`) showing its full canonical label, readable in both angled perspective and top-down/orthographic views.
- **Per-edge route highlight overlay:** Selecting, hovering, or running an algorithm step renders a continuous luminous ribbon tracing only that logical edge's route (respecting lane offset and stepping cleanly onto overpass decks when elevated) on top of shared pavement, visually distinguishing it from co-located edges.
- **`ADR-005` / `ADR-007` / `ADR-012` Accepted (`W3/B3/L2` Octilinear Grammar):**
  - **`W3` road envelope:** `0.60u` total (`0.44u` asphalt, `0.08u` curb per side), `0.86u` reciprocal dual carriageway (two `0.33u` lanes + `0.04u` divider + curbs), `0.42u` narrowed floor, `0.08u` nominal / `0.06u` narrowed minimum visible gap between adjacent non-crossing tracks, on a `0.50u` internal routing lattice (`1.00u` macro grid).
  - **Octagonal Crossing Zones & 2-tier overpasses:** At-grade Crossing Zones (`<= 3` routes) render a contrasting octagonal pad with continuous straight-through centerlines (no interior starburst or turn cues). Overflow crossings use 2-tier 3D-clear overpasses (`0.66u` Level 1, `1.44u` Level 2, `>= 0.30u` vertical air gap, solid sloped ramps, clearance-checked piers, and non-overlapping under-bridge shadows strictly below markings and curbs).
  - **`L2` canonical labels:** One canonical ADR-012 signpost per logical edge on a clear non-crossing segment (with exact AABB non-overlap and zero Crossing Zone/lot intrusion), preserving `T1.4a` route highlight ribbons across Crossing Zones, overpasses, and reciprocal dual lanes.

---

## 6. Terrain & Environmental Decoration

- **Buildable area:** Flat, finite rectangular plot (current calibrated buildable area `34×24` logical units with `1.9` perimeter grass border and `0.45` wood rim; architecture must allow expansion without breaking coordinates).
- **Optional grid:** Faint, toggleable `1.0`-unit placement grid blended subtly into `--terrain-ground`.
- **Perimeter-only foliage:** Sparse voxel trees, raised flower beds, low hedges, and rocks placed exclusively along the outer border strip. Decorations must never intrude on buildable cells or occlude buildings, roads, labels, or the NPC.

---

## 7. Voxel NPC Visual Standards

- Blocky humanoid miniature character with distinct head, torso, arms, and legs.
- **High-contrast outfit:** Bright safety-orange vest (`#F97316` prototype token) over neutral shirt and dark trousers so the NPC remains instantly visible over grey asphalt and cyan/teal road highlights.
- **Scale:** Compact enough not to cover road weight signs, directional arrows, or neighboring building labels, yet unmistakably readable from the fixed elevated camera.
- **Motion:** Simple rhythmic walking cycle during legal edge traversal with smooth turning at road bends; distinct non-traversal **repositioning cue** (brief fade-out + vertical shimmer/reappear at destination) when jumping between non-adjacent vertices or backtracking across a one-way edge.

---

## 8. HUD Component Tokens

- **Elevation & radii:** Soft rounded corners (`8px`–`12px` for floating pills and drawers, `6px` for buttons), subtle translucent light surfaces (`--ui-surface`) with soft drop shadow so controls float cleanly over the warm diorama without feeling like heavy dashboard cards.
- **Inspector rail tabs:** Vertical stacked icon + concise 1-word label (`Code`, `Matrix`, `List`, `State`) inside a compact pill rail; active tab uses warm highlight fill (`--ui-accent-active`).
- **Contextual menus:** Compact horizontal/vertical popover (`max-width ~180px`) offset cleanly from the selected building/road bounding box.
- **Simulation controller:** Compact centered horizontal bar with icon buttons + hover tooltips, thin progress track, concise status string (`BFS — Step 5 of 12`), speed pill (`1×`), and an attached collapsible state legend strip directly above it.

---

## 9. Sound Design Direction (Tactile Miniature Diorama)

Audio cues must feel warm, crisp, and restrained—like placing wooden architectural blocks on a tabletop—never loud, harsh, or arcade-noisy:

| Cue | Sonic Character |
|---|---|
| **Place Building** | Soft, warm wooden block *thock* with subtle pitch variation |
| **Build Road** | Crisp light stone/snap click |
| **Erase / Delete** | Gentle muted brush/pop down-pitch |
| **Algorithm Step / Edge Pulse** | Soft marimba/kalimba tick (subtle pitch progression across steps) |
| **Edge Accepted (MST / Path)** | Warm ascending two-note chime |
| **Edge Rejected / Invalid Edit** | Short, soft muted low thud (non-jarring) |
| **Algorithm Completed** | Clean, brief major-triad resolution chime |

---

## 10. Deferred Presentation Animations (Phase 4 — `T4.2`)

- **Layer-by-layer building construction (stage-grouped reveal):** On single-building placement confirmation, reveal the building bottom-to-top in ~400–550ms across cohesive architectural stages—(1) Foundation plinth, (2) Bottom wall tier, (3) Upper wall tiers, (4) Architectural details (windows, doors, trim), (5) Roof/tower, (6) Batched outline snap & subtle settle—preserving 100% of the final building geometry without expensive voxel-by-voxel disassembly.
- **Bypass & safety rules:** Instantly complete/skip on bulk operations (`Load JSON`, `Reset Town`, `Generate Random Graph`, `Undo/Redo`), when `Reduced Effects` / `prefers-reduced-motion` is enabled, or immediately upon any edit or simulation start targeting the building.
- **Optional animated road formation:** Subtle progressive tile wave on single-edge creation, subject to identical `Reduced Effects` and non-blocking guarantees. Do not add continuous idle atmospheric animations that break demand-driven idle rendering.
