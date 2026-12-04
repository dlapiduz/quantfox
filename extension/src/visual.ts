// How a verdict looks in the toolbar: colour and glyph for post-quantum.
// IPv6 is in the popup only. Pure, so the mapping is tested; icon.ts draws it.
import type { Assessment } from "./types.ts";

/**
 * lattice: the post-quantum lattice (as in lattice-based ML-KEM);
 * lattice-check: the same with a check mark, so quantum-safe differs by shape, not just colour;
 * open-lock / no-lock: an http page whose site has HTTPS / a site with no working HTTPS;
 * faint: not a website.
 */
export type Glyph = "lattice" | "lattice-check" | "open-lock" | "no-lock" | "faint";

export interface Visual {
  color: string;
  glyph: Glyph;
  title: string;
}

export const COLORS = {
  quantumSafe: "#03bf31",
  classical: "#fbbc01",
  notEncrypted: "#fb101c",
  unknown: "#6b7280",
  quiet: "#a1a1aa",
} as const;

const PQ_LOOK = {
  "quantum-safe": { color: COLORS.quantumSafe, glyph: "lattice-check" },
  classical: { color: COLORS.classical, glyph: "lattice" },
  "not-encrypted": { color: COLORS.notEncrypted, glyph: "open-lock" },
  "no-https": { color: COLORS.notEncrypted, glyph: "no-lock" },
  checking: { color: COLORS.quiet, glyph: "lattice" },
  unknown: { color: COLORS.unknown, glyph: "lattice" },
  "not-a-website": { color: COLORS.quiet, glyph: "faint" },
} as const satisfies Record<Assessment["pq"], { color: string; glyph: Glyph }>;

export function visualFor(a: Assessment): Visual {
  const look = PQ_LOOK[a.pq];
  const lines = [a.host ? `QuantFox · ${a.host}` : "QuantFox", a.pqText, a.note].filter(Boolean);
  return { color: look.color, glyph: look.glyph, title: lines.join("\n") };
}
