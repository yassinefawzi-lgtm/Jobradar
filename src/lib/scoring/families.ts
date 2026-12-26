/** Familles de métiers (docs/SPEC.md §2). */
export const FAMILIES = {
  A: "Marketing digital",
  B: "CRM et automatisation",
  C: "Transformation digitale",
  D: "Conseil fonctionnel et AMOA",
  E: "Data et opérations",
  F: "Transversal",
} as const;
export type Family = keyof typeof FAMILIES;
