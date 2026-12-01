# Graph World — Project Constitution

> **Status:** Accepted (initial documentation baseline accepted; facts owned by this document are authoritative and all subsequent changes follow the Change Control section below).

This document is the highest governance authority for **Graph World**. It defines project principles, quality bars, project-level non-goals, single-fact ownership, reference-material governance, conflict resolution, scope classification, the agent lifecycle, and change control.

---

## 1. Core Principles

1. **Docs are the single source of truth.** Code is secondary and must not contradict accepted or frozen documentation.
2. **Single-fact ownership.** Every authoritative fact lives in exactly one owning document. Other documents may link to it and must not duplicate authoritative policy, requirements, or contracts.
3. **World-first minimalism.** Let users build the graph first; let algorithms bring their world to life. The miniature voxel town is the workspace—UI panels, code views, and inspectors support the world rather than competing with it.
4. **Graph model as truth.** The logical graph data model is strictly independent of Three.js scene objects. Algorithms operate only on graph data; the 3D world renders that data.
5. **Honest, deterministic execution.** Every visual transition, NPC step, state highlight, and C code line must originate from deterministic execution events produced by the algorithm engine. Never fake traversal or silently deviate from graph rules.
6. **Thin vertical slices & plan-before-execute.** Deliver working end-to-end slices incrementally before layering polish or optional enhancements.
7. **Depth scales with scope.** Apply lightweight ceremony to tiny changes and full governance to medium and large work.
8. **Extensibility on demand.** Add specialized documents (`docs/<name>.md`) only when project complexity genuinely warrants them.

---

## 2. Quality Bars

- **Algorithmic accuracy:** All supported algorithms must satisfy graph-theoretic definitions, respect directed/undirected semantics, handle disconnected graphs cleanly, and apply deterministic, documented tie-breaking.
- **Exact step-back fidelity:** Stepping backward or clicking any execution history entry must reconstruct the exact prior visual, NPC, data-structure, and C-line state deterministically—never by heuristically reversing animations.
- **Clarity over visual noise:** Every road endpoint must visibly connect to its target buildings; visual road crossings must never falsely imply a graph vertex; every building must have exactly one consistent vertex label distinct from decorative signage.
- **Accessible visual semantics:** Algorithm states must be communicated with shape and placement in addition to color, and state indicators must remain separate from architectural building materials.
- **Desktop performance:** Must run smoothly on ordinary desktop hardware with integrated GPUs using shared/instanced geometry, restrained shadows/effects, and on-demand rendering where practical.
- **Verifiable delivery:** Every non-trivial change must have a documented verification method in `docs/plan.md` or `docs/tasks.md` and recorded verification outcomes before being marked complete.

---

## 3. Project-Level Non-Goals

- **Not a conventional dashboard or LMS quiz platform.** Avoid permanent multi-card layouts and forced tutorials.
- **Not a city-building or survival game.** Decorative voxel variety exists to make graphs legible and inviting, not to simulate economy, resources, or citizen AI.
- **Not an arbitrary C IDE or general-purpose compiler.** Users inspect synchronized C algorithm implementations and generated graph-construction snippets; they do not execute arbitrary user-written C programs in v1.
- **Not a free-camera 3D modeling tool.** Camera angle is fixed (pan and zoom only; no free rotation or vertical/depth building placement).
- **Not mobile-first in v1.** Desktop browsers are the primary target viewport.

Feature-specific initial-scope restrictions live in `docs/spec.md`.

---

## 4. Canonical Ownership Matrix

Each fact type has exactly one owning document:

| Fact type | Owning document | Status / notes |
|---|---|---|
| Project principles, quality bars, project-level non-goals, change-control process, ownership rules, conflict resolution, scope definitions, full agent lifecycle, reference-material rules | `docs/constitution.md` | Highest governance authority |
| Product goals, users, functional requirements, success criteria, acceptance criteria, feature-specific non-goals, edge cases, high-level user journeys and outcomes | `docs/spec.md` | Product source of truth |
| Screen inventory, information architecture, screen-level navigation and interaction sequences, layout regions, UI states, responsive behavior, accessibility requirements | `docs/ux-design.md` | Active — justified by UI complexity and visual reference |
| Reusable colors, typography, spacing, components, design tokens, voxel art & state-visual standards | `docs/design-system.md` | Active — enforces miniature-town & algorithm-state consistency |
| Architecture, components, trust boundaries, failure modes, integrations, communication patterns | `docs/system-design.md` | Current architecture |
| Stack choices, interfaces, data flow, repo layout, frontend framework/routing/state, verification strategy, concrete technical approach | `docs/plan.md` | Concrete implementation plan |
| Data shapes, validation rules, invariants, contracts | `schemas/` and `docs/data-model.md` | Lifecycle: `Drafted` → `Reviewed` → `Frozen` |
| Implementation order, task breakdown, task status, verification outcomes | `docs/tasks.md` | Live execution tracker |
| Agent operating rules, commands, discovery pointers | `AGENTS.md` (root + nested) | Short operational pointers only (< 200 lines root) |
| Architectural decisions with rationale and open spikes | `docs/decisions.md` | Accepted ADRs update `docs/system-design.md`; superseded ADRs remain as history |
| Reference materials and extracted requirements | Owning document based on reference type + provenance index in `docs/references/README.md` | Originals preserved in `docs/references/` or stably linked |
| Other specialized topics (security, deployment, observability, etc.) | `docs/<name>.md` | Conditional — create only when justified |

