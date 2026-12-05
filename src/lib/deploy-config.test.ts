import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { securityHeaders, XLAYER_RPC_ORIGINS } from "../../next.config";
import { XLAYER_RPC_URLS } from "@/domain/tapeout/contracts";

/** The static deployment (vercel.json) must ship exactly the headers the Next server sends. */
describe("deployment configuration", () => {
  const vercel = JSON.parse(readFileSync("vercel.json", "utf8")) as { headers: { source: string; headers: { key: string; value: string }[] }[]; outputDirectory: string; buildCommand: string };

  it("vercel.json headers equal next.config.ts securityHeaders (production values)", () => {
    expect(vercel.headers).toHaveLength(1);
    expect(vercel.headers[0].source).toBe("/(.*)");
    expect(vercel.headers[0].headers).toEqual(securityHeaders);
  });

  it("the CSP pins everything to 'self', except connect-src to the two official X Layer RPC origins", () => {
    const csp = vercel.headers[0].headers.find((h) => h.key === "Content-Security-Policy")!.value;
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).not.toMatch(/\*/);
    const remote = csp.match(/https?:\/\/[^\s;]+/g) ?? [];
    expect(remote).toEqual([...XLAYER_RPC_URLS]);
    expect(XLAYER_RPC_ORIGINS).toEqual([...XLAYER_RPC_URLS]);
    expect(csp).toContain(`connect-src 'self' ${XLAYER_RPC_URLS.join(" ")};`);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
  });

  it("builds the static export", () => {
    expect(vercel.buildCommand).toBe("npm run build:static");
    expect(vercel.outputDirectory).toBe("out");
  });
});
