import { describe, expect, it } from "vitest";
import {
  IDENTITY_LEVEL,
  MEMBER_LEVEL,
  findUnwrapped,
  scan,
  type ModuleMap,
} from "../_test/coverage.helper";
import { getTenancyMarker, isIdentityLevel } from "../_lib/tenancy";

/**
 * Same rules as the Convex bundler: every extension it accepts, no `_generated`,
 * no `schema.*`, no dotfiles, and files with more than one dot are not deployed.
 */
const deployable: ModuleMap = import.meta.glob([
  "/convex/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}",
  "!/convex/**/*.*.*",
  "!/convex/_generated/**",
  "!/convex/**/schema.ts",
  "!/convex/**/schema.js",
]);

describe("S12: no business function without a tenancy wrapper", () => {
  it("every registered function is wrapped, identity-level (listed) or health:ping", async () => {
    expect(await findUnwrapped(deployable)).toEqual([]);
  });

  it("the scan sees the real modules (guards against an empty glob)", async () => {
    const names = (await scan(deployable)).map((r) => r.name);
    expect(names).toEqual(
      expect.arrayContaining(["health:ping", "tenants/session:currentTenant", ...IDENTITY_LEVEL]),
    );
  });

  it("detects unwrapped query, mutation and http functions, naming module:export", async () => {
    const bad = { "../_test/coverage.helper.ts": () => import("../_test/coverage.helper") };
    expect(await findUnwrapped(bad)).toEqual([
      "_test/coverage.helper:bareHttp",
      "_test/coverage.helper:bareMutation",
      "_test/coverage.helper:bareQuery",
    ]);
  });

  it("an identity-level mark outside the exact list is not enough", async () => {
    const { markIdentityLevel } = await import("../_lib/tenancy");
    const { query } = await import("../_generated/server");
    const sneaky = markIdentityLevel(query({ args: {}, handler: async () => 1 }));
    expect(isIdentityLevel(sneaky)).toBe(true);
    expect(await findUnwrapped({ "../sneaky.ts": async () => ({ sneaky }) })).toEqual([
      "sneaky:sneaky",
    ]);
  });

  it("identity-level functions are internal, except selectTenant", async () => {
    const found = new Map((await scan(deployable)).map((r) => [r.name, r.value]));
    for (const name of IDENTITY_LEVEL) {
      if (name === "tenants/session:selectTenant") continue;
      const value = found.get(name) as { isInternal?: boolean } | undefined;
      expect(value, name).toBeDefined();
      expect(value?.isInternal, name).toBe(true);
    }
  });

  it("the identity-level set is exactly the listed one", async () => {
    const marked = (await scan(deployable))
      .filter((r) => isIdentityLevel(r.value))
      .map((r) => r.name)
      .sort();
    expect(marked).toEqual([...IDENTITY_LEVEL].sort());
  });

  it("the 'member' permission marker is only used by the listed functions", async () => {
    const members = (await scan(deployable))
      .filter((r) => {
        const m = getTenancyMarker(r.value);
        return m?.kind === "wrapper" && m.permission === "member";
      })
      .map((r) => r.name)
      .sort();
    expect(members).toEqual([...MEMBER_LEVEL].sort());
  });

  it("record processors and public queries declare 'none'", async () => {
    for (const { name, value } of await scan(deployable)) {
      const m = getTenancyMarker(value);
      if (m?.kind !== "wrapper") continue;
      const processor = /^(internalRecord|publicTenantQuery)/.test(m.wrapper);
      expect(m.permission === "none", name).toBe(processor);
    }
  });
});
