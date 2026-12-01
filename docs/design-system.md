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
- **Compatible footprints:** All building models conform to a shared logical footprint bounding box (e.g., 2×2 or 3×3 ground grid units) and expose explicit **road entrance/connection anchor points** so automatic roads always terminate cleanly.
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

## 5. Roads, Crossings, Arrows & Weight Signposts

- **Physical road geometry:** Consistent width across the town, warm mid-grey asphalt surface, pale stone curbs, and dashed off-white centerlines on straight/curved segments.
- **Clean connections:** Road meshes must meet building entrance anchors flush—never stopping short on bare terrain.
- **Directional mode arrows:** Crisp, high-contrast chevron/arrow markings inlaid on the asphalt pointing from `source → target`. Reciprocal directed edges (`A → B` and `B → A`) render as clearly separated dual directional lanes or parallel offset tracks so both directions and weights remain distinct.
- **Non-connecting crossings:** Whenever two edges cross without a shared vertex, render a **raised miniature overpass/bridge** (with clear vertical separation and shadow) or route one road cleanly around the other—never a flat 4-way intersection.
- **Weight signposts (Weighted mode):** Compact, camera-readable roadside wooden signposts or floating sign badges placed near the road midpoint, clear of bends, crossings, arrows, and buildings. Consistent size and upright orientation (correcting the tilted/tiny signs in `warm-town-reference.webp`). Hidden by default in unweighted mode.

---

## 6. Terrain & Environmental Decoration

- **Buildable area:** Flat, finite rectangular plot (prototype size `40×40` logical units; architecture must allow expansion without breaking coordinates).
- **Optional grid:** Faint, toggleable placement grid blended subtly into `--terrain-ground`.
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
