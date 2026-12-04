// The facts QuantFox works from. All of them come from Firefox itself.

/** What Firefox reported about one HTTPS connection (or its failure). */
export interface TlsInfo {
  /** "page": the tab's own main-frame response. "check": QuantFox's own HEAD request to the site. */
  from: "page" | "check";
  /** The https origin this is about, e.g. "https://example.com". */
  origin: string;
  version?: string; // "TLSv1.3"
  group?: string; // Firefox's name, e.g. "mlkem768x25519", "x25519", "P256"
  postQuantum: boolean;
  hsts?: boolean;
  /** Encrypted Client Hello: the site name was hidden from the network. */
  ech?: boolean;
  cert?: CertInfo;
  /** Server address of the connection, when Firefox gave one. */
  ip?: string;
  /** The site has no working HTTPS: Firefox's exact reason (certificate error, refused, …). */
  error?: string;
  /** Milliseconds since the epoch. */
  at: number;
}

/** Post-quantum status of the signatures that authenticate the server. */
export type PqAuth = "quantum-safe" | "partly" | "classical";

/** What the certificate chain says, as far as QuantFox shows it. */
export interface CertInfo {
  /** Who issued the site's certificate: the issuer's organisation, or its CN. */
  issuer?: string;
  /** When the site's certificate expires (ms since the epoch). */
  expires?: number;
  /** Signature algorithms that authenticate the server: its handshake signature, then each certificate below the root. */
  signatures: string[];
  pqAuth: PqAuth;
  /** The chain ends in a root installed on this computer, not one built into Firefox: its name. */
  installedRoot?: string;
}

/** The site's addresses, from Firefox's own resolver. */
export interface DnsInfo {
  aaaa: string[];
  a: string[];
  at: number;
}

/** Where an asynchronous answer stands. "failed" = Firefox couldn't tell (offline, timeout…). */
export type Lookup<T> =
  | { kind: "none" }
  | { kind: "pending" }
  | { kind: "done"; value: T }
  | { kind: "failed"; error: string };

/** What we know about a tab. */
export interface TabFacts {
  url: string;
  /** The server address Firefox loaded the main page from. */
  ip?: string;
  /** The main page's own connection, when it came over HTTPS. */
  tls?: TlsInfo;
  /** When the main-frame response arrived; later responses win. */
  at?: number;
}

export type PqVerdict =
  | "quantum-safe"
  | "classical"
  | "not-encrypted" // this page is http; the site has working HTTPS (or we can't tell yet)
  | "no-https" // the site has no working HTTPS at all
  | "checking"
  | "unknown"
  | "not-a-website";

export type V6Verdict = "ipv6" | "ipv6-available" | "no-ipv6" | "unknown";

export interface Assessment {
  host?: string;
  pq: PqVerdict;
  v6: V6Verdict;
  /** One line each, for the tooltip and the popup. */
  pqText: string;
  v6Text: string;
  /** For an http page whose site has working HTTPS: the https:// URL. */
  httpsUrl?: string;
  /** Something that changes what the verdict means (e.g. a root installed on this computer). */
  note?: string;
}
