import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { RouterUrlError, assertRouterUrl } from "@/lib/router-guard";

export type DnsRecord = { address: string; family?: number };
export type DnsResolver = (hostname: string) => Promise<DnsRecord[]>;

function parseIpv4(ip: string): number[] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : -1));
  if (nums.some((n) => n < 0 || n > 255)) return null;
  return nums;
}

export function isBlockedIpv4(ip: string): boolean {
  const octets = parseIpv4(ip);
  if (!octets) return true;
  const [a, b, c] = octets;
  if (a === 0) return true; // 0.0.0.0/8 unspecified
  if (a === 10) return true; // 10.0.0.0/8 RFC1918
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 RFC1918
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24 IETF protocol
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 TEST-NET-1
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 RFC1918
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 TEST-NET-3
  if (a >= 224) return true; // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved/broadcast
  return false;
}

function expandIpv6(raw: string): number[] | null {
  const clean = raw.toLowerCase().replace(/%.*$/, "");
  // Handle embedded IPv4 tail (e.g. ::ffff:169.254.169.254 or 64:ff9b::169.254.169.254)
  let normalized = clean;
  const lastColon = clean.lastIndexOf(":");
  if (lastColon !== -1 && clean.slice(lastColon + 1).includes(".")) {
    const v4 = parseIpv4(clean.slice(lastColon + 1));
    if (!v4) return null;
    const hi = ((v4[0] << 8) | v4[1]).toString(16);
    const lo = ((v4[2] << 8) | v4[3]).toString(16);
    normalized = clean.slice(0, lastColon + 1) + hi + ":" + lo;
  }
  const halves = normalized.split("::");
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - (left.length + right.length);
  if (halves.length === 1 && missing !== 0) return null;
  if (halves.length === 2 && missing < 0) return null;
  const groups = [...left, ...Array(Math.max(0, missing)).fill("0"), ...right];
  if (groups.length !== 8) return null;
  const words: number[] = [];
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    words.push(parseInt(g, 16));
  }
  return words;
}

export function isBlockedIpv6(ip: string): boolean {
  const words = expandIpv6(ip);
  if (!words) return true;
  const [w0, w1, w2, w3, w4, w5, w6, w7] = words;
  const isAllZero = words.every((w) => w === 0);
  if (isAllZero) return true; // ::/128 unspecified
  if (w0 === 0 && w1 === 0 && w2 === 0 && w3 === 0 && w4 === 0 && w5 === 0 && w6 === 0 && w7 === 1) {
    return true; // ::1/128 loopback
  }
  // IPv4-mapped IPv6 ::ffff:0:0/96 (includes ::ffff:a9fe:a9fe and ::ffff:169.254.169.254)
  if (w0 === 0 && w1 === 0 && w2 === 0 && w3 === 0 && w4 === 0 && w5 === 0xffff) {
    const v4 = `${w6 >> 8}.${w6 & 0xff}.${w7 >> 8}.${w7 & 0xff}`;
    return isBlockedIpv4(v4);
  }
  // IPv4-compatible ::/96 (deprecated)
  if (w0 === 0 && w1 === 0 && w2 === 0 && w3 === 0 && w4 === 0 && w5 === 0) {
    return true;
  }
  // NAT64 64:ff9b::/96 -> check embedded IPv4
  if (w0 === 0x0064 && w1 === 0xff9b && w2 === 0 && w3 === 0 && w4 === 0 && w5 === 0) {
    const v4 = `${w6 >> 8}.${w6 & 0xff}.${w7 >> 8}.${w7 & 0xff}`;
    return isBlockedIpv4(v4);
  }
  // 6to4 2002::/16 -> check embedded IPv4 in w1:w2
  if (w0 === 0x2002) {
    const v4 = `${w1 >> 8}.${w1 & 0xff}.${w2 >> 8}.${w2 & 0xff}`;
    return isBlockedIpv4(v4);
  }
  // ULA fc00::/7 (includes AWS IPv6 metadata fd00:ec2::254)
  if ((w0 & 0xfe00) === 0xfc00) return true;
  // Link-local fe80::/10
  if ((w0 & 0xffc0) === 0xfe80) return true;
  // Site-local fec0::/10 (deprecated)
  if ((w0 & 0xffc0) === 0xfec0) return true;
  // Multicast ff00::/8
  if ((w0 & 0xff00) === 0xff00) return true;
  // Discard 100::/64
  if (w0 === 0x0100 && w1 === 0 && w2 === 0 && w3 === 0) return true;
  // Documentation 2001:db8::/32
  if (w0 === 0x2001 && w1 === 0x0db8) return true;
  return false;
}

export function isBlockedIpAddress(ip: string): boolean {
  const clean = ip.trim().replace(/^\[|\]$/g, "");
  const cleanNoZone = clean.replace(/%.*$/, "");
  const kind = isIP(cleanNoZone);
  if (kind === 4) return isBlockedIpv4(cleanNoZone);
  if (kind === 6) return isBlockedIpv6(cleanNoZone);
  return true;
}

async function defaultResolver(hostname: string): Promise<DnsRecord[]> {
  return lookup(hostname, { all: true, verbatim: true });
}

/**
 * Validates the BYOK router URL against the strict HTTPS provider allowlist,
 * then resolves DNS and blocks any private, loopback, link-local, ULA,
 * IPv4-mapped IPv6, or cloud metadata IP address.
 */
export async function assertRouterUrlResolved(
  raw: string,
  resolver: DnsResolver = defaultResolver,
): Promise<URL> {
  const url = assertRouterUrl(raw);
  let records: DnsRecord[];
  try {
    records = await resolver(url.hostname);
  } catch {
    throw new RouterUrlError("router_private_host", "Router host could not be resolved.");
  }
  if (!Array.isArray(records) || records.length === 0) {
    throw new RouterUrlError("router_private_host", "Router host returned no DNS records.");
  }
  for (const record of records) {
    if (!record || typeof record.address !== "string" || isBlockedIpAddress(record.address)) {
      throw new RouterUrlError("router_private_host", "Router host resolved to a blocked IP address.");
    }
  }
  return url;
}
