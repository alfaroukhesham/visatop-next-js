import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import robots from "@/app/robots";
import { privateApplicationRobots } from "@/lib/applications/private-application-robots";

const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), "utf8");

describe("private application robots", () => {
  it("disallows application urls in robots.txt and marks them noindex, nofollow", () => {
    const rules = robots().rules;
    const disallow = Array.isArray(rules) ? rules.flatMap((rule) => rule.disallow ?? []) : rules?.disallow;
    expect(disallow).toEqual(
      expect.arrayContaining([
        "/admin/",
        "/apply/applications/",
        "/visa-processing/apply/applications/",
      ]),
    );
    expect(privateApplicationRobots).toEqual({ index: false, follow: false });

    const headers = read("next.config.ts");
    expect(headers).toContain('source: "/apply/applications/:path*"');
    expect(headers).toContain('key: "X-Robots-Tag", value: "noindex, nofollow"');

    for (const file of [
      "app/(client)/apply/applications/[id]/layout.tsx",
      "app/(client)/apply/applications/[id]/not-found.tsx",
      "app/(client)/apply/applications/[id]/payment/page.tsx",
      "app/(client)/apply/applications/[id]/extras/page.tsx",
      "app/(client)/apply/applications/[id]/submitted/page.tsx",
    ]) {
      expect(read(file)).toContain("privateApplicationRobots");
    }
  });

  it("routes sessionless application pages through the recovery gate", () => {
    for (const file of [
      "app/(client)/apply/applications/[id]/page.tsx",
      "app/(client)/apply/applications/[id]/payment/page.tsx",
      "app/(client)/apply/applications/[id]/extras/page.tsx",
      "app/(client)/apply/applications/[id]/submitted/page.tsx",
    ]) {
      const src = read(file);
      expect(src).toContain("resolveApplyPageAccess");
      expect(src).toContain("ApplyAccessDenied");
      expect(src).not.toContain("notFound()");
    }

    const access = read("lib/applications/apply-page-access.ts");
    const resolve = access.slice(access.indexOf("export const resolveApplyPageAccess"));
    expect(resolve).toContain('kind: "recover"');
    expect(resolve).not.toContain("isGuest");
    expect(resolve).not.toContain("guestDraftExists");
    const classifier = read("lib/applications/resume-session-mismatch.ts");
    expect(classifier).not.toContain("not_found");
    expect(classifier).not.toContain("sign_in");
    expect(classifier).not.toContain("stale_resume");
    const denied = read("components/apply/apply-access-denied.tsx");
    expect(denied).not.toContain("notFound");
    expect(denied).not.toContain("redirect");
  });
});
