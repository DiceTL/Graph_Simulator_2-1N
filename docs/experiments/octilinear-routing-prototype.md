# Experimental Prototype Specification & Findings — Octilinear Non-Merging Routing, Crossing Zones & Adaptive Perimeter (`T1.3c`)

> **STATUS: Visually accepted experimental prototype — not adopted as canonical production architecture.**
>
> The user has visually accepted the `T1.3c` experimental prototype with final configuration **`W3 / B3 / L2`** and has **ended `T1.3c` iteration**. No further refinement is authorized.
>
> This document lives under `docs/experiments/` to keep experimental prototype parameters, hypotheses, and empirical findings strictly separated from Graph World's accepted canonical documentation (`docs/spec.md`, `docs/design-system.md`, `docs/system-design.md`, `docs/decisions.md`, `schemas/project.schema.json`).
>
> **Explicit Conflicts with Accepted Canonical Decisions (Unchanged Until Formal Change Control):**
> - Conflicts with **ADR-005** (incident-edge sharing, bounded shared-node forecourts, overpass-only non-incident crossings).
> - Conflicts with **ADR-011** (orthogonal main road network, 4 local access sides rotating with `vertex.orientation`).
> - Touches open visual tuning tokens in **ADR-007** and resting-label placement heuristics in **ADR-012** (canonical notation `A – B | 5`, `A → B | 5`, `A – B`, `A → B`, never `↔`, is strictly preserved).
>
> **Governance Rule:** Canonical ADRs and specifications are **not** amended by this prototype's visual acceptance. Any future production adoption requires a separate formal Change Control proposal: ADR review, owning-spec updates, architecture reconciliation, sequenced implementation tasks, and explicit user authorization.

---

## 0. Original Motivation, Problem Statement & Architectural Proposals

### 0.1 Educational Purpose & Observed Concerns
Graph World is an educational graph simulator presented as a miniature voxel-inspired town where buildings represent vertices and roads represent edges. Its physical layout must help a student understand the logical graph by looking at the town: every logical edge should be independently traceable from source to target, crossings should not imply false connectivity, and equivalent graphs should produce reproducible layouts.

During inspection and visual evaluation of the existing production routing and rendering direction, several graph-communication concerns motivated this controlled experiment:
- **Traceability in dense layouts:** Representative layouts—including $K_4$/planar $K_4$, $K_{3,3}$, $K_5$, dense layouts, and a 6-vertex / 11-edge case—raised concerns that crowded arrangements, shared road corridors, common trunks, or merged branches could make physically distinct logical edges look like one connection in the default unselected view.
- **Order sensitivity:** Equivalent graphs needed to be evaluated against edge-insertion order and vertex-creation order so that layouts do not shift merely due to creation history.
- **Orthogonal-only routing & false junctions:** The existing direction was principally orthogonal; the project wanted to evaluate genuine 45° diagonal movement within an octilinear model and ensure physical crossings never resemble graph junctions or imply turnability between unrelated edges.
- **High-degree access & building rotation:** High-degree vertices raised the question of allocating many distinct attachments without capping graph degree at eight routing directions, while keeping building rotation aesthetic rather than rotating road attachment allocations.

*(Epistemic note: These points record the original visual observations and hypotheses that motivated `T1.3c`; they are not claimed as proven production defects beyond what source inspection and tests establish.)*

### 0.2 Topology vs. Physical Geometry
The experiment enforced a strict separation:
- **`GraphData` defines topology** (which vertices, edges, directions, and weights exist).
- **Road geometry represents topology** and may be rebuilt without altering connectivity.
- **Physical proximity is not adjacency:** touching pavement, crossing roads, shared regions, or nearby buildings never create a logical relationship.

### 0.3 Original Architectural Proposals Evaluated
1. **Octilinear one-edge-one-route routing:** Each logical edge owns a separate route on a `0.50`-unit internal lattice (grouped into `1.00`-unit visible macro tiles) with genuine orthogonal and 45° diagonal segments, geometry-only canonical ordering, zero shared trunks/stubs/branches between distinct non-reciprocal edges, and adjacent opposing lanes (with independent identities, picking, labels, and highlights) for reciprocal directed pairs.
2. **Physical-capacity escalation & honest failure:** Escalate via denser individual perimeter attachments, expanded usable sides, narrowed routes retaining visible separation, parallel tracks/detours, and explicit grade separation; if no valid physical arrangement exists, keep the logical edge in `GraphData` and report `'unresolved_capacity'` with diagnostics rather than silently merging corridors.
3. **Physical Crossing Zones:** Treat at-grade intersections as physical Crossing Zones (later capped at at most three routes, with explicit overpass fallback above capacity) that preserve straight-through continuity and independent picking/highlighting without central junction markers or turn cues.
4. **Adaptive, rotation-invariant building access perimeter:** Allocate distinct per-edge attachments around actual 6-building, 8-orientation mesh bounds (including roof/eave overhangs) without unused ring roads or rotating attachments when the building rotates aesthetically.
5. **Independent selection, highlighting & canonical labels:** Keep every logical edge independently pickable and highlightable through crossings, overpasses, and reciprocal lanes, while comparing `L1`, `L2`, and `L3` label strategies using unchanged ADR-012 notation.

---

## 1. Isolation Architecture

