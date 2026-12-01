# Reference Assets & Provenance Index

> **Status:** Accepted (authoritative; subsequent changes follow Change Control in `docs/constitution.md`).
>
> Governance rules for classifying, extracting, preserving, and loading reference materials live in [constitution.md](../constitution.md#5-reference-material-rules).

## Provenance Registry

| Asset / Path | Original Source | Type | Intent | Owning Document(s) | Summary of Extracted Facts |
|---|---|---|---|---|---|
| [`docs/references/warm-town-reference.webp`](./warm-town-reference.webp) | `Graph_World_Project_Brief/reference-image.webp` (preserved verbatim in original `.webp` format) | UI/UX + Visual identity | **Strong inspiration** (concept art baseline; do not reproduce defects literally) | `docs/ux-design.md`, `docs/design-system.md` | Extracted desktop layout geometry (~85–90% open world, minimal top bar, floating left `Toolbox` button, narrow right icon+label inspector rail with Code/Matrix/List/State, compact bottom simulation controller + legend), elevated three-quarter diorama framing, varied voxel architecture, warm muted terrain with perimeter foliage, asphalt roads with curbs/signposts, and high-contrast orange-vest NPC. Explicitly logged and corrected defects: disconnected road endpoints, ambiguous X-crossing, duplicated/missing vertex labels (`D` duplicated, red-brick building unlabeled), and mismatched state-legend colors. |
| [`Graph_World_Project_Brief/PROJECT_BRIEF.md`](../../Graph_World_Project_Brief/PROJECT_BRIEF.md) | User-provided consolidated brief (preserved untouched in repo) | Product / Technical / Visual brief | **Authoritative technical & product source** (for confirmed direction; open choices flagged as spikes/assumptions) | `docs/spec.md`, `docs/ux-design.md`, `docs/design-system.md`, `docs/system-design.md`, `docs/plan.md`, `docs/data-model.md`, `docs/decisions.md`, `docs/tasks.md` | Extracted complete product vision, graph rules, 5 algorithms (6 variants), C companion requirements, UI layout and shortcuts, corrected algorithm-state visual language, 11-component architecture, execution event types, development phases, acceptance criteria, and confirmed-vs-open decisions into single-owner canonical docs. |

## Agent Loading Notes

- Load [`docs/references/warm-town-reference.webp`](./warm-town-reference.webp) whenever working on Three.js scene framing, camera spikes, voxel building assets, road/signpost visuals, NPC styling, or HUD layout/theming.
- When any visual detail in `warm-town-reference.webp` conflicts with written rules in `docs/ux-design.md` or `docs/design-system.md` (such as road crossings, vertex labels, or state-legend colors), the written documents take precedence per `docs/constitution.md`.
