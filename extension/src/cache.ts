// How long an answer stands before QuantFox asks Firefox again.
import type { Lookup } from "./types.ts";

const MINUTE = 60_000;

export interface Entry<T> {
  lookup: Lookup<T>;
  expires: number;
}

/**
 * TTLs per kind of answer. A page load always brings fresh facts for its own
 * tab; these only decide when QuantFox repeats its own checks and lookups.
 */
export const TTL = {
  tls: { done: 30 * MINUTE, noHttps: 2 * MINUTE, failed: 1 * MINUTE },
  dns: { done: 10 * MINUTE, failed: 1 * MINUTE },
} as const;

export function ttlFor<T>(lookup: Lookup<T>, kind: keyof typeof TTL): number {
  const t = TTL[kind];
  switch (lookup.kind) {
    case "done": {
      const v = lookup.value as { error?: string };
      return "noHttps" in t && v.error ? t.noHttps : t.done;
    }
    case "failed":
      return t.failed;
    default:
      return 0;
  }
}

export function entryFor<T>(lookup: Lookup<T>, kind: keyof typeof TTL, now: number): Entry<T> | undefined {
  const ttl = ttlFor(lookup, kind);
  return ttl > 0 ? { lookup, expires: now + ttl } : undefined;
}

export function isFresh<T>(e: Entry<T> | undefined, now: number): e is Entry<T> {
  return e !== undefined && e.expires > now;
}

/** Drops expired entries, then the soonest-expiring beyond max. */
export function prune<T>(cache: Record<string, Entry<T>>, now: number, max = 500): Record<string, Entry<T>> {
  const live = Object.entries(cache).filter(([, e]) => e.expires > now);
  live.sort(([, a], [, b]) => b.expires - a.expires);
  return Object.fromEntries(live.slice(0, max));
}
