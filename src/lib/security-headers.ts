// Security headers for every response. Kept in one module so tests can check them.
//
// The pages are statically prerendered (and Hearth uses cacheComponents), so a per-request
// nonce cannot be attached to the inline scripts Next.js writes into the HTML. Next.js docs
// note that nonce-based CSP needs dynamic rendering and is incompatible with partial
// prerendering. Scripts and styles from this origin are therefore allowed with 'self' plus
// 'unsafe-inline'. Everything else stays locked to this origin.

export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self' data:",
  // Browser calls go to this site's own API routes; the server talks to the model router.
  // https: lets the runtime load a peer network on another origin after the visitor approves it.
  "connect-src 'self' https:",
  "media-src 'self'",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

export const securityHeaders = [
  { key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];
