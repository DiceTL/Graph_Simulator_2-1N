# AGENTS.md — Graph World

> **Status:** Accepted (initial documentation baseline accepted; canonical docs are authoritative).

Graph World is a desktop-first, Three.js voxel-inspired interactive graph data structure simulator with synchronized C algorithm visualization.

## Commands

> `[Assumption]` Initial target commands aligned with the proposed TypeScript/Vite stack in `docs/plan.md`. Update via change control once scaffolding lands.

- **Install dependencies:** `npm install`
- **Run dev server:** `npm run dev`
- **Type-check:** `npm run typecheck`
- **Lint:** `npm run lint`
- **Unit & contract tests:** `npm test`
- **End-to-end tests:** `npm run test:e2e`
- **Production build:** `npm run build`
- **Build C/WASM algorithms (when enabled):** `npm run build:wasm`

## Discovery Pointer

For any non-trivial task, first read `docs/constitution.md`, then the relevant spec, then only the owning document(s) for the facts you need. Load linked reference assets relevant to the current task. Do not load every file.

## Canonical Document Map

Use the ownership matrix in `docs/constitution.md` to determine authority. Quick links:

- Governance, ownership, conflict rules, scope, lifecycle, change control: `docs/constitution.md`
- Product requirements, acceptance criteria, non-goals: `docs/spec.md`
- Layout, interaction flows, UI states, accessibility: `docs/ux-design.md`
- Voxel art direction, palette, state colors, typography, building/road tokens: `docs/design-system.md`
- Architecture, components, boundaries, failure modes: `docs/system-design.md`
- Stack, repo layout, interfaces, data flow, verification plan: `docs/plan.md`
- Data contracts, invariants, validation rules: `docs/data-model.md` and `schemas/`
- Ordered tasks, status, verification log: `docs/tasks.md`
- Architectural decisions & open spikes: `docs/decisions.md`
- Reference assets & provenance index: `docs/references/README.md`

## Hard Operational Rules

- Docs are the single source of truth; do not contradict frozen or accepted docs.
- Never silently edit documentation; follow change control in `docs/constitution.md`.
- Keep the pure graph model completely independent of Three.js rendering objects.
- Work one task at a time from `docs/tasks.md`, preferring the thinnest verifiable vertical slice.
- Never bypass simple-graph invariants, editing locks during simulation, or deterministic ordering rules.
- Treat `docs/references/warm-town-reference.webp` as **strong inspiration** only; follow written corrections in `docs/ux-design.md` and `docs/design-system.md` wherever the concept image contains defects.
- Follow the Conventional Commits specification in `docs/constitution.md` (`<type>(<scope>): <imperative summary>`) for every commit.

## Agent Lifecycle (Summary)

1. **Discover & Load:** Read `docs/constitution.md`, `docs/spec.md`, the specific owning document(s) for your task, and any linked reference assets relevant to the task.
2. **Implement:** Execute one task from `docs/tasks.md` as a thin vertical slice without silent deviations.
3. **Verify:** Run the verification method specified in `docs/plan.md` / `docs/tasks.md`, confirm acceptance criteria, and update task status and verification outcomes in `docs/tasks.md`.
4. **Propose Changes:** If requirements, contracts, or architecture must change, propose the change to the owning document first and obtain confirmation before editing.

For the full lifecycle, scope rules, reference handling, and change-control rules (including schema freeze gates and autonomous-update exceptions), see `docs/constitution.md`.

## Nested `AGENTS.md` Guidance

Subdirectories (for example `src/c-algorithms/AGENTS.md` or `src/renderer/AGENTS.md`) may include nested `AGENTS.md` files containing local commands, build tips, or subtree conventions. Nested files may override root operational pointers within their subtree only; see conflict resolution rules in `docs/constitution.md`.