---

## 5. Reference Material Rules

### 5.1 Reference Type → Owning Document

- **UI/UX** (screenshots, wireframes, mockups) → `docs/ux-design.md`
- **Visual identity** (logos, palettes, typography samples, art-direction concept images) → `docs/design-system.md`
- **Architecture** (component, sequence, or infrastructure diagrams) → `docs/system-design.md`
- **Data** (ERDs, sample JSON, CSV examples) → `schemas/` or `docs/data-model.md`
- **Implementation** (code examples, API docs) → relevant technical document (`docs/plan.md` or `docs/system-design.md`)
- **Other** → relevant specialized document (`docs/<name>.md`)

### 5.2 Reference Intent Taxonomy

Classify every reference independently of its type:

- **Exact target:** Implement faithfully unless an explicit written requirement overrides it.
- **Strong inspiration:** Preserve overall structure, mood, and conventions while applying written corrections and refinements.
- **Loose inspiration:** Borrow broad ideas only; do not treat details as binding.
- **Anti-reference:** Explicitly avoid the pattern shown.
- **Existing state:** Documents current/legacy behavior for migration or comparison.
- **Authoritative technical source:** Normative external specification or standard.

### 5.3 Mandatory Handling Rules

1. Inspect every provided reference (image, diagram, file, or link).
2. Classify each reference by both **type** and **intent**.
3. Extract concrete requirements into the owning written document(s). Never leave critical requirements trapped only inside an image or external file.
4. Record provenance in `docs/references/README.md`: filename or link, original source, type, intent, owning document(s), and a concise summary of what was extracted.
5. Preserve originals in `docs/references/` when practical. For large, confidential, externally hosted, or redistribution-restricted assets, store stable links and document location and access method.
6. Keep assets accessible to coding agents via repository-relative paths and standard formats.
7. Coding agents must load linked reference assets relevant to their current task (UI, visual, architecture, data, deployment, etc.), not only for UI tasks.
8. Generate or maintain `docs/ux-design.md` only when UI-related complexity or substantial UI-related references justify it; non-UI references alone do not trigger a UX document.

---

## 6. Conflict Resolution (Ownership-Aware)

When two sources appear to disagree, resolve in this strict order:

1. **Identify the owner:** Determine which document owns the disputed fact using the Canonical Ownership Matrix (Section 4).
2. **Owner wins:** The owning document takes precedence over any non-owning mention.
3. **Nested `AGENTS.md` limit:** Nested `AGENTS.md` files may override only root-level operational instructions within their subtree. They cannot override any authoritative product requirement, UX/design standard, technical contract, governance policy, or other owning document.
4. **ADR propagation:** When an accepted ADR in `docs/decisions.md` changes architecture, update `docs/system-design.md` to match and cite the ADR as the decision source.
5. **Same-level tie:** If two documents at the same ownership level conflict, inspect accepted ADRs and explicit supersession notes. If still unresolved, flag the conflict explicitly and stop work that depends on the disputed fact.
6. **Written requirements vs. references:** Written requirements are the default authority over reference materials. Material conflicts between explicit written requirements and an `exact target` reference trigger a focused clarification with the user. Until resolved, follow the written requirement and document the discrepancy.

---

## 7. Scope Classification

Assess every proposed change or initiative across **four factors**: change surface, risk (security/data/availability/correctness), complexity of interactions, and reversibility. Time and file count are secondary signals only.

| Scope | Criteria | Required Documentation |
|---|---|---|
| **Tiny** | Low risk, small surface, easily reversible (e.g., typo fix, minor style tweak, single isolated bug fix with existing contract). | Usually no new docs; follow existing owning docs and record verification if tracked. |
| **Small** | One clear feature, control, or endpoint; limited surface; low-to-medium risk; reversible. | Baseline docs (`AGENTS.md`, `docs/constitution.md`) + concise spec excerpt/update + task entry in `docs/tasks.md`. |
| **Medium** | Multi-component change, medium risk or interaction complexity, spans multiple sessions. | Full hierarchy updates for affected owning documents, schemas, and `docs/tasks.md`. |
| **Large** | New product, major subsystem, high risk, or hard to reverse. | Full documentation hierarchy (including ADRs and conditional UX/design docs as justified); split specs if needed. |

**Current project baseline scope:** **Large** (greenfield interactive 3D simulator spanning pure graph engine, 6 algorithm variants, C/WASM alignment, automatic road routing, NPC controller, and desktop HUD).

---

## 8. Agent Lifecycle

All coding agents operating in this repository must follow this four-stage lifecycle:

### 8.1 Discovery & Loading

