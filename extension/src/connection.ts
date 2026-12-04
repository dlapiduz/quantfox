// Turns what Firefox reports about a connection into TlsInfo. Pure: the
// webRequest calls live in background.ts.
import { certInfo, type FirefoxCert } from "./certs.ts";
import type { Lookup, TlsInfo } from "./types.ts";

/** The part of webRequest.getSecurityInfo()'s answer we read. */
export interface SecurityInfo {
  state?: string; // "secure" | "insecure" | "broken" | "weak"
  protocolVersion?: string;
  keaGroupName?: string;
  hsts?: boolean;
  usedEch?: boolean;
  signatureSchemeName?: string;
  certificates?: FirefoxCert[];
  errorMessage?: string;
}

/** What background.ts asks getSecurityInfo for: the chain, with DER to read signature algorithms. */
export const SECURITY_INFO_OPTIONS = { certificateChain: true, rawDER: true } as const;

/**
 * Hybrid ML-KEM groups are quantum-safe. Firefox names them like
 * "mlkem768x25519"; older drafts were "xyber768d00"/"x25519kyber768".
 */
export function isPostQuantumGroup(name: string | undefined): boolean {
  return !!name && /mlkem|kyber|xyber/i.test(name);
}

/** A response that came over HTTPS: what did Firefox negotiate? Undefined if it didn't say. */
export function tlsFromSecurityInfo(
  sec: SecurityInfo,
  meta: { from: TlsInfo["from"]; origin: string; ip?: string; at: number },
): TlsInfo | undefined {
  if (sec.state === "insecure" || !sec.keaGroupName) return undefined;
  return {
    ...meta,
    version: sec.protocolVersion,
    group: sec.keaGroupName,
    postQuantum: isPostQuantumGroup(sec.keaGroupName),
    hsts: sec.hsts,
    ech: sec.usedEch,
    cert: certInfo(sec.certificates ?? [], sec.signatureSchemeName),
  };
}

/**
 * Errors that say nothing about the site: we're offline, the name doesn't
 * resolve, the request was cancelled or took too long. Everything else
 * (refused, reset, any certificate error) means the site has no working HTTPS.
 */
const CANT_TELL =
  /NS_ERROR_(UNKNOWN_HOST|OFFLINE|NET_TIMEOUT|NET_INTERRUPT|ABORT|PROXY_|UNKNOWN_PROXY_HOST|NET_ON_)|NS_BINDING_ABORTED|NS_BINDING_REDIRECTED|NS_ERROR_DOCUMENT_NOT_CACHED|timed out/i;

/** Reads a webRequest.onErrorOccurred error for an HTTPS request. */
export function lookupFromError(error: string, meta: { from: TlsInfo["from"]; origin: string; at: number }): Lookup<TlsInfo> {
  if (CANT_TELL.test(error)) return { kind: "failed", error: friendlyError(error) };
  return { kind: "done", value: { ...meta, postQuantum: false, error: friendlyError(error) } };
}

const NAMES: Record<string, string> = {
  NS_ERROR_CONNECTION_REFUSED: "the server refused the connection",
  NS_ERROR_NET_RESET: "the server reset the connection",
  NS_ERROR_NET_TIMEOUT: "the connection timed out",
  NS_ERROR_UNKNOWN_HOST: "the name doesn't resolve",
  NS_ERROR_OFFLINE: "Firefox is offline",
  NS_ERROR_NET_INTERRUPT: "the connection was interrupted",
};

/** Firefox's certificate errors are already sentences; NS_ERROR_ codes aren't. */
export function friendlyError(error: string): string {
  const code = error.match(/NS_ERROR_[A-Z_]+/)?.[0];
  return (code && NAMES[code]) ?? error.replace(/\.$/, "");
}
