import { type NextRequest, NextResponse } from "next/server";
import { DOC_SLUGS, POLICY_STATIC_SEGMENTS, POLICY_TEMPLATE_IDS } from "@/content/static-ids";

/**
 * Real 404 status for unknown docs pages and policy templates. Both id sets
 * are fixed at build time. Unknown ids are rewritten to a path with no route,
 * which renders the root not-found page with HTTP 404. Nothing else is touched.
 */
export function proxy(request: NextRequest) {
  const [, section, a, b] = request.nextUrl.pathname.split("/");
  const known = section === "docs" ? DOC_SLUGS.includes(a) : a === "policies" ? POLICY_TEMPLATE_IDS.includes(b) || POLICY_STATIC_SEGMENTS.includes(b) : true;
  if (known) return NextResponse.next();
  return NextResponse.rewrite(new URL("/__veridocs_not_found", request.url));
}

export const config = {
  matcher: ["/docs/:slug", "/app/policies/:id"],
};
