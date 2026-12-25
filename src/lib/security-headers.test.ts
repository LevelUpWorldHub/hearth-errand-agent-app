import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { CONTENT_SECURITY_POLICY, securityHeaders } from "@/lib/security-headers";

describe("security headers", () => {
  const header = (name: string) => securityHeaders.find((h) => h.key === name)?.value;

  it("sends a Content-Security-Policy with default-src 'self'", () => {
    expect(header("Content-Security-Policy")).toBe(CONTENT_SECURITY_POLICY);
    expect(CONTENT_SECURITY_POLICY).toContain("default-src 'self'");
  });

  it("locks framing, objects, base URI, and form actions", () => {
    expect(CONTENT_SECURITY_POLICY).toContain("frame-ancestors 'none'");
    expect(CONTENT_SECURITY_POLICY).toContain("object-src 'none'");
    expect(CONTENT_SECURITY_POLICY).toContain("base-uri 'self'");
    expect(CONTENT_SECURITY_POLICY).toContain("form-action 'self'");
  });

  it("allows same-origin scripts, styles, images, and data/blob images", () => {
    expect(CONTENT_SECURITY_POLICY).toMatch(/script-src 'self'/);
    expect(CONTENT_SECURITY_POLICY).toMatch(/style-src 'self'/);
    expect(CONTENT_SECURITY_POLICY).toContain("img-src 'self' blob: data:");
    expect(CONTENT_SECURITY_POLICY).toContain("connect-src 'self' https:");
    expect(CONTENT_SECURITY_POLICY).not.toContain("'unsafe-eval'");
  });

  it("sends companion security headers", () => {
    expect(header("X-Content-Type-Options")).toBe("nosniff");
    expect(header("X-Frame-Options")).toBe("DENY");
    expect(header("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(header("Permissions-Policy")).toContain("geolocation=()");
    expect(header("Cross-Origin-Opener-Policy")).toBe("same-origin");
  });

  it("is wired into next.config.ts for every path", () => {
    const config = readFileSync(resolve(__dirname, "../../next.config.ts"), "utf8");
    expect(config).toContain('import { securityHeaders } from "./src/lib/security-headers"');
    expect(config).toMatch(/source: "\/:path\*", headers: securityHeaders/);
  });
});
