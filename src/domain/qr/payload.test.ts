import { describe, expect, it } from "vitest";
import { qrPayload } from "@/domain/credential/envelope";
import { classifyQrPayload } from "./payload";

const REF = "AbCdEfGhIjKlMnOpQrStUv";

describe("QR payload classification (never navigates)", () => {
  it("accepts the VERIDOCS verify URL and a bare reference", () => {
    expect(classifyQrPayload(qrPayload(REF))).toEqual({ kind: "reference", reference: REF, source: "veridocs-url" });
    expect(classifyQrPayload(`  ${REF}\n`)).toEqual({ kind: "reference", reference: REF, source: "bare" });
    expect(classifyQrPayload(`http://localhost:3000/verify#ref=${REF}`).kind).toBe("reference");
  });

  it("treats other hosts, paths, queries and schemes as untrusted", () => {
    expect(classifyQrPayload(`https://evil.example/verify#ref=${REF}`)).toMatchObject({ kind: "foreign-url", host: "evil.example" });
    expect(classifyQrPayload(`http://localhost:3000/login#ref=${REF}`).kind).toBe("foreign-url");
    expect(classifyQrPayload(`http://localhost:3000/verify?next=https://evil.example#ref=${REF}`).kind).toBe("foreign-url");
    // A deployment recognises its own origin; a formerly hard-coded third-party domain is now foreign.
    expect(classifyQrPayload(`https://demo.veridocs.example/verify#ref=${REF}`, ["https://demo.veridocs.example"]).kind).toBe("reference");
    expect(classifyQrPayload(`https://veridocs.vercel.app/verify#ref=${REF}`).kind).toBe("foreign-url");
    expect(classifyQrPayload("javascript:alert(1)").kind).toBe("text");
    expect(classifyQrPayload("data:text/html,<script>x</script>").kind).toBe("text");
  });

  it("handles empty, oversized and plain text payloads", () => {
    expect(classifyQrPayload("   ").kind).toBe("empty");
    expect(classifyQrPayload("x".repeat(5000)).kind).toBe("too-long");
    expect(classifyQrPayload("WIFI:S:cafe;T:WPA;P:secret;;").kind).toBe("text");
    expect(classifyQrPayload(REF + "x").kind).toBe("text");
  });
});
