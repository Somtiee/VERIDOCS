import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { securityHeaders } from "../../next.config";

/** The static deployment (vercel.json) must ship exactly the headers the Next server sends. */
describe("deployment configuration", () => {
  const vercel = JSON.parse(readFileSync("vercel.json", "utf8")) as { headers: { source: string; headers: { key: string; value: string }[] }[]; outputDirectory: string; buildCommand: string };

  it("vercel.json headers equal next.config.ts securityHeaders (production values)", () => {
    expect(vercel.headers).toHaveLength(1);
    expect(vercel.headers[0].source).toBe("/(.*)");
    expect(vercel.headers[0].headers).toEqual(securityHeaders);
  });

  it("the CSP pins everything to 'self' and never allows eval or remote origins in production", () => {
    const csp = vercel.headers[0].headers.find((h) => h.key === "Content-Security-Policy")!.value;
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).not.toMatch(/https?:|\*/);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
  });

  it("builds the static export", () => {
    expect(vercel.buildCommand).toBe("npm run build:static");
    expect(vercel.outputDirectory).toBe("out");
  });
});
