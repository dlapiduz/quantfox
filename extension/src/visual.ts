// How a verdict looks in the toolbar: colour and glyph for post-quantum, the
// badge for IPv6. Pure, so the mapping is tested; icon.ts draws it.
import type { Assessment } from "./types.ts";

export type Glyph = "lock" | "open-lock" | "no-lock" | "question" | "dots" | "dash";

export interface Visual {
  color: string;
  glyph: Glyph;
  badgeText: string;
  badgeColor: string;
  title: string;
}

export const COLORS = {
  quantumSafe: "#15803d",
  classical: "#d97706",
  notEncrypted: "#dc2626",
  unknown: "#6b7280",
  quiet: "#a1a1aa",
  v6Used: "#2563eb",
  v6Available: "#64748b",
} as const;

const PQ_LOOK = {
  "quantum-safe": { color: COLORS.quantumSafe, glyph: "lock" },
  classical: { color: COLORS.classical, glyph: "lock" },
  "not-encrypted": { color: COLORS.notEncrypted, glyph: "open-lock" },
  "no-https": { color: COLORS.notEncrypted, glyph: "no-lock" },
  checking: { color: COLORS.quiet, glyph: "dots" },
  unknown: { color: COLORS.unknown, glyph: "question" },
  "not-a-website": { color: COLORS.quiet, glyph: "dash" },
} as const satisfies Record<Assessment["pq"], { color: string; glyph: Glyph }>;

export function visualFor(a: Assessment): Visual {
  const look = PQ_LOOK[a.pq];
  const badge =
    a.v6 === "ipv6"
      ? { badgeText: "v6", badgeColor: COLORS.v6Used }
      : a.v6 === "ipv6-available"
        ? { badgeText: "v6", badgeColor: COLORS.v6Available }
        : { badgeText: "", badgeColor: COLORS.v6Available };
  const lines = [a.host ? `QuantFox · ${a.host}` : "QuantFox", a.pqText, a.v6Text, a.note].filter(Boolean);
  return { color: look.color, glyph: look.glyph, ...badge, title: lines.join("\n") };
}