- **Git Isolation:** Branch `experiment/octilinear-routing-prototype` in sibling worktree `../Graph_Simulator_2-1N-octilinear-prototype`, branched from verified `main` commit `05d0bde85fe23f91911d224b176fd49c9fead3c9`.
- **Entry Point:** Separate Vite HTML entry point [`prototype-routing.html`](../../prototype-routing.html) mounting [`src/prototypes/octilinear/main.tsx`](../../src/prototypes/octilinear/main.tsx).
- **Production Isolation Guarantee:** Zero modifications to `src/core/routing/roadRouter.ts`, `src/renderer/roads.ts`, `src/core/graph/types.ts`, `src/core/graph/operations.ts`, `src/renderer/assets/buildings.ts`, `src/state/useGraphStore.ts`, or `schemas/project.schema.json`.
- **Reused Real Environment:** Reuses `AssetRegistry` + all 6 real procedural voxel building builders, `RENDERER_PALETTE`, `createTerrainGroup`, `createTerrainGrid`, `createPerimeterFoliageGroup`, `FixedDioramaCameraController`, `WorldSceneManager` lighting/shadows/WebGL setup, `resolveRoadPickFromHits`, `formatEdgeLabel`, and `disposeRoadGroup`.
- **Minimal Scene Manager Extensions (`src/renderer/WorldSceneManager.ts`):**
  1. Optional `cameraBounds` option forwarded to `FixedDioramaCameraController`.
  2. Shadow frustum bounds derived from construction-time `terrainDimensions` (supporting `40×28` without clipping).
  3. Clean `setExperimentalScene()` hosting hook that renders an experimental `THREE.Group` inside `worldGroup` while keeping pointer hover/click raycasting and selection callbacks active (unlike `T1.3a`'s static `prototypeActive` flag).
  4. Board variants (`B1`/`B2`/`B3`) remount `WorldSceneManager` with construction-time `terrainDimensions` rather than adding runtime terrain-resizing machinery.

---

## 2. Candidate Parameters Under Evaluation (Non-Finalized)

### Road Envelopes (`W1` / `W2` / `W3`)
- Internal centerline lattice: `0.50` world units (grouped visually into `1.00`-unit macro grid tiles).
- **Metric clearance reservation** (never naive 1-cell-per-track occupancy):
  - Adjacent orthogonal `0.50` step = `0.50` center-to-center (`W2` has `0.00` gap; `W3` overlaps by `0.10`).
  - Adjacent `45°` diagonal `0.50` step = `0.50 / √2 ≈ 0.3536` perpendicular separation (all three overlap!).
  - Therefore, every reserved track enforces perpendicular centerline clearance `>= (W_a + W_b) / 2 + minVisibleGap` (`minVisibleGap = 0.08` nominal, `0.06` narrowed).
  - Reciprocal directed pairs use a dedicated dual-lane carriageway envelope (`asphalt + center divider + curbs`, wider than a single edge) while retaining independent edge identities, picking strips, arrows, labels, and highlights.

| Variant | Nominal Total Envelope | Curb (each side) | Asphalt Width | Reciprocal Carriageway Total | Min Orthogonal Pitch (`0.5` lattice) | Min Diagonal Perpendicular Pitch (`0.5/√2` steps) |
|---|---:|---:|---:|---:|---:|---:|
| **W1** | `0.42` | `0.06` | `0.30` | `0.68` (two `0.26` lanes + `0.04` divider) | `0.50` (1 step, `+0.08` gap) | `0.7071` (2 steps, `+0.287` gap) |
| **W2** | `0.50` | `0.07` | `0.36` | `0.76` (two `0.29` lanes + `0.04` divider) | `1.00` (2 steps, `+0.50` gap) | `0.7071` (2 steps, `+0.207` gap) |
| **W3** | `0.60` | `0.08` | `0.44` | `0.86` (two `0.33` lanes + `0.04` divider) | `1.00` (2 steps, `+0.40` gap) | `0.7071` (2 steps, `+0.107` gap) |

### Board & Building Configurations (`B1` / `B2` / `B3`)
- Measured real building mesh bounds across all 6 styles × 8 orientations (`0°..315°`):
  - `3.0 × 3.0` plinth styles reach `±1.503` cardinal (`timber_house` rear roof overhangs to `-1.510` / `-1.513` with outline) and `±2.1256` diagonal (`timber_house` `±2.1326`).
  - `B3` (`2.6 × 2.6`, experimental wrapper scale `2.6 / 3.0 ≈ 0.8667`) reaches `±1.311` cardinal and `±1.8483` diagonal.
- Rotation-invariant perimeter radius clears the exact 8-orientation envelope of all 6 buildings (`timber_house` included):
  - `B1` (`34×24`, `3.0×3.0`): perimeter inner clearance `2.20`, nominal attachment boundary at `±2.50` (`5.0×5.0` outer lot envelope).
  - `B2` (`40×28`, `3.0×3.0`): perimeter inner clearance `2.20`, nominal attachment boundary at `±2.50`.
  - `B3` (`34×24`, `2.6×2.6`): perimeter inner clearance `1.90`, nominal attachment boundary at `±2.00` (`4.0×4.0` outer lot envelope).

### Label Strategies (`L1` / `L2` / `L3`)
- **L1:** Matching canonical labels on both entry and exit approaches of every crossing (plus a single canonical signpost for crossing-free edges).
- **L2:** One canonical signpost per edge on a clear non-crossing segment.
- **L3:** One primary canonical signpost per edge plus flush pavement/curb continuation markings near crossing approaches.
- Canonical notation (ADR-012): `A – B | 5`, `A – B`, `A → B | 5`, `A → B`; **never** `A ↔ B`.

---

## 3. Strict Non-Merging & Physical Capacity Policy

- **Zero shared trunks/stubs/branches** between distinct non-reciprocal logical edges.
- **No `degraded_shared_corridor` fallback.**
- Congestion escalation ladder:
  1. Increase individual perimeter attachment density.
  2. Expand unobstructed perimeter sides.
  3. Narrow individual road widths while preserving visible separation (`minVisibleGap >= 0.06`).
  4. Route independent parallel tracks and detours.
  5. Promote colliding/congested routes to explicit grade-separated overpasses.
- Per-route status metadata: `'nominal' | 'narrowed' | 'grade_separated' | 'unresolved_capacity'`.
- If physical space is genuinely exhausted without a valid non-merging route, the logical edge remains intact in `GraphData`, no silent merging occurs, and the route is explicitly flagged `'unresolved_capacity'` with spatial diagnostics (never counted as passing strict non-merging acceptance).

---

## 4. Automated Verification Results

All automated checks were executed inside `/home/tyrone-teemer/Desktop/Graph_Simulator_2-1N-octilinear-prototype` on branch `experiment/octilinear-routing-prototype`:

| Command | Result | Details |
|---|---|---|
| `npm run typecheck` | **PASS** | `tsc --noEmit` exited `0` (strict TypeScript across production + experimental prototype). |
| `npm run lint` | **PASS** | `eslint .` exited `0` with zero warnings or errors. |
| `npm test` | **PASS** | **13 test files passed (13/13), 112 tests passed (112/112)** (`93` unmodified baseline production tests + `2` new `T1.2` camera FOV/aspect orthographic sync tests + `13` experimental core tests + `4` experimental Three.js renderer tests). |
| `npm run build` | **PASS** | Multi-entry Vite production build succeeded cleanly (`dist/index.html` + `dist/prototype-routing.html`). |

### Experimental Automated Suite Coverage
- **`tests/unit/camera.test.ts` (+2 tests):**
  - Verifies orthographic frustum half-height derives from `this.fovDeg` consistently across FOVs (`18°, 30°, 45°, 60°`) and aspect ratios (`4/3, 1440/900, 16/9, 21/9`).
  - Verifies `panByPixels()` scales world pan delta accurately across FOV changes while keeping `maxElev = 85°` unchanged.
- **`tests/unit/octilinearPrototype/octilinearCore.test.ts` (13 tests):**
  - 1:1 edge-to-route mapping and zero `GraphData` mutation across all 17 deterministic fixtures.
  - Zero non-reciprocal segment sharing or collinear overlap (`minNonCrossingSeparation` verified); reciprocal directed pairs (`A → B`, `B → A`) retain separate identities, offset lanes, and opposing headings.
  - Byte-identical geometry under reversed/shuffled edge insertion AND permuted vertex creation orders (`geometry-only` canonical ordering).
  - Exact 8-orientation rotation invariance (`0°..315°`) across all 6 real building footprints (including `timber_house` rear roof overhang `±2.1326` at `45°`) and zero ring-road emission on unused perimeter sides.
  - Crossing Zone invariants across `cross2..5`, `near_miss`, `nearby_two`, `congested_fallback` (zero Crossing Zone creation for `near_miss`, distinct zones for `nearby_two`, explicit overpass fallback on `cross5` and `congested_fallback`, zero heading turns inside crossings).
  - Metric clearance reporting across `W1/W2/W3` and `B1/B2/B3`.
- **`tests/unit/octilinearPrototype/octilinearRenderer.test.ts` (4 tests):**
  - Canonical ADR-012 notation verification across `L1`, `L2`, `L3` (`A – B | 5`, `A – B`, `A → B | 5`, `A → B`; **zero** `↔`).
  - Independent edge picking (`resolveRoadPickFromHits`) on Crossing Zones, overpasses, and reciprocal dual lanes.
  - Full GPU disposal verification (`BufferGeometry`, `Material`, `Texture` dispose spies) with zero leaks.

---

## 5. Measured Comparisons (`W1–W3`, `B1–B3`, `L1–L3`)

### 5.1 Baseline (`W2 = 0.50u`, `B1 = 34×24 / 3.0`) Across All 17 Fixtures

| Fixture | Edges | Nominal / Narrow / Overpass / Unresolved | Crossing Zones (At-Grade / Fallback) | Pairwise Intersections | Route Time (ms) | `L1` Plaques | `L2` Plaques | `L3` Plaques + Stencils |
|---|---:|---|---:|---:|---:|---:|---:|---:|
| `cross2` | 2 | `2 / 0 / 0 / 0` | `1 (1 / 0)` | 1 | 11.5 | 4 | 2 | `2 + 4` |
| `cross3` | 3 | `3 / 0 / 0 / 0` | `1 (1 / 0)` | 3 | 23.3 | 6 | 3 | `3 + 6` |
| `cross4` | 4 | `4 / 0 / 0 / 0` | `1 (1 / 0)` | 6 | 43.2 | 8 | 4 | `4 + 8` |
| `cross5` | 5 | `4 / 0 / 1 / 0` | `1 (1 / 0)` | 6 | 195.4 | 9 | 5 | `5 + 8` |
| `near_miss` | 2 | `2 / 0 / 0 / 0` | `0 (0 / 0)` | 0 | 11.7 | 2 | 2 | `2 + 0` |
| `nearby_two` | 3 | `3 / 0 / 0 / 0` | `2 (2 / 0)` | 2 | 18.5 | 8 | 3 | `3 + 8` |
| `congested_fallback` | 6 | `5 / 0 / 1 / 0` | `7 (7 / 0)` | 9 | 226.3 | 31 | 6 | `6 + 30` |
| `planar_k4` | 6 | `6 / 0 / 0 / 0` | `0 (0 / 0)` | 0 | 4.5 | 6 | 6 | `6 + 0` |
| `k4_square` | 6 | `6 / 0 / 0 / 0` | `1 (1 / 0)` | 1 | 4.5 | 8 | 6 | `6 + 4` |
| `k33` | 9 | `9 / 0 / 0 / 0` | `7 (7 / 0)` | 9 | 90.9 | 28 | 9 | `9 + 26` |
| `k5` | 10 | `9 / 0 / 1 / 0` | `2 (2 / 0)` | 3 | 171.6 | 13 | 10 | `10 + 8` |
| `k6` | 15 | `15 / 0 / 0 / 0` | `15 (15 / 0)` | 15 | 165.8 | **51** | 15 | `15 + 44` |
| `directed_reciprocal_crossing` | 3 | `3 / 0 / 0 / 0` | `1 (1 / 0)` | 1 | 5.5 | 6 | 3 | `3 + 6` |
| `star_k1_9` (degree 9) | 9 | `9 / 0 / 0 / 0` | `0 (0 / 0)` | 0 | 4.3 | 9 | 9 | `9 + 0` |
| `star_k1_12` (degree 12) | 12 | `12 / 0 / 0 / 0` | `0 (0 / 0)` | 0 | 4.5 | 12 | 12 | `12 + 0` |
| `narrow_corridor_stress` | 5 | `5 / 0 / 0 / 0` | `0 (0 / 0)` | 0 | 23.9 | 5 | 5 | `5 + 0` |
| `town12` (12 buildings) | 19 | `19 / 0 / 0 / 0` | `1 (1 / 0)` | 1 | 4.0 | 19 | 19 | `19 + 0` |

### 5.2 Envelope (`W1` / `W2` / `W3`) & Board/Building Scale (`B1` / `B2` / `B3`) Sensitivity

| Fixture | Variant | Nominal / Narrow / Overpass / Unresolved | Crossing Zones (At-Grade / Fallback) | Key Observation |
|---|---|---|---:|---|
| `narrow_corridor_stress` | `W1 / B1` | `5 / 0 / 0 / 0` | `0 (0 / 0)` | `0.50u` orthogonal pitch (`+0.08u` gap) fits parallel pairs with zero crossings. |
| `narrow_corridor_stress` | `W2 / B1` | `5 / 0 / 0 / 0` | `0 (0 / 0)` | Fits all 5 routes nominally with `0` crossings (`1.0u` orthogonal pitch). |
| `narrow_corridor_stress` | `W3 / B1` | **`3 / 2 / 0 / 0`** | `2 (2 / 0)` | `0.60u` envelope triggers Escalation Step 3 (`2` narrowed routes) and forces `2` detoured crossings. |
| `narrow_corridor_stress` | `W3 / B2` | `5 / 0 / 0 / 0` | `0 (0 / 0)` | Expanding board to `40×28` eliminates narrowing & crossings on `W3`. |
| `narrow_corridor_stress` | `W3 / B3` | `5 / 0 / 0 / 0` | `0 (0 / 0)` | Shrinking buildings to `2.6×2.6` on `34×24` eliminates narrowing & crossings on `W3`. |
| `congested_fallback` | `W2 / B1` | `5 / 0 / 1 / 0` | `7 (7 / 0)` | 1 route promoted to explicit elevated overpass. |
| `congested_fallback` | `W2 / B3` | `3 / 0 / 3 / 0` | **`3 (2 / 1)`** | Tighter `2.0u` lots cluster crossings so Crossing Zone triggers explicit `overpass_fallback` (`3` bridges). |
| `k33` | `W2 / B1` | `9 / 0 / 0 / 0` | `7 (7 / 0)` | All 9 routes resolve nominally (`90.9 ms`). |
| `k33` | `W2 / B2` | **`7 / 0 / 1 / 1`** | `2 (2 / 0)` | **Honest failure finding:** 1 route hit `unresolved_capacity` (`298.1 ms`) under `B2` search budget when unscaled coordinates interacted with wider search bounds. |
| `k33` | `W2 / B3` | `9 / 0 / 0 / 0` | `7 (7 / 0)` | All 9 routes resolve nominally. |
| `k5` | `W2 / B1` | `9 / 0 / 1 / 0` | `2 (2 / 0)` | 1 overpass + 2 clean crossing zones. |
| `k5` | `W2 / B2` / `B3` | `10 / 0 / 0 / 0` | `4–5` | Extra corridor clearance avoids needing an overpass on `K5`. |
| `star_k1_12` | All `W1–W3 × B1–B3` | `12 / 0 / 0 / 0` | `0 (0 / 0)` | All 12 independent tracks resolve cleanly across every envelope and board scale (`4.5–10.9 ms`). |
| `town12` | All `W1–W3 × B1–B3` | `19 / 0 / 0 / 0` | `1 (1 / 0)` | All 19 town routes resolve cleanly (`4.0–8.3 ms`); `B2` & `B3` visibly relax center cluster tightness. |

---

## 6. Chrome Stable Visual Evidence & Pass/Fail Checklist

- **Browser Verified:** `Google Chrome 158.0.8127.107` (`/usr/bin/google-chrome-stable`) — zero browser substitution.
- **Viewport:** `1440 × 900` (`deviceScaleFactor: 1`), served via `vite preview` from the production build (`dist/`).
- **Evidence Artifacts:** [`docs/experiments/octilinear-screenshots/manifest.json`](./octilinear-screenshots/manifest.json) + **69 PNG screenshots** (`2` main-app `T1.2` `TopBar` toggle verification shots + `67` prototype comparison shots across Groups A–E).
- **Runtime / WebGL Error Audit:**
  - Prototype shots (`67/67`): **0 console errors, 0 uncaught exceptions, 0 WebGL warnings**.
  - Main app `index.html` (`2/2`): **0 JS/WebGL errors** (`Persp` → `Ortho` toggle confirmed working live in `00_main_topbar_persp.png` & `00_main_topbar_ortho.png`); 1 benign browser `/favicon.ico` 404.

### Visual Defects Caught During Inspection & Resolution
1. **Fixed in Prototype:** Initial captures showed raised bend-joint curb cylinders protruding above the gray asphalt at 45° corners (appearing as cream polka-dots breaking road continuity). Fixed in `prototypeScene.ts` by setting `curbCapH = EXP_Y_ASPHALT - 0.003` so the gray asphalt cap stays flush and unbroken with a crisp outer cream rim. Verified in recapture (`A07_near_miss`, `B04_k5`, `B05_k6`, `D01_star_k1_9`, `D02_star_k1_12`).
2. **Fixed in Prototype:** Initial `L2`/`L3` captures placed primary signposts only `0.55u` outside crossing zones, clustering plaques tightly around the central intersection of `cross2..5` and `directed_reciprocal_crossing`. Fixed in `labels.ts` with progressive crossing exclusion (`2.2u` → `1.1u` → `0.55u`), cleanly placing plaques along open straight arms. Verified in recapture (`A03_cross4`, `A05_cross5`, `B05_k6`, `C06_directed_reciprocal`).
3. **Remaining Minor Visual Findings (Documented Honestly, Not Hidden):**
   - `D01_star_k1_9`: The two parallel north vertical tracks (`A – C | 2`, `A – D | 3`, `1.0u` apart) have touching/slightly overlapping orange plaques because `L2` does not yet stagger parallel-track signposts longitudinally (`t`).
   - `A03_cross4`: Four-way crossing interior shows a dense 8-spoke white edge-line starburst at the exact center pixel; traceable, but busier than 2-way/3-way crossings.
   - `A09`/`A10` (`congested_fallback`): Fixture buildings `H` and `D` are placed close enough on the bottom-left that `H`'s pitched roof visually overlaps `D`'s rear edge in perspective.
   - `C06_directed_reciprocal_persp`: The `→` Unicode glyph inside `roads.ts`'s sprite plaque appears slightly thin at oblique perspective distance (orange lane chevrons and orthographic view remain crisp).
   - `E08_ui_controls_cross4_persp`: Prototype top control bar slightly clips the top of building `E`'s vertex badge when UI is visible (main app `TopBar` is compact and unobstructed).

### 15-Criterion Visual Acceptance Checklist (Evaluated on Real Chrome Stable PNGs)

| # | Visual Acceptance Criterion | Verdict | Observed Evidence |
|---|---|---|---|
| 1 | Every logical edge is visually traceable from source lot to target lot without shared trunks or Y/T branches | **PASS** | Verified on `planar_k4`, `k4_square`, `k33`, `k5`, `k6`, `star_k1_9`, `star_k1_12`, `town12`, `narrow_corridor_stress`. |
| 2 | Adjacent parallel non-reciprocal tracks retain visible separation gap | **PASS** | Verified across `W1/W2/W3` (`D03_narrow_corridor`, `B05_k6`, `D02_star_k1_12`); zero silent overlap. |
| 3 | 45° bends render cleanly without seam breaks, protruding blocks, or Z-fighting | **PASS** | After bend-joint Y-layer fix, all 45° corners in `A07_near_miss`, `B04_k5`, `B05_k6`, `D01`, `D02` are seamless. |
| 4 | Reciprocal directed pair reads as two distinct opposing lanes (divider + opposing arrows + separate labels) | **PASS** | Verified in `C06_directed_reciprocal_ortho/persp` and `E06_directed_reciprocal_selected_persp` (only `A → B | 4` lane highlights). |
| 5 | Adaptive building access perimeter is rotation-invariant across `0°` and `45°` with zero roof/eave clipping | **PASS** | Pixel-identical roads & attachments between `D01_star_k1_9_B1_rot0_ortho` and `rot45_ortho`; `timber_house` clears `2.20u` lot cleanly. |
| 6 | Unused perimeter sides emit zero continuous ring roads or dead stubs | **PASS** | Verified on all 17 fixtures (`planar_k4`, `cross2..4`, `town12`, `star_k1_9/12`); stone courtyard pad reads as lot yard, never a road. |
| 7 | High-degree hubs (`Star K1,9`, `Star K1,12`) distribute individual roads cleanly with zero shared trunks | **PASS** | `D01_star_k1_9` (9 tracks) and `D02_star_k1_12` (12 tracks) are spacious, balanced, and crossing-free. |
| 8 | 2-route and 3-route Crossing Zones read clearly as straight-through physical intersections (not graph vertices or turnable roundabouts) | **PASS** | Verified on `A01_cross2`, `A02_cross3`, `A08_nearby_two`, `C02_k4_square`, `B04_k5`, `B05_k6`, `C03_k33`. |
| 9 | 4-route Crossing Zone (`cross4`) maintains crisp visual disambiguation at the crossing center | **PARTIAL** | All 4 arms & straight-through trajectories remain traceable, but 8 intersecting interior white edge-lines form a busy center starburst in `A03_cross4`. |
| 10 | 5+ route or congested crossings trigger explicit readable overpasses (ramps, decks, piers, shadows) | **PASS** | Verified in `A05_cross5_persp`, `A09_congested_fallback_persp`, `A10_congested_fallback_W2_B3_persp`, and `E02_cross5_selected_overpass_persp`. |
| 11 | Near-miss routes do NOT create false Crossing Zones, and nearby distinct crossings stay separate | **PASS** | Verified in `A07_near_miss` (`0` zones) and `A08_nearby_two` (`2` distinct zones with clear segment between them). |
| 12 | Canonical ADR-012 notation preserved (`A – B | 5`, `A → B | 5`, never `↔`) and legible in default unselected views | **PARTIAL** | `L2` is clean and unambiguous across all graphs except slight plaque touch on `star_k1_9`'s `1.0u`-spaced north pair (`A–C`/`A–D`) and thin `→` glyph at oblique perspective in `C06`. `L1` fails density (`51` plaques on `K6`); `L3` stencils are too small at overview zoom. |
| 13 | Selected-edge highlight unambiguously traces a single logical route across crossings, overpasses, and reciprocal lanes + highlights both endpoints | **PASS** | Verified in `E01_cross4`, `E02_cross5` (overpass), `E03_congested_fallback`, `E04_k5`, `E05_k6`, `E06_directed_reciprocal`, `E07_star_k1_12`. |
| 14 | Dual projections (`Orthographic 85°` + `Perspective 14.4°/48.8°/30°`) both maintain readable voxel-town aesthetics and matched framing | **PASS** | Verified across Groups A–D + `00_main_topbar_persp/ortho` live toggle on `index.html`. |
| 15 | Tight-corridor capacity stress produces honest narrowing/detour escalation and never silently merges or hides edges | **PASS** | Verified in `D03_narrow_corridor` (`W1/W2` vs `W3/B1` narrowing vs `W3/B2` & `W3/B3` relief) and honest `unresolved_capacity` diagnostic on `k33 / W2 / B2`. |

---

## 7. Findings Report & Recommended Decision Register (`GO` / `REFINE` / `REJECT`)

### 7.1 Strict Epistemic Separation
- **Verified Facts:** All 112 automated tests (93 production + 2 camera + 17 experimental), `typecheck`, `lint`, and multi-entry `build` passed with zero modifications to forbidden production files or canonical ADRs/specs. All 69 screenshots were rendered by `/usr/bin/google-chrome-stable` (`158.0.8127.107`) at `1440×900` with 0 prototype console/WebGL errors.
- **Measured Results:** Section 5 tables report exact routing counts, timings (`4–226 ms` nominal; `298 ms` worst case on `k33 / B2`), crossing counts, and label plaque/stencil totals (`K6`: `L1 = 51`, `L2 = 15`, `L3 = 15 + 44`).
- **Visual Observations:** Section 6 records direct inspection findings across Groups A–E, including the two renderer defects fixed mid-cycle and the four remaining polish refinements.
- **Assumptions & Open Questions:**
  1. Interactive drag-to-move re-routing latency (`165–226 ms` for dense `K6`/congested layouts in synchronous JS) has not yet been benchmarked for 60 FPS interactive move previews — production integration should keep move-preview routes throttled to snapped-cell changes (matching `T1.4b`) or run incremental single-edge re-routing during drag.
  2. Whether the production board should stay `34×24` (`B1` or `B3`) or expand to `40×28` (`B2`) is an aesthetic & layout product decision for the user.
  3. Whether Crossing Zones should cap at-grade intersections at `<= 3` concurrent routes (avoiding `cross4`'s dense center starburst) or keep `<= 4` with softened interior edge markings.

### 7.2 Component-Level Decision Register

| Architectural Component / Candidate | Verdict | Rationale & Required Refinements Before Production |
|---|---|---|
| **1. Octilinear One-Edge-One-Route Architecture** | **GO (with tuning)** | Overwhelmingly improves graph readability on `K5`, `K6`, `K3,3`, `Star K1,9`, `Star K1,12`, and `town12` compared to shared-trunk orthogonal roads; every edge is unmistakably traceable with zero Y/T ambiguity. Production refinement: tune multi-scale A* search budget / rip-up-and-reroute ordering so `k33` at `B2` resolves `9/9` cleanly without hitting `unresolved_capacity`. |
| **2. Rotation-Invariant Adaptive Building Perimeter** | **GO** | Unqualified success: building rotation becomes purely aesthetic with pixel-identical road layouts across all 8 orientations, zero `timber_house` overhang clipping, zero ring roads, and effortless degree `9–12+` support. |
| **3. At-Grade Crossing Zones + Overpass Fallback** | **REFINE → GO** | Visually crisp and intuitive for 2-way and 3-way crossings (`cross2`, `cross3`, `k4_square`, `k5`, `k6`, `k33`, `town12`), and explicit overpass fallback works cleanly on `cross5` and `congested_fallback`. Refinement needed: soften/omit interior white edge-lines inside crossing pads (retaining continuous dashed centerlines + contrasting octagonal apron) and consider lowering the at-grade cap from `4` to `3` routes. |
| **4. Road Envelope (`W1` / `W2` / `W3`)** | **Recommend `W2 (0.50u)`** | `W1 (0.42u)` maximizes parallel density (`0.50u` ortho pitch) but looks thin in angled perspective; `W3 (0.60u)` looks boldest but triggers narrowing & extra crossings on `narrow_corridor_stress` (`B1`); `W2 (0.50u)` balances diorama chunkiness and corridor capacity cleanly. |
| **5. Board & Building Scale (`B1` / `B2` / `B3`)** | **Recommend `B2` (`40×28 / 3.0`) or `B3` (`34×24 / 2.6`)** | `B2` preserves full chunky `3.0×3.0` voxel buildings while giving dense towns (`town12`, `narrow_corridor_stress`) generous breathing room; `B3` gives comparable corridor relief on the existing `34×24` footprint if compact board framing is preferred over larger buildings. |
| **6. Label Strategy (`L1` / `L2` / `L3`)** | **`L1`: REJECT**<br>**`L2`: GO (with parallel stagger)**<br>**`L3`: DEFER / OPTIONAL** | `L1` collapses completely on dense graphs (`51` overlapping plaques on `K6`). `L2` (1 canonical plaque per edge on an open non-crossing arm) is dramatically clearer across every single graph; add longitudinal staggering for `1.0u`-spaced parallel tracks (`star_k1_9` north pair) and bolder `→` glyph rendering at oblique perspective. `L3`'s flush pavement stencils are too small at overview zoom and clutter short inter-crossing segments (`44` stencils on `K6`). |

### 7.3 Overall Gate Verdict & Mandatory Next Stage
- **Overall Experimental Gate Verdict:** **`GO WITH REFINEMENTS` (proceed to Change Control approval before any production cutover).**
- **Deferred Required Stage (NOT Executed Yet):** Upon user review and approval of the decisions above, execute a dedicated **Documentation Change Control** stage before modifying any production router/renderer code:
  1. Supersede or amend **ADR-005**, **ADR-007**, **ADR-011**, and **ADR-012** in `docs/decisions.md` (preserving historical decision rationale).
  2. Update canonical owning documents (`docs/spec.md`, `docs/design-system.md`, `docs/system-design.md`, `docs/ux-design.md`, `docs/plan.md`).
  3. Update `docs/tasks.md` with the approved production implementation tasks and retire/archive the experimental harness once production cutover completes.

---

## 8. Refinement Pass Findings & Verification (`2026-12-03`)

Following independent visual review (`GO WITH REFINEMENTS`), a strictly bounded refinement pass was executed on `experiment/octilinear-routing-prototype` without altering the core routing architecture, canonical ADRs/specs, or protected production files.

### 8.1 Root Causes & Refinements Applied

1. **P0 — At-Grade Crossing Zone Capacity (`<= 3` Routes):**
   - **Root Cause:** `MAX_AT_GRADE_CROSSING_BUNDLES` was `4`, and `prototypeScene.ts` drew double `#fef3c7` edge-boundary guide lines per route inside crossing pads, producing a dense 8-spoke starburst on `cross4`. Furthermore, `prototypeScene.ts` skipped rendering the Crossing Zone pad whenever `zone.resolution !== 'at_grade'`, which would omit the ground pad beneath an `overpass_fallback` bridge.
   - **Refinement:** Lowered `MAX_AT_GRADE_CROSSING_BUNDLES` to `3` in `crossingZones.ts`, added `elevatedBundleKeys` / `groundBundleKeys` and `zoneHasAtGradeGroundCrossing()` so the 2–3 remaining ground routes underneath an `overpass_fallback` bridge retain a crisp octagonal Crossing Zone pad and trimmed curbs, and removed the redundant interior edge-boundary lines so crossing pads show only clean continuous centerlines. Deterministic elevation selection also checks 2D collision against existing elevated spans (`Pass 3` or earlier elevated zones).

2. **P0 — Overpass Visual Clarity (Unselected Default View):**
   - **Root Cause:** `EXP_Y_OVERPASS_DECK = 0.44` and `EXP_OVERPASS_THICK = 0.05` rendered too low and thin, with pale gray asphalt, no underside soffit, hollow ramps, and blind pier placement without checking ground-road clearance.
   - **Refinement:** Raised `EXP_Y_OVERPASS_DECK` to `0.66` and `EXP_OVERPASS_THICK` to `0.14` in `prototypeScene.ts`; added a multi-part voxel bridge assembly (darker underside soffit `0x3a3733`, warm stone girder fascia `0x9e9585`, slate deck `0x6b6761`, stepped side parapets with coping caps, solid sloped ramp embankments, matching octagonal overpass bend caps, grounded under-bridge shadow band, and clearance-checked stone piers/abutments with footings).

3. **P0 — L2 Plaque Collision & Occlusion Avoidance:**
   - **Root Cause:** `labels.ts` used coarse `0.85u` sampling, circular separation instead of rectangular plaque AABB extents, allowed building/zone clearance to override plaque-to-plaque overlap (`star_k1_9` `A-C`/`A-D`), ignored overpass-over-ground crossing points (`k5` `C-E | 1`), and ignored perspective building roof occlusion (`town12`).
   - **Refinement:** Added exact AABB plaque footprints (`plaqueHalfExtents`, `plaquesOverlap`, `boxIntersectsCircle`, `boxIntersectsAABB`), `0.45u` sampling, deterministic shortest-first route ordering, hard non-overlap / non-CrossingZone / non-building-lot constraints with explicit `unplacedEdgeIds` reporting, and soft scoring for perspective building-roof occlusion (`-Z` / `-X`), overpass crossings (`findOverpassGroundCrossings`), neighboring routes, and road bends.

4. **P0 — K5 Crossing Classification Near Building D:**
   - **Root Cause Investigation:** Inspected exact `k5 / B1` route coordinates. `B-D` was not an unclassified ground crossing — `C-E` (routed earlier) had placed an interior bend directly on `B-D`'s reserved perimeter launch node `(-3, 5)`, forcing `B-D` onto a Pass 3 full-route overpass whose ramp descended over `C-E`'s corner.
   - **Refinement:** Reserved all bundles' `point` and `launchPoint` lattice nodes in `octilinearRouter.ts` (`blockedNode`), preventing routes from landing on or bending over another edge's driveway mouth. With launch nodes protected, `k5 / B1` now resolves `10/10` routes cleanly at grade across `4` properly classified Crossing Zones, and `intersectSegmentsStrict` in `crossingZones.ts` tightened `endpointMargin` to `1e-4`.

5. **P0 — K3,3 Capacity Under `B2` (`40×28`):**
   - **Root Cause Investigation:** On `B2`, `A-F` and `C-D` span `38 × 26` lattice steps with 3+ unavoidable crossings (`CROSSING_PENALTY = 32`). Unweighted A* (`f = g + h`) exhausted `MAX_ASTAR_EXPANSIONS = 3500` before reaching the goal, pushing `A-F` into Pass 3 (`overpass`) and blocking `C-D` on Pass 3 (`unresolved_capacity`).
   - **Refinement:** Replaced the single fixed-budget loop in `searchOctilinearPath` with a deterministic two-stage A*: Stage 1 runs unweighted (`hWeight = 1.0`, `3500` expansions) with zero overhead on `B1`/`B3`; Stage 2 runs **only** if Stage 1 hit the expansion limit with a non-empty open set, using `hWeight = 1.35` and a chord-proportional budget `min(10000, max(4500, manhattan * 140))`. `k33` now resolves `9/9` routes cleanly on `B1`, `B2`, and `B3` while preserving honest `unresolved_capacity` diagnostics if physical space is genuinely exhausted.

### 8.2 Refined Automated Verification & Chrome Stable Evidence

- **`npm run typecheck`:** PASS (`0` errors).
- **`npm run lint`:** PASS (`0` errors/warnings).
- **`npm test`:** **PASS — 13/13 test files, 116/116 tests** (up from 112 baseline tests; added 4 regression tests covering the 3-route Crossing Zone cap, complete ground-crossing classification across all 17 fixtures, `K3,3`/`K5` across `B1`/`B2`/`B3` + `k33/B2` permutation determinism, L2 zero-overlap/zero-intrusion invariants across all 17 fixtures + determinism, and chunky overpass mesh generation + disposal).
- **`npm run build`:** PASS (`dist/index.html` + `dist/prototype-routing.html`).
- **Chrome Stable Evidence (`Google Chrome 158.0.8127.107`, `1440×900`):** Captured 21 refined screenshots (`R00_main_topbar_*_refined.png` + `R01`–`R19` in [`docs/experiments/octilinear-screenshots-refined/`](./octilinear-screenshots-refined/manifest-refined.json)), preserving all 69 original baseline screenshots untouched. Prototype runtime audit: **0 console errors, 0 WebGL warnings, 0 uncaught exceptions** across all 19 prototype shots.

### 8.3 Remaining Limitations

- On `town12` at `B1` (`34×24`), the `2.0u` N-S gap between adjacent `3.0×3.0` buildings leaves tight vertical clearance for `C-G | 3` in angled perspective (`48.8°`), where the tall `G` roof peak still slightly clips the bottom edge of the `C-G | 3` plaque (`B2` `40×28` eliminates this completely, with all `19/19` plaques 100% unobstructed).
- `B2` remains an experimental candidate pending user selection between `B1`, `B2`, and `B3` during formal Change Control.

---

## 9. Final Refinement Pass (`T1.3c` Stage 2 — Multi-Overpass 3D Clearance, Shadow Visibility, H/D Spacing & `W3/B3/L2` vs `W2/B3/L2`)

### 9.1 Blockers Resolved

1. **Multi-Overpass 3D Collision (`image_399141.jpg` Defect):**
   - **Root Cause:** `crossingZones.ts` previously checked only a `0.45u` 2D centerline distance against `existingElevatedSpans`, ignored full structural width (`envelopeWidth + 2×0.03` fascia/cap/parapet + `0.08u` horizontal clearance), ignored solid ramp embankments (`y = 0` to `capTop`), and had only a single deck elevation (`EXP_Y_OVERPASS_DECK = 0.66`). Consequently, when two elevated routes (`A–B` and `C–D`) crossed in the same zone, both were placed at `0.66u` and physically clipped.
   - **Correction:** Added `elevationLevel` (`1` at `0.66u`, `2` at `1.44u`, vertical air gap `0.485u >= 0.30u`), full 3D structural clearance (`checkOverpassSegments3DClearance`, `auditOverpassNetwork3DClearance`), and a 4-tier deterministic resolution hierarchy in `resolveCrossingZones` + `octilinearRouter.ts`:
     1. Attempt a bounded ground-level detour (`<= 1.15×` length, no extra crossings, no new overflow zone) before escalating to multi-level overpasses.
     2. Otherwise allocate the lowest 3D-clear elevation level (`1`..`2`), expanding upper-level deck margins across lower overpass envelopes and distinct ground segments so solid ramp embankments never intersect lower decks or ground roads.
     3. Maintain exact per-bundle verified segment lists (`currentSegmentsByBundle`) so partially-elevated routes never drift on finalization.
     4. Report `unresolved_capacity` honestly if no 3D-clear arrangement exists within Levels 1–2.
   - **Scene Integration (`prototypeScene.ts`):** Updated decks, soffits, fascia, parapets, coping caps, ramps, bend caps, arrows, picking strips, selection highlights, and `isPierClearOfRoadsAndStructures` to respect `elevationLevel` and avoid placing Level-2 piers through Level-1 decks or ground roads.

2. **Under-Bridge Shadow Occlusion:**
   - **Root Cause:** Each flat deck emitted an unclipped `0.24`-opacity `overpassShadow` band at `EXP_Y_MARKING + 0.002` (`0.066`), above ground markings (`0.064`) — so stacked shadows dimmed lower white centerlines and accumulated into near-black pools.
   - **Correction:** Moved shadow bands to `EXP_Y_OVERPASS_SHADOW = 0.0575` (strictly above ground asphalt `0.056` and crossing pads `0.048`, strictly below `EXP_Y_MARKING = 0.064` and `EXP_Y_CURB = 0.086`), softened opacity (`0.15` Level 1, `0.08` Level 2), clipped overlapping shadow bands via `computeNonOverlappingShadowIntervals`, and highlighted ground dashes beneath overpass decks with `mats.crossingStripe` (`0xfef3c7`) so lower routes remain readable in default unselected views while single bridges retain grounded depth.

3. **`congested_fallback` H/D Building & Perimeter Overlap:**
   - **Root Cause:** Original `congested_fallback` placed `D(-5, 9)` and `H(-7, 9)` only `2.0u` apart in X (and `I/C/K/A` at `2.0–4.0u`), overlapping building meshes (`B1`), lot pads, and access perimeters (`B1`/`B3`).
   - **Correction:** Shifted `congested_fallback` vertices in `fixtures.ts` to `A(-12,0)`, `B(12,0)`, `C(-4,-9)`, `D(-4,9)`, `E(1,-9)`, `F(1,9)`, `G(9,-9)`, `H(-9,9)`, `I(-9,-9)`, `J(9,9)`, `K(-14,-5)`, `L(14,5)`. Minimum pairwise Chebyshev spacing is `5.0u` (`>= 2×2.5u`), yielding `0` building/lot/perimeter overlaps on `B1`, `B2`, and `B3` while staying inside `34×24` bounds and preserving congestion + `overpass_fallback` on `B3`.

### 9.2 `W3/B3/L2` vs `W2/B3/L2` Quantitative Comparison

All measurements on `B3` (`34×24` board, `2.6u` buildings, `lotHalfExtent = 1.9`, `attachmentOffset = 2.0`) with `L2` labels:
- Diagonal lattice pitch: `0.7071u`; nominal perpendicular diagonal gap: `0.1071u` (`W3`, `0.60u`) vs `0.2071u` (`W2`, `0.50u`).
- Across all 8 benchmarked fixtures (`narrow_corridor_stress`, `town12`, `k6`, `star_k1_12`, `congested_fallback`, `k33`, `k5`, `star_k1_9`), **both** `W3/B3/L2` and `W2/B3/L2` achieved `0` narrowed routes, `0` unresolved routes, `0` L2 plaque collisions, `0` unplaced plaques, and `0` building/perimeter overlaps.

| Fixture | Config | Nom / Ovp / Unr | CZ (Ovp Zones) | Min Non-Cross Sep (Rendered Curb Gap) | Median Time (ms) |
|---|---|---:|---:|---:|---:|
| `narrow_corridor_stress` | `W3/B3/L2` | `5 / 0 / 0` | `0 (0)` | `0.7071u` (`0.1071u`) | `37.2` |
| `narrow_corridor_stress` | `W2/B3/L2` | `5 / 0 / 0` | `0 (0)` | `0.7071u` (`0.2071u`) | `26.5` |
| `town12` | `W3/B3/L2` | `19 / 0 / 0` | `1 (0)` | `2.0000u` (`1.4000u`) | `8.0` |
| `town12` | `W2/B3/L2` | `19 / 0 / 0` | `1 (0)` | `2.0000u` (`1.5000u`) | `7.5` |
| `k6` | `W3/B3/L2` | `15 / 0 / 0` | `11 (0)` | `0.7071u` (`0.1071u`) | `237.2` |
| `k6` | `W2/B3/L2` | `15 / 0 / 0` | `13 (0)` | `0.7071u` (`0.2071u`) | `214.2` |
| `star_k1_12` | `W3/B3/L2` | `12 / 0 / 0` | `0 (0)` | `1.0000u` (`0.4000u`) | `10.8` |
| `star_k1_12` | `W2/B3/L2` | `12 / 0 / 0` | `0 (0)` | `1.0000u` (`0.5000u`) | `8.3` |
| `congested_fallback` | `W3/B3/L2` | `5 / 1 / 0` | `7 (1)` | `5.0000u` (`4.4000u`) | `241.2` |
| `congested_fallback` | `W2/B3/L2` | `5 / 1 / 0` | `7 (1)` | `5.0000u` (`4.5000u`) | `222.9` |

### 9.3 Historical Recommendation vs. Final User Decision, Caveats & Closeout Verification

- **Historical Recommendation (Superseded):** During Stage 2 evaluation, **`W2/B3/L2`** (`0.50u` road envelope, `34×24` board with `2.6u` buildings, `L2` one-plaque-per-edge) was recorded as the recommended balanced default due to its wider `0.2071u` diagonal curb gap, while **`W3/B3/L2`** (`0.60u` road envelope) was noted as a viable alternative with stronger road visual weight. **That historical `W2` recommendation is superseded for this accepted prototype by the user's final `W3 / B3 / L2` decision.**
- **Final Accepted Experimental Decisions (`T1.3c` Complete):**
  - **Selected configuration:** **`W3 / B3 / L2`** (now also set as the default in `OctilinearPrototypeApp.tsx` via Stage 2 commit `68deb68`).
  - **Crossing Zone capacity:** Maximum **3** routes in an at-grade Crossing Zone; higher congestion uses explicit overpass fallback.
  - **Route identity:** Strict independent non-merging route identity per logical edge (reciprocal directed pairs use adjacent opposing lanes with independent identities).
  - **Label strategy:** **`L2`** (one canonical ADR-012 signpost per edge on a clear non-crossing segment).
  - **Deferred enhancement:** A chamfered/octagonal access perimeter (clipping the four corners of the square perimeter) remains explicitly deferred and was not implemented.
  - **Iteration status:** The user has ended `T1.3c` iteration; no further refinement is authorized.
- **Retained Visual Limitation (`town12` `B3` Perspective):** On `town12` (`B3`) in angled `48.8°` perspective, the far-right `D–H | 5` plaque sits partially obscured by building `H`'s roof peak due to the fixed camera angle, even though 2D placement reports `19/19` plaques placed with `0` 2D collisions.
- **Fixture Coordinate History Caveat (`congested_fallback`):** The earlier `congested_fallback` fixture placed `D(-5, 9)` and `H(-7, 9)` (alongside tightly spaced neighbors), which caused building/lot/access-perimeter overlap. The final visual fixture was repositioned to `>= 5.0u` minimum pairwise Chebyshev spacing while preserving congestion and overpass fallback. The original problematic coordinates are **not** preserved as a separate regression test in the current suite.
- **Stage 2 & Local `main` Integration Verification:**
  - **Stage 1 commit (`experiment/octilinear-routing-prototype`):** `01f4d14`
  - **Stage 2 commit (`experiment/octilinear-routing-prototype`):** `68deb68` (`fix(experiment): finalize T1.3c octilinear prototype` — includes Stage 2 refinements, `W3/B3/L2` default, `13` final screenshots `F01`–`F13` in [`docs/experiments/octilinear-screenshots-final/`](./octilinear-screenshots-final/manifest-final.json)).
  - **Local `main` merge commit:** `34b50ef` (`merge(experiment): integrate T1.3c octilinear routing prototype`, preserving isolated entry point `prototype-routing.html` and `src/prototypes/octilinear/` with zero edits to protected production files).
  - **Actual Automated Verification (executed after Stage 2 default update and after local `main` merge):** `npm run typecheck` PASS (`0` errors); `npm run lint` PASS (`0` errors/warnings); `npm test` PASS (`13/13` test files, `125/125` tests); `npm run build` PASS (`dist/index.html` + `dist/prototype-routing.html`).
  - **Production Boundary:** `T1.3c` remains an isolated experimental prototype only; production routing (`src/core/routing/roadRouter.ts`, `src/renderer/roads.ts`) and canonical ADRs/specs remain unchanged pending any future formal Change Control proposal.