1. Identify the owning document(s) for the facts needed using Section 4.
2. Read `docs/constitution.md`, `docs/spec.md`, and **only** the owning document(s) required for the current task. Do not load unrelated files.
3. Load any linked reference assets (e.g., `docs/references/warm-town-reference.webp`) relevant to the current task.
4. Confirm acceptance criteria (`docs/spec.md`), non-goals, and data invariants (`docs/data-model.md`) before writing code.

### 8.2 Implementation

1. Work **one task at a time** in the order defined in `docs/tasks.md`.
2. Prefer the **thinnest vertical slice** that delivers observable, verifiable value.
3. Do not silently deviate from written specifications, contracts, or visual rules. If an obstacle forces a deviation, pause and initiate Change Control (Section 9).

### 8.3 Verification

1. Run the verification method defined in `docs/plan.md` and the specific task in `docs/tasks.md` (unit tests, schema checks, E2E tests, and/or manual visual checklist).
2. Confirm every relevant acceptance criterion in `docs/spec.md` is satisfied.
3. Report any gaps, flaky behavior, or unresolved spikes honestly.
4. Update the task status and record concise verification outcomes (command run, pass/fail, date/notes) in `docs/tasks.md`.

### 8.4 Propose Changes

Whenever implementation uncovers a missing requirement, schema flaw, or better architectural choice, follow Section 9 before altering code in ways that contradict docs.

---

## 9. Change Control

### 9.1 Baseline Acceptance Rule

Newly generated baseline documents are **Proposed** until explicitly accepted by the user. Once accepted, their owned facts become authoritative and every subsequent change follows Section 9.2.

### 9.2 Standard Change Process

Never update authoritative documentation silently. Follow these steps:

1. **Propose:** State (a) what is changing, (b) why it is needed, and (c) which owning document(s) are affected.
2. **Confirm:** Obtain user confirmation—unless the change falls strictly within the Autonomous Update Whitelist (Section 9.4).
3. **Update owner first:** Edit the owning document first.
4. **Update dependents:** Propagate links, downstream plans, ADRs (`docs/decisions.md` → `docs/system-design.md`), and task entries.
5. **Implement:** Write or modify code only after documentation is aligned.

### 9.3 Schema Freeze Lifecycle

Data contracts in `docs/data-model.md` and `schemas/` progress through three explicit states:

1. **`Drafted`** — Initial structure proposed; may be revised during baseline review and early prototyping via lightweight proposal.
2. **`Reviewed`** — Validated against product acceptance criteria and prototype spikes; ready for implementation lock.
3. **`Frozen`** — Authoritative contract consumed by graph engine, persistence, C/WASM runtime, and UI. Once `Frozen`, any breaking or additive contract change requires full Change Control (Section 9.2) plus a version bump or migration note.

### 9.4 Autonomous Update Whitelist (No Prior Confirmation Required)

Agents may update documents autonomously **only** for clearly low-risk, non-product facts in the following list:

- Fixing spelling, grammar, broken relative markdown links, or formatting typos without altering meaning.
- Updating task checkboxes (`[ ]` → `[~]` → `[x]`) and appending verification outcome notes in `docs/tasks.md`.
- Correcting a broken CLI flag or script name in `AGENTS.md` after verifying the real command in `package.json`, provided behavior is unchanged.
- Recording newly discovered factual provenance metadata (file size, hash, confirmed relative path) in `docs/references/README.md`.

All other changes—including product behavior, visual rules, schema fields, stack choices, or architectural boundaries—require explicit user confirmation.

---

## 10. Git Commit Convention

All AI agents and contributors must use **Conventional Commits** so repository history stays consistent, scannable, and parseable:

```text
<type>(<scope>): <short imperative summary>

[optional body: explain what and why, not line-by-line code]

[optional footer: task ID or breaking change note, e.g., Task: T0.1]
```

### Allowed Types
- `feat` — new user-facing or engine capability
- `fix` — bug fix
- `docs` — documentation, schemas, or reference provenance updates
- `refactor` — internal restructuring without changing observable behavior
- `test` — adding or updating unit, contract, or E2E tests
- `chore` — tooling, build config, dependencies, or repository housekeeping
- `perf` — performance or rendering optimization
- `style` — formatting/lint fixes with zero logic change

### Allowed Scopes
Use the primary affected area: `graph`, `routing`, `algorithms`, `c-wasm`, `timeline`, `renderer`, `npc`, `ui`, `inspector`, `persistence`, `schemas`, `docs`, `ci`, `repo`. Omit scope only when a change genuinely spans the whole repository.

### Rules
1. Keep the header line `<= 72` characters, lowercase type/scope, imperative present tense, and **no trailing period** (e.g., `feat(graph): reject self-loops and parallel edges`).
2. Use one logical task or vertical slice per commit; never mix unrelated doc governance changes with unrelated feature code.
3. Reference the relevant task ID in the footer when completing work from `docs/tasks.md` (e.g., `Task: T1.3`).
4. Mark breaking schema or contract changes with `!` after type/scope and a `BREAKING CHANGE:` footer (after completing Change Control in Section 9).

