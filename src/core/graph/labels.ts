import type { GraphErrorCode, Vertex } from './types.ts';

export const MAX_VERTEX_LABEL_LENGTH = 16;

/** Convert a 1-based sequence number to an Excel-style label ("A".."Z", "AA", "AB"...). */
export function seqToDefaultLabel(seq: number): string {
  if (!Number.isInteger(seq) || seq < 1) {
    throw new RangeError(`seq must be a positive integer, received ${seq}`);
  }
  let n = seq;
  let label = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    label = String.fromCharCode(65 + rem) + label;
    n = Math.floor((n - 1) / 26);
  }
  return label;
}

export type LabelValidationResult =
  | { readonly ok: true; readonly label: string }
  | { readonly ok: false; readonly code: Extract<GraphErrorCode, 'INVALID_LABEL' | 'DUPLICATE_LABEL'>; readonly message: string };

/** Validate and normalize a vertex label against length (1..16) and case-insensitive uniqueness. */
export function validateVertexLabel(
  rawLabel: string,
  vertices: readonly Vertex[],
  excludeVertexId?: string,
): LabelValidationResult {
  const trimmed = rawLabel.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_VERTEX_LABEL_LENGTH) {
    return {
      ok: false,
      code: 'INVALID_LABEL',
      message: `Vertex label must be 1..${MAX_VERTEX_LABEL_LENGTH} non-whitespace characters.`,
    };
  }
  const lower = trimmed.toLowerCase();
  const conflict = vertices.find((v) => v.id !== excludeVertexId && v.label.trim().toLowerCase() === lower);
  if (conflict) {
    return {
      ok: false,
      code: 'DUPLICATE_LABEL',
      message: `Vertex label "${trimmed}" is already in use.`,
    };
  }
  return { ok: true, label: trimmed };
}
