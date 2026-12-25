import { describe, expect, it } from "vitest";
import { assertRouterUrl, RouterUrlError } from "@/lib/router-guard";
import { assertRouterUrlResolved, isBlockedIpAddress } from "@/lib/router-guard-server";

describe("SSRF guard: IPv4/IPv6 literal and post-DNS-resolution blocking", () => {
  it("blocks IPv6 metadata bypasses and IPv4-mapped IPv6 URLs synchronously", () => {
    const blockedUrls = [
      "https://[::ffff:a9fe:a9fe]/v1",
      "https://[::ffff:169.254.169.254]/latest/meta-data",
      "https://[fd00:ec2::254]/latest/meta-data",
      "https://[fe80::1]/v1",
      "https://[::1]/v1",
      "https://169.254.169.254/latest/meta-data",
      "https://10.0.0.1/v1",
      "http://127.0.0.1:9001/",
      "http://localhost:80/",
      "https://example.com/v1",
    ];
    for (const raw of blockedUrls) {
      expect(() => assertRouterUrl(raw), raw).toThrow(RouterUrlError);
    }
  });

  it("identifies all private, loopback, link-local, ULA, and metadata IPv4/IPv6 addresses", () => {
    const blockedIps = [
      "0.0.0.0",
      "10.0.0.1",
      "100.64.0.1",
      "127.0.0.1",
      "127.255.255.254",
      "169.254.169.254",
      "172.16.0.1",
      "172.31.255.255",
      "192.168.1.1",
      "224.0.0.1",
      "255.255.255.255",
      "::",
      "::1",
      "::ffff:127.0.0.1",
      "::ffff:169.254.169.254",
      "::ffff:a9fe:a9fe",
      "::ffff:10.0.0.5",
      "64:ff9b::169.254.169.254",
      "2002:a9fe:a9fe::1",
      "fc00::1",
      "fd00:ec2::254",
      "fe80::1",
      "fe80::1%eth0",
      "ff02::1",
    ];
    for (const ip of blockedIps) {
      expect(isBlockedIpAddress(ip), ip).toBe(true);
    }

    const publicIps = ["104.18.26.120", "8.8.8.8", "1.1.1.1", "2606:4700:4700::1111", "::ffff:104.18.26.120"];
    for (const ip of publicIps) {
      expect(isBlockedIpAddress(ip), ip).toBe(false);
    }
  });

  it("rejects allowlisted hostnames when DNS resolves to private or metadata IPv4/IPv6", async () => {
    const poisoned = [
      [{ address: "169.254.169.254", family: 4 }],
      [{ address: "10.0.0.1", family: 4 }],
      [{ address: "127.0.0.1", family: 4 }],
      [{ address: "::1", family: 6 }],
      [{ address: "::ffff:a9fe:a9fe", family: 6 }],
      [{ address: "::ffff:169.254.169.254", family: 6 }],
      [{ address: "fd00:ec2::254", family: 6 }],
      [{ address: "fe80::1", family: 6 }],
      [{ address: "104.18.26.120", family: 4 }, { address: "169.254.169.254", family: 4 }],
      [],
    ];
    for (const records of poisoned) {
      await expect(
        assertRouterUrlResolved("https://api.x.ai/v1", async () => records),
        JSON.stringify(records),
      ).rejects.toThrow(RouterUrlError);
    }
  });

  it("accepts allowlisted hostnames when DNS resolves exclusively to public IPs", async () => {
    const url = await assertRouterUrlResolved("https://api.x.ai/v1", async () => [
      { address: "104.18.26.120", family: 4 },
      { address: "2606:4700::6812:1a78", family: 6 },
    ]);
    expect(url.hostname).toBe("api.x.ai");
  });
});
