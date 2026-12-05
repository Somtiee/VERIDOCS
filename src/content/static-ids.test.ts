import { describe, expect, it } from "vitest";
import { POLICY_TEMPLATES } from "@/domain/policy/templates";
import { DOCS } from "./docs";
import { DOC_SLUGS, POLICY_TEMPLATE_IDS } from "./static-ids";

describe("static route ids used by the 404 proxy", () => {
  it("match the docs and policy templates exactly", () => {
    expect([...DOC_SLUGS]).toEqual(DOCS.map((d) => d.slug));
    expect([...POLICY_TEMPLATE_IDS]).toEqual(POLICY_TEMPLATES.map((p) => p.id));
  });
});
