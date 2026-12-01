# Graph World

**Graph World** is a desktop-first, Three.js voxel-inspired interactive graph data structure simulator with synchronized C algorithm visualization. Build a miniature sunlit town where every building is a vertex and every road is an edge—then watch classic graph algorithms (BFS, DFS, Dijkstra, Prim, Kruskal) bring your graph to life alongside live Adjacency Matrix, Adjacency List, and C code views.

---

## Quick Start — Run the Current Scene

### Prerequisites
- **Node.js** `20+` and **npm** (check with `node -v` and `npm -v`)
- A modern desktop browser with WebGL support (Chrome, Edge, Firefox, or Safari)

### 1. Clone and install dependencies
```bash
git clone <repository-url>
cd Graph_Simulator_2-1N
npm install
```

### 2. Start the local dev server
```bash
npm run dev
```

### 3. Open the 3D scene
Open the local URL printed by Vite in your browser (typically **`http://localhost:5173`**).

---

## What's Currently Live

- **6 Procedural Voxel Buildings (`A`–`F`):** Terracotta Cottage, Timber-Framed House, Stepped-Gable Townhouse, Bakery Storefront (with separate cosmetic facade sign), Red-Brick Apartment, and Civic Clock Hall—all built procedurally in Three.js with shared footprints and road-entrance anchors.
- **Miniature Diorama Terrain & Perimeter Foliage:** Warm sage-beige central buildable plot, olive-green outer border strip with voxel trees, bushes, hedges, flower beds, and rocks, plus a toggleable placement grid.
- **Pure Graph Model & Live Inspector:** Real-time **Adjacency Matrix** and **Adjacency List** synchronized from a pure, Three.js-independent graph engine (`+ Building`, `Connect Last 2`, `Grid: On/Off`, `Reset Town`).
- **Camera Controls (Provisional ADR-002 Spike):**
  - **Left-drag / Middle-drag:** Pan across the diorama
  - **Mouse wheel or `−` / `+` buttons:** Smooth zoom
  - **Right-drag or `Shift + Left-drag`:** Temporary calibration orbit (azimuth/elevation + FOV slider and live coordinate readout; scheduled to be locked before `T4.2`)
  - **`Perspective` / `Orthographic`:** Toggle projection modes
  - **`Reset Camera`:** Return to the default framing

---

## Available Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the Vite development server with hot reload |
| `npm run typecheck` | Run TypeScript strict type-checking (`tsc --noEmit`) |
| `npm run lint` | Run ESLint across the repository |
| `npm test` | Run all Vitest unit tests |
| `npm run build` | Type-check and build the production bundle into `dist/` |

---

## Project Layout

```text
src/
├── core/
│   ├── graph/       # Pure graph model, invariants, deterministic ordering, style assignment
│   └── routing/     # Deterministic 2D road routing
├── renderer/
│   ├── assets/      # Swappable AssetRegistry & 6 procedural voxel building builders
│   ├── camera.ts    # Diorama camera controller (ADR-002)
│   ├── perimeter.ts # Terrain platform, perimeter-only foliage, toggleable grid
│   └── WorldSceneManager.ts
├── state/           # Zustand application store
└── ui/              # React viewport host & inspector panel
tests/
└── unit/            # Vitest unit tests (graph, representations, routing, assets, camera)
docs/                # Canonical product, UX, design system, architecture, ADRs, and task tracker
schemas/             # JSON Schemas for project persistence and execution events
```

---

## Documentation

This repository follows a docs-first workflow. Start with [`docs/constitution.md`](./docs/constitution.md) or jump directly to:
- Product requirements: [`docs/spec.md`](./docs/spec.md)
- UX & layout design: [`docs/ux-design.md`](./docs/ux-design.md)
- Voxel art direction & tokens: [`docs/design-system.md`](./docs/design-system.md)
- System architecture & ADRs: [`docs/system-design.md`](./docs/system-design.md), [`docs/decisions.md`](./docs/decisions.md)
- Live implementation roadmap: [`docs/tasks.md`](./docs/tasks.md)
